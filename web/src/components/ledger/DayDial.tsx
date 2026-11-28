import { useId, useState } from "react";
import type { BuiltBlockDto, PlanDto } from "../../types/ledger";
import { formatDurationZh, formatLocalTime } from "../../types/ledger";
import { blockLabel, blockStatus, blockTone, minutes, statusLabel, type Tone } from "./tone";

interface DayDialProps {
  blocks: BuiltBlockDto[];
  plans: PlanDto[];
  totalMs: number;
  dateLabel?: string;
  mask?: boolean;
  size?: "mini" | "large";
  selectedKey?: string | null;
  onSelect?: (blockKey: string | null) => void;
}

const DAY_MINS = 1440;
/** 06:00 sits at 12 o'clock so daytime blocks stay contiguous across the top/right arc. */
const START_HOUR = 6;

function minuteOfDay(utcMs: number): number {
  const d = new Date(utcMs);
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
}

function minuteToAngleDeg(min: number): number {
  const shifted = (min - START_HOUR * 60 + DAY_MINS) % DAY_MINS;
  return (shifted / DAY_MINS) * 360 - 90;
}

function polar(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  sweepDeg: number
): string {
  const clamped = Math.min(359.5, Math.max(2.2, sweepDeg));
  const endDeg = startDeg + clamped;
  const [x1, y1] = polar(cx, cy, r, startDeg);
  const [x2, y2] = polar(cx, cy, r, endDeg);
  const largeArc = clamped > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function toneStroke(tone: Tone, hatchId: string, dotsId: string): string {
  switch (tone) {
    case "plan-0":
      return "var(--tone-plan-0)";
    case "plan-1":
      return "var(--tone-plan-1)";
    case "plan-2":
      return "var(--tone-plan-2)";
    case "plan-3":
      return "var(--tone-plan-3)";
    case "routine":
      return "var(--tone-routine)";
    case "unknown":
      return `url(#${hatchId})`;
    case "private":
      return `url(#${dotsId})`;
  }
}

export function DayDial({
  blocks,
  plans,
  totalMs,
  dateLabel,
  mask = false,
  size = "large",
  selectedKey = null,
  onSelect,
}: DayDialProps) {
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const uid = useId().replace(/:/g, "");
  const hatchId = `dg-hatch-${uid}`;
  const dotsId = `dg-dots-${uid}`;

  const isMini = size === "mini";
  const box = isMini ? 112 : 220;
  const cx = box / 2;
  const cy = box / 2;
  const radius = isMini ? 44 : 84;
  const strokeWidth = isMini ? 9 : 15;

  const focusKey = hoverKey ?? selectedKey;
  const focus = blocks.find((b) => b.block_key === focusKey) ?? null;
  const total = formatDurationZh(totalMs);

  const ticks = Array.from({ length: 24 }, (_, i) => {
    const deg = (i / 24) * 360 - 90;
    const isMajor = i % 6 === 0;
    const inner = radius - strokeWidth / 2 - (isMajor ? 6 : 3.5);
    const outer = radius - strokeWidth / 2 - 1.5;
    const [x1, y1] = polar(cx, cy, inner, deg);
    const [x2, y2] = polar(cx, cy, outer, deg);
    return { i, isMajor, x1, y1, x2, y2 };
  });

  const cardinalLabels = [
    { hour: "06", deg: -90 },
    { hour: "12", deg: 0 },
    { hour: "18", deg: 90 },
    { hour: "00", deg: 180 },
  ];

  return (
    <div
      className={`dg-dial dg-dial-${size}`}
      onMouseLeave={() => setHoverKey(null)}
    >
      <svg
        width={box}
        height={box}
        viewBox={`0 0 ${box} ${box}`}
        role="img"
        aria-label={`今日 24 小时时间圆盘，共 ${total.text}`}
      >
        <defs>
          <pattern
            id={hatchId}
            width="5"
            height="5"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="5" height="5" fill="var(--tone-unknown-bg)" />
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="5"
              stroke="var(--tone-unknown-stripe)"
              strokeWidth="2.4"
            />
          </pattern>
          <pattern id={dotsId} width="4" height="4" patternUnits="userSpaceOnUse">
            <rect width="4" height="4" fill="var(--tone-private-bg)" />
            <circle cx="2" cy="2" r="1" fill="var(--tone-private-dot)" />
          </pattern>
        </defs>

        {/* Base 24h track */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="var(--rail-bg)"
          strokeWidth={strokeWidth}
        />

        {/* Subtle engraved tick marks */}
        {!isMini &&
          ticks.map((t) => (
            <line
              key={t.i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.isMajor ? "var(--border-strong)" : "var(--border-hairline)"}
              strokeWidth={t.isMajor ? 1.4 : 1}
              strokeLinecap="round"
            />
          ))}

        {/* 4 cardinal hour anchors in large mode */}
        {!isMini &&
          cardinalLabels.map((c) => {
            const [lx, ly] = polar(cx, cy, radius + strokeWidth / 2 + 11, c.deg);
            return (
              <text
                key={c.hour}
                x={lx}
                y={ly}
                textAnchor="middle"
                dominantBaseline="central"
                className="dg-dial-hour-label dg-mono"
              >
                {c.hour}
              </text>
            );
          })}

        {/* Active session arcs */}
        {blocks.map((b) => {
          const startMin = minuteOfDay(b.start_utc_ms);
          const durMin = Math.max(4, b.duration_ms / 60_000);
          const startDeg = minuteToAngleDeg(startMin);
          const sweepDeg = (durMin / DAY_MINS) * 360 - (isMini ? 1.2 : 1.0);
          const tone = blockTone(b, plans);
          const isFocus = b.block_key === focusKey;
          const isSelected = b.block_key === selectedKey;
          const dimmed = Boolean(focusKey && !isFocus);
          const d = describeArc(cx, cy, radius, startDeg, sweepDeg);

          return (
            <path
              key={b.block_key}
              d={d}
              fill="none"
              stroke={toneStroke(tone, hatchId, dotsId)}
              strokeWidth={isFocus ? strokeWidth + 2.5 : strokeWidth}
              strokeLinecap="butt"
              className={`dg-dial-arc${dimmed ? " is-dimmed" : ""}${
                isSelected ? " is-selected" : ""
              }`}
              onMouseEnter={() => setHoverKey(b.block_key)}
              onClick={() => onSelect?.(isSelected ? null : b.block_key)}
            >
              <title>
                {`${formatLocalTime(b.start_utc_ms)}–${formatLocalTime(b.end_utc_ms)} ${blockLabel(
                  b,
                  plans,
                  mask
                )} ${minutes(b.duration_ms)} 分`}
              </title>
            </path>
          );
        })}
      </svg>

      {/* Center Readout */}
      <div className="dg-dial-center" aria-live="polite">
        {focus ? (
          <>
            <span className="dg-dial-sub dg-mono">
              {formatLocalTime(focus.start_utc_ms)}–{formatLocalTime(focus.end_utc_ms)}
            </span>
            <strong className="dg-dial-focus-val tabular-nums">
              {minutes(focus.duration_ms)}
              <small>分</small>
            </strong>
            <span className="dg-dial-focus-label">
              {blockLabel(focus, plans, mask)}
              {!isMini && ` · ${statusLabel(blockStatus(focus))}`}
            </span>
          </>
        ) : (
          <>
            {!isMini && <span className="dg-dial-sub">{dateLabel ?? "今日累计"}</span>}
            <strong className="dg-dial-kpi tabular-nums">
              {total.hours > 0 ? (
                <>
                  {total.hours}
                  <small>{isMini ? "h" : "时"}</small>
                  {String(total.mins).padStart(isMini ? 2 : 1, "0")}
                  {!isMini && <small>分</small>}
                </>
              ) : (
                <>
                  {total.mins}
                  <small>{isMini ? "m" : "分"}</small>
                </>
              )}
            </strong>
            <span className="dg-dial-sub">{isMini ? "今日" : "24h 节律"}</span>
          </>
        )}
      </div>
    </div>
  );
}
