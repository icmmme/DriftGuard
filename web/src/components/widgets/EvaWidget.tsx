import { useState, type FormEvent } from "react";
import { ArrowUpRight, Plus, X } from "lucide-react";
import { formatDurationZh } from "../../types/ledger";
import { CorrectionChips } from "../ledger/CorrectionChips";
import { blockTone, minutes } from "../ledger/tone";
import type { WidgetConceptProps } from "./types";

/**
 * Concept 07: EVA / NERV MAGI Tactical Monitor
 * Pitch black + NERV amber-orange & crimson + hazard stripes + 3 MAGI hex status cells + chamfered frame.
 */
export function EvaWidget({
  summary,
  blocks,
  plans,
  todos,
  widget,
  onCorrectBlock,
  onAddTodo,
  onOpenMainPanel,
}: WidgetConceptProps) {
  const [drawer, setDrawer] = useState<"none" | "todo" | "unknown">("none");
  const [todoInput, setTodoInput] = useState("");

  const total = formatDurationZh(summary.total_ms);
  const hh = String(total.hours).padStart(2, "0");
  const mm = String(total.mins).padStart(2, "0");
  const nowMins = minutes(widget.segment_duration_ms);
  const openTodos = todos.filter((t) => !t.completed).length;
  const unknownBlock = blocks.find((b) => blockTone(b, plans) === "unknown") ?? null;

  const prodPct = Math.round(((plans[0]?.today_ms ?? 0) / Math.max(1, summary.total_ms)) * 100);
  const intvPct = Math.round(((plans[1]?.today_ms ?? 0) / Math.max(1, summary.total_ms)) * 100);

  const submitTodo = (e: FormEvent) => {
    e.preventDefault();
    if (!todoInput.trim()) return;
    onAddTodo(todoInput, null);
    setTodoInput("");
    setDrawer("none");
  };

  return (
    <div className="wc-eva">
      {/* Top hazard stripe */}
      <div className="wc-eva-hazard" aria-hidden="true" />

      <div className="wc-eva-inner">
        <div className="wc-eva-head">
          <div className="wc-eva-tag-group">
            <span className="wc-eva-badge">MAGI · 01</span>
            <span className="wc-eva-state">内部电源 // ACTIVE</span>
          </div>
          {onOpenMainPanel && (
            <button
              type="button"
              className="wc-eva-open"
              title="打开主面板"
              onClick={onOpenMainPanel}
            >
              <ArrowUpRight size={12} />
            </button>
          )}
        </div>

        {/* Main telemetry block */}
        <div className="wc-eva-main">
          <div className="wc-eva-left">
            <div className="wc-eva-jp">活动经过时间</div>
            <div className="wc-eva-clock tabular-nums">
              {hh}
              <span>:</span>
              {mm}
              <small>:00</small>
            </div>
            <div className="wc-eva-live-bar">
              <i />
              <span>SYNC: {widget.current_label}</span>
              <b>{nowMins}M</b>
            </div>
          </div>

          {/* MAGI 3-node hex cluster */}
          <div className="wc-eva-magi" aria-label="MAGI 节点分布">
            <div className="wc-eva-hex is-ok">
              <span>M-1</span>
              <b>{prodPct}%</b>
            </div>
            <div className="wc-eva-hex is-cyan">
              <span>B-2</span>
              <b>{intvPct}%</b>
            </div>
            <button
              type="button"
              className={`wc-eva-hex ${unknownBlock ? "is-alert" : "is-calm"}`}
              disabled={!unknownBlock}
              onClick={() => setDrawer((d) => (d === "unknown" ? "none" : "unknown"))}
              title={unknownBlock ? "点击处理待归类时段" : "无未知时段"}
            >
              <span>C-3</span>
              <b>{unknownBlock ? `${minutes(summary.unidentified_ms)}m` : "OK"}</b>
            </button>
          </div>
        </div>

        {/* Bottom alert / command strip */}
        <div className="wc-eva-foot">
          {unknownBlock ? (
            <button
              type="button"
              className="wc-eva-alert-strip"
              onClick={() => setDrawer((d) => (d === "unknown" ? "none" : "unknown"))}
            >
              <span>PATTERN: UNKNOWN</span>
              <b>{minutes(summary.unidentified_ms)}M ›</b>
            </button>
          ) : (
            <div className="wc-eva-ok-strip">PATTERN: ALL CLEAR</div>
          )}

          <button
            type="button"
            className="wc-eva-entry-btn"
            onClick={() => setDrawer((d) => (d === "todo" ? "none" : "todo"))}
          >
            <Plus size={12} /> ENTRY [{openTodos}]
          </button>
        </div>

        {drawer === "unknown" && unknownBlock && (
          <div className="wc-eva-drawer">
            <div className="wc-eva-drawer-head">
              <span>IDENTIFY TARGET · {minutes(unknownBlock.duration_ms)}M</span>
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
          <form className="wc-eva-drawer" onSubmit={submitTodo}>
            <div className="wc-eva-input-row">
              <input
                type="text"
                autoFocus
                placeholder="MAGI LOG ENTRY..."
                value={todoInput}
                onChange={(e) => setTodoInput(e.target.value)}
              />
              <button type="submit">EXEC</button>
            </div>
          </form>
        )}
      </div>

      {/* Bottom hazard stripe */}
      <div className="wc-eva-hazard" aria-hidden="true" />
    </div>
  );
}
