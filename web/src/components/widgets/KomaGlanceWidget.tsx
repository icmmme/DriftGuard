import { useRef, useState } from "react";
import type { DailySummaryDto, PlanDto, WidgetStateDto } from "../../types/ledger";
import { formatDurationZh } from "../../types/ledger";
import { isRoutineCategory, minutes, routineLabel } from "../ledger/tone";

interface KomaGlanceWidgetProps {
  mode: "top_island" | "free";
  summary: DailySummaryDto;
  plans: PlanDto[];
  widget: WidgetStateDto;
  onOpenMainPanel?: () => void;
}

function cleanGlanceLabel(widget: WidgetStateDto, plans: PlanDto[]): string {
  if (widget.current_status === "blacklisted") return "Privacy Timer";
  if (plans.some((p) => p.name === widget.current_label)) return widget.current_label;
  if (widget.current_label === "待归类时间") return "Active Window";
  return routineLabel(widget.current_label);
}

/**
 * Pure read-only desktop glance widget for Koma:
 * - `top_island`: classic Dynamic Island pill (black capsule + live pulse + equalizer bars, no box icon).
 * - `free`: compact floating desk orb, draggable anywhere on desktop, double-click opens main panel.
 */
export function KomaGlanceWidget({
  mode,
  summary,
  plans,
  widget,
  onOpenMainPanel,
}: KomaGlanceWidgetProps) {
  const [open, setOpen] = useState(false);
  const hoverTimer = useRef<number | null>(null);

  const label = cleanGlanceLabel(widget, plans);
  const segMins = minutes(widget.segment_duration_ms);
  const total = formatDurationZh(summary.total_ms);
  const totalCompact = total.hours > 0 ? `${total.hours}h ${total.mins}m` : `${total.mins}m`;

  const planTotalMs = plans.reduce((acc, p) => acc + p.today_ms, 0);
  const focusPct = summary.total_ms > 0 ? Math.round((planTotalMs / summary.total_ms) * 100) : 0;

  const planSegs = plans
    .filter((p) => p.today_ms > 0)
    .sort((a, b) => b.today_ms - a.today_ms)
    .slice(0, 2);
  const routineMs = Object.entries(summary.by_category)
    .filter(([name, ms]) => ms > 0 && isRoutineCategory(name, plans))
    .reduce((acc, [, ms]) => acc + ms, 0);

  const spectrum = (
    <div className="koma-spectrum" aria-hidden="true">
      {planSegs[0] && <i className="is-p0" style={{ flex: Math.max(1, planSegs[0].today_ms) }} />}
      {planSegs[1] && <i className="is-p1" style={{ flex: Math.max(1, planSegs[1].today_ms) }} />}
      {routineMs > 0 && <i className="is-routine" style={{ flex: Math.max(1, routineMs) }} />}
      {planSegs.length === 0 && routineMs === 0 && <i className="is-routine" style={{ flex: 1 }} />}
    </div>
  );

  if (mode === "top_island") {
    return (
      <div
        className={`koma-island${open ? " is-open" : ""}`}
        title="悬停展开 · 双击打开 Koma 主面板"
        onDoubleClick={() => onOpenMainPanel?.()}
        onMouseEnter={() => {
          if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
          hoverTimer.current = window.setTimeout(() => setOpen(true), 160);
        }}
        onMouseLeave={() => {
          if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
          setOpen(false);
        }}
      >
        <div className="koma-island-mini">
          <span className="koma-island-left">
            <span className="koma-live-dot" />
            <span className="koma-island-label">{label}</span>
          </span>
          <span className="koma-island-right">
            <span className="koma-island-time tabular-nums">{segMins}m</span>
            <span className="koma-eq" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </span>
        </div>

        <div className="koma-island-full">
          <div className="koma-island-full-top">
            <span className="koma-island-left">
              <span className="koma-live-dot" />
              <span className="koma-island-full-label">{label}</span>
            </span>
            <span className="koma-eq" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>

          <div className="koma-island-full-mid">
            <strong className="koma-island-big tabular-nums">
              {segMins}
              <small>min</small>
            </strong>
            <span className="koma-island-meta tabular-nums">
              Today {totalCompact}
              {plans.length > 0 ? ` · ${focusPct}%` : ""}
            </span>
          </div>

          {spectrum}
        </div>
      </div>
    );
  }

  return (
    <div
      className="koma-orb"
      title="按住任意处拖动 · 双击打开 Koma 主面板"
      onDoubleClick={() => onOpenMainPanel?.()}
    >
      <div className="koma-orb-head">
        <span className="koma-live-dot" />
        <span className="koma-orb-label">{label}</span>
      </div>
      <div className="koma-orb-mid">
        <strong className="koma-orb-mins tabular-nums">{segMins}m</strong>
        <span className="koma-orb-total tabular-nums">Today {totalCompact}</span>
      </div>
      {spectrum}
    </div>
  );
}
