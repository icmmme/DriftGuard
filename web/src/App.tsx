import { useEffect, useState } from "react";
import { Clock, ListTodo, ShieldAlert, Sliders, PanelTop, Moon, Sun } from "lucide-react";
import { bridge } from "./api/bridge";
import { FloatingWidget } from "./components/FloatingWidget";
import { OutboundLogPage } from "./pages/OutboundLogPage";
import { PlansPage } from "./pages/PlansPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TodayPage } from "./pages/TodayPage";
import type { AppSnapshot, PrivacySettingsDto } from "./types/ledger";

type TabId = "today" | "plans" | "outbound" | "settings";

export function App() {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("today");
  const [showWidgetPreview, setShowWidgetPreview] = useState(true);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    void bridge.getSnapshot().then(setSnapshot);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  if (!snapshot) {
    return <div className="loading-shell">正在加载时间账本...</div>;
  }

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

  const handleCorrectBlock = (blockKey: string, planId: string) => {
    void bridge.submitCorrection(blockKey, planId).then(setSnapshot);
  };

  const handleBlacklistRule = (featureKey: string) => {
    void bridge.blacklistRuleCache(featureKey).then(setSnapshot);
  };

  const handleSaveSettings = (partial: Partial<PrivacySettingsDto>) => {
    void bridge.savePrivacySettings(partial).then(setSnapshot);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">DG</span>
          <div>
            <strong>DriftGuard</strong>
            <span className="brand-sub">个人桌面时间账本 · 原型预览</span>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="主导航">
          <button
            type="button"
            className={`nav-tab ${activeTab === "today" ? "nav-tab-active" : ""}`}
            onClick={() => setActiveTab("today")}
          >
            <Clock size={15} /> 今天
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "plans" ? "nav-tab-active" : ""}`}
            onClick={() => setActiveTab("plans")}
          >
            <ListTodo size={15} /> 计划与待办
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "outbound" ? "nav-tab-active" : ""}`}
            onClick={() => setActiveTab("outbound")}
          >
            <ShieldAlert size={15} /> 今天发出了什么
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "settings" ? "nav-tab-active" : ""}`}
            onClick={() => setActiveTab("settings")}
          >
            <Sliders size={15} /> 设置与隐私
          </button>
        </nav>

        <div className="topbar-tools">
          <button
            type="button"
            className="btn-ghost btn-xs"
            onClick={() => setShowWidgetPreview((v) => !v)}
          >
            <PanelTop size={14} /> {showWidgetPreview ? "隐藏浮窗预览" : "显示浮窗预览"}
          </button>
          <button
            type="button"
            className="icon-btn"
            title="切换浅色/深色"
            onClick={() => setDark((d) => !d)}
          >
            {dark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </header>

      <main className="main-content">
        {activeTab === "today" && (
          <TodayPage
            summary={snapshot.summary}
            blocks={snapshot.blocks}
            plans={snapshot.plans}
            onCorrectBlock={handleCorrectBlock}
          />
        )}
        {activeTab === "plans" && (
          <PlansPage
            plans={snapshot.plans}
            todos={snapshot.todos}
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

      {showWidgetPreview && (
        <FloatingWidget
          widget={snapshot.widget}
          plans={snapshot.plans}
          todos={snapshot.todos}
          onAddTodo={handleAddTodo}
          onToggleTodo={handleToggleTodo}
          onOpenMainPanel={() => setActiveTab("today")}
        />
      )}
    </div>
  );
}
