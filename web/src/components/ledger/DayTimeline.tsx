import { useState } from "react";
import type { BuiltBlockDto, PlanDto } from "../../types/ledger";
import { formatLocalTime } from "../../types/ledger";
import { blockLabel, blockStatus, blockTone, findGaps, minutes, statusLabel } from "./tone";

interface DayTimelineProps {
  blocks: BuiltBlockDto[];
  plans: PlanDto[];
  mask?: boolean;
  size?: "compact" | "large";
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}

const HOUR_MS = 3_600_000;

function floorHour(t: number): number {
  const d = new Date(t);
  d.setMinutes(0, 0, 0);
  return d.getTime();
}

function ceilHour(t: number): number {
  const floored = floorHour(t);
  return floored === t ? t : floored + HOUR_MS;
}

export function DayTimeline({
  blocks,
  plans,
  mask = false,
  size = "compact",
  selectedKey,
  onSelect,
}: DayTimelineProps) {
  const [hoverKey, setHoverKey] = useState<string | null>(null);

  if (blocks.length === 0) {
    return <div className="dg-timeline-empty">今天还没有活动记录</div>;
  }

  const sorted = [...blocks].sort((a, b) => a.start_utc_ms - b.start_utc_ms);
  const first = sorted[0].start_utc_ms;
  const last = sorted[sorted.length - 1].end_utc_ms;
  const spanStart = size === "large" ? floorHour(first) : first;
  const spanEnd = size === "large" ? ceilHour(last) : last;
  const span = Math.max(1, spanEnd - spanStart);
  const pct = (t: number) => ((t - spanStart) / span) * 100;

  const gaps = findGaps(sorted);
  const hourTicks: number[] = [];
  if (size === "large") {
    for (let t = spanStart; t <= spanEnd; t += HOUR_MS) hourTicks.push(t);
  }

  const focusKey = hoverKey ?? selectedKey;
  const focus = sorted.find((b) => b.block_key === focusKey) ?? null;
  const focusStatus = focus ? blockStatus(focus) : null;

  const edgeTransform = (p: number) =>
    p <= 0.5 ? "translateX(0)" : p >= 99.5 ? "translateX(-100%)" : "translateX(-50%)";

  return (
    <div className={`dg-timeline dg-timeline-${size}`}>
      <div
        className={`dg-rail${focusKey ? " has-focus" : ""}`}
        role="group"
        aria-label="今日活动时间轴"
        onMouseLeave={() => setHoverKey(null)}
      >
        {hourTicks.slice(1, -1).map((t) => (
          <span key={t} className="dg-rail-hour" style={{ left: `${pct(t)}%` }} />
        ))}

        {size === "large" &&
          gaps.map((g) => {
            const widthPct = pct(g.end) - pct(g.start);
            if (widthPct < 7) return null;
            return (
              <span
                key={g.start}
                className="dg-gap-in-rail"
                style={{ left: `${pct((g.start + g.end) / 2)}%` }}
              >
                {widthPct >= 12 ? `离开 ${minutes(g.ms)} 分` : `${minutes(g.ms)}m`}
              </span>
            );
          })}

        {sorted.map((b) => {
          const left = pct(b.start_utc_ms);
          const width = pct(b.end_utc_ms) - left;
          const isSelected = b.block_key === selectedKey;
          const isFocus = b.block_key === focusKey;
          return (
            <button
              key={b.block_key}
              type="button"
              className={`dg-seg tone-${blockTone(b, plans)}${isFocus ? " is-focus" : ""}${
                isSelected ? " is-selected" : ""
              }`}
              style={{ left: `calc(${left}% + 1px)`, width: `max(3px, calc(${width}% - 2px))` }}
              aria-pressed={isSelected}
              aria-label={`${formatLocalTime(b.start_utc_ms)}–${formatLocalTime(
                b.end_utc_ms
              )} ${blockLabel(b, plans, mask)} ${minutes(b.duration_ms)} 分`}
              onMouseEnter={() => setHoverKey(b.block_key)}
              onFocus={() => setHoverKey(b.block_key)}
              onBlur={() => setHoverKey(null)}
              onClick={() => onSelect(isSelected ? null : b.block_key)}
            />
          );
        })}
      </div>

      <div className="dg-readout">
        {focus && focusStatus ? (
          <span className="dg-readout-focus">
            <span className="dg-mono">
              {formatLocalTime(focus.start_utc_ms)}–{formatLocalTime(focus.end_utc_ms)}
            </span>
            <strong>{blockLabel(focus, plans, mask)}</strong>
            <span className="tabular-nums">{minutes(focus.duration_ms)} 分</span>
            <span className={focusStatus === "tentative" ? "is-tentative" : ""}>
              {statusLabel(focusStatus)}
            </span>
            {focus.interleave_summary.length > 0 && (
              <span>含穿插 {focus.interleave_summary[0].switch_count} 次</span>
            )}
          </span>
        ) : size === "large" ? (
          hourTicks.map((t) => (
            <span
              key={t}
              className="dg-tick dg-mono"
              style={{ left: `${pct(t)}%`, transform: edgeTransform(pct(t)) }}
            >
              {formatLocalTime(t)}
            </span>
          ))
        ) : (
          <>
            <span className="dg-tick dg-mono" style={{ left: 0 }}>
              {formatLocalTime(first)}
            </span>
            {gaps.map((g) => {
              const c = pct((g.start + g.end) / 2);
              return c > 16 && c < 84 ? (
                <span key={g.start} className="dg-gap-label" style={{ left: `${c}%` }}>
                  离开 {minutes(g.ms)} 分
                </span>
              ) : null;
            })}
            <span className="dg-tick dg-mono" style={{ right: 0 }}>
              {formatLocalTime(last)}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
