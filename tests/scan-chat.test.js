const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('node:fs').readFileSync(require.resolve('../extension/scan-chat.js'), 'utf8');

async function simulate(gap, modern = false, behavior = '') {
  const pane = {
    scrollTop: 300, scrollHeight: behavior === 'snap' ? 12000 : 2000, clientHeight: 500, isConnected: true,
    scrollTo({ top }) {
      const down = top - this.scrollTop;
      if (behavior === 'collapse' && this.scrollTop === 1500 && down < 0) {
        this.scrollTop = 0;
        return;
      }
      if (behavior === 'blocked' && down > 0) return;
      if (behavior === 'snap' && down > this.clientHeight * 0.65) { this.scrollTop = 0; return; }
      this.scrollTop = Math.max(0, Math.min(top, this.scrollHeight - this.clientHeight));
    },
  };
  const main = {
    isConnected: true, clientHeight: 500,
    querySelector(selector) { return selector.includes(modern ? '[data-user-message-bubble]' : '[data-message-author-role') ? { parentElement: pane } : null; },
    querySelectorAll(selector) {
      if (modern) assert.ok(selector.includes('[data-final-response] [data-response-body]'));
      const start = gap === 'permanent' ? (pane.scrollTop < 1000 ? 0 : 15) : Math.floor(pane.scrollTop / 100);
      return Array.from({ length: gap ? 2 : 5 }, (_, i) => ({
        dataset: { messageId: String(start + i), messageAuthorRole: (start + i) % 2 ? 'assistant' : 'user' },
        matches: () => modern && start + i === 0,
        querySelector: s => s === 'img' ? {} : null,
        hasAttribute: () => (start + i) % 2 === 0 && start + i !== 0,
        closest: s => s.startsWith('[data-conversation-role') ? null : ({ dataset: { chatgptSearchMessageIds: String(start + i) } }),
        getClientRects: () => [1], innerText: `text ${start + i}`,
      }));
    },
  };
  const result = await vm.runInNewContext(source + '\nscanChat()', {
    document: { querySelectorAll: () => [{clientHeight: 0}, main], title: 'test' }, window: {},
    location: { origin: 'https://chatgpt.com', pathname: '/g/example-project/c/example' },
    getComputedStyle: () => ({ overflowY: 'auto' }), setTimeout: callback => callback(),
  });
  assert.equal(pane.scrollTop, 300);
  return result;
}

test('virtualized messages are merged in order and original scroll is restored', async () => {
  const result = await simulate(false);
  assert.deepEqual(Array.from(result.messages, m => m.text), Array.from({ length: 20 }, (_, i) => `text ${i}`));
});
test('walk down long transcripts even when the page resets large jumps to zero', async () => {
  const result = await simulate(false, false, 'snap');
  assert.deepEqual(Array.from(result.messages, m => m.text), Array.from({ length: 120 }, (_, i) => `text ${i}`));
});

test('earlier overlapping observations bridge a jump from bottom to top', async () => {
  const result = await simulate(false, false, 'collapse');
  assert.deepEqual(Array.from(result.messages, m => m.text), Array.from({ length: 20 }, (_, i) => `text ${i}`));
});

test('blocked downward scrolling stops without exporting a partial transcript', async () => {
  const result = await simulate(false, false, 'blocked');
  assert.match(result.error, /无法向下移动/);
  assert.equal(result.messages, undefined);
});

test('modern user bubbles and final response bodies keep their roles', async () => {
  const result = await simulate(false, true);
  assert.equal(result.pagePath, '/c/example');
  assert.equal(result.messages.length, 20);
  assert.equal(result.messages[0].role, 'user');
  assert.equal(result.messages[1].role, 'assistant');
  assert.match(result.messages[0].text, /含图片/);
});

test('a skipped window is bridged by backing up and reducing step size', async () => {
  const result = await simulate(true);
  assert.deepEqual(Array.from(result.messages, m => m.text), Array.from({ length: 17 }, (_, i) => `text ${i}`));
});

test('non-overlapping windows fail without offering a misleading download', async () => {
  const result = await simulate('permanent');
  assert.match(result.error, /没有共同消息/);
  assert.equal(result.messages, undefined);
});
