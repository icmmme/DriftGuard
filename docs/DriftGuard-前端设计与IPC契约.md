# DriftGuard 前端设计与 IPC 契约

本文档是 [DriftGuard-产品设计.md](./DriftGuard-产品设计.md) 与 [DriftGuard-架构与工程规范.md](./DriftGuard-架构与工程规范.md) 的前端设计规范。

> **实现状态同步**：Tauri 2 Windows 桌面壳（`src-tauri/`）与 React 19 前端（`web/`）已落地：
> - 主面板提供 **纸面 (`paper`) / 暖炭暗色 (`dark`) / 墨水屏 (`eink`)** 三套主题，并引入 24h 交互式圆盘、24 周专注热力图、具体事务明细与人话版外发审计。
> - 常驻浮窗已扩展为 **13 套官方预设皮肤**（3 套经典仪表卡 + 10 套主题摆件，含 Braun、瑞士票据、极光胶囊、圆表盘、终端矩阵、包豪斯拼图、EVA 战术监视器、机械翻页钟、Game Boy、宣纸朱印帖）与 **4 种桌面接入形态**（自由摆件 / 右侧磁吸贴边 / 顶部灵动岛 / 仅热键 `Alt+D` 呼出），支持全表面拖拽持久化坐标及全屏应用自动隐身。

---

## 1. 视觉与交互原则

- **克制冷静的时间账本**：只呈现真实记录、归属依据与置信度，不做分心提醒、拖延评分、红色警告或倒计时催促。
- **状态文字明确**：所有「暂定 / 已确定 / 整理中 / 仅计时」状态必须用文字标签清晰表达，不单靠颜色区分。
- **数字对齐**：所有时长、百分比与 Token 计数统一使用等宽数字（`font-variant-numeric: tabular-nums`）。
- **前端零算账**：React 端不做时长汇总、跨午夜拆分、混合块切分或防摸鱼结算，所有数值直接消费 Rust 端传回的 DTO。

---

## 2. 窗口架构与生命周期（Tauri + WebView2）

| 窗口 | 生命周期 | 尺寸与位置 | 职责 |
| --- | --- | --- | --- |
| **常驻浮窗** (`widget`) | 随应用常驻，始终置顶（可选吸附屏幕边缘） | 收起态约 `260×44px`；展开态约 `320×280px` | 显示当前归属与本段时长、随手记待办、查看今日总时长与前三个计划、一键打开主面板 |
| **主面板** (`main`) | 按需创建，**关闭窗口即销毁 WebView 释放内存** | 默认 `1040×720px` | 承载 4 个主页面：今天、计划与待办、外发日志、设置与隐私 |

- 自身进程窗口不计入采集：切到 DriftGuard 浮窗或主面板时，`dg-win` 根据当前 PID 自动跳过，不打断原有活动块。
- 内存目标：后台 Rust 进程 `< 30MB`，含常驻浮窗总计 `< 120MB`。

---

## 3. 界面结构

### 3.1 常驻浮窗（`FloatingWidget`）
- **收起态（紧凑胶囊）**：
  - 显示当前归属名称（或未识别时的当前应用名）、状态徽标（「暂定」/「已确定」/「仅计时」）及本段已持续时间（如 `个人产品 · 32m`）。
  - 右侧提供「展开」与「打开主面板」两个极简图标按钮。
- **展开态**：
  - 顶部：快速输入日常待办（可选关联长期计划，回车即保存，勾选只更新完成状态）。
  - 中部：今日电脑总时长 + 投入前三的长期计划进度条。
  - 底部：一键打开主面板「今天」页面、收起浮窗。

### 3.2 主面板四页布局

1. **「今天」（`TodayPage`）**
   - 顶部摘要卡：今日电脑使用总时长、各分类汇总（长期计划 / 其他活动 / 未识别 / 黑名单仅计时 / 可能空闲）、横向分布条，以及「其中 XX 分钟为推测」提示。
   - 下方活动块时间线：按 `BuiltBlock` 顺序展示，每块包含：
     - 起止本地时间与总时长；
     - 主归属与拆分归属标签、来源层级（规则 / 缓存 / BM25 / 文本模型 / 视觉模型 / 用户修正）、置信度与「整理中 / 已确定」状态；
     - 若存在短时穿插（`interleave_summary`），默认折叠为一行标签（如 `含穿插：沟通协作 6m · 9次切换`），点击可展开穿插明细与归属依据；
     - 提供「修正归属」下拉选择，提交后写入 `user_correction` 并立即按 `用户修正 > 最终自动 > 暂定自动` 刷新视图。
