# DriftGuard Browser Bridge (Chrome / Edge MV3)

可选增强扩展，用于将浏览器的真实网址、页面标题与媒体播放状态对齐到 DriftGuard 本地桌面进程。

- 仅与本机 `http://127.0.0.1` 通信，需要校验 `Authorization: Bearer <token>` 与扩展 `Origin`。
- 无痕/隐私窗口（`tab.incognito`）只上报 `{ incognito: true }`，**绝不上报网址或页面标题**。

## 安装步骤

1. 打开 `chrome://extensions` 或 `edge://extensions`，开启右上角 **开发者模式**。
2. 点击 **加载已解压的扩展程序**，选择本目录（`browser-ext/`）。
3. 启动 `dg-cli run --ext-port 18765`，将终端打印的一次性 Token 填入扩展弹窗即可。
