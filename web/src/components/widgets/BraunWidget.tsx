import { useState, type FormEvent } from "react";
import { ArrowUpRight, Plus, X } from "lucide-react";
import { formatDurationZh } from "../../types/ledger";
import { CorrectionChips } from "../ledger/CorrectionChips";
import { blockTone, minutes } from "../ledger/tone";
import type { WidgetConceptProps } from "./types";

/**
 * Concept 01: Braun / Teenage Engineering Hardware Instrument
 * Matte anodized aluminum shell + recessed dark phosphor LCD + tactile safety-orange keycap.
 */
export function BraunWidget({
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

  // 20 physical LED bar segments representing today's distribution
  const prodPct = Math.round(((plans[0]?.today_ms ?? 0) / Math.max(1, summary.total_ms)) * 20);
  const intvPct = Math.round(((plans[1]?.today_ms ?? 0) / Math.max(1, summary.total_ms)) * 20);
  const unkPct = summary.unidentified_ms > 0 ? Math.max(1, Math.round((summary.unidentified_ms / Math.max(1, summary.total_ms)) * 20)) : 0;

  const submitTodo = (e: FormEvent) => {
    e.preventDefault();
    if (!todoInput.trim()) return;
    onAddTodo(todoInput, null);
    setTodoInput("");
    setDrawer("none");
  };

  return (
    <div className="wc-braun">
      {/* Top chassis bar with speaker grille dots & serial stamp */}
      <div className="wc-braun-top">
        <div className="wc-braun-grille" aria-hidden="true">
          {Array.from({ length: 12 }).map((_, i) => (
            <i key={i} />
          ))}
        </div>
        <span className="wc-braun-model">DG-01 FIELD LEDGER</span>
        {onOpenMainPanel && (
          <button
            type="button"
            className="wc-braun-screw-btn"
            title="打开主面板"
            onClick={onOpenMainPanel}
          >
            <ArrowUpRight size={12} />
          </button>
        )}
      </div>

      {/* Recessed matte-black LCD viewport */}
      <div className="wc-braun-lcd">
        <div className="wc-braun-lcd-meta">
          <span className="wc-braun-rec">
            <i /> REC · {widget.current_label}
          </span>
          <span>{nowMins}M</span>
        </div>

        <div className="wc-braun-lcd-main">
          <div className="wc-braun-digits">
            {hh}
            <span className="wc-braun-colon">:</span>
            {mm}
          </div>
          <div className="wc-braun-subcol">
            <span>{plans[0]?.name.slice(0, 4)} {minutes(plans[0]?.today_ms ?? 0)}M</span>
            <span>{plans[1]?.name.slice(0, 4)} {minutes(plans[1]?.today_ms ?? 0)}M</span>
          </div>
        </div>

        {/* 20-cell hardware meter */}
        <div className="wc-braun-meter" aria-hidden="true">
          {Array.from({ length: 20 }).map((_, i) => {
            let cls = "";
            if (i < prodPct) cls = "is-a";
            else if (i < prodPct + intvPct) cls = "is-b";
            else if (i < prodPct + intvPct + unkPct) cls = "is-u";
            else if (i < 20) cls = "is-dim";
            return <span key={i} className={cls} />;
          })}
        </div>
      </div>

      {/* Tactile hardware keycaps */}
      <div className="wc-braun-keys">
        <button
          type="button"
          className={`wc-braun-key${drawer === "unknown" ? " is-pressed" : ""}`}
          disabled={!unknownBlock}
          onClick={() => setDrawer((d) => (d === "unknown" ? "none" : "unknown"))}
        >
          <span className="wc-braun-key-sub">UNFILED</span>
          <strong>{summary.unidentified_ms > 0 ? `${minutes(summary.unidentified_ms)}m ?` : "0m OK"}</strong>
        </button>

        <div className="wc-braun-key wc-braun-key-info">
          <span className="wc-braun-key-sub">TODOS</span>
          <strong>{String(openTodos).padStart(2, "0")}</strong>
        </div>

        <button
          type="button"
          className={`wc-braun-key wc-braun-key-orange${drawer === "todo" ? " is-pressed" : ""}`}
          onClick={() => setDrawer((d) => (d === "todo" ? "none" : "todo"))}
        >
          <Plus size={16} strokeWidth={2.5} />
          <span>MEMO</span>
        </button>
      </div>

      {drawer === "unknown" && unknownBlock && (
        <div className="wc-braun-drawer">
          <div className="wc-braun-drawer-head">
            <span>ASSIGN {minutes(unknownBlock.duration_ms)}M BLOCK</span>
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
        <form className="wc-braun-drawer" onSubmit={submitTodo}>
          <div className="wc-braun-input-row">
            <input
              type="text"
              autoFocus
              placeholder="TYPE MEMO + ENTER"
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
