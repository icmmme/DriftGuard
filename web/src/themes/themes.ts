export type ThemeId = "paper" | "dark";

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  shortName: string;
  tagline: string;
  swatches: {
    canvas: string;
    card: string;
    accent: string;
    ink: string;
  };
}

export const THEMES: ThemeMeta[] = [
  {
    id: "paper",
    name: "Daylight 晨雾",
    shortName: "浅色",
    tagline: "柔和彩色空间光 · 浅霜磨砂侧栏 · 纯白编辑画布",
    swatches: { canvas: "#e0e7ff", card: "#ffffff", accent: "#4f46e5", ink: "#111111" },
  },
  {
    id: "dark",
    name: "Midnight 午夜",
    shortName: "深色",
    tagline: "深靛极光暗底 · 暗灰磨砂侧栏 · 深空曜石画布",
    swatches: { canvas: "#0d101c", card: "#11131a", accent: "#7dd3fc", ink: "#f4f4f5" },
  },
];

const STORAGE_KEY = "dg_theme";
const LEGACY_DARK_IDS = new Set(["night", "glass", "minimal", "dark"]);

export function loadSavedTheme(): ThemeId {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw && LEGACY_DARK_IDS.has(raw)) return "dark";
    if (raw === "paper" || raw === "eink") return "paper";
  } catch {
    // Ignore storage access errors in restricted webviews.
  }
  return "paper";
}

export function saveTheme(theme: ThemeId): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Ignore storage access errors in restricted webviews.
  }
}
