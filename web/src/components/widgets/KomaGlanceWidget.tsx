import { useRef, useState } from "react";
import type { DailySummaryDto, PlanDto, WidgetStateDto } from "../../types/ledger";
import { fmtDuration, planColor } from "../../v4/format";

interface KomaGlanceWidgetProps {
  mode: "top_island" | "free";
  summary: DailySummaryDto;
  plans: PlanDto[];
  widget: WidgetStateDto;
  onOpenMainPanel?: () => void;
  onToggleDarkroom?: () => void;
}

function resolveWidgetDisplay(widget: WidgetStateDto, plans: PlanDto[]) {
  const darkroomRem = widget.darkroom_remaining_ms ?? 0;
  const isPrivacyTimer = darkroomRem > 0 || widget.current_status === "blacklisted";
  if (isPrivacyTimer) {
    return {
      isPrivacyTimer: true,
      isUnclassified: false,
      label: "仅计时",
      dotColor: "var(--amber)",
      segText: darkroomRem > 0 ? fmtDuration(darkroomRem) : fmtDuration(widget.segment_duration_ms),
    };
  }

  const matchedPlan = plans.find((p) => p.name === widget.current_label);
  if (matchedPlan) {
    return {
      isPrivacyTimer: false,
      isUnclassified: false,
      label: matchedPlan.name,
      dotColor: planColor(matchedPlan.id, plans),
      segText: fmtDuration(widget.segment_duration_ms),
    };
  }

  if (widget.current_label === "待归类时间" || widget.current_label === "未识别活动") {
    return {
      isPrivacyTimer: false,
      isUnclassified: true,
      label: "待归类",
      dotColor: "var(--amber)",
      segText: fmtDuration(widget.segment_duration_ms),
    };
  }

  return {
    isPrivacyTimer: false,
    isUnclassified: false,
    label: widget.current_label,
    dotColor: "var(--slate)",
    segText: fmtDuration(widget.segment_duration_ms),
  };
}

/**
 * Quiet Koma V4 floating glance widget:
 * - `top_island`: calm pill docked at top center; expands smoothly on hover with quick actions.
 * - `free`: compact draggable card anywhere on the desktop; double-click opens main panel.
 */
export function KomaGlanceWidget({
  mode,
  summary,
  plans,
  widget,
  onOpenMainPanel,
  onToggleDarkroom,
}: KomaGlanceWidgetProps) {
  const [open, setOpen] = useState(false);
  const hoverTimer = useRef<number | null>(null);

  const info = resolveWidgetDisplay(widget, plans);
  const todayText = fmtDuration(summary.total_ms);
  const unidText = summary.unidentified_ms > 0 ? ` · 待归类 ${fmtDuration(summary.unidentified_ms)}` : "";

  const activePlans = plans.filter((p) => p.today_ms > 0);
  const otherMs = Math.max(0, summary.identified_ms - activePlans.reduce((a, p) => a + p.today_ms, 0));

  const spectrum = (
    <div className="kw-spectrum" aria-hidden="true">
      {activePlans.map((p) => (
        <i
          key={p.id}
          style={{
            flex: Math.max(1, p.today_ms),
            background: planColor(p.id, plans),
          }}
        />
      ))}
      {otherMs > 0 && <i style={{ flex: Math.max(1, otherMs), background: "var(--slate)" }} />}
      {summary.unidentified_ms > 0 && (
        <i style={{ flex: Math.max(1, summary.unidentified_ms), background: "var(--amber)" }} />
      )}
      {activePlans.length === 0 && otherMs === 0 && summary.unidentified_ms === 0 && (
        <i style={{ flex: 1, background: "var(--border-strong)" }} />
      )}
    </div>
  );

  const glyph = info.isUnclassified ? (
    <span className="kw-ring" />
  ) : (
    <span className="kw-dot" style={{ background: info.dotColor }} />
  );

  if (mode === "top_island") {
    return (
      <div
        className={`kw-island${open ? " is-open" : ""}${info.isPrivacyTimer ? " is-privacy" : ""}`}
        title={info.isPrivacyTimer ? "仅计时中 · 双击打开 Koma 主面板" : "悬停展开 · 双击打开 Koma 主面板"}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          onOpenMainPanel?.();
        }}
        onMouseEnter={() => {
          if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
          hoverTimer.current = window.setTimeout(() => setOpen(true), 120);
        }}
        onMouseLeave={() => {
          if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
          setOpen(false);
        }}
      >
        <div className="kw-island-mini">
          <span className="kw-left">
            {glyph}
            <span className="kw-label">{info.label}</span>
          </span>
          <span className="kw-time tabular-nums">{info.segText}</span>
        </div>

        <div className="kw-island-full">
          <div className="kw-full-top">
            <span className="kw-left">
              {glyph}
              <span className="kw-label">{info.label}</span>
            </span>
            <div className="kw-actions">
              <button
                type="button"
                className={`kw-btn${info.isPrivacyTimer ? " is-active" : ""}`}
                onClick={() => onToggleDarkroom?.()}
              >
                {info.isPrivacyTimer ? "恢复记录" : "仅计时"}
              </button>
              <button
                type="button"
                className="kw-btn"
                onClick={() => onOpenMainPanel?.()}
              >
                主面板
              </button>
            </div>
          </div>

          <div className="kw-full-mid">
            <strong className="kw-big tabular-nums">{info.segText}</strong>
            <span className="kw-meta tabular-nums">
              {info.isPrivacyTimer ? "不采集窗口与标题" : `今日 ${todayText}${unidText}`}
            </span>
          </div>

          {spectrum}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`kw-card${info.isPrivacyTimer ? " is-privacy" : ""}`}
      title="按住空白处拖动 · 双击打开 Koma 主面板"
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        onOpenMainPanel?.();
      }}
    >
      <div className="kw-full-top">
        <span className="kw-left">
          {glyph}
          <span className="kw-label">{info.label}</span>
        </span>
        <button
          type="button"
          className={`kw-btn${info.isPrivacyTimer ? " is-active" : ""}`}
          onClick={() => onToggleDarkroom?.()}
        >
          {info.isPrivacyTimer ? "恢复" : "仅计时"}
        </button>
      </div>

      <div className="kw-full-mid">
        <strong className="kw-big tabular-nums">{info.segText}</strong>
        <span className="kw-meta tabular-nums">
          {info.isPrivacyTimer ? "不采集内容" : `今日 ${todayText}`}
        </span>
      </div>

      {spectrum}
    </div>
  );
}