2. **「计划与待办」（`PlansPage`）**
   - 左侧/上方：日常待办列表（快速添加、勾选完成、关联计划标签）。
   - 右侧/下方：长期计划卡片（今日/累计投入、描述、仓库/域名/关键词线索，以及系统自动学到的 `RuleCacheEntry` 列表，支持**一键拉黑误归规则**）。
3. **「今天发出了什么」（`OutboundLogPage`）**
   - 按时间倒序审计当天发送给外部模型的每一条脱敏文本/截图摘要、模型名称、Token 消耗与返回结论，帮助用户随时核验隐私边界。
4. **「设置与隐私」（`SettingsPage`）**
   - **数据外发级别**三选一：`纯本地` / `只发文字（默认）` / `允许发截图`；
   - **黑名单管理**：进程名与标题/域名关键词列表（增删实时生效，命中只计时长）；
   - **模型接入（OpenAI 兼容）**：文本模型与视觉模型独立配置（Base URL、Model、API Key），视觉模型留空则跳过截图分析；
   - **保留策略**：原始明细保留天数（默认 30 天）与按时间段清理入口。

---

## 4. 前后端 IPC 契约（TypeScript DTO 与 Tauri Commands）

```ts
export type AttributionStatus = "tentative" | "final";
export type AttributionSource =
  | "rule"
  | "cache"
  | "lexical_match"
  | "text_llm"
  | "vision_llm"
  | "user_correction";

export type OutboundPrivacyLevel = "local_only" | "text_only" | "allow_screenshots";
export type RuleCacheStatus = "candidate" | "active" | "blacklisted";

export interface DailySummaryDto {
  date: string; // YYYY-MM-DD
  total_ms: number;
  identified_ms: number;
  unidentified_ms: number;
  blacklisted_ms: number;
  possible_idle_ms: number;
  tentative_ms: number;
  by_category: Record<string, number>;
}

export interface AttributionDto {
  plan_id: string;
  plan_name: string;
  duration_ms: number;
  status: AttributionStatus;
  source: AttributionSource;
  confidence: number;
  evidence: string;
}

export interface InterleaveTagDto {
  label: string;
  duration_ms: number;
  switch_count: number;
}

export interface BuiltBlockDto {
  block_key: string;
  start_utc_ms: number;
  end_utc_ms: number;
  duration_ms: number;
  attributions: AttributionDto[];
  interleave_summary: InterleaveTagDto[];
  segment_count: number;
}
```

### 计划的 Tauri Commands

| Command | 入参 | 返回 | 说明 |
| --- | --- | --- | --- |
| `get_widget_state` | — | `WidgetStateDto` | 浮窗轮询/事件推送当前归属与今日前三大计划 |
| `get_today_ledger` | `{ date?: string }` | `{ summary: DailySummaryDto; blocks: BuiltBlockDto[] }` | 获取指定日期日报与活动块时间线 |
| `submit_user_correction` | `{ block_key: string; plan_id: string \| null; note?: string }` | `void` | 写入 `user_correction` 并触发前端刷新 |
| `list_plans_and_todos` | — | `{ plans: PlanDto[]; todos: TodoDto[]; rule_cache: RuleCacheEntryDto[] }` | 加载计划、待办与学到的规则缓存 |
| `upsert_plan` / `upsert_todo` / `toggle_todo` | 对应 DTO | 对应 DTO | 维护计划与待办 |
| `blacklist_rule_cache` | `{ feature_key: string }` | `void` | 一键拉黑误归缓存键 |
| `get_outbound_logs` | `{ date?: string }` | `OutboundLogDto[]` | 获取「今天发出了什么」审计记录 |
| `get_privacy_settings` / `save_privacy_settings` | `PrivacySettingsDto` | `PrivacySettingsDto` | 读写外发级别、黑名单与模型配置 |
