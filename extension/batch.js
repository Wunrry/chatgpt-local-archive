// This function runs only in the tab explicitly chosen in the archive UI.
function sidebarLinks() {
  return [...document.querySelectorAll('nav a[href*="/c/"], aside a[href*="/c/"]')]
    .filter(a => a.getClientRects().length && !a.closest('main'))
    .map(a => ({ url: a.href, title: a.innerText.trim() }));
}

async function scanJob(job, home, progress) {
  const link = parseChatLink(job.path);
  const tabs = await chrome.tabs.query({ windowId: home.windowId, url: 'https://chatgpt.com/*' });
  // Project URLs gain a human-readable slug after hydration. The conversation
  // ID, not the project slug or the title, distinguishes a branch from its parent.
  const matches = url => parseChatLink(url)?.id === link.id;
  const existing = tabs.find(t => matches(t.url));
  const tab = existing ? await chrome.tabs.update(existing.id, { active: true }) :
    await chrome.tabs.create({ windowId: home.windowId, url: 'https://chatgpt.com' + link.path, active: true });
  const target = { tabId: tab.id };
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  let timer;
  try {
    let ready = false;
    for (let n = 0; n < 40; n++) {
      await delay(600);
      const current = await chrome.tabs.get(tab.id);
      if (current.windowId !== home.windowId || !current.active) throw Object.assign(Error('已切换标签页，本轮暂停。'), { pause: true });
      if (current.status !== 'complete' || current.pendingUrl) continue;
      if (!matches(current.url)) throw Object.assign(Error('会话 ID 变化或页面跳转，请检查登录状态及工作区。'), { pause: true });
      const [{ result }] = await chrome.scripting.executeScript({ target, func: () => {
        const main = Array.from(document.querySelectorAll('main')).find(m => m.clientHeight && m.querySelector('[data-message-author-role], [data-final-response] [data-response-body]'));
        return !!main && !main.querySelector('[data-testid="stop-button"]');
      } });
      if (result) { ready = true; break; }
    }
    if (!ready) throw Error('等待正文超时，请打开会话检查加载情况。');
    const request = chrome.scripting.executeScript({ target, func: scanChat, args: [true, progress] });
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(Error('扫描器超过 190 秒未返回。'), { pause: true })), 190000);
    });
    const [{ result }] = await Promise.race([request, timeout]);
    if (result?.error) throw Error(result.error);
    if (!matches(result?.pagePath)) throw Object.assign(Error('返回的会话 ID 与任务不符，未归档。'), { pause: true });
    if (!result.messages?.length) throw Error('没有可归档的文字。');
    return { title: result.title || job.title, messages: result.messages, warnings: result.warnings || [] };
  } finally {
    clearTimeout(timer);
    const current = await chrome.tabs.get(tab.id).catch(() => null);
    if (!existing && current?.active && !current.pinned && !current.pendingUrl && current.windowId === home.windowId && matches(current.url)) {
      await chrome.tabs.remove(tab.id).catch(() => {});
    }
  }
}

// Also recognize timeouts saved by earlier progress-file versions.
function timedOut(job) {
  return !job.chat && /^(扫描超过 3 分钟|扫描器超过 190 秒)/.test(job.error);
}

