import { useEffect, useState } from "react";
import { Clock, Layers, ListTodo, PanelTop, ShieldAlert, Sliders } from "lucide-react";
import { bridge } from "./api/bridge";
import { desktopApi } from "./api/tauri";
import { BrandMark } from "./components/BrandMark";
import { DesktopWidgetWindow } from "./components/widgets/DesktopWidgetWindow";
import { WidgetLab, renderConceptWidget } from "./components/widgets/WidgetLab";
import {
  WIDGET_CONCEPTS,
  loadSavedConcept,
  loadSavedDockMode,
  saveConcept,
  saveDockMode,
  type DesktopDockMode,
  type WidgetConceptId,
} from "./components/widgets/types";
import { OutboundLogPage } from "./pages/OutboundLogPage";
import { PlansPage } from "./pages/PlansPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TodayPage } from "./pages/TodayPage";
import { THEMES, loadSavedTheme, saveTheme, type ThemeId } from "./themes/themes";
import type { AppSnapshot, PrivacySettingsDto } from "./types/ledger";

type ViewMode = "widget" | "panel";
type TabId = "today" | "plans" | "outbound" | "settings";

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
  const [viewMode, setViewMode] = useState<ViewMode>(
    windowKind === "main" ? "panel" : "widget"
  );
  const [activeTab, setActiveTab] = useState<TabId>("today");
  const [showDockedWidget, setShowDockedWidget] = useState(false);
  const [theme, setTheme] = useState<ThemeId>(() => loadSavedTheme());
  const [activeConcept, setActiveConcept] = useState<WidgetConceptId>(() => loadSavedConcept());
  const [dockMode, setDockMode] = useState<DesktopDockMode>(() => loadSavedDockMode());
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);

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

  // Listen for cross-window localStorage sync (when Main Panel changes skin/dock mode)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === "dg_widget_skin") setActiveConcept(loadSavedConcept());
      if (e.key === "dg_dock_mode") setDockMode(loadSavedDockMode());
      if (e.key === "dg_theme") setTheme(loadSavedTheme());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  if (!snapshot) {
    return windowKind === "widget" ? null : (
      <div className="loading-shell">正在加载时间账本...</div>
    );
  }

  const conceptMeta =
    WIDGET_CONCEPTS.find((c) => c.id === activeConcept) ?? WIDGET_CONCEPTS[0];

  const handleSelectTheme = (next: ThemeId) => setTheme(next);

  const handleSelectConcept = (id: WidgetConceptId) => {
    setActiveConcept(id);
    saveConcept(id);
    const meta = WIDGET_CONCEPTS.find((c) => c.id === id);
    if (meta) {
      void desktopApi.syncSkin(id, meta.windowSize[0], meta.windowSize[1] + 26);
    }
  };

  const handleSelectDockMode = (mode: DesktopDockMode) => {
    setDockMode(mode);
    saveDockMode(mode);
    void desktopApi.setDockMode(mode, conceptMeta.windowSize[0], conceptMeta.windowSize[1] + 26);
  };

  const handleToggleAlwaysOnTop = () => {
    const next = !alwaysOnTop;
    setAlwaysOnTop(next);
    void desktopApi.setAlwaysOnTop(next);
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

  const openPanelOnToday = () => {
    if (windowKind === "widget" && desktopApi.isDesktop()) {
      void desktopApi.openMainPanel();
      return;
    }
    setActiveTab("today");
    setViewMode("panel");
  };

  const conceptProps = {
    summary: snapshot.summary,
    blocks: snapshot.blocks,
    plans: snapshot.plans,
    todos: snapshot.todos,
    widget: snapshot.widget,
    onCorrectBlock: handleCorrectBlock,
    onAddTodo: handleAddTodo,
    onToggleTodo: handleToggleTodo,
    onOpenMainPanel: openPanelOnToday,
  };

  // Dedicated transparent frameless widget window in Tauri
  if (windowKind === "widget") {
    return (
      <DesktopWidgetWindow
        activeConcept={activeConcept}
        dockMode={dockMode}
        onStartDragging={() => void desktopApi.startDragging()}
        onNotifyDockExpanded={(_expanded, w, h) =>
          void desktopApi.resizeWidget(w, h, dockMode === "edge_dock")
        }
        {...conceptProps}
      />
    );
  }

  return (
    <div className="app-shell">
      <header className="studio-topbar">
        <div className="studio-brand">
          <BrandMark size={22} framed />
          <div className="studio-brand-copy">
            <strong>DriftGuard</strong>
            <span className="studio-tagline">做过的事，连成一天。</span>
          </div>

          {viewMode === "panel" && (
            <nav className="nav-tabs" aria-label="主面板导航">
              <button
                type="button"
                className={`nav-tab${activeTab === "today" ? " nav-tab-active" : ""}`}
                onClick={() => setActiveTab("today")}
              >
                <Clock size={14} /> 今天
              </button>
              <button
                type="button"
                className={`nav-tab${activeTab === "plans" ? " nav-tab-active" : ""}`}
                onClick={() => setActiveTab("plans")}
              >
                <ListTodo size={14} /> 计划与待办
              </button>
              <button
                type="button"
                className={`nav-tab${activeTab === "outbound" ? " nav-tab-active" : ""}`}
                onClick={() => setActiveTab("outbound")}
              >
                <ShieldAlert size={14} /> 外发审计
              </button>
              <button
                type="button"
                className={`nav-tab${activeTab === "settings" ? " nav-tab-active" : ""}`}
                onClick={() => setActiveTab("settings")}
              >
                <Sliders size={14} /> 设置与隐私
              </button>
            </nav>
          )}
        </div>

        <div className="studio-controls">
          {viewMode === "panel" && windowKind === "studio" && (
            <button
              type="button"
              className="btn-ghost btn-xs"
              aria-pressed={showDockedWidget}
              onClick={() => setShowDockedWidget((v) => !v)}
            >
              {showDockedWidget ? "隐藏浮窗" : "显示浮窗"}
            </button>
          )}

          <div className="theme-segmented" role="radiogroup" aria-label="主面板风格">
            {THEMES.map((t) => {
              const active = t.id === theme;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`theme-seg-btn${active ? " is-active" : ""}`}
                  title={`${t.name}：${t.tagline}`}
                  onClick={() => handleSelectTheme(t.id)}
                >
                  <span
                    className="theme-swatch"
                    style={{ background: t.swatches.card, borderColor: t.swatches.ink }}
                  >
                    <i style={{ background: t.swatches.accent }} />
                  </span>
                  <span>{t.shortName}</span>
                </button>
              );
            })}
          </div>

          <div className="view-mode-switch" role="tablist" aria-label="视图模式">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "widget"}
              className={`mode-tab${viewMode === "widget" ? " mode-tab-active" : ""}`}
              onClick={() => setViewMode("widget")}
            >
              <Layers size={14} /> 浮窗皮肤库
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "panel"}
              className={`mode-tab${viewMode === "panel" ? " mode-tab-active" : ""}`}
              onClick={() => setViewMode("panel")}
            >
              <PanelTop size={14} /> 主面板
            </button>
          </div>
        </div>
      </header>

      {viewMode === "widget" ? (
        <WidgetLab
          activeConcept={activeConcept}
          onSelectConcept={handleSelectConcept}
          dockMode={dockMode}
          onSelectDockMode={handleSelectDockMode}
          alwaysOnTop={alwaysOnTop}
          onToggleAlwaysOnTop={handleToggleAlwaysOnTop}
          {...conceptProps}
        />
      ) : (
        <>
          <main className="main-content">
            {activeTab === "today" && (
              <TodayPage
                summary={snapshot.summary}
                blocks={snapshot.blocks}
                plans={snapshot.plans}
                activities={snapshot.activities}
                heatmap={snapshot.heatmap}
                outboundLogs={snapshot.outbound_logs}
                onCorrectBlock={handleCorrectBlock}
                onOpenOutbound={() => setActiveTab("outbound")}
              />
            )}
            {activeTab === "plans" && (
              <PlansPage
                plans={snapshot.plans}
                todos={snapshot.todos}
                activities={snapshot.activities}
                ruleCache={snapshot.rule_cache}
                onAddTodo={handleAddTodo}
                onToggleTodo={handleToggleTodo}
                onAddPlan={handleAddPlan}
                onBlacklistRule={handleBlacklistRule}
              />
            )}
            {activeTab === "outbound" && <OutboundLogPage logs={snapshot.outbound_logs} />}
            {activeTab === "settings" && (
              <SettingsPage settings={snapshot.settings} onSaveSettings={handleSaveSettings} />
            )}
          </main>

          {showDockedWidget && windowKind === "studio" && (
            <div className="docked-concept-wrap">
              {renderConceptWidget(activeConcept, conceptProps)}
            </div>
          )}
        </>
      )}
    </div>
  );
}
