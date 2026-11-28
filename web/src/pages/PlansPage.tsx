import { useState } from "react";
import { Ban, CheckSquare, Plus, Square } from "lucide-react";
import type { PlanDto, RuleCacheEntryDto, TodoDto } from "../types/ledger";
import { formatDurationMs, sourceLabel } from "../types/ledger";

interface PlansPageProps {
  plans: PlanDto[];
  todos: TodoDto[];
  ruleCache: RuleCacheEntryDto[];
  onAddTodo: (title: string, planId: string | null) => void;
  onToggleTodo: (id: string) => void;
  onAddPlan: (input: {
    name: string;
    description: string;
    repos: string[];
    domains: string[];
    keywords: string[];
  }) => void;
  onBlacklistRule: (featureKey: string) => void;
}

export function PlansPage({
  plans,
  todos,
  ruleCache,
  onAddTodo,
  onToggleTodo,
  onAddPlan,
  onBlacklistRule,
}: PlansPageProps) {
  const [todoTitle, setTodoTitle] = useState("");
  const [todoPlan, setTodoPlan] = useState("");
  const [showPlanForm, setShowPlanForm] = useState(false);
  const [planName, setPlanName] = useState("");
  const [planDesc, setPlanDesc] = useState("");
  const [planRepos, setPlanRepos] = useState("");
  const [planDomains, setPlanDomains] = useState("");
  const [planKeywords, setPlanKeywords] = useState("");

  const splitCsv = (raw: string) =>
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const handleTodoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!todoTitle.trim()) return;
    onAddTodo(todoTitle, todoPlan || null);
    setTodoTitle("");
  };

  const handlePlanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!planName.trim()) return;
    onAddPlan({
      name: planName,
      description: planDesc,
      repos: splitCsv(planRepos),
      domains: splitCsv(planDomains),
      keywords: splitCsv(planKeywords),
    });
    setPlanName("");
    setPlanDesc("");
    setPlanRepos("");
    setPlanDomains("");
    setPlanKeywords("");
    setShowPlanForm(false);
  };

  return (
    <div className="two-col-grid">
      <section className="card">
        <div className="card-header">
          <div>
            <h3>日常待办</h3>
            <p className="muted-text">勾选只更新完成状态；关联了计划的待办文字自动成为归类线索</p>
          </div>
        </div>

        <form className="inline-form" onSubmit={handleTodoSubmit}>
          <input
            type="text"
            className="input-md"
            placeholder="新增待办（例如：下午寄快递）"
            value={todoTitle}
            onChange={(e) => setTodoTitle(e.target.value)}
          />
          <select
            className="select-md"
            value={todoPlan}
            onChange={(e) => setTodoPlan(e.target.value)}
          >
            <option value="">不关联计划</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button type="submit" className="btn-primary">
            <Plus size={15} /> 添加
          </button>
        </form>

        <ul className="todo-list">
          {todos.map((t) => {
            const linked = plans.find((p) => p.id === t.plan_id);
            return (
              <li key={t.id} className="todo-item">
                <button
                  type="button"
                  className="todo-check-btn"
                  onClick={() => onToggleTodo(t.id)}
                >
                  {t.completed ? <CheckSquare size={16} /> : <Square size={16} />}
                  <span className={t.completed ? "todo-done" : ""}>{t.title}</span>
                </button>
                {linked && <span className="pill-neutral">{linked.name}</span>}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3>长期计划与系统学到的线索</h3>
            <p className="muted-text">支持一键拉黑误归规则，拉黑后不会再自动激活</p>
          </div>
          <button
            type="button"
            className="btn-primary btn-xs"
            onClick={() => setShowPlanForm((v) => !v)}
          >
            <Plus size={14} /> 新建计划
          </button>
        </div>

        {showPlanForm && (
          <form className="plan-form" onSubmit={handlePlanSubmit}>
            <input
              type="text"
              className="input-md"
              placeholder="计划名称（必填，如：个人产品）"
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              required
            />
            <input
              type="text"
              className="input-md"
              placeholder="简短描述（帮助 BM25 与模型理解）"
              value={planDesc}
              onChange={(e) => setPlanDesc(e.target.value)}
            />
            <input
              type="text"
              className="input-md"
              placeholder="关联仓库/工作区（逗号分隔，如：Timanage）"
              value={planRepos}
              onChange={(e) => setPlanRepos(e.target.value)}
            />
            <input
              type="text"
              className="input-md"
              placeholder="关联域名（逗号分隔，如：leetcode.cn）"
              value={planDomains}
              onChange={(e) => setPlanDomains(e.target.value)}
            />
            <input
              type="text"
              className="input-md"
              placeholder="关键词（逗号分隔）"
              value={planKeywords}
              onChange={(e) => setPlanKeywords(e.target.value)}
            />
            <div className="form-actions">
              <button type="submit" className="btn-primary">
                保存计划
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setShowPlanForm(false)}
              >
                取消
              </button>
            </div>
          </form>
        )}

        <div className="plan-cards">
          {plans.map((p) => {
            const learned = ruleCache.filter((r) => r.plan_id === p.id);
            return (
              <div key={p.id} className="plan-card">
                <div className="plan-card-head">
                  <div>
                    <strong>{p.name}</strong>
                    {p.description && <p className="muted-text">{p.description}</p>}
                  </div>
                  <div className="plan-metrics tabular-nums">
                    <span>今日 {formatDurationMs(p.today_ms)}</span>
                    <span className="muted-text">累计 {formatDurationMs(p.total_ms)}</span>
                  </div>
                </div>

                <div className="clue-row">
                  {p.repos.map((r) => (
                    <span key={r} className="pill-neutral">
                      仓库: {r}
                    </span>
                  ))}
                  {p.domains.map((d) => (
                    <span key={d} className="pill-neutral">
                      域名: {d}
                    </span>
                  ))}
                  {p.keywords.map((k) => (
                    <span key={k} className="pill-neutral">
                      {k}
                    </span>
                  ))}
                </div>

                {learned.length > 0 && (
                  <div className="learned-rules">
                    <span className="muted-text">自动学到的缓存规则：</span>
                    {learned.map((r) => (
                      <div key={r.feature_key} className="learned-rule-item">
                        <code>{r.feature_key}</code>
                        <span className="muted-text">
                          {sourceLabel(r.source)} · {r.hit_count}次 ·{" "}
                          {r.status === "blacklisted"
                            ? "已拉黑"
                            : r.status === "active"
                            ? "生效中"
                            : "候选中"}
                        </span>
                        {r.status !== "blacklisted" && (
                          <button
                            type="button"
                            className="btn-ghost btn-xs"
                            onClick={() => onBlacklistRule(r.feature_key)}
                          >
                            <Ban size={12} /> 拉黑
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
