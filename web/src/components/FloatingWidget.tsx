import { useState } from "react";
import { ChevronDown, ChevronUp, Maximize2, Plus, CheckSquare, Square } from "lucide-react";
import type { PlanDto, TodoDto, WidgetStateDto } from "../types/ledger";
import { formatDurationMs } from "../types/ledger";

interface FloatingWidgetProps {
  widget: WidgetStateDto;
  plans: PlanDto[];
  todos: TodoDto[];
  onAddTodo: (title: string, planId: string | null) => void;
  onToggleTodo: (id: string) => void;
  onOpenMainPanel: () => void;
}

export function FloatingWidget({
  widget,
  plans,
  todos,
  onAddTodo,
  onToggleTodo,
  onOpenMainPanel,
}: FloatingWidgetProps) {
  const [expanded, setExpanded] = useState(false);
  const [todoText, setTodoText] = useState("");
  const [selectedPlanId, setSelectedPlanId] = useState<string>("");

  const statusBadgeText =
    widget.current_status === "blacklisted"
      ? "仅计时"
      : widget.current_status === "tentative"
      ? "暂定"
      : "已确定";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!todoText.trim()) return;
    onAddTodo(todoText, selectedPlanId || null);
    setTodoText("");
  };

  return (
    <aside className={`widget-shell ${expanded ? "widget-expanded" : "widget-collapsed"}`}>
      <div className="widget-bar">
        <div className="widget-status-group">
          <span className={`status-pill status-${widget.current_status}`}>{statusBadgeText}</span>
          <span className="widget-title">{widget.current_label}</span>
          <span className="widget-sep">·</span>
          <span className="tabular-nums widget-duration">
            {formatDurationMs(widget.segment_duration_ms)}
          </span>
        </div>
        <div className="widget-actions">
          <button
            type="button"
            className="icon-btn"
            title={expanded ? "收起浮窗" : "展开浮窗"}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            title="打开主面板"
            onClick={onOpenMainPanel}
          >
            <Maximize2 size={14} />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="widget-body">
          <form className="widget-todo-form" onSubmit={handleSubmit}>
            <input
              type="text"
              className="input-sm"
              placeholder="随手记一条待办（不中断当前记录）"
              value={todoText}
              onChange={(e) => setTodoText(e.target.value)}
            />
            <div className="widget-todo-controls">
              <select
                className="select-sm"
                value={selectedPlanId}
                onChange={(e) => setSelectedPlanId(e.target.value)}
              >
                <option value="">不关联计划</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn-primary btn-xs">
                <Plus size={13} /> 添加
              </button>
            </div>
          </form>

          <div className="widget-section">
            <div className="widget-section-head">
              <span>今日电脑总计</span>
              <strong className="tabular-nums">{formatDurationMs(widget.today_total_ms)}</strong>
            </div>
            <div className="widget-top-plans">
              {widget.top_plans.slice(0, 3).map((tp) => {
                const ratio =
                  widget.today_total_ms > 0
                    ? Math.round((tp.today_ms / widget.today_total_ms) * 100)
                    : 0;
                return (
                  <div key={tp.id} className="widget-plan-row">
                    <div className="widget-plan-meta">
                      <span>{tp.name}</span>
                      <span className="tabular-nums">{formatDurationMs(tp.today_ms)}</span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${ratio}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="widget-section">
            <div className="widget-section-head">
              <span>最近待办</span>
              <span className="muted-text">{todos.filter((t) => !t.completed).length} 项待办</span>
            </div>
            <ul className="widget-todo-list">
              {todos.slice(0, 3).map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    className="todo-check-btn"
                    onClick={() => onToggleTodo(t.id)}
                  >
                    {t.completed ? <CheckSquare size={14} /> : <Square size={14} />}
                    <span className={t.completed ? "todo-done" : ""}>{t.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </aside>
  );
}
