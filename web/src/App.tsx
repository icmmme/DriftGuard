import { useEffect, useState, type MouseEvent } from "react";
import { Copy, Minus, Moon, Settings, Square, Sun, X } from "lucide-react";
import { bridge } from "./api/bridge";
import { desktopApi } from "./api/tauri";
import { BrandMark } from "./components/BrandMark";
import {
  FILTER_BLACKLISTED,
  FILTER_ROUTINE,
  FILTER_UNIDENTIFIED,
  minutes,
} from "./components/ledger/tone";
import { DesktopWidgetWindow } from "./components/widgets/DesktopWidgetWindow";
import { KomaGlanceWidget } from "./components/widgets/KomaGlanceWidget";
import {
  loadSavedDockMode,
  saveDockMode,
  type DesktopDockMode,
} from "./components/widgets/types";
import { PlansPage } from "./pages/PlansPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TodayPage } from "./pages/TodayPage";
import { TodosPage } from "./pages/TodosPage";
import { loadSavedTheme, saveTheme, type ThemeId } from "./themes/themes";
import type { AppSnapshot, PrivacySettingsDto } from "./types/ledger";

type TabId = "today" | "todos" | "goals" | "settings";

function getWindowKind(): "widget" | "main" | "studio" {
  const params = new URLSearchParams(window.location.search);
  const w = params.get("window");
  if (w === "widget") return "widget";
  if (w === "main") return "main";
  return "studio";
}

