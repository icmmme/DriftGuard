import { useState, type FormEvent } from "react";
import { ArrowUpRight, Plus, X } from "lucide-react";
import { formatDurationZh, formatLocalTime } from "../../types/ledger";
import { CorrectionChips } from "../ledger/CorrectionChips";
import { blockTone, minutes } from "../ledger/tone";
import type { WidgetConceptProps } from "./types";

/**
 * Concept 02: Swiss Grid Thermal Receipt
 * Zero border-radius, sharp 1px rules, vertical barcode timeline, Klein Blue ink stamp, sawtooth paper edge.
 */
export function ReceiptWidget({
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
  const openTodos = todos.filter((t) => !t.completed).length;
  const unknownBlock = blocks.find((b) => blockTone(b, plans) === "unknown") ?? null;

  const first = blocks[0]?.start_utc_ms ?? 0;
  const last = blocks[blocks.length - 1]?.end_utc_ms ?? 1;
  const span = Math.max(1, last - first);

  const submitTodo = (e: FormEvent) => {
    e.preventDefault();
    if (!todoInput.trim()) return;
    onAddTodo(todoInput, null);
    setTodoInput("");
    setDrawer("none");
  };

  return (
    <div className="wc-receipt">
      {/* Top archival header */}
      <div className="wc-rcp-head">
        <span>DRIFTGUARD / {summary.date}</span>
        <div className="wc-rcp-head-r">
          <span className="wc-rcp-stamp">LIVE · {widget.current_label}</span>
          {onOpenMainPanel && (
            <button
              type="button"
              className="wc-rcp-icon"
              title="打开主面板"
              onClick={onOpenMainPanel}
            >
              <ArrowUpRight size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Oversized Swiss typography hero */}
      <div className="wc-rcp-hero">
        <div className="wc-rcp-big tabular-nums">
          {total.hours}
          <em>H</em>
          {String(total.mins).padStart(2, "0")}
          <em>M</em>
        </div>
        <div className="wc-rcp-live-col">
          <span>NOW {minutes(widget.segment_duration_ms)}M</span>
          <span>IDLE {minutes(summary.possible_idle_ms)}M</span>
        </div>
      </div>

      {/* Barcode-like vertical slice timeline */}
      <div className="wc-rcp-barcode-wrap">
        <div className="wc-rcp-barcode" aria-label="时间条形码">
          {blocks.map((b) => {
            const left = ((b.start_utc_ms - first) / span) * 100;
            const width = Math.max(2, ((b.end_utc_ms - b.start_utc_ms) / span) * 100);
            const tone = blockTone(b, plans);
            return (
              <span
                key={b.block_key}
                className={`wc-rcp-bar is-${tone}`}
                style={{ left: `${left}%`, width: `${width}%` }}
                title={`${formatLocalTime(b.start_utc_ms)}–${formatLocalTime(b.end_utc_ms)}`}
              />
            );
          })}
        </div>
        <div className="wc-rcp-ticks">
          <span>{blocks[0] ? formatLocalTime(first) : "09:00"}</span>
          <span>TIME BARCODE</span>
          <span>{blocks[0] ? formatLocalTime(last) : "12:08"}</span>
        </div>
      </div>

      {/* Sharp itemized rows */}
      <div className="wc-rcp-rows">
        {plans.slice(0, 2).map((p, i) => (
          <div key={p.id} className="wc-rcp-row">
            <span className="wc-rcp-idx">0{i + 1}</span>
            <span className="wc-rcp-name">{p.name}</span>
            <span className="wc-rcp-dots" />
            <strong className="tabular-nums">{minutes(p.today_ms)}m</strong>
          </div>
        ))}
        <div className="wc-rcp-row is-muted">
          <span className="wc-rcp-idx">03</span>
          <span className="wc-rcp-name">日常 · 沟通协作</span>
          <span className="wc-rcp-dots" />
          <strong className="tabular-nums">8m</strong>
        </div>
      </div>

      {/* Footer stamp bar */}
      <div className="wc-rcp-foot">
        {unknownBlock ? (
          <button
            type="button"
            className="wc-rcp-alert-btn"
            onClick={() => setDrawer((d) => (d === "unknown" ? "none" : "unknown"))}
          >
            [ ! 待归类 {minutes(summary.unidentified_ms)}M ]
          </button>
        ) : (
          <span className="wc-rcp-ok">[ ALL FILED ✓ ]</span>
        )}

        <button
          type="button"
          className="wc-rcp-add-btn"
          onClick={() => setDrawer((d) => (d === "todo" ? "none" : "todo"))}
        >
          <Plus size={12} /> TODO ({openTodos})
        </button>
      </div>

      {drawer === "unknown" && unknownBlock && (
        <div className="wc-rcp-drawer">
          <div className="wc-rcp-drawer-head">
            <span>归类 {minutes(unknownBlock.duration_ms)} 分钟</span>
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
        <form className="wc-rcp-drawer" onSubmit={submitTodo}>
          <div className="wc-rcp-input-row">
            <input
              type="text"
              autoFocus
              placeholder="记一条待办..."
              value={todoInput}
              onChange={(e) => setTodoInput(e.target.value)}
            />
            <button type="submit">保存</button>
          </div>
        </form>
      )}
    </div>
  );
}
