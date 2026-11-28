<div align="center">
  <img src="web/public/favicon.svg" alt="DriftGuard Logo" width="76" height="76" />
  <h1>DriftGuard</h1>
  <p><strong>做过的事，连成一天。</strong></p>
  <p>写代码、查资料、改简历。散落在窗口里的片段，汇成一条时间线。</p>
  <p>
    <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D4?style=flat-square" alt="Windows" />
    <img src="https://img.shields.io/badge/Core-Rust%20%2B%20SQLite%20WAL-DC623E?style=flat-square" alt="Rust + SQLite" />
    <img src="https://img.shields.io/badge/Desktop-Tauri%202%20%2B%20React%2019-1C1B18?style=flat-square" alt="Tauri 2 + React 19" />
  </p>
</div>

---

**DriftGuard** 是一个常驻桌面的个人时间账本。打开即开始记录，后台自动把电脑使用时间归入你的长期计划——无需手动启停计时器，也不必事后逐条归类。

产品保持克制与冷静：**只做真实记录、归属回顾与随手记待办，不做分心弹窗、拖延评分或红色催促。**

## 核心理念

- **自动优先**：前台窗口采集与三层归属在后台静默完成，人工修正只是用来教会系统的可选反馈。
- **单一归属 & 前端零算账**：同一时刻只有一个结算归属，日报各项之和恒等于当日电脑使用总时长；所有时长、跨午夜拆分与混合块切分全部由纯 Rust 核心引擎 `dg-core` 确定性计算，前端仅作展示。
- **诚实呈现**：系统区分「暂定」与「已确定」，判断不了直接标为「未识别」，不把猜测当事实。
- **最小外发 & 完全可审计**：本地规则和缓存优先，默认仅外发脱敏文本、不传截图；黑名单应用只计时不采集内容，并提供「今天发出了什么」审计日志逐条核验。

---

## 主要特性

### 1. 常驻桌面浮窗：13 套预设皮肤 × 4 种桌面接入形态

浮窗随应用常驻，支持**任意非按钮区域直接按住拖动**并自动记住位置，且在检测到全屏应用（游戏、全屏视频、PPT 演示等）时自动隐身、退出后恢复；切换到 DriftGuard 自身窗口不会打断原有时间记录。

**4 种桌面接入形态**（可在浮窗与托盘随时切换，全局快捷键 `Alt + D`）：

| 形态 | 行为说明 |
| --- | --- |
| **桌面自由摆件** (`free`) | 置顶悬浮于桌面任意位置，全表面可拖并持久化坐标 |
| **右侧磁吸贴边** (`edge_dock`) | 贴靠屏幕右缘，不遮挡主要工作区 |
| **顶部灵动岛** (`top_island`) | 吸附屏幕顶部居中，极窄胶囊化呈现 |
| **仅热键呼出** (`hotkey_only`) | 平时完全隐藏于系统托盘，按 `Alt + D` 随叫随到 |

**13 套官方预设皮肤**（内置于主面板「浮窗外观」实验室，一键切换）：

- **经典仪表卡（3 套）**：`01 纸面经典`、`02 暖炭暗色`、`03 墨水屏`
- **风格化主题摆件（10 套）**：
  - `04 Braun / TE 工业实体仪`、`05 瑞士热敏票据`、`06 极光液态胶囊`、`07 纯圆机械计时表盘`、`08 荧光终端矩阵 HUD`
  - `09 包豪斯杂志色块拼图`、`10 EVA / NERV 战术监视器`、`11 机械翻页台钟`、`12 Game Boy 复古像素机`、`13 宣纸竖排朱印帖`

### 2. 主面板：按需创建、关闭即销毁释放内存

支持 **纸面 (`paper`)**、**暖炭暗色 (`dark`)**、**墨水屏 (`eink`)** 三套主界面主题，并严格遵循「**计划用色、系统状态用纹理**」的视觉纪律：

- **今天**：24 小时交互式圆盘（`DayDial`）与横向时间线联动、今日账本小票、24 周专注热力图（支持按单个计划筛选色阶），以及「具体事务明细 / 按时间顺序」双视图与一键修正归属。
- **浮窗外观**：13 套浮窗皮肤实时交互预览与 4 种桌面形态切换。
- **计划与待办**：维护长期计划及其线索（仓库、域名、关键词）、随手记待办，以及一键拉黑系统自动学到的误归规则缓存。
- **今天发出了什么**：人话版隐私审计账单——展示当日外发次数、是否发图、自动脱敏项、预估费用与预算进度，原始 JSON 默认折叠按需展开。
- **设置与隐私**：三档外发级别（`纯本地` / `只发文字` / `允许发截图`）实时对照表、4 类常见隐私场景一键黑名单、主流 OpenAI 兼容模型预设（DeepSeek / 通义千问 / 智谱 GLM / 本地 Ollama）与数据保留天数设置。

### 3. 分层自动归属引擎与隐私防护

- **轻量采集层 (`dg-win` + `dg-runtime`)**：基于 Windows `SetWinEventHook` + 1 秒低成本兜底心跳与空闲/锁屏检测，结合自身 PID 跳过与进程/标题黑名单过滤。
- **实时快归属 (`dg-core`)**：确定性规则表 → 防洗白/防污染规则缓存 → 本地词法匹配（BM25），几秒内给出「暂定」归属。
- **深度批处理归属 (`dg-llm`)**：仅将时长较长且不确定的片段脱敏后批量提交 OpenAI 兼容模型，严格执行每日 Token/费用预算与外发审计落库；支持按需配置视觉模型。
- **可选浏览器扩展 (`browser-ext/`)**：Chrome / Edge MV3 扩展，仅在本地 `127.0.0.1` 补充当前标签页域名与标题线索，无任何外网权限。

