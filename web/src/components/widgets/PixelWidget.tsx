import { useState, type FormEvent } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { formatDurationZh } from "../../types/ledger";
import { CorrectionChips } from "../ledger/CorrectionChips";
import { blockTone, minutes } from "../ledger/tone";
import type { WidgetConceptProps } from "./types";

/**
 * Concept 09: Retro Game Boy DMG 4-Shade Olive Pixel Ledger
 * Authentic 4-color olive dot-matrix screen + DMG gray shell + burgundy A/B tactile action buttons.
 */
export function PixelWidget({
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

  const barBlocks = (ms: number) => {
    const filled = Math.min(8, Math.max(1, Math.round((ms / Math.max(1, summary.total_ms)) * 8)));
    return "█".repeat(filled) + "░".repeat(8 - filled);
  };

  const submitTodo = (e: FormEvent) => {
    e.preventDefault();
    if (!todoInput.trim()) return;
    onAddTodo(todoInput, null);
    setTodoInput("");
    setDrawer("none");
  };

  return (
    <div className="wc-dmg">
      <div className="wc-dmg-bezel">
        <div className="wc-dmg-bezel-top">
          <span className="wc-dmg-led">
            <i /> BATTERY
          </span>
          <span className="wc-dmg-title">DOT MATRIX LEDGER</span>
          {onOpenMainPanel && (
            <button
              type="button"
              className="wc-dmg-open"
              title="打开主面板"
              onClick={onOpenMainPanel}
            >
              <ArrowUpRight size={11} />
            </button>
          )}
        </div>

        {/* Olive 4-shade LCD */}
        <div className="wc-dmg-screen">
          <div className="wc-dmg-row-top">
            <span>▶ {widget.current_label}</span>
            <span>{minutes(widget.segment_duration_ms)}M</span>
          </div>

          <div className="wc-dmg-score tabular-nums">
            TIME {String(total.hours).padStart(2, "0")}:{String(total.mins).padStart(2, "0")}
          </div>

          <div className="wc-dmg-bars">
            <div>
              <span>P1 {plans[0]?.name.slice(0, 4)}</span>
              <b>{barBlocks(plans[0]?.today_ms ?? 0)}</b>
            </div>
            <div>
              <span>P2 {plans[1]?.name.slice(0, 4)}</span>
              <b>{barBlocks(plans[1]?.today_ms ?? 0)}</b>
            </div>
          </div>

          <div className="wc-dmg-status-line">
            <span>{unknownBlock ? `! UNFILED:${minutes(summary.unidentified_ms)}M` : "ALL FILED OK"}</span>
            <span>TODO:{openTodos}</span>
          </div>
        </div>
      </div>

      {/* Classic burgundy A / B buttons */}
      <div className="wc-dmg-controls">
        <span className="wc-dmg-brand">DRIFT BOY™</span>
        <div className="wc-dmg-ab">
          <button
            type="button"
            className="wc-dmg-btn"
            disabled={!unknownBlock}
            onClick={() => setDrawer((d) => (d === "unknown" ? "none" : "unknown"))}
          >
            <i>B</i>
            <span>归类</span>
          </button>
          <button
            type="button"
            className="wc-dmg-btn"
            onClick={() => setDrawer((d) => (d === "todo" ? "none" : "todo"))}
          >
            <i>A</i>
            <span>待办</span>
          </button>
        </div>
      </div>

      {drawer === "unknown" && unknownBlock && (
        <div className="wc-dmg-drawer">
          <div className="wc-dmg-drawer-head">
            <span>ASSIGN {minutes(unknownBlock.duration_ms)}M</span>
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
        <form className="wc-dmg-drawer" onSubmit={submitTodo}>
          <div className="wc-dmg-input-row">
            <input
              type="text"
              autoFocus
              placeholder="NEW TODO..."
              value={todoInput}
              onChange={(e) => setTodoInput(e.target.value)}
            />
            <button type="submit">A</button>
          </div>
        </form>
      )}
    </div>
  );
}
