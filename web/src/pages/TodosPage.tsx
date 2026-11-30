import { useState, type FormEvent } from "react";
import { CheckSquare, Square } from "lucide-react";
import type { PlanDto, TodoDto } from "../types/ledger";

interface TodosPageProps {
  plans: PlanDto[];
  todos: TodoDto[];
  onAddTodo: (title: string, planId: string | null) => void;
  onToggleTodo: (id: string) => void;
}

export function TodosPage({ plans, todos, onAddTodo, onToggleTodo }: TodosPageProps) {
  const [title, setTitle] = useState("");
  const [planId, setPlanId] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddTodo(title.trim(), planId || null);
    setTitle("");
  };

  return (
    <div className="ed-page-stack">
      <header className="ed-header ed-header-compact">
        <div>
          <div className="ed-kicker">Queue · Todos</div>
          <h2 className="ed-title ed-title-sm">随手待办</h2>
          <p className="ed-sub">勾选只记录完成状态，不单独产生计时。</p>
        </div>
      </header>

      <form className="ed-todo-form" onSubmit={handleSubmit}>
        <input
          type="text"
          className="arc-input"
          placeholder="+ 输入待办，回车保存…"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <select
          className="arc-select"
          value={planId}
          onChange={(e) => setPlanId(e.target.value)}
          aria-label="关联目标"
        >
          <option value="">不关联目标</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button type="submit" className="arc-btn-primary">
          添加
        </button>
      </form>

      <div className="ed-rows">
        {todos.length === 0 ? (
          <div className="ed-empty">暂无待办，在上方输入一条回车即可保存。</div>
        ) : (
          todos.map((t) => {
            const linked = plans.find((p) => p.id === t.plan_id);
            return (
              <div
                key={t.id}
                className={`ed-row ed-todo-row${t.completed ? " is-done" : ""}`}
                onClick={() => onToggleTodo(t.id)}
              >
                <span className="ed-check-icon">
                  {t.completed ? <CheckSquare size={15} /> : <Square size={15} />}
                </span>
                <span className="ed-row-app">{t.title}</span>
                <span className="ed-row-tag">{linked ? linked.name : "日常"}</span>
                <span className="ed-row-right muted-text">{t.completed ? "已完成" : "待办"}</span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
