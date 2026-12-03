import type {
  BuiltBlockDto,
  DailySummaryDto,
  PlanDto,
  TodoDto,
  WidgetStateDto,
} from "../../types/ledger";

export type WidgetConceptId = string;

export type DesktopDockMode = "free" | "edge_dock" | "top_island" | "hotkey_only";

export interface DockModeMeta {
  id: DesktopDockMode;
  label: string;
  shortDesc: string;
}

export const DOCK_MODES: DockModeMeta[] = [
  { id: "top_island", label: "顶边灵动岛", shortDesc: "吸附屏幕中上，平时收成极窄药丸，悬停流体展开观测" },
  { id: "free", label: "全局桌面小块", shortDesc: "透明摆件，任意处按住拖放并记忆位置，双击开主面板" },
  { id: "hotkey_only", label: "仅热键呼出", shortDesc: "桌面零常驻，按 Alt+D 或点托盘图标秒呼出" },
];

const DOCK_STORAGE_KEY = "dg_dock_mode";

export function loadSavedDockMode(): DesktopDockMode {
  try {
    const raw = window.localStorage.getItem(DOCK_STORAGE_KEY);
    if (raw === "top_island" || raw === "free" || raw === "hotkey_only") {
      return raw;
    }
    if (raw === "edge_dock") return "top_island";
  } catch {
    // Ignore storage access errors.
  }
  return "top_island";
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
