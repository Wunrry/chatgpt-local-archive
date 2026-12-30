const test = require('node:test');
const assert = require('node:assert/strict');
const { collect } = require('../extension/transfer.js');

test('active branch only, no hidden messages, files or account metadata', () => {
  const chat = { title: '示例', current_node: 'answer', mapping: {
    question: { parent: null, message: { author: { role: 'user' }, content: { parts: ['问', { asset_pointer: 'file' }] } } },
    hidden: { parent: 'question', message: { author: { role: 'assistant' }, metadata: { is_visually_hidden_from_conversation: true }, content: { parts: ['hidden'] } } },
    other: { parent: 'question', message: { author: { role: 'assistant' }, content: { parts: ['other'] } } },
    answer: { parent: 'hidden', message: { author: { role: 'assistant' }, content: { parts: ['答'] } } },
  } };
  const result = collect({ account: 'private', conversations: [chat] });
  assert.deepEqual(result, { skipped: 0, rows: [{ title: '示例', messages: [{ role: 'user', text: '问' }, { role: 'assistant', text: '答' }] }] });
  assert.deepEqual(collect([chat]), result);
  assert.deepEqual(collect({ conversations: result.rows }), result);
});

test('broken branches do not block remaining records', () => {
  const broken = { current_node: 'a', mapping: { a: { parent: 'a' } } };
  assert.deepEqual(collect({ conversations: [broken, null], memories: ['a', { content: 'b' }, { text: 'c' }, { memory: 'd' }, {}] }), { skipped: 3, rows: ['a', 'b', 'c', 'd'] });
});