---

## 项目结构

```text
DriftGuard/
├── crates/
│   ├── dg-core/          # 纯业务逻辑：状态机、活动块合并、归属结算、日汇总（#![forbid(unsafe_code)]，零 OS/IO 依赖）
│   ├── dg-win/           # Windows 采集与桌面感知：前台窗口、空闲/锁屏/全屏检测（唯一允许 unsafe FFI）
│   ├── dg-storage/       # SQLite (WAL) 存储层：schema 迁移、原始事件、计划/待办、修正、规则缓存与外发审计
│   ├── dg-llm/           # 深度归属客户端：脱敏构建、预算守卫、OpenAI 兼容接口调用
│   ├── dg-runtime/       # 采集运行时调度、本地浏览器扩展 HTTP 桥接
│   └── dg-cli/           # 无头 CLI：后台采集、日报查看、确定性回放、离线评测与批处理分析
├── src-tauri/            # Tauri 2 Windows 桌面壳：系统托盘、全局快捷键、常驻浮窗、按需主面板与 IPC 命令
├── web/                  # React 19 + TypeScript + Vite 前端：主面板、13 套浮窗皮肤、桌面窗口桥接
├── browser-ext/          # 可选 Chrome / Edge MV3 扩展（补充浏览器标签页域名上下文）
├── configs/              # 默认归属规则 (rules.toml) 与批处理分类提示词模板
├── migrations/           # SQLite 数据库迁移脚本 (0001..0003)
└── docs/                 # 产品设计、架构与工程规范、前端与 IPC 契约、ADR 决策记录
```

---

## 快速开始

### 方式一：直接下载（开箱即用，推荐）

前往 [GitHub Releases](https://github.com/icmmme/DriftGuard/releases/latest) 下载：

- **单文件绿色版** `DriftGuard.exe`：直接双击即可运行，无需安装向导、不写注册表，也不需要预先配置 API Key 即可纯本地记账。
- **完整便携包** `DriftGuard-v0.1.0-win-x64-portable.zip`：包含 `DriftGuard.exe`、使用说明以及可选的 `browser-ext/` 浏览器扩展。

> - 系统要求：Windows 10 / 11（系统默认自带 Edge WebView2）。
> - 数据本地存储于 `%LOCALAPPDATA%\DriftGuard\driftguard.db`，不想使用时直接退出删除文件即可。
> - 因个人开源项目未购置商业代码签名证书，首次启动如遇 Windows SmartScreen 拦截，点击「更多信息 → 仍要运行」即可。

---

### 方式二：从源码编译运行

#### 前置环境

- **Windows 10 / 11**（已自带或安装 Microsoft Edge WebView2 Runtime）
- **Rust**（`stable`，含 `cargo` 与 MSVC 工具链）
- **Node.js 20+** 与 **pnpm**

### 1. 前端独立预览（浏览器 Mock 模式）

前端在非 Tauri 环境下会自动降级为内置示例账本数据，方便快速预览主面板与 13 套浮窗皮肤：

```powershell
cd web
pnpm.cmd install
pnpm.cmd run dev
# 浏览器打开 http://localhost:1420/
```

### 2. 编译并运行独立 Windows 桌面应用

先构建前端静态资源，再以 `custom-protocol` 特性编译 `driftguard-desktop`（将 `web/dist` 打包进单个可执行文件，可直接双击或命令行运行）：

```powershell
# 1) 构建前端静态产物
pnpm.cmd --dir web run build

# 2) 构建独立运行的 Tauri 2 桌面端
cargo build -p driftguard-desktop --features custom-protocol

# 3) 启动桌面端（数据默认存储于 %LOCALAPPDATA%\DriftGuard\driftguard.db）
.\target\debug\driftguard-desktop.exe
```

> 如需发布版打包，可执行 `cargo build --release -p driftguard-desktop --features custom-protocol` 或使用 Tauri CLI 生成安装包。

### 3. 使用无头 CLI（采集、回放与外发审计）

```powershell
# 启动无头 Windows 前台采集器（默认监听 127.0.0.1:18765 供浏览器扩展推送）
cargo run -p dg-cli -- run

# 添加一个长期计划
cargo run -p dg-cli -- plan add --name "个人产品" --keywords "driftguard,tauri" --repos "timanage"

# 查看今日日报汇总
cargo run -p dg-cli -- summary

# 从原始事件确定性回放并校验账本不变量
cargo run -p dg-cli -- replay

# 查看「今天发出了什么」外发审计记录
cargo run -p dg-cli -- outbound
```

### 4. 开发校验与测试

```powershell
# 前端类型检查与打包
pnpm.cmd --dir web run build

# Rust 格式、严格 Lint 与全量单元测试
cargo fmt --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

---

## 文档索引

- [产品设计（v2）](docs/DriftGuard-产品设计.md) — 产品定位、记账规则、分层归属与隐私边界
- [架构与工程规范](docs/DriftGuard-架构与工程规范.md) — Crate 边界、数据流、确定性账本不变量与防退化规范
- [前端设计与 IPC 契约](docs/DriftGuard-前端设计与IPC契约.md) — 窗口生命周期、视觉纪律与前后端 DTO / Tauri Command 契约
- [ADR 0001：阶段 0 工作区基础设施](docs/adr/0001-stage0-workspace-foundation.md)
- [ADR 0002：DPAPI 与 SQLCipher 延后决策](docs/adr/0002-dpapi-and-sqlcipher-deferral.md)
- [浏览器扩展说明](browser-ext/README.md)
