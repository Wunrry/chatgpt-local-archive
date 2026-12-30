const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../extension/batch.js'), 'utf8');
const { parseChatLink, openProgress, readProgress } = require('../extension/progress.js');

function directory() {
  return {
    name: 'test', text: null,
    async getFileHandle(name, options) {
      assert.equal(name, 'chatgpt-progress.json');
      if (this.text === null) {
        if (!options?.create) throw Object.assign(Error(), { name: 'NotFoundError' });
        this.text = '';
      }
      return {
        getFile: async () => ({ text: async () => this.text }),
        createWritable: async () => {
          let next;
          return {
            write: async text => { if (this.full) throw Error('disk full'); next = text; },
            close: async () => { this.text = next; }, abort: async () => {},
          };
        },
      };
    },
  };
}

test('only chat links can become tasks', () => {
  assert.equal(parseChatLink('https://chatgpt.com/g/g-x/c/id-5?x=1#test').path, '/g/g-x/c/id-5');
  for (const value of ['https://example.org/c/x', 'https://chatgpt.com@other/c/x', '/c/../admin', 'javascript:alert(1)', '/c/a%2fb', '/share/x']) assert.equal(parseChatLink(value), null);
});

test('unrecognized, concurrently changed and unwritable JSON is not overwritten', async () => {
  const dir = directory();
  dir.text = '{}';
  await assert.rejects(openProgress(dir), /格式/);
  assert.equal(dir.text, '{}');
  dir.text = null;
  const store = await openProgress(dir);
  const last = dir.text;
  const jobs = [{ title: 'a', path: '/c/a', selected: true, error: '' }];
  dir.full = true;
  await assert.rejects(store.save(jobs), /disk full/);
  assert.equal(dir.text, last);
  dir.full = false;
  dir.text = 'modified';
  await assert.rejects(store.save(jobs), /其他窗口/);
  assert.equal(dir.text, 'modified');
});

function page(folder) {
  const node = () => ({ children: [], value: '', append(...items) { this.children.push(...items); }, add() {}, replaceChildren() { this.children = []; }, querySelectorAll: () => [] });
  const elements = { links: node() };
  const document = { createElement: node, getElementById: id => elements[id] ??= node() };
  const pages = new Map([[1, { id: 1, url: 'https://chatgpt.com/c/a', title: 'a', windowId: 1, status: 'complete' }]]);
  const opened = [], removed = [], calls = [], added = [];
  let seq = 4;
  const tabs = {
    query: async () => [...pages.values()], getCurrent: async () => ({ id: 9, windowId: 1 }),
    get: async id => pages.get(id), update: async id => { const tab = pages.get(id); if (tab) tab.active = true; return tab; },
    create: async opts => { const tab = { ...opts, id: seq++, status: 'complete' }; pages.set(tab.id, tab); opened.push(opts.url); return tab; },
    remove: async id => { removed.push(id); pages.delete(id); },
  };
  const scripting = { executeScript: async ({ target, func }) => {
    if (func.name === 'sidebarLinks') return [{ result: [{ url: '/g/test/c/a' }, { url: '/c/b' }, { url: '/c/c' }] }];
    if (func.name !== 'scanChat') return [{ result: true }];
    const path = new URL(pages.get(target.tabId).url).pathname;
    calls.push(path);
    if (calls.length === 2) return [{ result: { error: 'loading' } }];
    return [{ result: { title: path, pagePath: path, messages: [{ role: 'user', text: 'hello' }], warnings: [] } }];
  } };
  vm.runInNewContext(source + '\nsetupBatch(add, download)', {
    chrome: { tabs, scripting }, document, URL, Option: class {}, scanChat() {}, parseChatLink, openProgress,
    showDirectoryPicker: async () => folder, add: chat => added.push(chat.title), download() {},
    clearTimeout, setTimeout: (fn, ms) => ms > 10000 ? setTimeout(fn, ms) : fn(),
  });
  return { click: id => elements[id].onclick(), elements, opened, removed, calls, added };
}

test('sidebar + open tabs + pasted links deduplicate; failures skip, JSON resumes and retries only failed jobs', async () => {
  const dir = directory();
  const p = page(dir);
  await p.click('choose-folder');
  await p.click('refresh-tabs');
  p.elements['source-tab'].value = '1';
  await p.click('sidebar');
  p.elements.links.value = '/c/a\nhttps://chatgpt.com/c/b https://evil.invalid/c/d';
  await p.click('add-links');
  await p.click('select-tabs');
  await p.click('run-tabs');
  assert.deepEqual(p.calls, ['/c/a', '/c/b', '/c/c']);
  assert.deepEqual(p.opened, ['https://chatgpt.com/c/b', 'https://chatgpt.com/c/c']);
  assert.deepEqual(p.removed, [4,5]);
  assert.equal(readProgress(dir.text)[1].error, 'loading');
  const q = page(dir);
  await q.click('choose-folder');
  assert.deepEqual(q.added, ['/c/a', '/c/c']);
  await q.click('refresh-tabs');
  await q.click('retry-tabs');
  assert.deepEqual(q.calls, ['/c/b']);
  assert.ok(readProgress(dir.text).every(j => j.chat));
});

test('project slug changes preserve the conversation ID, while a different branch is rejected', async () => {
  const url = 'https://chatgpt.com/g/g-p-example-project/c/branch';
  const tab = { id: 10, active: true, status: 'complete', windowId: 1, url };
  let returned = '/c/branch';
  const tabs = { query: async () => [tab], update: async () => tab, get: async () => tab };
  const scripting = { executeScript: async ({func}) => [{ result: func.name !== 'scanChat' || {
    pagePath: returned, messages: [{role: 'user', text: 'branch'}],
  } }] };
  const run = vm.runInNewContext(source + '\n() => scanJob({path:"/g/g-p-example/c/branch"}, {windowId:1}, "")', {
    chrome: { tabs, scripting }, parseChatLink, scanChat() {}, clearTimeout,
    setTimeout: (fn, ms) => ms > 10000 ? setTimeout(fn, ms) : fn(),
  });
  assert.equal((await run()).messages[0].text, 'branch');
  returned = '/c/parent';
  await assert.rejects(run(), /会话 ID/);
});

test('legacy timeout stays visible but bulk selection and retry skip it', async () => {
  const dir = directory();
  const store = await openProgress(dir);
  await store.save([
    { path: '/c/long', title: 'long', selected: true, error: '扫描超过 3 分钟，无法确认已到达开头。' },
    { path: '/c/b', title: 'b', selected: false, error: 'gap' },
  ]);
  const p = page(dir);
  await p.click('choose-folder');
  await p.click('select-tabs');
  assert.equal(p.elements.picked.textContent, '勾选 1');
  await p.click('retry-tabs');
  assert.deepEqual(p.calls, ['/c/b']);
  assert.match(p.elements.totals.textContent, /超时未归档 1/);
  assert.equal(readProgress(dir.text)[0].chat, undefined);
});

test('disk failure before opening any tabs stops the queue', async () => {
  const dir = directory();
  const p = page(dir);
  await p.click('choose-folder');
  await p.click('refresh-tabs');
  await p.click('select-tabs');
  dir.full = true;
  await p.click('run-tabs');
  assert.deepEqual(p.calls, []);
  assert.match(p.elements['batch-status'].textContent, /disk full/);
});
