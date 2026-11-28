import { useState, type FormEvent } from "react";
import { ArrowUpRight, Plus, X } from "lucide-react";
import { formatDurationZh } from "../../types/ledger";
import { CorrectionChips } from "../ledger/CorrectionChips";
import { blockTone, minutes } from "../ledger/tone";
import type { WidgetConceptProps } from "./types";

/**
 * Concept 10: Zen Washi & Cinnabar Seal (东方宣纸竖排朱印帖)
 * Vertical calligraphy header + handmade washi tone + cinnabar red hanko seal + sumi ink strokes.
 */
export function ZenWashiWidget({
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

  const submitTodo = (e: FormEvent) => {
    e.preventDefault();
    if (!todoInput.trim()) return;
    onAddTodo(todoInput, null);
    setTodoInput("");
    setDrawer("none");
  };

  return (
    <div className="wc-zen">
      <div className="wc-zen-frame">
        {/* Left: serene ledger body */}
        <div className="wc-zen-body">
          <div className="wc-zen-top">
            <span className="wc-zen-now">此刻 · {widget.current_label} {minutes(widget.segment_duration_ms)}分</span>
            {onOpenMainPanel && (
              <button
                type="button"
                className="wc-zen-open"
                title="打开主面板"
                onClick={onOpenMainPanel}
              >
                <ArrowUpRight size={13} />
              </button>
            )}
          </div>

          <div className="wc-zen-kpi tabular-nums">
            <strong>{total.hours}</strong>
            <span>时</span>
            <strong>{total.mins}</strong>
            <span>分</span>
          </div>

          <div className="wc-zen-ink-rows">
            {plans.slice(0, 2).map((p, idx) => {
              const pct = Math.max(12, Math.round((p.today_ms / Math.max(1, summary.total_ms)) * 100));
              return (
                <div key={p.id} className="wc-zen-row">
                  <div className="wc-zen-row-meta">
                    <span>{p.name}</span>
                    <em className="tabular-nums">{minutes(p.today_ms)} 分</em>
                  </div>
                  <div className="wc-zen-brush-track">
                    <i className={`is-ink-${idx}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="wc-zen-foot">
            {unknownBlock ? (
              <button
                type="button"
                className="wc-zen-link is-red"
                onClick={() => setDrawer((d) => (d === "unknown" ? "none" : "unknown"))}
              >
                未归 {minutes(summary.unidentified_ms)}分
              </button>
            ) : (
              <span className="wc-zen-link">已清</span>
            )}
            <span className="wc-zen-dot">·</span>
            <button
              type="button"
              className="wc-zen-link"
              onClick={() => setDrawer((d) => (d === "todo" ? "none" : "todo"))}
            >
              <Plus size={11} /> 小记（{openTodos}）
            </button>
          </div>
        </div>

        {/* Right: vertical calligraphy spine + cinnabar hanko seal */}
        <div className="wc-zen-spine">
          <span className="wc-zen-vert">十一月廿八</span>
          <span className="wc-zen-seal" title="DriftGuard 记时印">
            记时
          </span>
        </div>
      </div>

      {drawer === "unknown" && unknownBlock && (
        <div className="wc-zen-drawer">
          <div className="wc-zen-drawer-head">
            <span>归入此段（{minutes(unknownBlock.duration_ms)} 分）</span>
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
        <form className="wc-zen-drawer" onSubmit={submitTodo}>
          <div className="wc-zen-input-row">
            <input
              type="text"
              autoFocus
              placeholder="随手记一笔..."
              value={todoInput}
              onChange={(e) => setTodoInput(e.target.value)}
            />
            <button type="submit">落笔</button>
          </div>
        </form>
      )}
    </div>
  );
}
