// Only canonical ChatGPT conversation paths are eligible for navigation.
function parseChatLink(input) {
  if (typeof input !== 'string') return null;
  const match = input.trim().match(/^(?:https:\/\/chatgpt\.com)?(\/(?:g\/[a-zA-Z0-9_-]+\/)?c\/([a-zA-Z0-9_-]+))\/?(?:[?#].*)?$/);
  return match ? { path: match[1], id: match[2] } : null;
}

function readProgress(text) {
  const data = JSON.parse(text);
  if (data.format !== 'chatgpt-helper-progress-v1' || !Array.isArray(data.jobs)) throw Error('进度文件格式不符，未覆盖原文件。');
  const ids = new Set();
  for (const job of data.jobs) {
    const link = parseChatLink(job.path);
    if (!link || link.path !== job.path || ids.has(link.id) || typeof job.title !== 'string' ||
        typeof job.selected !== 'boolean' || typeof job.error !== 'string') throw Error('任务清单无效或重复，请检查进度文件。');
    ids.add(link.id);
    if (job.chat !== undefined) {
      const chat = job.chat;
      if (typeof chat?.title !== 'string' || !Array.isArray(chat.messages) || !chat.messages.length ||
          !chat.messages.every(m => ['user','assistant'].includes(m?.role) && typeof m.text === 'string' && m.text.trim()) ||
          !Array.isArray(chat.warnings) || !chat.warnings.every(w => typeof w === 'string')) throw Error('进度中有损坏的会话，未覆盖原文件。');
    }
  }
  return data.jobs;
}

async function openProgress(directory) {
  const name = 'chatgpt-progress.json';
  let handle, previous = null;
  try { handle = await directory.getFileHandle(name); }
  catch (err) { if (err.name !== 'NotFoundError') throw err; }
  if (handle) previous = await (await handle.getFile()).text();
  const jobs = previous === null ? [] : readProgress(previous);
  async function save(entries) {
    const text = JSON.stringify({ format: 'chatgpt-helper-progress-v1', jobs: entries }, null, 2);
    if (text === previous) return;
    if (!handle) handle = await directory.getFileHandle(name, { create: true });
    // A writable stream commits only on close. Don't overwrite edits from another window.
    const stream = await handle.createWritable({ mode: 'exclusive' });
    try {
      const disk = await (await handle.getFile()).text();
      if (disk !== (previous ?? '')) throw Error('进度文件已被其他窗口修改，请先导出当前结果，再重新打开目录。');
      await stream.write(text);
      await stream.close();
      previous = text;
    } catch (err) {
      await stream.abort().catch(() => {});
      throw err;
    }
  }
  if (!handle) await save([]);
  return { jobs, save };
}

if (typeof module !== 'undefined') module.exports = { parseChatLink, readProgress, openProgress };
