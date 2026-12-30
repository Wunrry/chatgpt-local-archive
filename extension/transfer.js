const parseDay = typeof module !== 'undefined' ? require('./archive.js').archiveDate : archiveDate;

function transcript(chat) {
  if (chat.mapping) {
    const seen = new Set();
    const messages = [];
    let id = chat.current_node;
    if (!id) throw Error('缺少当前分支');
    while (id != null) {
      if (seen.has(id) || !Object.hasOwn(chat.mapping, id)) throw Error('分支损坏');
      seen.add(id);
      const { message, parent } = chat.mapping[id];
      id = parent;
      if (!message || message.metadata?.is_visually_hidden_from_conversation) continue;
      const role = message.author?.role;
      if (!['user', 'assistant'].includes(role) || (message.recipient && message.recipient !== 'all')) continue;
      const parts = message.content?.parts;
      const text = Array.isArray(parts) ? parts.filter(p => typeof p === 'string').join('\n') : message.content?.text;
      if (typeof text === 'string' && text.trim()) messages.push({ role, text });
    }
    return messages.reverse();
  }
  return chat.messages.filter(m => ['user', 'assistant'].includes(m.role) && typeof m.text === 'string' && m.text.trim()).map(({ role, text }) => ({ role, text }));
}

function archiveDay(chat) {
  if (typeof chat.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(chat.date)) return chat.date;
  return parseDay(chat.create_time);
}

function collect(data) {
  const chats = Array.isArray(data) ? data : data.conversations ?? [];
  const memories = Array.isArray(data) ? [] : data.memories ?? data.memory_entries ?? data.memory_tool_config?.memory_entries ?? [];
  const rows = [];
  let skipped = 0;
  for (const chat of chats) {
    try {
      const messages = transcript(chat);
      if (!messages.length) { skipped++; continue; }
      const date = archiveDay(chat);
      rows.push({ title: typeof chat.title === 'string' ? chat.title : '未命名', ...(date ? { date } : {}), messages });
    } catch { skipped++; }
  }
  for (const m of memories) {
    const text = typeof m === 'string' ? m : m?.text ?? m?.content ?? m?.memory;
    if (typeof text === 'string' && text.trim()) rows.push(text.trim());
    else skipped++;
  }
  return { rows, skipped };
}

if (typeof module !== 'undefined') module.exports = { collect };
else {
  const el = id => document.getElementById(id);
  const selected = new Set();
  const allRows = [];
  const imported = new Set();
  function show(name, data, scanned = false) {
    const { rows, skipped } = collect(data);
    let added = 0;
    for (const row of rows) {
      const key = JSON.stringify(row);
      if (!scanned && imported.has(key)) continue;
      imported.add(key);
      allRows.push(row);
      added++;
      const label = document.createElement('label');
      const check = document.createElement('input');
      check.type = 'checkbox';
      const memory = typeof row === 'string';
      const value = { row, memory };
      check.onchange = () => {
        if (check.checked) selected.add(value); else selected.delete(value);
        el('count').textContent = `已选 ${selected.size} 项`;
      };
      label.append(check, memory ? `记忆 · ${row}` : `${row.title} · ${row.messages.length} 条`);
      el('items').append(label);
      if (memory) continue;
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = '查看会话文字';
      const pre = document.createElement('pre');
      details.ontoggle = () => { pre.textContent = details.open ? row.messages.map(m => `${m.role}: ${m.text}`).join('\n\n') : ''; };
      details.append(summary, pre);
      el('items').append(details);
    }
    el('status').append(`${name}：添加 ${added}，重复 ${rows.length - added}，无法解析 ${skipped}。\n`);
  }
  if (globalThis.chrome?.runtime?.id && chrome.tabs && chrome.scripting) {
    setupBatch(chat => show('页面扫描', { conversations: [chat] }, true), skipped => downloadZip(allRows, el('export-all'), skipped));
  }
  el('files').onchange = async event => {
    const files = Array.from(event.target.files);
    event.target.value = '';
    for (const file of files) {
      try { show(file.name, JSON.parse(await file.text())); }
      catch { el('status').append(`${file.name}：读取失败，请检查 JSON 格式。\n`); }
    }
  };
  el('add').onclick = () => {
    show('粘贴', { memories: el('paste').value.split(/\r?\n/).filter(s => s.trim()) });
    el('paste').value = '';
  };
  function save(memory) {
    const rows = Array.from(selected).filter(item => item.memory === memory).map(item => item.row);
    if (!rows.length) return alert(memory ? '请先勾选记忆' : '请先勾选会话');
    const link = document.createElement('a');
    link.download = memory ? 'memory-review.txt' : 'personal-reference.json';
    const text = memory ? rows.join('\n\n') : JSON.stringify({ conversations: rows });
    link.href = URL.createObjectURL(new Blob([text], { type: memory ? 'text/plain' : 'application/json' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
  for (const id of ['all', 'none']) {
    el(id).onclick = () => {
      for (const check of el('items').querySelectorAll('input')) {
        check.checked = id === 'all';
        check.onchange();
      }
    };
  }
  el('archive').onclick = () => downloadZip(Array.from(selected, item => item.row), el('archive'));
  async function downloadZip(rows, button, skipped = []) {
    if (!rows.length) return alert('没有可打包的内容。');
    const label = button.textContent;
    button.disabled = true;
    try {
      const zip = makeArchive(rows, JSZip);
      if (skipped.length) {
        zip.file('未归档提示.txt', ['以下会话扫描超时，本次自动归档未收录其正文：', ...skipped].join('\n'));
      }
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }, progress => {
        button.textContent = `正在打包 ${Math.floor(progress.percent)}%`;
      });
      const link = document.createElement('a');
      link.download = `ChatGPT-Archive-${archiveDate(Date.now())}.zip`;
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (err) { alert(`打包失败：${err.message}`); }
    finally { button.disabled = false; button.textContent = label; }
  }
  el('save').onclick = () => save(false);
  el('save-memory').onclick = () => save(true);
}
