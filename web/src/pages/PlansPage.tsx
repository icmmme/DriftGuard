import { useState } from "react";
import { Ban, Check, ChevronDown, ChevronRight, Plus } from "lucide-react";
import type { ActivityBreakdownItemDto, PlanDto, RuleCacheEntryDto } from "../types/ledger";
import { formatDurationMs, sourceLabel } from "../types/ledger";

interface PlansPageProps {
  plans: PlanDto[];
  activities: ActivityBreakdownItemDto[];
  ruleCache: RuleCacheEntryDto[];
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
  activities,
  ruleCache,
  onAddPlan,
  onBlacklistRule,
}: PlansPageProps) {
  const [showPlanForm, setShowPlanForm] = useState(plans.length === 0);
  const [showAdvancedHints, setShowAdvancedHints] = useState(false);
  const [planName, setPlanName] = useState("");
  const [planDesc, setPlanDesc] = useState("");
  const [pickedActivityIds, setPickedActivityIds] = useState<string[]>([]);
  const [planRepos, setPlanRepos] = useState("");
  const [planDomains, setPlanDomains] = useState("");
  const [planKeywords, setPlanKeywords] = useState("");

  const splitCsv = (raw: string) =>
    raw
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean);

  const recentCandidates = activities
    .filter((a) => a.duration_ms > 0 && a.app.trim().length > 0)
    .slice(0, 8);

  const togglePickedActivity = (id: string) => {
    setPickedActivityIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handlePlanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!planName.trim()) return;

    const picked = recentCandidates.filter((a) => pickedActivityIds.includes(a.id));
    const derivedRepos = new Set<string>(splitCsv(planRepos));
    const derivedDomains = new Set<string>(splitCsv(planDomains));
    const derivedKeywords = new Set<string>(splitCsv(planKeywords));

    for (const act of picked) {
      const detail = act.detail.trim();
      if (detail && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(detail)) {
        derivedDomains.add(detail);
      } else if (detail && detail.length >= 2 && detail.length <= 36) {
        derivedKeywords.add(detail);
        if (/^[A-Za-z0-9._-]+$/.test(detail)) {
          derivedRepos.add(detail);
        }
      } else if (act.app.trim()) {
        derivedKeywords.add(act.app.trim());
      }
    }

    onAddPlan({
      name: planName,
      description: planDesc,
      repos: Array.from(derivedRepos),
      domains: Array.from(derivedDomains),
      keywords: Array.from(derivedKeywords),
    });
    setPlanName("");
    setPlanDesc("");
    setPickedActivityIds([]);
    setPlanRepos("");
    setPlanDomains("");
    setPlanKeywords("");
    setShowAdvancedHints(false);
    setShowPlanForm(false);
  };

  return (
    <div className="ed-page-stack">
      <header className="ed-header ed-header-compact">
        <div>
          <div className="ed-kicker">Focus · Goals</div>
          <h2 className="ed-title ed-title-sm">长期目标</h2>
          <p className="ed-sub">不建目标也能完整记录日常；建目标后可自动归拢时间投入。</p>
        </div>
        <button
          type="button"
          className="arc-btn-primary"
          onClick={() => setShowPlanForm((v) => !v)}
        >
          <Plus size={14} /> 新建目标
        </button>
      </header>

      {showPlanForm && (
        <form className="ed-goal-form" onSubmit={handlePlanSubmit}>
          <input
            type="text"
            className="arc-input"
            placeholder="目标名称（例如：个人产品 / 准备面试）"
            value={planName}
            onChange={(e) => setPlanName(e.target.value)}
            required
          />
          <input
            type="text"
            className="arc-input"
            placeholder="一句话说明在做什么（选填）"
            value={planDesc}
            onChange={(e) => setPlanDesc(e.target.value)}
          />

          {recentCandidates.length > 0 && (
            <div className="ed-pick-block">
              <div className="ed-kicker" style={{ marginBottom: 8 }}>
                从今天用过的软件点选绑定（选填）
              </div>
              <div className="ed-pick-pills">
                {recentCandidates.map((act) => {
                  const active = pickedActivityIds.includes(act.id);
                  const label = act.detail ? `${act.app} · ${act.detail}` : act.app;
                  return (
                    <button
                      key={act.id}
                      type="button"
                      className={`pick-pill${active ? " on" : ""}`}
                      onClick={() => togglePickedActivity(act.id)}
                    >
                      {active && <Check size={12} />}
                      <span>{label}</span>
                      <small>{formatDurationMs(act.duration_ms)}</small>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button
            type="button"
            className="ed-fold-toggle"
            aria-expanded={showAdvancedHints}
            onClick={() => setShowAdvancedHints((v) => !v)}
          >
            {showAdvancedHints ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <span>手动补充项目名 / 域名 / 关键词（选填）</span>
          </button>

          {showAdvancedHints && (
            <div className="ed-adv-stack">
              <input
                type="text"
                className="arc-input"
                placeholder="代码文件夹 / 仓库名（逗号分隔，如：timanage）"
                value={planRepos}
                onChange={(e) => setPlanRepos(e.target.value)}
              />
              <input
                type="text"
                className="arc-input"
                placeholder="常用网站域名（逗号分隔，如：leetcode.cn）"
                value={planDomains}
                onChange={(e) => setPlanDomains(e.target.value)}
              />
              <input
                type="text"
                className="arc-input"
                placeholder="窗口标题关键词（逗号分隔，如：简历, 架构）"
                value={planKeywords}
                onChange={(e) => setPlanKeywords(e.target.value)}
              />
            </div>
          )}

          <div className="form-actions">
            <button type="submit" className="arc-btn-primary">
              保存目标
            </button>
            <button
              type="button"
              className="arc-btn-ghost"
              onClick={() => {
                setShowPlanForm(false);
                setShowAdvancedHints(false);
                setPickedActivityIds([]);
              }}
            >
              取消
            </button>
          </div>
        </form>
      )}

      <div className="ed-rows">
        {plans.map((p) => (
          <div key={p.id} className="ed-row ed-goal-row">
            <span className="ed-dot tone-p0" />
            <span className="ed-row-app">
              {p.name}
              {p.description ? <small> · {p.description}</small> : null}
            </span>
            <span className="ed-row-tag">今日 {formatDurationMs(p.today_ms)}</span>
            <span className="ed-row-right">累计 {formatDurationMs(p.total_ms)}</span>
          </div>
        ))}
      </div>

      {ruleCache.length > 0 && (
        <section>
          <div className="ed-list-head">
            <span>Learned Rules · 系统记住的线索</span>
          </div>
          <div className="ed-rows">
            {ruleCache.map((rc) => {
              const target = plans.find((p) => p.id === rc.plan_id)?.name ?? rc.plan_id;
              return (
                <div key={rc.feature_key} className="ed-row">
                  <span className="ed-dot tone-routine" />
                  <span className="ed-row-app">
                    <code>{rc.feature_key}</code>
                  </span>
                  <span className="ed-row-tag">
                    → {target} · {sourceLabel(rc.source)} ({rc.hit_count})
                  </span>
                  <div className="ed-row-right">
                    {rc.status === "blacklisted" ? (
                      <span className="muted-text">已拉黑</span>
                    ) : (
                      <button
                        type="button"
                        className="arc-fix-btn"
                        style={{ opacity: 1 }}
                        onClick={() => onBlacklistRule(rc.feature_key)}
                      >
                        <Ban size={11} /> 拉黑
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
