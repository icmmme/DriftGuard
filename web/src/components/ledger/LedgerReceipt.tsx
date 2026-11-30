import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { DailySummaryDto, PlanDto } from "../../types/ledger";
import { formatDurationZh } from "../../types/ledger";
import { isRoutineCategory, maskPlan, minutes, planToneByIndex, routineLabel } from "./tone";

interface LedgerReceiptProps {
  summary: DailySummaryDto;
  plans: PlanDto[];
  mask?: boolean;
  density?: "compact" | "comfortable";
  unknownOpen?: boolean;
  onToggleUnknown?: () => void;
  unknownSlot?: ReactNode;
}

/**
 * Receipt-style ledger: every row comes straight from Rust DTOs,
 * and the 合计 line is summary.total_ms (no client-side summing).
 */
export function LedgerReceipt({
  summary,
  plans,
  mask = false,
  density = "compact",
  unknownOpen = false,
  onToggleUnknown,
  unknownSlot,
}: LedgerReceiptProps) {
  const [expanded, setExpanded] = useState(false);
  const planRows = plans
    .map((plan, idx) => ({ plan, idx }))
    .filter(({ plan }) => plan.today_ms > 0)
    .sort((a, b) => b.plan.today_ms - a.plan.today_ms);

  const routineRows = Object.entries(summary.by_category)
    .filter(([name, ms]) => ms > 0 && isRoutineCategory(name, plans))
    .sort((a, b) => b[1] - a[1]);

  const remaining = planRows.slice(2);
  const otherMs = remaining.reduce((sum, p) => sum + p.plan.today_ms, 0);
  const routineMs = routineRows.reduce((sum, [, ms]) => sum + ms, 0);
  const total = formatDurationZh(summary.total_ms);

  return (
    <div className={`dg-receipt dg-receipt-${density}`}>
      <ul className={`dg-receipt-list${expanded ? " dg-receipt-scroll" : ""}`}>
        {(expanded ? planRows : planRows.slice(0, 2)).map(({ plan, idx }) => (
          <li key={plan.id} className="dg-row">
            <i className={`dg-swatch tone-${planToneByIndex(idx)}`} />
            <span className="dg-row-label">{maskPlan(plan.name, idx, mask)}</span>
            <span className="dg-row-val">{minutes(plan.today_ms)} 分</span>
            <span />
          </li>
        ))}

        {!expanded && remaining.length > 0 && <li className="dg-row is-quiet">
          <i className="dg-swatch tone-routine"/><span className="dg-row-label">其他计划 · {remaining.length} 项</span>
          <span className="dg-row-val">{minutes(otherMs)} 分</span><span/>
        </li>}
        {!expanded && routineRows.length > 0 && <li className="dg-row is-quiet">
          <i className="dg-swatch tone-routine"/><span className="dg-row-label">日常活动</span>
          <span className="dg-row-val">{minutes(routineMs)} 分</span><span/>
        </li>}
        {expanded && routineRows.map(([name, ms]) => (
          <li key={name} className="dg-row is-quiet">
            <i className="dg-swatch tone-routine" />
            <span className="dg-row-label">{mask ? "日常" : routineLabel(name)}</span>
            <span className="dg-row-val">{minutes(ms)} 分</span>
            <span />
          </li>
        ))}

        {summary.blacklisted_ms > 0 && (
          <li className="dg-row is-quiet">
            <i className="dg-swatch tone-private" />
            <span className="dg-row-label">仅计时</span>
            <span className="dg-row-val">{minutes(summary.blacklisted_ms)} 分</span>
            <span />
          </li>
        )}

        {summary.unidentified_ms > 0 && (
          <li>
            {onToggleUnknown ? (
              <button
                type="button"
                className="dg-row is-unknown"
                aria-expanded={unknownOpen}
                onClick={onToggleUnknown}
              >
                <i className="dg-swatch tone-unknown" />
                <span className="dg-row-label">
                  待归类<span className="dg-row-hint">点此归类</span>
                </span>
                <span className="dg-row-val">{minutes(summary.unidentified_ms)} 分</span>
                <ChevronRight size={14} className="dg-row-chev" />
              </button>
            ) : (
              <div className="dg-row is-unknown">
                <i className="dg-swatch tone-unknown" />
                <span className="dg-row-label">待归类</span>
                <span className="dg-row-val">{minutes(summary.unidentified_ms)} 分</span>
                <span />
              </div>
            )}
          </li>
        )}
      </ul>

      {(remaining.length > 0 || routineRows.length > 0) && <button type="button" className="btn-ghost btn-xs"
        aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? "收起分类" : "查看全部分类"}
      </button>}
      {unknownSlot}

      <div className="dg-rule" />

      <div className="dg-total">
        <span>合计</span>
        <span className="dg-total-meta">
          {summary.tentative_ms > 0 ? `含 ${minutes(summary.tentative_ms)} 分暂定` : ""}
        </span>
        <strong>{total.text}</strong>
        <span />
      </div>

      {(summary.possible_idle_ms > 0 || summary.unidentified_ms === 0) && (
        <p className="dg-receipt-foot">
          {[
            summary.possible_idle_ms > 0 &&
              `另有离开 ${minutes(summary.possible_idle_ms)} 分，不计入合计`,
            summary.unidentified_ms === 0 && "今日已全部归类 ✓",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </div>
  );
}
