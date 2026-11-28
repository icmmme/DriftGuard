import type {
  BuiltBlockDto,
  DailySummaryDto,
  PlanDto,
  TodoDto,
  WidgetStateDto,
} from "../../types/ledger";

export type WidgetConceptId =
  | "paper-card"
  | "dark-card"
  | "eink-card"
  | "braun"
  | "receipt"
  | "prism"
  | "chrono"
  | "telemetry"
  | "bento"
  | "eva"
  | "flip"
  | "pixel"
  | "zen";

export type DesktopDockMode = "free" | "edge_dock" | "top_island" | "hotkey_only";

export interface DockModeMeta {
  id: DesktopDockMode;
  label: string;
  shortDesc: string;
}

export const DOCK_MODES: DockModeMeta[] = [
  { id: "free", label: "桌面自由摆件", shortDesc: "透明异形窗口，自由拖放任意角落，可选图钉置顶" },
  { id: "edge_dock", label: "右侧磁吸贴边", shortDesc: "平时缩成 8px 极细色边，鼠标贴边滑出完整皮肤" },
  { id: "top_island", label: "顶部灵动岛", shortDesc: "吸附屏幕顶边居中胶囊，悬停/点击向下展开皮肤" },
  { id: "hotkey_only", label: "仅热键呼出", shortDesc: "桌面零常驻，按 Alt+D 或点托盘图标秒呼出" },
];

export interface WidgetConceptMeta {
  id: WidgetConceptId;
  code: string;
  name: string;
  reference: string;
  vibe: string;
  stageBg: string;
  stageDark?: boolean;
  /** Default desktop window width x height (px) for Tauri frameless sizing */
  windowSize: [number, number];
}

export const WIDGET_CONCEPTS: WidgetConceptMeta[] = [
  {
    id: "paper-card",
    code: "01",
    name: "纸面经典仪表卡",
    reference: "经典保留 · 暖米纸面",
    vibe: "迷你 24h 圆盘 + 3 条进度条 + 底部归类与待办抽屉",
    stageBg: "#ebe3d1",
    windowSize: [368, 252],
  },
  {
    id: "dark-card",
    code: "02",
    name: "暖炭暗色仪表卡",
    reference: "经典保留 · component.gallery 暖暗",
    vibe: "暖炭黑底 + 1px 细线 + 迷你 24h 圆盘，夜用不刺眼",
    stageBg: "#151411",
    stageDark: true,
    windowSize: [368, 252],
  },
  {
    id: "eink-card",
    code: "03",
    name: "墨水屏经典卡",
    reference: "经典保留 · Kindle 高对比",
    vibe: "纯黑白高对比 + 纹样区分 + 硬印刷偏移投影",
    stageBg: "#f1f1ee",
    windowSize: [368, 252],
  },
  {
    id: "braun",
    code: "04",
    name: "Braun / TE 工业实体仪",
    reference: "Teenage Engineering · Dieter Rams",
    vibe: "阳极氧化铝机身 · 凹陷液晶屏 · 国际安全橙实体键帽",
    stageBg: "#d6d4ce",
    windowSize: [344, 248],
  },
  {
    id: "receipt",
    code: "05",
    name: "瑞士热敏票据",
    reference: "Swiss Grid · 印刷小票",
    vibe: "0 圆角网格 · 锯齿撕纸底边 · 时间条形码 · 克莱因蓝印章",
    stageBg: "#eceae4",
    windowSize: [332, 312],
  },
  {
    id: "prism",
    code: "06",
    name: "极光液态胶囊",
    reference: "Grainient · VisionOS",
    vibe: "有机流光网格渐变 · 胶片颗粒噪点 · 宝石边缘内折射",
    stageBg: "#0b0d14",
    stageDark: true,
    windowSize: [348, 256],
  },
  {
    id: "chrono",
    code: "07",
    name: "纯圆机械计时表盘",
    reference: "Runmo · Nomos · Watch Ultra",
    vibe: "抛弃矩形！232px 圆形钛金属表圈 · 60 刻度环 · 卫星药丸",
    stageBg: "#111214",
    stageDark: true,
    windowSize: [272, 304],
  },
  {
    id: "telemetry",
    code: "08",
    name: "荧光终端矩阵 HUD",
    reference: "Nothing · Palantir · 示波器",
    vibe: "纯黑十字准星框 · 5 分钟 LED 点阵墙 · 酸橙绿 CLI 命令行",
    stageBg: "#050607",
    stageDark: true,
    windowSize: [354, 268],
  },
  {
    id: "bento",
    code: "09",
    name: "包豪斯杂志色块拼图",
    reference: "Bauhaus · A1 / Recent Design",
    vibe: "4 块高饱和撞色便当格拼合 · 2px 粗墨线与硬印刷投影",
    stageBg: "#f2efe8",
    windowSize: [348, 224],
  },
  {
    id: "eva",
    code: "10",
    name: "EVA / NERV 战术监视器",
    reference: "Evangelion · NERV MAGI",
    vibe: "黑橙警示斜纹 · 切角战术框 · MAGI 三六边形节点 · 橙红警告条",
    stageBg: "#080605",
    stageDark: true,
    windowSize: [354, 240],
  },
  {
    id: "flip",
    code: "11",
    name: "机械翻页台钟",
    reference: "Twemco · Solari · 实体翻页钟",
    vibe: "胡桃木底座 · 分割铰链机械翻页片 · 复古黄铜态标签",
    stageBg: "#25201b",
    stageDark: true,
    windowSize: [346, 214],
  },
  {
    id: "pixel",
    code: "12",
    name: "Game Boy 复古像素机",
    reference: "Nintendo DMG · 4 阶橄榄绿屏",
    vibe: "经典灰壳 + 4 阶橄榄点阵屏 + 紫红 A/B 实体像素按键",
    stageBg: "#d3d1c9",
    windowSize: [336, 250],
  },
  {
    id: "zen",
    code: "13",
    name: "宣纸竖排朱印帖",
    reference: "东方和纸 · 书法竖排 · 朱砂印章",
    vibe: "手工宣纸肌理 · 右侧竖排历法与朱砂方印 · 墨痕进度线",
    stageBg: "#e8e1d1",
    windowSize: [336, 242],
  },
];

