import { useState, type FormEvent } from "react";
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Eye,
  EyeOff,
  Maximize2,
  Palette,
  Plus,
  Square,
  X,
} from "lucide-react";
import { THEMES, type ThemeId } from "../themes/themes";
import type {
  BuiltBlockDto,
  DailySummaryDto,
  PlanDto,
  TodoDto,
  WidgetStateDto,
} from "../types/ledger";
import { formatDurationZh, formatLocalTime } from "../types/ledger";
import { CorrectionChips } from "./ledger/CorrectionChips";
import { DayDial } from "./ledger/DayDial";
import {
  blockTone,
  isRoutineCategory,
  maskPlan,
  minutes,
  planToneByIndex,
  routineLabel,
  statusLabel,
  type Tone,
} from "./ledger/tone";

interface LedgerWidgetProps {
  variant?: "stage" | "docked";
  theme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  summary: DailySummaryDto;
  blocks: BuiltBlockDto[];
  plans: PlanDto[];
  todos: TodoDto[];
  widget: WidgetStateDto;
  onCorrectBlock: (blockKey: string, planId: string) => void;
  onAddTodo: (title: string, planId: string | null) => void;
  onToggleTodo: (todoId: string) => void;
  onOpenMainPanel?: () => void;
}

type DrawerMode = "none" | "unknown" | "todo" | "block";

function currentTone(widget: WidgetStateDto, plans: PlanDto[]): Tone {
  if (widget.current_status === "blacklisted") return "private";
  const idx = plans.findIndex((p) => p.name === widget.current_label);
  if (idx >= 0) return planToneByIndex(idx);
  if (widget.current_label === "待归类时间") return "unknown";
  return "routine";
}

function currentLabel(widget: WidgetStateDto, plans: PlanDto[], mask: boolean): string {
  if (widget.current_status === "blacklisted") return "仅计时";
  const idx = plans.findIndex((p) => p.name === widget.current_label);
  if (idx >= 0) return maskPlan(widget.current_label, idx, mask);
  if (widget.current_label === "待归类时间") return "待归类";
  return mask ? "日常" : routineLabel(widget.current_label);
}

