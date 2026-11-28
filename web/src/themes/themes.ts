export type ThemeId = "paper" | "dark" | "eink";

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

/**
 * Three visually distinct skins sharing one fixed layout skeleton.
 * The former night / glass / minimal skins are merged into `dark`.
 */
export const THEMES: ThemeMeta[] = [
  {
    id: "paper",
    name: "纸面",
    shortName: "纸面",
    tagline: "暖米纸张 · 白天默认",
    swatches: { canvas: "#ebe3d1", card: "#faf7f0", accent: "#c4572f", ink: "#2b2822" },
  },
  {
    id: "dark",
    name: "暖炭暗色",
    shortName: "暗色",
    tagline: "暖炭手账 · 1px 细线无雾斑",
    swatches: { canvas: "#151411", card: "#1f1d19", accent: "#d46d4a", ink: "#ede9e0" },
  },
  {
    id: "eink",
    name: "墨水屏",
    shortName: "墨水屏",
    tagline: "纯黑白高对比 · 纹样区分",
    swatches: { canvas: "#f1f1ee", card: "#ffffff", accent: "#111111", ink: "#111111" },
  },
];

const STORAGE_KEY = "dg_theme";
const LEGACY_DARK_IDS = new Set(["night", "glass", "minimal"]);

export function loadSavedTheme(): ThemeId {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw && LEGACY_DARK_IDS.has(raw)) return "dark";
    if (THEMES.some((t) => t.id === raw)) return raw as ThemeId;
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
