const test = require('node:test');
const assert = require('node:assert/strict');
const Zip = require('../extension/vendor/jszip.min.js');
const { makeArchive } = require('../extension/archive.js');
const { collect } = require('../extension/transfer.js');

test('50 duplicate titles, safe paths, offline HTML and archive reimport', async () => {
  const text = '![image](https://example.com)\n<script>alert(1)</script>\n```js\na < b\n```';
  const chats = Array.from({ length: 50 }, () => ({ title: '../学习:[笔记]*', create_time: 1700000000, messages: [{ role: 'user', text }] }));
  const { rows } = collect({ conversations: chats, memories: ['偏好中文'] });
  const buffer = await makeArchive(rows, Zip).generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const zip = await Zip.loadAsync(buffer, { checkCRC32: true });
  const paths = Object.keys(zip.files).filter(p => p.startsWith('chats/') && p.endsWith('.md'));
  assert.equal(paths.length, 50);
  const index = await zip.file('index.md').async('string');
  for (const p of paths) {
    assert.match(p, /^chats\/2023-11-\d\d-\d{3}-[-学习笔记]+\.md$/);
    assert.ok(index.includes(`](${p})`));
  }
  const note = await zip.file(paths[0]).async('string');
  assert.ok(note.includes('\\![image]'));
  assert.ok(note.includes('a < b'));
  assert.ok(!(await zip.file('index.html').async('string')).includes('<script>alert'));
  assert.deepEqual(collect(JSON.parse(await zip.file('archive.json').async('string'))).rows, rows);
});
