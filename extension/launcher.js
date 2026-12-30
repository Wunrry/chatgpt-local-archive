// Reuse the dashboard in this window so an in-memory queue isn't abandoned.
chrome.action.onClicked.addListener(async tab => {
  const url = chrome.runtime.getURL('transfer.html');
  const [dashboard] = await chrome.runtime.getContexts({
    contextTypes: ['TAB'], documentUrls: [url], windowIds: [tab.windowId],
  });
  if (dashboard) await chrome.tabs.update(dashboard.tabId, { active: true });
  else await chrome.tabs.create({ windowId: tab.windowId, url });
});