export function App() {
  const windowKind = getWindowKind();
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("today");
  const [filterPlanId, setFilterPlanId] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeId>(() => loadSavedTheme());
  const [dockMode, setDockMode] = useState<DesktopDockMode>(() => loadSavedDockMode());

  useEffect(() => {
    void bridge.getSnapshot().then(setSnapshot);
    if (!desktopApi.isDesktop()) return;
    const timer = window.setInterval(() => {
      void bridge.getSnapshot().then(setSnapshot);
    }, 5_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (windowKind === "widget") {
      document.documentElement.classList.add("dg-transparent-window");
      document.body.classList.add("dg-transparent-window");
    }
    return () => {
      document.documentElement.classList.remove("dg-transparent-window");
      document.body.classList.remove("dg-transparent-window");
    };
  }, [windowKind]);

  // Cross-window sync (Main Panel <-> Widget)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === "dg_dock_mode") setDockMode(loadSavedDockMode());
      if (e.key === "dg_theme") setTheme(loadSavedTheme());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const [isMaximized, setIsMaximized] = useState(false);

  const handleTitleMouseDown = (e: MouseEvent<HTMLElement>) => {
    if (windowKind !== "main" || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
    void desktopApi.startMainDrag();
  };

  const handleTitleDoubleClick = (e: MouseEvent<HTMLElement>) => {
    if (windowKind !== "main") return;
    if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
    void desktopApi.toggleMaximizeMain().then(setIsMaximized);
  };

  if (!snapshot) {
    return windowKind === "widget" ? null : (
      <div className="loading-shell">正在加载 Koma 时间账本...</div>
    );
  }

  const handleSelectDockMode = (mode: DesktopDockMode) => {
    setDockMode(mode);
    saveDockMode(mode);
    const [w, h] = mode === "free" ? [220, 124] : [360, 124];
    void desktopApi.setDockMode(mode, w, h);
  };

  const handleAddTodo = (title: string, planId: string | null) => {
    void bridge.addTodo(title, planId).then(setSnapshot);
  };

  const handleToggleTodo = (todoId: string) => {
    void bridge.toggleTodo(todoId).then(setSnapshot);
  };

  const handleAddPlan = (input: {
    name: string;
    description: string;
    repos: string[];
    domains: string[];
    keywords: string[];
  }) => {
    void bridge.addPlan(input).then(setSnapshot);
  };

  const handleCorrectBlock = (blockKey: string | string[], planId: string) => {
    void bridge.submitCorrection(blockKey, planId).then(setSnapshot);
  };

  const handleBlacklistRule = (featureKey: string) => {
    void bridge.blacklistRuleCache(featureKey).then(setSnapshot);
  };

  const handleSaveSettings = (partial: Partial<PrivacySettingsDto>) => {
    void bridge.savePrivacySettings(partial).then(setSnapshot);
  };

  const openMainPanel = () => {
    if (windowKind === "widget" && desktopApi.isDesktop()) {
      void desktopApi.openMainPanel();
    }
  };

  // Dedicated transparent frameless widget window in Tauri
  if (windowKind === "widget") {
    return (
      <DesktopWidgetWindow
        dockMode={dockMode}
        onStartDragging={() => void desktopApi.startDragging()}
        summary={snapshot.summary}
        blocks={snapshot.blocks}
        plans={snapshot.plans}
        todos={snapshot.todos}
        widget={snapshot.widget}
        onCorrectBlock={handleCorrectBlock}
        onAddTodo={handleAddTodo}
        onToggleTodo={handleToggleTodo}
        onOpenMainPanel={openMainPanel}
      />
    );
  }

  // Build breakdown items for Arc frosted sidebar
  const planItems = snapshot.plans
    .filter((p) => p.today_ms > 0)
    .sort((a, b) => b.today_ms - a.today_ms);
  const planTotalMs = snapshot.plans.reduce((acc, p) => acc + p.today_ms, 0);
  const routineMs = Math.max(0, snapshot.summary.identified_ms - planTotalMs);
  const unidentifiedMs = snapshot.summary.unidentified_ms;
  const blacklistedMs = snapshot.summary.blacklisted_ms;

  const fmtShort = (ms: number) => {
    const m = minutes(ms);
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return h > 0 ? `${h}h ${rem}m` : `${rem}m`;
  };

  return (
    <div
      className={`koma-arc-desk${windowKind === "studio" ? " is-studio" : ""}${windowKind === "main" ? " is-desktop-main" : ""}`}
    >
      {/* Browser preview shows floating glance widget in its natural position */}
      {windowKind === "studio" && dockMode !== "hotkey_only" && (
        <div className={dockMode === "free" ? "koma-studio-orb-wrap" : "koma-studio-island-wrap"}>
          <KomaGlanceWidget
            mode={dockMode === "free" ? "free" : "top_island"}
            summary={snapshot.summary}
            plans={snapshot.plans}
            widget={snapshot.widget}
            onOpenMainPanel={() => setActiveTab("today")}
          />
        </div>
      )}

      <div className="koma-arc-win">
        <aside className="koma-arc-side">
          <div
            className="koma-arc-brand-row"
            onMouseDown={handleTitleMouseDown}
            onDoubleClick={handleTitleDoubleClick}
          >
            <div className="koma-arc-brand">
              <BrandMark size={20} framed />
              <span>Koma</span>
            </div>
            <button
              type="button"
              className="corner-icon-btn"
              title={theme === "dark" ? "切换到浅色外观" : "切换到深色外观"}
              aria-label="切换深浅外观"
              onClick={() => setTheme((prev) => (prev === "dark" ? "paper" : "dark"))}
            >
              {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>

          <div className="koma-arc-favs" role="tablist" aria-label="主导航">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "today"}
              className={`koma-arc-fav${activeTab === "today" ? " on" : ""}`}
              onClick={() => setActiveTab("today")}
            >
              今天
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "todos"}
              className={`koma-arc-fav${activeTab === "todos" ? " on" : ""}`}
              onClick={() => setActiveTab("todos")}
            >
              待办
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "goals"}
              className={`koma-arc-fav${activeTab === "goals" ? " on" : ""}`}
              onClick={() => setActiveTab("goals")}
            >
              目标
            </button>
          </div>

          <div className="koma-arc-breakdown">
            <div className="side-kicker">Today · Breakdown</div>
            <button
              type="button"
              className={`koma-side-tab${activeTab === "today" && filterPlanId === null ? " on" : ""}`}
              onClick={() => {
                setFilterPlanId(null);
                setActiveTab("today");
              }}
            >
              <span>All</span>
              <span className="koma-side-val tabular-nums">{fmtShort(snapshot.summary.total_ms)}</span>
            </button>

            {planItems.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`koma-side-tab${activeTab === "today" && filterPlanId === p.id ? " on" : ""}`}
                onClick={() => {
                  setFilterPlanId(p.id);
                  setActiveTab("today");
                }}
              >
                <span>{p.name}</span>
                <span className="koma-side-val tabular-nums">{fmtShort(p.today_ms)}</span>
              </button>
            ))}

            {routineMs > 0 && (
              <button
                type="button"
                className={`koma-side-tab${activeTab === "today" && filterPlanId === FILTER_ROUTINE ? " on" : ""}`}
                onClick={() => {
                  setFilterPlanId(FILTER_ROUTINE);
                  setActiveTab("today");
                }}
              >
                <span>日常活动</span>
                <span className="koma-side-val tabular-nums">{fmtShort(routineMs)}</span>
              </button>
            )}

            {unidentifiedMs > 0 && (
              <button
                type="button"
                className={`koma-side-tab${activeTab === "today" && filterPlanId === FILTER_UNIDENTIFIED ? " on" : ""}`}
                onClick={() => {
                  setFilterPlanId(FILTER_UNIDENTIFIED);
                  setActiveTab("today");
                }}
              >
                <span>待归类</span>
                <span className="koma-side-val tabular-nums">{fmtShort(unidentifiedMs)}</span>
              </button>
            )}

            {blacklistedMs > 0 && (
              <button
                type="button"
                className={`koma-side-tab${activeTab === "today" && filterPlanId === FILTER_BLACKLISTED ? " on" : ""}`}
                onClick={() => {
                  setFilterPlanId(FILTER_BLACKLISTED);
                  setActiveTab("today");
                }}
              >
                <span>仅计时</span>
                <span className="koma-side-val tabular-nums">{fmtShort(blacklistedMs)}</span>
              </button>
            )}
          </div>

          <div className="koma-side-footer">
            <button
              type="button"
              className={`koma-side-settings-btn${activeTab === "settings" ? " on" : ""}`}
              onClick={() => setActiveTab("settings")}
            >
              <Settings size={14} />
              <span>偏好设置</span>
            </button>
          </div>
        </aside>

        <div className="koma-arc-page-shell">
          {windowKind === "main" && (
            <div
              className="koma-win-bar"
              onMouseDown={handleTitleMouseDown}
              onDoubleClick={handleTitleDoubleClick}
            >
              <div className="koma-win-controls">
                <button
                  type="button"
                  className="koma-win-btn"
                  aria-label="最小化"
                  title="最小化"
                  onClick={() => void desktopApi.minimizeMain()}
                >
                  <Minus size={13} strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  className="koma-win-btn"
                  aria-label={isMaximized ? "还原窗口" : "最大化"}
                  title={isMaximized ? "还原" : "最大化"}
                  onClick={() => void desktopApi.toggleMaximizeMain().then(setIsMaximized)}
                >
                  {isMaximized ? <Copy size={11.5} strokeWidth={1.75} /> : <Square size={11.5} strokeWidth={1.75} />}
                </button>
                <button
                  type="button"
                  className="koma-win-btn is-close"
                  aria-label="隐藏到托盘"
                  title="隐藏到托盘"
                  onClick={() => void desktopApi.hideMain()}
                >
                  <X size={13.5} strokeWidth={1.75} />
                </button>
              </div>
            </div>
          )}

          <main className="koma-arc-page">
            {activeTab === "today" && (
              <TodayPage
                summary={snapshot.summary}
                blocks={snapshot.blocks}
                plans={snapshot.plans}
                activities={snapshot.activities}
                heatmap={snapshot.heatmap}
                outboundLogs={snapshot.outbound_logs}
                filterPlanId={filterPlanId}
                onSelectFilter={setFilterPlanId}
                onClearFilter={() => setFilterPlanId(null)}
                onCorrectBlock={handleCorrectBlock}
              />
            )}

            {activeTab === "todos" && (
              <TodosPage
                plans={snapshot.plans}
                todos={snapshot.todos}
                onAddTodo={handleAddTodo}
                onToggleTodo={handleToggleTodo}
              />
            )}

            {activeTab === "goals" && (
              <PlansPage
                plans={snapshot.plans}
                activities={snapshot.activities}
                ruleCache={snapshot.rule_cache}
                onAddPlan={handleAddPlan}
                onBlacklistRule={handleBlacklistRule}
              />
            )}

            {activeTab === "settings" && (
              <SettingsPage
                settings={snapshot.settings}
                outboundLogs={snapshot.outbound_logs}
                dockMode={dockMode}
                onSelectDockMode={handleSelectDockMode}
                onSaveSettings={handleSaveSettings}
              />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
