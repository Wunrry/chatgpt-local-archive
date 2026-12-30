function archiveDate(value) {
  if (value == null || value === '') return '';
  const n = Number(value);
  const date = new Date(Number.isFinite(n) ? (n < 1e11 ? n * 1000 : n) : value);
  if (!Number.isFinite(date.getTime())) return '';
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

function html(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function heading(text) {
  return html(text.replace(/\s+/g, ' ').trim()).replace(/[\\`*_{}[\]()#+.!|~$]/g, '\\$&');
}

// Keep fenced code literal; disable automatic embeds outside it in the reading copy.
function readingCopy(text) {
  let fence = '';
  const lines = text.split('\n').map(line => {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/i)?.[1];
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker) fence = '';
      return line;
    }
    if (marker) { fence = marker; return line; }
    return line.replace(/!\[/g, '\\![').replace(/<(?=[a-z!/])/gi, '&lt;');
  });
  if (fence) lines.push(fence);
  return lines.join('\n');
}

function makeArchive(rows, Zip) {
  const zip = new Zip();
  const chats = rows.filter(r => typeof r !== 'string').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const memories = rows.filter(r => typeof r === 'string');
  const index = ['# 会话档案', '', `${chats.length} 篇会话 · ${memories.length} 条记忆 · 当前分支文字快照`, ''];
  const pages = [];
  if (memories.length) {
    index.push('[记忆](memories.md)', '');
    zip.file('memories.md', '# 记忆\n\n' + memories.map((m, i) => `## ${i + 1}\n\n${readingCopy(m)}`).join('\n\n'));
    pages.push(`<details><summary>记忆 · ${memories.length} 条</summary>${memories.map(m => `<pre>${html(m)}</pre>`).join('')}</details>`);
  }
  chats.forEach(({ title, date, messages }, i) => {
    const day = date || '日期未知';
    const slug = Array.from(title.replace(/[^\p{L}\p{N}_-]+/gu, '-')).slice(0, 48).join('') || '未命名';
    const path = `chats/${day}-${String(i + 1).padStart(3, '0')}-${slug}.md`;
    const label = title.trim() || '未命名';
    index.push(`- ${day} · [${heading(label)}](${path}) · ${messages.length} 条`);
    const note = ['---', 'tags: [chatgpt]', ...(date ? [`created: ${date}`] : []), `messages: ${messages.length}`, '---', '', `# ${heading(label)}`, '', '[返回索引](../index.md)', ''];
    const page = [`<details><summary>${html(day)} · ${html(label)} · ${messages.length} 条</summary>`];
    for (const { role, text } of messages) {
      const name = role === 'user' ? '我' : 'ChatGPT';
      note.push(`## ${name}`, '', readingCopy(text), '');
      page.push(`<b>${name}</b><pre>${html(text)}</pre>`);
    }
    zip.file(path, note.join('\n'));
    pages.push(page.join('') + '</details>');
  });
  zip.file('index.md', index.join('\n'));
  zip.file('archive.json', JSON.stringify({ conversations: chats, memories }));
  zip.file('index.html', `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>会话档案</title>
<style>body{max-width:860px;margin:auto;padding:20px;background:#f6f7f6;color:#18382f;font:16px/1.7 system-ui}header{position:sticky;top:0;padding:12px 0;background:#f6f7f6}input{padding:10px;width:70%}details{padding:16px;margin:8px 0;border-radius:12px;background:white}summary{cursor:pointer;font-weight:bold;overflow-wrap:anywhere}b{display:block;color:#087259;margin-top:20px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}</style>
<h1>会话档案</h1><header><input type="search" placeholder="搜索标题、正文或记忆"> <output></output></header>${pages.join('')}
<script>const q=document.querySelector('input'),items=Array.from(document.querySelectorAll('details'),node=>[node,node.textContent.toLowerCase()]);function filter(){const key=q.value.trim().toLowerCase();let n=0;for(const [node,text] of items){node.hidden=!text.includes(key);if(!node.hidden)n++;}document.querySelector('output').value=n+' / '+items.length;}q.oninput=filter;filter();</script></html>`);
  return zip;
}

if (typeof module !== 'undefined') module.exports = { archiveDate, makeArchive };
