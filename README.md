<div align="center">
  <img src="web/public/favicon.svg" alt="Koma Logo" width="76" height="76" />
  <h1>Koma</h1>
  <p><strong>每一帧专注，连成一天。</strong></p>
  <p>写代码、查资料、改文档。散落在桌面窗口里的片段，静默汇成一条配平的时间账本。</p>
  <p>
    <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D4?style=flat-square" alt="Windows" />
    <img src="https://img.shields.io/badge/Core-Rust%20%2B%20SQLite%20WAL-DC623E?style=flat-square" alt="Rust + SQLite" />
    <img src="https://img.shields.io/badge/Desktop-Tauri%202%20%2B%20React%2019-1C1B18?style=flat-square" alt="Tauri 2 + React 19" />
  </p>
</div>

---

**Koma**（原代号 DriftGuard）是一个常驻桌面的本地优先个人时间账本。打开即开始记录，后台自动把电脑使用时间归入你的长期目标——无需手动启停计时器，也不必事后逐条录入。

产品保持克制与冷静：**只做真实记录、归属回顾与轻量边界控制，不做分心弹窗、效率打分或道德催促。**

## 核心理念

- **自动优先**：前台窗口采集与三层归属在后台静默完成，人工修正只是用来纠正单段账目或训练系统规则的可选反馈。
- **单一归属 & 前端零算账**：同一时刻只有一个结算归属，日报各项之和恒等于当日电脑使用总时长；所有时长、跨午夜拆分与混合块切分全部由纯 Rust 核心引擎 `dg-core` 确定性计算，前端仅作展示。
- **诚实呈现**：系统区分「暂定」与「已确定」，判断不了直接标为「待归类」，不把猜测当事实。
- **最小外发 & 完全可审计**：本地规则和缓存优先，默认仅外发脱敏文本、不传截图；黑名单应用与临时「仅计时」模式只记时长不采内容，并提供外发审计日志逐条核验。

---

## 主要特性

### 1. 常驻极简浮窗（`KomaGlanceWidget`）
浮窗随应用常驻，支持**全表面按住拖动**并自动记住位置，且在检测到全屏应用（游戏、全屏视频、PPT 演示等）时自动隐身、退出后恢复；切换到 Koma 自身窗口不会打断原有时间记录。全局快捷键 `Alt + D` 随时呼出或隐藏，双击即可打开主面板。

| 形态 | 行为说明 |
| --- | --- |
| **顶边灵动岛** (`top_island`) | 吸附屏幕顶部居中，平时收成极窄胶囊，悬停展开今日进度与临时「仅计时」切换 |
| **全局桌面小块** (`free`) | 置顶悬浮于桌面任意位置，全表面可拖并持久化坐标 |
| **仅热键呼出** (`hotkey_only`) | 平时完全隐藏于系统托盘，按 `Alt + D` 随叫随到 |

### 2. 主面板（Koma V4 静谧账本）：按需创建、关闭即销毁释放内存
支持 **浅色 (`paper`)** 与 **暗色 (`dark`)** 两套外观，采用双栏响应式无边框桌面结构（`1140×760`，窄屏自动收起为抽屉导航）：

- **今天（`清单` / `时间轴` 双视图，快捷键 `V`）**：
  - **可折叠「当日索引」**：上方嵌入真实时刻比例带（空白处诚实代表无记录时段），下方分上午 / 下午一键跳转定位。
  - **清单视图**：按「待归类 / 目标账目 / 日常 / 仅计时」分组；支持**悬停快捷操作与右键菜单**直接归类或删除单段记录（经弹窗确认后彻底移除并同步扣减当日总时长），点开任一行也可就地展开抽屉操作（`1`–`9` 仅在焦点位于当前已展开片段内时生效，`Del` 删除当前段），改账后在底部居中弹出带 `撤销` 的非遮挡浮条（`Ctrl+Z` / `Z` 撤回）。
  - **时间轴视图**：按分钟比例绘制真实垂直时段块与「无记录」空档，支持点击核对或右键快速改账与删除。
- **目标账目管理（侧边栏 + 计划与规则）**：直接在侧边栏「目标账目」旁点击 `+` 弹窗新建目标，或悬停 `⋯` / 右键菜单对目标进行编辑线索与删除（删除目标时保留已记录时长），并在「计划与规则」页管理自动学到的本地规则缓存。
- **外发与隐私**：三档外发级别（`纯本地` / `仅发脱敏文字` / `允许裁剪截图`）、黑名单应用进程管理（行内重复校验）、当日外发审计日志，以及浮窗形态切换与内置版本更新检查。

