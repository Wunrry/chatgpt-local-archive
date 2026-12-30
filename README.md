# ChatGPT Local Archive

[简体中文](README.zh-CN.md)

Save selected ChatGPT conversations as Markdown notes, search them offline in a browser, or open the folder as an Obsidian vault. The Chrome extension also accepts `conversations.json` from a ChatGPT export.

## Install

1. [Download the extension ZIP](https://github.com/Wunrry/chatgpt-local-archive/releases/latest/download/chatgpt-local-archive.zip) and extract it to a folder you plan to keep.
2. Open `chrome://extensions` in desktop Chrome 116 or later. Enable **Developer mode**, choose **Load unpacked**, and select the folder containing `manifest.json`. If you cloned the repository, select `extension/`.
3. Click **ChatGPT Local Archive** in Chrome’s Extensions menu. The dashboard is in Simplified Chinese. The steps below include the button labels.

## Save conversations

1. Open ChatGPT in the workspace you want to archive. In the dashboard, choose a private folder (**选择或恢复进度文件夹**) to save progress. Select the same folder to resume later.
2. Click **刷新列表** (refresh), select a ChatGPT tab, then click **读取该页侧栏** (read sidebar). Only loaded links appear. Scroll the ChatGPT sidebar and repeat to add older chats, or paste conversation links.
3. Check the titles and select **扫描勾选项** (scan selected). The extension opens one chat at a time. Keep the dashboard open and let the scan control the active tab.
4. Review the results, then click **导出全部 ZIP** (export all). Bulk retries skip timed-out chats. Select one manually to try again.

**Already have JSON files?** Under **添加资料**, select one or more `conversations*.json` files or a previous `archive.json`. Choose the entries to keep and click **下载档案库 ZIP**. Local imports are separate from scan progress.

## Read the archive

Extract the ZIP. Open `index.html` to search offline, or start with `index.md` in Obsidian or VS Code. Each chat has a Markdown file in `chats/`. The HTML reader and `archive.json` are snapshots; editing a note leaves them unchanged.

## Coverage and privacy

Page scans capture user and assistant text from the displayed branch. Attachments and alternate branches are excluded. Long or dynamically loaded chats can be incomplete. Check important conversations against the originals before relying on a backup.

The extension reads rendered pages on `chatgpt.com` and creates the archive locally. It sends no chat data to a separate service. Both `chatgpt-progress.json` and the ZIP contain unencrypted text. Store them outside shared folders and source repositories. Archive only material you have permission to keep.

## License

[MIT](LICENSE). Based on [ChatGPT Helper](https://github.com/D1DX/chatgpt-helper). Includes [JSZip](extension/vendor/JSZip-LICENSE.md) and [pako](extension/vendor/pako-LICENSE). Independent project, unaffiliated with OpenAI.
