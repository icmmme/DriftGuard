import { useState, type FormEvent } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { formatDurationZh } from "../../types/ledger";
import { CorrectionChips } from "../ledger/CorrectionChips";
import { blockTone, minutes } from "../ledger/tone";
import type { WidgetConceptProps } from "./types";

/**
 * Concept 05: Cyberdeck Phosphor Telemetry HUD
 * Pitch-black crosshair chassis + 48-cell 5-minute LED matrix + acid-lime CLI todo prompt.
 */
export function TelemetryWidget({
  summary,
  blocks,
  plans,
  todos,
  widget,
  onCorrectBlock,
  onAddTodo,
  onOpenMainPanel,
}: WidgetConceptProps) {
  const [showUnk, setShowUnk] = useState(false);
  const [cmd, setCmd] = useState("");

  const total = formatDurationZh(summary.total_ms);
  const openTodos = todos.filter((t) => !t.completed).length;
  const unknownBlock = blocks.find((b) => blockTone(b, plans) === "unknown") ?? null;

  // 48 cells = 4 hours (09:00 -> 13:00), each cell = 5 minutes
  const startBase = blocks[0]?.start_utc_ms ?? 0;
  const cellStates = Array.from({ length: 48 }, (_, idx) => {
    const cellMid = startBase + (idx * 5 + 2.5) * 60_000;
    const hit = blocks.find((b) => cellMid >= b.start_utc_ms && cellMid < b.end_utc_ms);
    if (!hit) return "idle";
    return blockTone(hit, plans);
  });

  const submitCmd = (e: FormEvent) => {
    e.preventDefault();
    if (!cmd.trim()) return;
    onAddTodo(cmd, null);
    setCmd("");
  };

  return (
    <div className="wc-tele">
      {/* Crosshair corner ticks */}
      <span className="wc-tele-c tl" aria-hidden="true" />
      <span className="wc-tele-c tr" aria-hidden="true" />
      <span className="wc-tele-c bl" aria-hidden="true" />
      <span className="wc-tele-c br" aria-hidden="true" />

      <div className="wc-tele-head">
        <span className="wc-tele-sys">
          <i /> TRACKING // {widget.current_label} [{minutes(widget.segment_duration_ms)}M]
        </span>
        {onOpenMainPanel && (
          <button
            type="button"
            className="wc-tele-btn-icon"
            title="打开主面板"
            onClick={onOpenMainPanel}
          >
            <ArrowUpRight size={13} />
          </button>
        )}
      </div>

      <div className="wc-tele-hero">
        <div className="wc-tele-time tabular-nums">
          {String(total.hours).padStart(2, "0")}:{String(total.mins).padStart(2, "0")}
          <span>HRS</span>
        </div>
        <div className="wc-tele-kv">
          <div>
            <span>PROD</span>
            <b>{minutes(plans[0]?.today_ms ?? 0)}m</b>
          </div>
          <div>
            <span>INTV</span>
            <b>{minutes(plans[1]?.today_ms ?? 0)}m</b>
          </div>
          <div>
            <span>TODO</span>
            <b>{String(openTodos).padStart(2, "0")}</b>
          </div>
        </div>
      </div>

      {/* 48-cell 5m LED time matrix */}
      <div className="wc-tele-matrix-label">
        <span>09:00</span>
        <span>5M PULSE MATRIX · 4H WINDOW</span>
        <span>13:00</span>
      </div>
      <div className="wc-tele-matrix" aria-label="每 5 分钟活动矩阵">
        {cellStates.map((st, idx) => (
          <span key={idx} className={`wc-tele-cell is-${st}`} />
        ))}
      </div>

      {/* Alert strip + inline CLI input */}
      <div className="wc-tele-bottom">
        {unknownBlock && (
          <button
            type="button"
            className="wc-tele-warn"
            onClick={() => setShowUnk((v) => !v)}
          >
            ! UNFILED {minutes(summary.unidentified_ms)}M → RESOLVE
          </button>
        )}

        {showUnk && unknownBlock && (
          <div className="wc-tele-drawer">
            <div className="wc-tele-drawer-head">
              <span>ASSIGN {minutes(unknownBlock.duration_ms)}M</span>
              <button type="button" onClick={() => setShowUnk(false)}>
                <X size={12} />
              </button>
            </div>
            <CorrectionChips
              block={unknownBlock}
              plans={plans}
              onPick={(pid) => {
                onCorrectBlock(unknownBlock.block_key, pid);
                setShowUnk(false);
              }}
            />
          </div>
        )}

        <form className="wc-tele-cli" onSubmit={submitCmd}>
          <span className="wc-tele-prompt">&gt;</span>
          <input
            type="text"
            placeholder="add_todo 记一条待办..."
            value={cmd}
            onChange={(e) => setCmd(e.target.value)}
          />
          {cmd.trim() ? (
            <button type="submit">RUN</button>
          ) : (
            <span className="wc-tele-cursor" aria-hidden="true" />
          )}
        </form>
      </div>
    </div>
  );
}
