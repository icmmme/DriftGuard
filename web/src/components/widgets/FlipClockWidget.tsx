import { useState, type FormEvent } from "react";
import { ArrowUpRight, Plus, X } from "lucide-react";
import { formatDurationZh } from "../../types/ledger";
import { CorrectionChips } from "../ledger/CorrectionChips";
import { blockTone, minutes } from "../ledger/tone";
import type { WidgetConceptProps } from "./types";

/**
 * Concept 08: Mechanical Split-Flap Desk Flip Clock (Twemco / Solari)
 * Tactile split-flap tiles with horizontal center hinge + brass indicator + understated desk plinth.
 */
export function FlipClockWidget({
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
  const openTodos = todos.filter((t) => !t.completed).length;
  const unknownBlock = blocks.find((b) => blockTone(b, plans) === "unknown") ?? null;

  const submitTodo = (e: FormEvent) => {
    e.preventDefault();
    if (!todoInput.trim()) return;
    onAddTodo(todoInput, null);
    setTodoInput("");
    setDrawer("none");
  };

  return (
    <div className="wc-flip">
      <div className="wc-flip-head">
        <span className="wc-flip-live">
          <i /> {widget.current_label} · {minutes(widget.segment_duration_ms)}m
        </span>
        <div className="wc-flip-head-r">
          <span className="wc-flip-date">{summary.date.slice(5)}</span>
          {onOpenMainPanel && (
            <button
              type="button"
              className="wc-flip-icon"
              title="打开主面板"
              onClick={onOpenMainPanel}
            >
              <ArrowUpRight size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Mechanical Split-Flap Tiles */}
      <div className="wc-flip-tiles" aria-label={`今日累计 ${hh} 时 ${mm} 分`}>
        <div className="wc-flap">
          <span className="wc-flap-unit">HR</span>
          <strong className="tabular-nums">{hh}</strong>
          <i className="wc-flap-split" aria-hidden="true" />
        </div>
        <div className="wc-flap">
          <span className="wc-flap-unit">MIN</span>
          <strong className="tabular-nums">{mm}</strong>
          <i className="wc-flap-split" aria-hidden="true" />
        </div>
        <div className="wc-flap wc-flap-sub">
          <span className="wc-flap-unit">TOP</span>
          <div className="wc-flap-mini-list">
            <span>{plans[0]?.name.slice(0, 4)}</span>
            <b>{minutes(plans[0]?.today_ms ?? 0)}m</b>
            <span>{plans[1]?.name.slice(0, 4)}</span>
            <b>{minutes(plans[1]?.today_ms ?? 0)}m</b>
          </div>
          <i className="wc-flap-split" aria-hidden="true" />
        </div>
      </div>

      {/* Brass mechanical footer bar */}
      <div className="wc-flip-foot">
        {unknownBlock ? (
          <button
            type="button"
            className="wc-flip-tab is-brass"
            onClick={() => setDrawer((d) => (d === "unknown" ? "none" : "unknown"))}
          >
            待归类 {minutes(summary.unidentified_ms)}m ›
          </button>
        ) : (
          <span className="wc-flip-tab is-done">账目已清 ✓</span>
        )}
        <button
          type="button"
          className="wc-flip-tab"
          onClick={() => setDrawer((d) => (d === "todo" ? "none" : "todo"))}
        >
          <Plus size={12} /> 便签 {openTodos}
        </button>
      </div>

      {drawer === "unknown" && unknownBlock && (
        <div className="wc-flip-drawer">
          <div className="wc-flip-drawer-head">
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
        <form className="wc-flip-drawer" onSubmit={submitTodo}>
          <div className="wc-flip-input-row">
            <input
              type="text"
              autoFocus
              placeholder="记一条便签..."
              value={todoInput}
              onChange={(e) => setTodoInput(e.target.value)}
            />
            <button type="submit">存</button>
          </div>
        </form>
      )}
    </div>
  );
}