export function LedgerWidget({
  variant = "stage",
  theme,
  onSelectTheme,
  summary,
  blocks,
  plans,
  todos,
  widget,
  onCorrectBlock,
  onAddTodo,
  onToggleTodo,
  onOpenMainPanel,
}: LedgerWidgetProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mask, setMask] = useState(false);
  const [themeMenu, setThemeMenu] = useState(false);
  const [drawer, setDrawer] = useState<DrawerMode>("none");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [todoText, setTodoText] = useState("");
  const [todoPlanId, setTodoPlanId] = useState<string | null>(null);

  const total = formatDurationZh(summary.total_ms);
  const nowMins = minutes(widget.segment_duration_ms);
  const status = widget.current_status;
  const tone = currentTone(widget, plans);
  const label = currentLabel(widget, plans, mask);
  const openTodos = todos.filter((t) => !t.completed);
  const unknownBlocks = blocks.filter((b) => blockTone(b, plans) === "unknown");
  const selectedBlock = blocks.find((b) => b.block_key === selectedKey) ?? null;
  const dockClass = variant === "docked" ? " dg-docked" : "";

  // Top 3 breakdown bars directly from Rust DTOs (zero client summing)
  const planBars = plans
    .map((p, idx) => ({
      id: p.id,
      label: maskPlan(p.name, idx, mask),
      ms: p.today_ms,
      tone: planToneByIndex(idx),
    }))
    .filter((x) => x.ms > 0)
    .sort((a, b) => b.ms - a.ms);

  const routineEntry = Object.entries(summary.by_category)
    .filter(([name, ms]) => ms > 0 && isRoutineCategory(name, plans))
    .sort((a, b) => b[1] - a[1])[0];

  const compactBars = [
    ...planBars.slice(0, 2),
    ...(routineEntry
      ? [
          {
            id: `routine-${routineEntry[0]}`,
            label: mask ? "日常" : routineLabel(routineEntry[0]),
            ms: routineEntry[1],
            tone: "routine" as Tone,
          },
        ]
      : []),
  ];

  const maxBarMs = Math.max(1, summary.total_ms);

  const toggleDrawer = (target: DrawerMode) => {
    setSelectedKey(null);
    setDrawer((prev) => (prev === target ? "none" : target));
  };

  const handleDialSelect = (key: string | null) => {
    setSelectedKey(key);
    setDrawer(key ? "block" : "none");
  };

  const submitTodo = (e: FormEvent) => {
    e.preventDefault();
    if (!todoText.trim()) return;
    onAddTodo(todoText, todoPlanId);
    setTodoText("");
    setTodoPlanId(null);
  };

  /* Dynamic Pill (Collapsed State) */
  if (collapsed) {
    return (
      <aside className={`dg-pill${dockClass}`} aria-label="DriftGuard 收起态药丸">
        <span
          className={`dg-live-dot tone-${tone} is-${status}`}
          title={statusLabel(status)}
          aria-label={statusLabel(status)}
        />
        <span className="dg-pill-label">{label}</span>
        <span className={`dg-pill-dur is-${status}`}>{nowMins} 分</span>
        <span className="dg-pill-sep" />
        <span className="dg-pill-total">
          {total.hours > 0 ? `${total.hours}时${total.mins}分` : `${total.mins}分`}
        </span>
        {onOpenMainPanel && (
          <button
            type="button"
            className="dg-icon-btn dg-icon-btn-sm"
            title="打开主面板"
            aria-label="打开主面板"
            onClick={onOpenMainPanel}
          >
            <Maximize2 size={12} />
          </button>
        )}
        <button
          type="button"
          className="dg-icon-btn dg-icon-btn-sm"
          title="展开仪表卡"
          aria-label="展开仪表卡"
          onClick={() => setCollapsed(false)}
        >
          <ChevronDown size={14} />
        </button>
      </aside>
    );
  }

  /* Compact Square Dashboard Card (方案 1) */
  return (
    <aside className={`dg-compact-card${dockClass}`} aria-label="DriftGuard 紧凑仪表浮窗">
      {/* Header: Current live session + quiet utility icons */}
      <header className="dg-head">
        <div className="dg-now" title={`当前：${label} · ${nowMins} 分 · ${statusLabel(status)}`}>
          <span className={`dg-live-dot tone-${tone} is-${status}`} />
          <span className="dg-now-label">{label}</span>
          <span className="dg-now-dur">{nowMins} 分</span>
          {status !== "final" && (
            <span className={`dg-now-status is-${status}`}>{statusLabel(status)}</span>
          )}
        </div>

        <div className="dg-actions">
          <button
            type="button"
            className={`dg-icon-btn dg-icon-btn-sm${mask ? " is-active" : ""}`}
            title={mask ? "显示计划名称" : "隐私遮罩"}
            aria-pressed={mask}
            onClick={() => setMask((v) => !v)}
          >
            {mask ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>

          <div className="dg-popover-anchor">
            <button
              type="button"
              className={`dg-icon-btn dg-icon-btn-sm${themeMenu ? " is-active" : ""}`}
              title="切换风格"
              aria-expanded={themeMenu}
              onClick={() => setThemeMenu((v) => !v)}
            >
              <Palette size={14} />
            </button>
            {themeMenu && (
              <div className="dg-theme-menu" role="menu">
                <div className="dg-theme-menu-title">外观风格</div>
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={t.id === theme}
                    className={`dg-theme-option${t.id === theme ? " is-active" : ""}`}
                    onClick={() => {
                      onSelectTheme(t.id);
                      setThemeMenu(false);
                    }}
                  >
                    <span
                      className="theme-swatch"
                      style={{ background: t.swatches.card, borderColor: t.swatches.ink }}
                    >
                      <i style={{ background: t.swatches.accent }} />
                    </span>
                    <span className="dg-theme-option-text">
                      <strong>{t.name}</strong>
                      <small>{t.tagline}</small>
                    </span>
                    {t.id === theme && <Check size={13} />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {onOpenMainPanel && (
            <button
              type="button"
              className="dg-icon-btn dg-icon-btn-sm"
              title="打开主面板"
              aria-label="打开主面板"
              onClick={onOpenMainPanel}
            >
              <Maximize2 size={13} />
            </button>
          )}

          <button
            type="button"
            className="dg-icon-btn dg-icon-btn-sm"
            title="收起为药丸"
            aria-label="收起为药丸"
            onClick={() => setCollapsed(true)}
          >
            <ChevronUp size={15} />
          </button>
        </div>
      </header>

      {/* Center: Mini 24h Dial (left) + Top Bars (right) */}
      <div className="dg-compact-body">
        <DayDial
          size="mini"
          blocks={blocks}
          plans={plans}
          totalMs={summary.total_ms}
          mask={mask}
          selectedKey={selectedKey}
          onSelect={handleDialSelect}
        />

        <div className="dg-compact-bars">
          {compactBars.map((item) => {
            const pct = Math.max(6, Math.round((item.ms / maxBarMs) * 100));
            return (
              <div key={item.id} className="dg-bar-row">
                <div className="dg-bar-meta">
                  <span className="dg-bar-name">
                    <i className={`dg-swatch tone-${item.tone}`} />
                    <span>{item.label}</span>
                  </span>
                  <span className="dg-bar-val tabular-nums">{minutes(item.ms)} 分</span>
                </div>
                <div className="dg-bar-track">
                  <div className={`dg-bar-fill tone-${item.tone}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
          {summary.tentative_ms > 0 && (
            <div className="dg-compact-footnote tabular-nums">
              含 {minutes(summary.tentative_ms)} 分暂定 · 点击圆环弧段可修正
            </div>
          )}
        </div>
      </div>

      {/* Bottom Dual Action Bar */}
      <div className="dg-compact-actions">
        {summary.unidentified_ms > 0 ? (
          <button
            type="button"
            className={`dg-act-btn is-unknown${drawer === "unknown" ? " is-open" : ""}`}
            aria-expanded={drawer === "unknown"}
            onClick={() => toggleDrawer("unknown")}
          >
            <i className="dg-swatch tone-unknown" />
            <span>待归类 {minutes(summary.unidentified_ms)}分</span>
            <ChevronRight size={13} className="dg-act-chev" />
          </button>
        ) : (
          <div className="dg-act-done">
            <Check size={13} /> 已全部归类
          </div>
        )}

        <button
          type="button"
          className={`dg-act-btn${drawer === "todo" ? " is-open" : ""}`}
          aria-expanded={drawer === "todo"}
          onClick={() => toggleDrawer("todo")}
        >
          <Plus size={14} />
          <span>记待办</span>
          <span className="dg-act-badge tabular-nums">{openTodos.length}</span>
        </button>
      </div>

      {/* On-demand Slide-out Drawers */}
      {drawer === "block" && selectedBlock && (
        <div className="dg-drawer dg-drawer-anim">
          <div className="dg-drawer-head">
            <span>
              <strong className="tabular-nums">
                {formatLocalTime(selectedBlock.start_utc_ms)}–
                {formatLocalTime(selectedBlock.end_utc_ms)}
              </strong>
              {" · "}
              {minutes(selectedBlock.duration_ms)} 分 · 改为归入
            </span>
            <button
              type="button"
              className="dg-icon-btn dg-icon-btn-sm"
              aria-label="关闭"
              onClick={() => {
                setSelectedKey(null);
                setDrawer("none");
              }}
            >
              <X size={13} />
            </button>
          </div>
          <CorrectionChips
            block={selectedBlock}
            plans={plans}
            mask={mask}
            onPick={(planId) => {
              onCorrectBlock(selectedBlock.block_key, planId);
              setSelectedKey(null);
              setDrawer("none");
            }}
          />
        </div>
      )}

      {drawer === "unknown" && unknownBlocks.length > 0 && (
        <div className="dg-drawer dg-drawer-anim">
          {unknownBlocks.map((ub) => (
            <div key={ub.block_key} className="dg-unknown-item">
              <div className="dg-drawer-head">
                <span>
                  <strong className="tabular-nums">
                    {formatLocalTime(ub.start_utc_ms)}–{formatLocalTime(ub.end_utc_ms)}
                  </strong>
                  {" · "}
                  {minutes(ub.duration_ms)} 分
                </span>
                <button
                  type="button"
                  className="dg-icon-btn dg-icon-btn-sm"
                  aria-label="关闭"
                  onClick={() => setDrawer("none")}
                >
                  <X size={13} />
                </button>
              </div>
              <p className="dg-evidence">
                {mask ? "隐私遮罩已开启" : ub.attributions[0]?.evidence ?? "待归类片段"}
              </p>
              <CorrectionChips
                block={ub}
                plans={plans}
                mask={mask}
                onPick={(planId) => {
                  onCorrectBlock(ub.block_key, planId);
                  setDrawer("none");
                }}
              />
            </div>
          ))}
        </div>
      )}

      {drawer === "todo" && (
        <div className="dg-drawer dg-drawer-anim">
          <form className="dg-quick" onSubmit={submitTodo}>
            <div className="dg-quick-field">
              <Plus size={14} aria-hidden="true" />
              <input
                type="text"
                autoFocus
                className="dg-quick-input"
                placeholder="输入待办，回车保存"
                aria-label="记一条待办"
                value={todoText}
                onChange={(e) => setTodoText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setDrawer("none");
                }}
              />
              {todoText.trim() && (
                <button type="submit" className="dg-quick-submit">
                  保存
                </button>
              )}
            </div>
            {todoText.trim() && (
              <div className="dg-chips">
                <button
                  type="button"
                  className={`dg-chip${todoPlanId === null ? " is-picked" : ""}`}
                  onClick={() => setTodoPlanId(null)}
                >
                  不关联
                </button>
                {plans.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`dg-chip${todoPlanId === p.id ? " is-picked" : ""}`}
                    onClick={() => setTodoPlanId(p.id)}
                  >
                    <i className={`dg-swatch tone-${planToneByIndex(idx)}`} />
                    {maskPlan(p.name, idx, mask)}
                  </button>
                ))}
              </div>
            )}
          </form>

          {todos.length > 0 && (
            <ul className="dg-todo-list-inline">
              {todos.slice(0, 4).map((t) => {
                const linkedIdx = plans.findIndex((p) => p.id === t.plan_id);
                return (
                  <li key={t.id} className={`dg-todo${t.completed ? " is-done" : ""}`}>
                    <button
                      type="button"
                      className="dg-todo-check"
                      onClick={() => onToggleTodo(t.id)}
                    >
                      {t.completed ? <CheckSquare size={14} /> : <Square size={14} />}
                      <span>{mask ? "已隐藏待办" : t.title}</span>
                    </button>
                    {linkedIdx >= 0 && (
                      <span className="dg-todo-tag">
                        <i className={`dg-swatch tone-${planToneByIndex(linkedIdx)}`} />
                        {maskPlan(plans[linkedIdx].name, linkedIdx, mask)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </aside>
  );
}
