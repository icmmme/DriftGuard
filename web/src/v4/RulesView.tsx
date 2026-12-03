import { MoreHorizontal, Plus } from "lucide-react";
import type { AppSnapshot, PlanDto } from "../types/ledger";
import { fmtDuration, formatCnDate, planColor } from "./format";

interface RulesViewProps {
  snapshot: AppSnapshot;
  onOpenNewPlan: () => void;
  onOpenPlanMenu: (plan: PlanDto, x: number, y: number) => void;
  onBlacklistRule: (featureKey: string) => void;
  onOpenMenu: () => void;
  navOpen: boolean;
}

export function RulesView({
  snapshot,
  onOpenNewPlan,
  onOpenPlanMenu,
  onBlacklistRule,
  onOpenMenu,
  navOpen,
}: RulesViewProps) {
  const activeRules = snapshot.rule_cache.filter((r) => r.status !== "blacklisted");
  const dateInfo = formatCnDate(snapshot.summary.date);

  return (
    <>
      <div className="head-row">
        <div className="head-left">
          <button
            type="button"
            className="menu-btn"
            aria-label="打开导航"
            aria-expanded={navOpen}
            onClick={onOpenMenu}
          >
            ☰
          </button>
          <h1 className="page-title">计划与规则</h1>
        </div>
        <div className="head-right">
          <button type="button" className="act-btn" onClick={onOpenNewPlan}>
            <Plus size={13} />
            <span>新建目标</span>
          </button>
        </div>
      </div>

      <div className="group-head">
        <span>长期目标线索</span>
        <span className="sum">{snapshot.plans.length} 个目标</span>
      </div>

      <div className="plain-list">
        {snapshot.plans.map((p) => {
          const clues = [...p.repos, ...p.domains, ...p.keywords];
          return (
            <div
              className="plain-row"
              key={p.id}
              onContextMenu={(e) => {
                e.preventDefault();
                onOpenPlanMenu(p, e.clientX, e.clientY);
              }}
            >
              <div>
                <div className="plain-row-title">
                  <span className="g-dot" style={{ background: planColor(p.id, snapshot.plans) }} />
                  <span>{p.name}</span>
                </div>
                <div className="plain-row-sub">
                  {clues.length ? `匹配线索：${clues.join(" · ")}` : p.description || "暂未设置线索"}
                </div>
              </div>
              <div className="plain-row-right">
                <span className="index-meta" style={{ whiteSpace: "nowrap" }}>
                  {dateInfo.short} {fmtDuration(p.today_ms)} · 累计 {fmtDuration(p.total_ms)}
                </span>
                <button
                  type="button"
                  className="icon-act-btn"
                  aria-label={`管理目标 ${p.name}`}
                  title="编辑或删除目标"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    onOpenPlanMenu(p, rect.right, rect.bottom + 6);
                  }}
                >
                  <MoreHorizontal size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="group-head" style={{ marginTop: 28 }}>
        <span>已记住的本地规则</span>
        <span className="sum">{activeRules.length} 条生效</span>
      </div>

      <div className="chip-row" style={{ marginTop: 12 }}>
        {activeRules.length > 0 ? (
          activeRules.map((r) => {
            const plan = snapshot.plans.find((p) => p.id === r.plan_id);
            const label = plan?.name ?? r.plan_id;
            return (
              <span className="subtle-chip" key={r.feature_key}>
                <span className="g-dot" style={{ background: planColor(r.plan_id, snapshot.plans) }} />
                <span>
                  {r.feature_key} → {label} ({r.hit_count}次)
                </span>
                <button
                  type="button"
                  aria-label={`移除规则 ${r.feature_key}`}
                  title={`拉黑规则 ${r.feature_key}`}
                  onClick={() => onBlacklistRule(r.feature_key)}
                >
                  ×
                </button>
              </span>
            );
          })
        ) : (
          <span className="index-meta">暂无已记住的本地规则</span>
        )}
      </div>
    </>
  );
}