const SKIN_STORAGE_KEY = "dg_widget_skin";
const DOCK_STORAGE_KEY = "dg_dock_mode";

export function loadSavedConcept(): WidgetConceptId {
  try {
    const raw = window.localStorage.getItem(SKIN_STORAGE_KEY);
    if (WIDGET_CONCEPTS.some((c) => c.id === raw)) {
      return raw as WidgetConceptId;
    }
  } catch {
    // Ignore storage access errors in restricted webviews.
  }
  return "eva";
}

export function saveConcept(id: WidgetConceptId): void {
  try {
    window.localStorage.setItem(SKIN_STORAGE_KEY, id);
  } catch {
    // Ignore storage access errors in restricted webviews.
  }
}

export function loadSavedDockMode(): DesktopDockMode {
  try {
    const raw = window.localStorage.getItem(DOCK_STORAGE_KEY);
    if (DOCK_MODES.some((d) => d.id === raw)) {
      return raw as DesktopDockMode;
    }
  } catch {
    // Ignore storage access errors.
  }
  return "free";
}

export function saveDockMode(mode: DesktopDockMode): void {
  try {
    window.localStorage.setItem(DOCK_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors.
  }
}

export interface WidgetConceptProps {
  summary: DailySummaryDto;
  blocks: BuiltBlockDto[];
  plans: PlanDto[];
  todos: TodoDto[];
  widget: WidgetStateDto;
  onCorrectBlock: (blockKey: string, planId: string) => void;
  onAddTodo: (title: string, planId: string | null) => void;
  onToggleTodo: (todoId: string) => void;
  onOpenMainPanel?: () => void;
  onDrawerOpenChange?: (open: boolean) => void;
}
