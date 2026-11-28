import { useState, type FormEvent } from "react";
import { ArrowUpRight, Plus, X } from "lucide-react";
import { formatDurationZh, formatLocalTime } from "../../types/ledger";
import { CorrectionChips } from "../ledger/CorrectionChips";
import { blockLabel, blockTone, minutes } from "../ledger/tone";
import type { WidgetConceptProps } from "./types";

const DAY_MINS = 1440;
const START_HOUR = 6;

function polar(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function arcPath(cx: number, cy: number, r: number, startDeg: number, sweepDeg: number): string {
  const clamped = Math.min(359, Math.max(2.5, sweepDeg));
  const [x1, y1] = polar(cx, cy, r, startDeg);
  const [x2, y2] = polar(cx, cy, r, startDeg + clamped);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${clamped > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/**
 * Concept 04: Pure Circular Mechanical Chronograph Dial
 * Zero rectangle! 232px brushed-titanium bezel + 60 engraved ticks + hovering arcs + orbiting pills.
 */
export function ChronoWidget({
  summary,
  blocks,
  plans,
  todos,
  widget,
  onCorrectBlock,
  onAddTodo,
  onOpenMainPanel,
}: WidgetConceptProps) {
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<"none" | "todo" | "unknown">("none");
  const [todoInput, setTodoInput] = useState("");

  const total = formatDurationZh(summary.total_ms);
  const nowMins = minutes(widget.segment_duration_ms);
  const openTodos = todos.filter((t) => !t.completed).length;
  const unknownBlock = blocks.find((b) => blockTone(b, plans) === "unknown") ?? null;
  const focus = blocks.find((b) => b.block_key === hoverKey) ?? null;

  const box = 232;
  const cx = box / 2;
  const cy = box / 2;
  const r = 92;

  const ticks = Array.from({ length: 60 }, (_, i) => {
    const deg = i * 6 - 90;
    const major = i % 5 === 0;
    const [x1, y1] = polar(cx, cy, r - (major ? 14 : 10), deg);
    const [x2, y2] = polar(cx, cy, r - 6, deg);
    return { i, major, x1, y1, x2, y2 };
  });

  const colorFor = (tone: ReturnType<typeof blockTone>) => {
    if (tone === "plan-0") return "#ff6b35";
    if (tone === "plan-1") return "#4ea8de";
    if (tone === "unknown") return "#f4c95d";
    return "#7b808a";
  };

  const submitTodo = (e: FormEvent) => {
    e.preventDefault();
    if (!todoInput.trim()) return;
    onAddTodo(todoInput, null);
    setTodoInput("");
    setDrawer("none");
  };

  return (
    <div className="wc-chrono-wrap">
      <div className="wc-chrono" onMouseLeave={() => setHoverKey(null)}>
        <svg width={box} height={box} viewBox={`0 0 ${box} ${box}`}>
          {/* Bezel ring */}
          <circle cx={cx} cy={cy} r={112} fill="#121316" stroke="#2c2f36" strokeWidth="1.5" />
          <circle cx={cx} cy={cy} r={104} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
          {/* Base track */}
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="#22252b" strokeWidth="10" />

          {/* 60 mechanical watch ticks */}
          {ticks.map((t) => (
            <line
              key={t.i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.major ? "rgba(255,255,255,0.34)" : "rgba(255,255,255,0.12)"}
              strokeWidth={t.major ? 1.4 : 0.9}
              strokeLinecap="round"
            />
          ))}

          {/* Cardinal numerals */}
          <text x={cx} y={39} textAnchor="middle" className="wc-chrono-mark">06</text>
          <text x={196} y={cy + 3} textAnchor="middle" className="wc-chrono-mark">12</text>
          <text x={cx} y={199} textAnchor="middle" className="wc-chrono-mark">18</text>
          <text x={36} y={cy + 3} textAnchor="middle" className="wc-chrono-mark">00</text>

          {/* Session arcs */}
          {blocks.map((b) => {
            const d = new Date(b.start_utc_ms);
            const startMin = d.getHours() * 60 + d.getMinutes();
            const shifted = (startMin - START_HOUR * 60 + DAY_MINS) % DAY_MINS;
            const startDeg = (shifted / DAY_MINS) * 360 - 90;
            const sweep = Math.max(4, (b.duration_ms / 60_000 / DAY_MINS) * 360 - 1.2);
            const tone = blockTone(b, plans);
            const isHover = hoverKey === b.block_key;
            return (
              <path
                key={b.block_key}
                d={arcPath(cx, cy, r, startDeg, sweep)}
                fill="none"
                stroke={colorFor(tone)}
                strokeWidth={isHover ? 13 : 10}
                strokeDasharray={tone === "unknown" ? "3 2" : undefined}
                opacity={hoverKey && !isHover ? 0.35 : 1}
                className="wc-chrono-arc"
                onMouseEnter={() => setHoverKey(b.block_key)}
              />
            );
          })}
        </svg>

        {/* Center watch face */}
        <div className="wc-chrono-face">
          {focus ? (
            <>
              <span className="wc-chrono-sub">
                {formatLocalTime(focus.start_utc_ms)}–{formatLocalTime(focus.end_utc_ms)}
              </span>
              <strong className="wc-chrono-val tabular-nums">{minutes(focus.duration_ms)}m</strong>
              <span className="wc-chrono-tag">{blockLabel(focus, plans, false)}</span>
            </>
          ) : (
            <>
              <span className="wc-chrono-live">
                <i /> {widget.current_label}
              </span>
              <strong className="wc-chrono-val tabular-nums">
                {total.hours}:{String(total.mins).padStart(2, "0")}
              </strong>
              <span className="wc-chrono-sub">NOW {nowMins}M · {summary.date.slice(5)}</span>
            </>
          )}
        </div>
      </div>

      {/* Orbiting satellite dock */}
      <div className="wc-chrono-dock">
        {unknownBlock ? (
          <button
            type="button"
            className="wc-chrono-sat is-warn"
            onClick={() => setDrawer((d) => (d === "unknown" ? "none" : "unknown"))}
          >
            ? {minutes(summary.unidentified_ms)}m
          </button>
        ) : (
          <span className="wc-chrono-sat is-ok">✓ 归类完成</span>
        )}

        <button
          type="button"
          className="wc-chrono-sat"
          onClick={() => setDrawer((d) => (d === "todo" ? "none" : "todo"))}
        >
          <Plus size={12} /> 待办 {openTodos}
        </button>

        {onOpenMainPanel && (
          <button
            type="button"
            className="wc-chrono-sat wc-chrono-sat-icon"
            title="打开主面板"
            onClick={onOpenMainPanel}
          >
            <ArrowUpRight size={13} />
          </button>
        )}
      </div>

      {drawer === "unknown" && unknownBlock && (
        <div className="wc-chrono-drawer">
          <div className="wc-chrono-drawer-head">
            <span>归类 {minutes(unknownBlock.duration_ms)}m</span>
            <button type="button" onClick={() => setDrawer("none")}>
              <X size={12} />
            </button>
          </div>
          <CorrectionChips
            block={unknownBlock}
            plans={plans}
            onPick={(pid) => {
              onCorrectBlock(unknownBlock.block_key, pid);
              setDrawer("none");
            }}
          />
        </div>
      )}

      {drawer === "todo" && (
        <form className="wc-chrono-drawer" onSubmit={submitTodo}>
          <div className="wc-chrono-input-row">
            <input
              type="text"
              autoFocus
              placeholder="记一条待办..."
              value={todoInput}
              onChange={(e) => setTodoInput(e.target.value)}
            />
            <button type="submit">OK</button>
          </div>
        </form>
      )}
    </div>
  );
}