### 3. 分层自动归属引擎与隐私防护
- **轻量采集层 (`dg-win` + `dg-runtime`)**：基于 Windows `SetWinEventHook` + 低成本兜底心跳与两级空闲/锁屏检测，结合自身 PID 跳过与进程/标题黑名单过滤。
- **实时快归属 (`dg-core`)**：确定性规则表 → 防洗白/防污染规则缓存 → 本地词面匹配（BM25），几秒内给出「暂定」归属。
- **深度批处理归属 (`dg-llm`)**：仅将时长较长且不确定的片段脱敏后批量提交 OpenAI 兼容模型，严格执行每日 Token/费用预算与外发审计落库。
- **可选浏览器扩展 (`browser-ext/`)**：Chrome / Edge MV3 扩展，仅在本地 `127.0.0.1` 补充当前标签页域名与标题线索，无外网权限。

---

## 项目结构

```text
timanage/
├── crates/
│   ├── dg-core/          # 纯业务逻辑：状态机、活动块合并、归属结算、日汇总（#![forbid(unsafe_code)]，零 OS/IO 依赖）
│   ├── dg-win/           # Windows 采集与桌面感知：前台窗口、空闲/锁屏/全屏检测（唯一允许 unsafe FFI）
│   ├── dg-storage/       # SQLite (WAL) 存储层：schema 迁移、原始事件、计划/待办、修正、规则缓存与外发审计
│   ├── dg-llm/           # 深度归属客户端：脱敏构建、预算守卫、OpenAI 兼容接口调用
│   ├── dg-runtime/       # 采集运行时调度、live watch 广播、本地浏览器扩展 HTTP 桥接
│   └── dg-cli/           # 无头 CLI：后台采集、日报查看、确定性回放、离线评测与批处理分析
├── src-tauri/            # Tauri 2 Windows 桌面壳（Koma v0.1.1）：系统托盘、自动更新、无边框主面板与 24 个 IPC 命令
├── web/                  # React 19 + TypeScript + Vite 前端：Koma V4 主面板（web/src/v4/）与纯观测浮窗（KomaGlanceWidget）
├── browser-ext/          # 可选 Chrome / Edge MV3 扩展（补充浏览器标签页域名上下文）
├── configs/              # 默认归属规则 (rules.toml) 与批处理分类提示词模板
├── migrations/           # 统一递增式 SQLite 迁移脚本 (0001..0004)
└── docs/                 # 产品设计、架构与工程规范、前端与 IPC 契约、ADR 决策记录
```

---

## 快速开始

### 方式一：直接安装 / 下载（开箱即用，推荐）
前往 [GitHub Releases](https://github.com/icmmme/DriftGuard/releases/latest) 下载 `Koma` 安装包（支持桌面内置自动更新）或绿色便携包。

> - 系统要求：Windows 10 / 11（系统默认自带 Edge WebView2）。
> - 数据本地默认存储于 `%LOCALAPPDATA%\DriftGuard\driftguard.db`（兼容早期版本数据路径），无需 API Key 即可纯本地运行。

### 方式二：从源码编译运行

#### 1. 前端独立预览（浏览器 Mock 模式）
```powershell
cd web
pnpm.cmd install
pnpm.cmd run dev
# 浏览器打开 http://localhost:1420/
```

#### 2. 编译并运行独立 Windows 桌面应用
```powershell
pnpm.cmd --dir web run build
cargo build -p driftguard-desktop --features custom-protocol
.\target\debug\driftguard-desktop.exe
```

#### 3. 使用无头 CLI（采集、回放与外发审计）
```powershell
cargo run -p dg-cli -- run
cargo run -p dg-cli -- plan add --name "个人产品" --keywords "koma,tauri" --repos "timanage"
cargo run -p dg-cli -- summary
cargo run -p dg-cli -- replay
cargo run -p dg-cli -- outbound
```

#### 4. 开发校验与测试门禁
```powershell
pnpm.cmd --dir web run build
pnpm.cmd --dir web run test
cargo fmt --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

---

## 文档索引

- [产品设计（v2）](docs/DriftGuard-产品设计.md) — 产品定位、记账规则、分层归属与隐私边界
- [架构与工程规范](docs/DriftGuard-架构与工程规范.md) — Crate 边界、数据流、确定性账本不变量与防退化规范
- [前端设计与 IPC 契约](docs/DriftGuard-前端设计与IPC契约.md) — V4 界面结构、窗口生命周期与 21 个实际 Tauri Commands 契约
- [ADR 0001：阶段 0 工作区基础设施](docs/adr/0001-stage0-workspace-foundation.md)
- [ADR 0002：DPAPI 与 SQLCipher 延后决策](docs/adr/0002-dpapi-and-sqlcipher-deferral.md)
- [ADR 0003：更名 Koma、浮窗收敛与 V4 账本界面](docs/adr/0003-koma-v4-ui-and-rebrand.md)
- [浏览器扩展说明](browser-ext/README.md)
