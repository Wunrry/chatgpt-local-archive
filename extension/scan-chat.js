// Passed to chrome.scripting.executeScript; keep all dependencies inside this function.
async function scanChat(scan = true, progress = '') {
  const conversation = () => location.origin === 'https://chatgpt.com' && location.pathname.match(/^\/(?:g\/[^/]+\/)?c\/([a-zA-Z0-9_-]+)\/?$/)?.[1];
  const start = conversation();
  const selector = '[data-message-author-role="user"], [data-message-author-role="assistant"]';
  const userBlock = '[data-conversation-role="user"] + [data-chatgpt-search-message-ids]';
  const modern = `${userBlock}, [data-user-message-bubble], [data-final-response] [data-response-body]`;
  if (!start) return { error: '请先打开 ChatGPT 会话。' };
  // SPA navigation can leave earlier conversations mounted in hidden main elements.
  const main = [...document.querySelectorAll('main')].find(m => m.clientHeight && m.querySelector(`${selector}, ${modern}`));
  const first = main?.querySelector(`${selector}, ${modern}`);
  if (!first) return { error: '未找到会话正文。请确认页面已加载，再重试。' };
  if (window.__archiveReading) return { error: '当前会话正在扫描，请稍后再试。' };
  let pane = first.closest?.('[data-mcp-app-scroll-host]') || first.parentElement;
  while (pane && !(pane.scrollHeight > pane.clientHeight && /^(auto|scroll|overlay)$/.test(getComputedStyle(pane).overflowY))) {
    pane = pane.parentElement;
  }
  pane ||= document.scrollingElement;
  const savedTop = pane.scrollTop;
  const savedHeight = pane.scrollHeight;
  const deadline = Date.now() + 180000;
  const title = document.title;
  const messages = new Map();
  const order = [];
  const warnings = new Set();
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  function check() {
    if (conversation() !== start || !main.isConnected || !main.clientHeight || !pane.isConnected) throw Error('页面已切换，扫描已取消。');
    if (main.querySelector('[data-testid="stop-button"]')) throw Error('请等待回答生成完毕后再保存。');
    if (Date.now() > deadline) throw Error(`扫描超过 3 分钟，未归档（已核对 ${order.length} 条，不能确认全文）。`);
  }
  function read() {
    const rows = [];
    const legacy = main.querySelector(selector);
    for (const node of main.querySelectorAll(legacy ? selector : modern)) {
      if (!node.getClientRects().length) continue;
      const bubble = !legacy && node.hasAttribute('data-user-message-bubble');
      if (bubble && node.closest(userBlock)) continue;
      const block = !legacy && node.matches(userBlock);
      const body = block ? node.querySelector('[data-user-message-bubble]') || node : node;
      let text = body.innerText.trim();
      if (block && node.querySelector('img')) {
        text = `${text}\n[含图片，未保存原图]`.trim();
        warnings.add('图片仅标记位置');
      }
      if (!text && block) text = '[此条提问无可读取文字]';
      if (!text) continue;
      if (legacy) {
        const id = node.dataset.messageId || node.closest('[data-message-id]')?.dataset.messageId;
        rows.push({ id, role: node.dataset.messageAuthorRole, text });
      } else {
        const role = bubble || block ? 'user' : 'assistant';
        const key = node.closest('[data-turn-key]')?.dataset.turnKey || node.closest('[data-chatgpt-search-message-ids]')?.dataset.chatgptSearchMessageIds;
        rows.push({ id: key && `${role}:${key}`, role, text });
      }
    }
    return rows;
  }
  function merge(rows) {
    if (rows.some(r => !r.id) || new Set(rows.map(r => r.id)).size !== rows.length) {
      throw Error('消息标识缺失或重复，无法可靠拼接。可改用单页保存。');
    }
    const ids = rows.map(r => r.id);
    const overlap = ids.findIndex(id => messages.has(id));
    if (order.length && overlap < 0) throw Error('相邻画面没有共同消息，无法确认连续性。请等待加载完成后重试。');
    if (overlap < 0) order.push(...ids);
    else {
      const offset = order.indexOf(ids[overlap]);
      if (offset && overlap) throw Error('消息顺序不连续，请重试。');
      for (let i = overlap; i < ids.length; i++) {
        const pos = offset + i - overlap;
        if (pos === order.length) order.push(ids[i]);
        else if (order[pos] !== ids[i]) throw Error('会话内容发生变化，请重试。');
      }
      order.unshift(...ids.slice(0, overlap));
    }
    for (const { id, role, text } of rows) {
      if (messages.has(id) && messages.get(id).text !== text) warnings.add('扫描中有消息文字变化');
      messages.set(id, { role, text });
    }
  }
  // Keep ordered snapshots, not just the last viewport. A long turn can unmount
  // and remount at a completely different pixel offset between two samples.
  const windows = new Map();
  function remember(rows) {
    if (rows.length < 2 || rows.some(row => !row.id)) return;
    const key = JSON.stringify(rows.map(row => row.id));
    windows.set(key, rows);
  }
  const overlaps = rows => rows.some(row => messages.has(row.id));
  function joinKnownWindows(target) {
    // Each link must share an actual message ID. Never infer order from scroll
    // height, DOM positions in different frames, or identical message text.
    let advanced = true;
    while (advanced && !overlaps(target)) {
      advanced = false;
      for (const [key, frame] of windows) {
        if (!overlaps(frame)) continue;
        windows.delete(key);
        if (frame.every(row => messages.has(row.id))) continue;
        merge(frame);
        advanced = true;
      }
    }
    return overlaps(target);
  }
  async function settle() {
    let previous = '';
    for (let i = 0; i < 25; i++) {
      await pause(180);
      check();
      const rows = read();
      const state = [pane.scrollTop, pane.scrollHeight, ...rows.map(r => `${r.id}:${r.text.length}`)].join(':');
      if (rows.length && state === previous && !main.querySelector('[aria-busy="true"]')) {
        remember(rows);
        return rows;
      }
      previous = state;
    }
    throw Error('页面仍在加载或没有可读消息，请稍后重试。');
  }
  if (!scan) return { title, messages: read().map(({ role, text }) => ({ role, text })) };
  const badge = progress ? document.createElement('div') : null;
  if (badge) {
    badge.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483647;background:#125644;color:white;padding:10px 16px;border-radius:10px;pointer-events:none';
    badge.textContent = `${progress} · 正在确认底部`;
    document.body.append(badge);
  }
  window.__archiveReading = true;
  try {
    check();
    if (!pane.clientHeight) throw Error('无法识别滚动区域。');
    const move = top => pane.scrollTo({ top, behavior: 'instant' });
    // Long virtualized turns can snap back to the top after a large jump.
    // Walk down in viewport-sized increments and confirm the end without moving.
    const remaining = () => pane.scrollHeight - pane.clientHeight - pane.scrollTop;
    let stride = 0.8, blocked = 0, lastEnd = '', resets = 0;
    while (true) {
      check();
      if (remaining() > 2) {
        lastEnd = '';
        const before = pane.scrollTop;
        const distance = remaining();
        if (badge) {
          const percent = Math.floor(100 * before / (before + distance));
          badge.textContent = `${progress} · 正在向下定位 ${percent}%`;
        }
        move(before + Math.min(distance, Math.max(1, Math.floor(pane.clientHeight * stride))));
        await pause(240);
        check();
        if (pane.scrollTop > before && pane.scrollHeight - pane.scrollTop <= distance + pane.clientHeight) {
          const frame = read();
          if (frame.length > 1 && !main.querySelector('[aria-busy="true"]')) remember(frame);
        }
        if (remaining() > 2 && pane.scrollTop <= before && remaining() >= distance - 1) {
          if (++blocked >= 6) throw Error('页面连续 6 次无法向下移动。请手动滚至最后一条回答后重试。');
          if (pane.scrollTop < before - pane.clientHeight && ++resets > 3) throw Error('页面多次跳回顶部，请手动滚至最后一条回答后重试。');
          stride = Math.max(0.15, stride / 2);
          await pause(350);
        } else {
          blocked = 0;
        }
        continue;
      }
      if (badge) badge.textContent = `${progress} · 正在确认底部`;
      const rows = await settle();
      if (remaining() > 2) { lastEnd = ''; continue; }
      const end = `${pane.scrollHeight}:${rows.at(-1).id}:${rows.at(-1).text.length}`;
      if (lastEnd === end) { merge(rows); break; }
      lastEnd = end;
    }
    // At the top ChatGPT may prepend older turns, shrink the scroll range and
    // recycle every mounted node. A pixel offset can't identify the missing turn.
    // Keep both sides and re-traverse from the top if the ID chains don't join.
    const normalStep = Math.max(1, Math.floor(pane.clientHeight * 0.5));
    const missing = new Map();
    let topStable = 0, stalled = 0, lastTop = '';
    while (topStable < 3) {
      const before = pane.scrollTop;
      const height = pane.scrollHeight;
      if (before <= 1) await pause(650);
      check();
      if (pane.scrollTop > 1) move(Math.max(0, pane.scrollTop - normalStep));
      let rows = await settle();
      if (Math.abs(pane.scrollHeight - height) > pane.clientHeight || (!overlaps(rows) && !rows.some(row => missing.has(row.id)))) {
        if (badge) badge.textContent = `${progress} · 等待长回答重新排版 · ${order.length} 条`;
        await pause(350);
        rows = await settle();
      }
      if (joinKnownWindows(rows)) merge(rows);
      else for (const row of rows) missing.set(row.id, row);
      stalled = pane.scrollTop > 1 && Math.abs(pane.scrollTop - before) < 1 && height === pane.scrollHeight ? stalled + 1 : 0;
      if (stalled >= 5) throw Error('页面连续 5 次没有向上移动，请检查滚动区域后重试。');
      if (badge) badge.textContent = `${progress} · 已核对 ${order.length} 条 · ${pane.scrollTop <= 1 ? '正在确认顶部' : '向上扫描中'}`;
      const top = `${rows[0].id}:${pane.scrollHeight}`;
      topStable = pane.scrollTop <= 1 ? (lastTop === top ? topStable + 1 : 1) : 0;
      lastTop = top;
    }
    // Only accept the reverse pass when every disconnected observation is
    // reachable from the original bottom through shared message IDs.
    function connected() {
      for (const [id, row] of missing) {
        if (!messages.has(id) && !joinKnownWindows([row])) return false;
        missing.delete(id);
      }
      return true;
    }
    if (!connected()) {
      const step = Math.max(1, Math.floor(pane.clientHeight * 0.2));
      let stuck = 0;
      while (!connected() && remaining() > 2) {
        const before = pane.scrollTop;
        if (badge) badge.textContent = `${progress} · 从顶部向下补扫 · 已核对 ${order.length} 条`;
        // Traverse the interior of one very tall mounted answer faster, but
        // return to small steps near turn boundaries where overlap matters.
        const midpoint = (pane.getBoundingClientRect?.().top ?? 0) + pane.clientHeight / 2;
        const inLongTurn = [...main.querySelectorAll(modern)].some(node => {
          const rect = node.getBoundingClientRect?.();
          return rect && rect.top < midpoint && rect.bottom > midpoint + pane.clientHeight;
        });
        move(before + (inLongTurn ? normalStep * 1.5 : step));
        const rows = await settle();
        if (overlaps(rows)) merge(rows);
        else for (const row of rows) missing.set(row.id, row);
        if (pane.scrollTop <= before) {
          if (++stuck >= 6) break;
        } else stuck = 0;
      }
      if (!connected()) throw Error(`双向补扫后仍没有共同消息，未归档（已核对 ${order.length} 条，尚有 ${missing.size} 条无法衔接）。`);
    }
    if (messages.get(order[0]).role !== 'user') warnings.add('首条文字不是用户消息');
    return { pagePath: `/c/${start}`, title, messages: order.map(id => messages.get(id)), warnings: [...warnings] };
  } catch (err) { return { error: err.message }; }
  finally {
    badge?.remove();
    delete window.__archiveReading;
    if (conversation() === start && pane.isConnected && main.clientHeight) {
      pane.scrollTo({ top: savedTop + pane.scrollHeight - savedHeight, behavior: 'instant' });
    }
  }
}