function setupBatch(addChat, exportAll) {
  const el = id => document.getElementById(id);
  const status = el('batch-status');
  const jobs = new Map();
  const controls = [...el('batch').querySelectorAll('button,select,textarea')];
  let store, paused = false, busy = false;
  el('batch').hidden = false;
  function render() {
    el('tab-list').replaceChildren();
    let done = 0, failed = 0, selected = 0, skipped = 0;
    for (const job of jobs.values()) {
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = job.selected && !job.chat;
      check.disabled = busy || !!job.chat;
      check.onchange = () => { job.selected = check.checked; updateCount(); };
      if (job.chat) done++;
      else if (timedOut(job)) skipped++;
      else if (job.error) failed++;
      if (check.checked) selected++;
      const state = document.createElement('small');
      if (timedOut(job)) state.textContent = '超时未归档 · 会话可能过长，批量重试将跳过。如需重试请单独勾选。';
      else state.textContent = job.chat ? [`已归档 ${job.chat.messages.length} 条`, ...job.chat.warnings].join(' · ') : job.error ? `失败：${job.error}` : '待扫描';
      const label = document.createElement('label');
      label.append(check, job.title, state);
      el('tab-list').append(label);
    }
    el('totals').textContent = `共 ${jobs.size} · 已归档 ${done} · 失败 ${failed} · 超时未归档 ${skipped} · 待扫描 ${jobs.size - done - failed - skipped}`;
    el('picked').textContent = `勾选 ${selected}`;
  }
  function updateCount() {
    el('picked').textContent = `勾选 ${[...jobs.values()].filter(j => j.selected && !j.chat).length}`;
  }
  function add(url, title) {
    const link = parseChatLink(url);
    if (!link || jobs.has(link.id)) return;
    jobs.set(link.id, { path: link.path, title: title || link.path, selected: false, error: '' });
  }
  async function save() {
    if (!store) return;
    try {
      await store.save([...jobs.values()].filter(j => j.chat || j.selected || j.error));
      el('disk-status').textContent = `已保存到 ${store.name}/chatgpt-progress.json · ${new Date().toLocaleTimeString()}`;
    } catch (err) {
      el('disk-status').textContent = '写入失败：当前结果仍在内存，请先导出全部，勿刷新。';
      throw err;
    }
  }
  function action(id, fn) {
    el(id).onclick = async () => {
      if (busy) return;
      busy = true;
      for (const control of controls) control.disabled = true;
      try { await fn(); }
      catch (err) { if (err.name !== 'AbortError') status.textContent = `已停止：${err.message}`; }
      finally {
        busy = false;
        for (const control of controls) control.disabled = false;
        el('pause-tabs').disabled = true;
        el('choose-folder').disabled = !!store;
        render();
      }
    };
  }
  action('choose-folder', async () => {
    if (!globalThis.showDirectoryPicker) throw Error('当前环境不支持目录写入，请使用新版 Chrome 扩展页。');
    const folder = await showDirectoryPicker({ mode: 'readwrite' });
    const opened = await openProgress(folder);
    store = { ...opened, name: folder.name };
    for (const job of opened.jobs) {
      const { id } = parseChatLink(job.path);
      if (jobs.get(id)?.chat) continue;
      if (timedOut(job)) job.selected = false;
      jobs.set(id, job);
      if (job.chat) addChat(job.chat);
    }
    await save();
    status.textContent = `已载入 ${opened.jobs.length} 条任务。继续扫描前请确认工作区。`;
  });
  action('refresh-tabs', async () => {
    const tabs = await chrome.tabs.query({ currentWindow: true, url: 'https://chatgpt.com/*' });
    el('source-tab').replaceChildren();
    for (const tab of tabs) {
      add(tab.url, tab.title);
      el('source-tab').add(new Option(`${tab.index + 1}. ${tab.title || 'ChatGPT'}`, tab.id));
    }
    status.textContent = tabs.length ? '已合并打开的会话。选择一个标签页读取侧栏，或粘贴链接。' : '本窗口没有 ChatGPT 标签页。';
  });
  action('sidebar', async () => {
    const tabId = Number(el('source-tab').value);
    if (!tabId) throw Error('请先刷新列表并选择一个已登录的 ChatGPT 页面。');
    const before = jobs.size;
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: sidebarLinks });
    for (const item of result) add(item.url, item.title);
    status.textContent = `侧栏新增 ${jobs.size - before} 条。仅含页面已加载的链接；可滚动侧栏后再次读取。`;
  });
  action('add-links', () => {
    const before = jobs.size;
    const lines = el('links').value.split(/\s+/).filter(Boolean);
    for (const url of lines) add(url);
    status.textContent = `新增 ${jobs.size - before} 条，忽略 ${lines.filter(url => !parseChatLink(url)).length} 条无效链接。`;
  });
  action('select-tabs', () => {
    const pending = [...jobs.values()].filter(j => !j.chat && !timedOut(j));
    const select = pending.some(j => !j.selected);
    for (const j of pending) j.selected = select;
  });
  el('pause-tabs').onclick = () => { paused = true; status.textContent = '正在暂停，等待当前项写入。'; };
  async function run(retry) {
    const queue = [...jobs.values()].filter(j => !j.chat && (retry ? j.error && !timedOut(j) : j.selected));
    if (!queue.length) throw Error(retry ? '暂无失败项。' : '请勾选要归档的会话。');
    if (!store && !confirm('未选择进度文件夹，关闭页面会丢失任务。仅在内存中继续？')) return;
    paused = false;
    el('pause-tabs').disabled = false;
    for (const job of queue) job.selected = true;
    render();
    await save();
    const home = await chrome.tabs.getCurrent();
    let done = 0, failed = 0, consecutive = 0;
    try {
      for (const job of queue) {
        if (paused) break;
        if (done + failed) await new Promise(resolve => setTimeout(resolve, 3000));
        if (paused) break;
        const progress = `正在扫描 ${done + failed + 1} / ${queue.length}`;
        status.textContent = `${progress} · ${job.title}`;
        try {
          job.chat = await scanJob(job, home, progress);
          job.selected = false;
          job.error = '';
          consecutive = 0;
          done++;
        } catch (err) {
          job.error = err.message || '读取失败';
          job.selected = false;
          failed++;
          if (err.pause || ++consecutive >= 3) paused = true;
        }
        if (job.chat) addChat(job.chat);
        render();
        await save();
      }
      status.textContent = `${paused ? '已暂停' : '本轮结束'} · 成功 ${done} · 失败 ${failed} · 未处理 ${queue.length - done - failed}。`;
    } finally {
      await chrome.tabs.update(home.id, { active: true }).catch(() => {});
    }
  }
  action('run-tabs', () => run(false));
  action('retry-tabs', () => run(true));
  action('export-all', () => exportAll([...jobs.values()].filter(timedOut).map(j => j.title)));
  render();
}
