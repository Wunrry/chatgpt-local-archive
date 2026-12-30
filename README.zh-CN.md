# ChatGPT Local Archive

[English](README.md)

将选中的 ChatGPT 会话保存为 Markdown 笔记，在浏览器里离线搜索，或把整个目录作为 Obsidian 仓库打开。也可以直接导入 ChatGPT 导出的 `conversations.json`。

## 安装

1. [下载扩展 ZIP](https://github.com/Wunrry/chatgpt-local-archive/releases/latest/download/chatgpt-local-archive.zip)，解压到准备长期保留的目录。
2. 在桌面版 Chrome 116 或更高版本中打开 `chrome://extensions`，启用「开发者模式」，点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的目录。若使用仓库源码，选择 `extension/`。
3. 在 Chrome 的扩展程序菜单中点击 **ChatGPT Local Archive**，打开本地会话档案库。

## 保存会话

1. 在 ChatGPT 中切换到要归档的工作区。回到档案库，点击「选择或恢复进度文件夹」，选择一个私人目录。下次选择同一目录即可恢复扫描进度。
2. 点击「刷新列表」，选择一个 ChatGPT 标签页，再点击「读取该页侧栏」。这里只能读到网页已加载的链接。要添加更早的会话，可向下滚动 ChatGPT 侧栏后再次读取，或直接粘贴会话链接。
3. 核对标题，勾选会话，点击「扫描勾选项」。扩展会逐个打开会话。请保持档案库页面打开，扫描期间不要切换标签页或手动滚动。
4. 核对结果，点击「导出全部 ZIP」。批量重试会跳过超时项。如需重试某条超时会话，可单独勾选后扫描。

**已有 JSON 文件时**，在「添加资料」中选择一个或多个 `conversations*.json`，也可选择之前生成的 `archive.json`。勾选需要的条目，点击「下载档案库 ZIP」。手动导入的内容不会写入扫描进度文件。

## 阅读档案

解压 ZIP 后，打开 `index.html` 即可离线搜索。在 Obsidian 或 VS Code 中打开解压目录，从 `index.md` 浏览会话。每篇笔记都保存在 `chats/` 下。HTML 阅读页和 `archive.json` 是导出时的快照，编辑 Markdown 不会同步修改它们。

## 归档范围与隐私

网页扫描只收录当前显示分支中的用户和助手文字，不包含附件原件和其他分支。超长会话或动态加载的内容可能缺失。重要会话请对照原文核对后再将档案用作备份。

扩展读取 `chatgpt.com` 已渲染的页面，在本地生成档案，不向其他服务发送会话内容。`chatgpt-progress.json` 和 ZIP 均含未加密的正文，请保存在共享文件夹和代码仓库之外。仅归档你有权保存的资料。

## 许可

采用 [MIT 许可证](LICENSE)，基于 [ChatGPT Helper](https://github.com/D1DX/chatgpt-helper)，包含 [JSZip](extension/vendor/JSZip-LICENSE.md) 和 [pako](extension/vendor/pako-LICENSE)。本项目独立维护，与 OpenAI 无隶属关系。
