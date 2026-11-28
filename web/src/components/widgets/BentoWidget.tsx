import { useState, type FormEvent } from "react";
import { ArrowUpRight, Check, Plus, X } from "lucide-react";
import { formatDurationZh } from "../../types/ledger";
import { CorrectionChips } from "../ledger/CorrectionChips";
import { blockTone, minutes } from "../ledger/tone";
import type { WidgetConceptProps } from "./types";

/**
 * Concept 06: Bauhaus / Neo-Editorial Pop Color-Block Mosaic
 * 4 interlocking bold geometric tiles framed by crisp 1.5px ink lines.
 */
export function BentoWidget({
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
    <div className="wc-bento">
      <div className="wc-bento-grid">
        {/* Tile 1: Butter Yellow Hero KPI */}
        <div className="wc-bento-tile is-yellow">
          <div className="wc-bento-eyebrow">TODAY · {summary.date.slice(5)}</div>
          <div className="wc-bento-big tabular-nums">
            {total.hours}
            <small>h</small>
            {String(total.mins).padStart(2, "0")}
          </div>
          <div className="wc-bento-sub">{plans[0]?.name} {minutes(plans[0]?.today_ms ?? 0)}m</div>
        </div>

        {/* Tile 2: Cobalt Blue Live Session */}
        <div className="wc-bento-tile is-cobalt">
          <div className="wc-bento-tile-head">
            <span className="wc-bento-eyebrow">NOW</span>
            {onOpenMainPanel && (
              <button
                type="button"
                className="wc-bento-open"
                title="打开主面板"
                onClick={onOpenMainPanel}
              >
                <ArrowUpRight size={13} />
              </button>
            )}
          </div>
          <strong className="wc-bento-live-name">{widget.current_label}</strong>
          <div className="wc-bento-live-min tabular-nums">
            {minutes(widget.segment_duration_ms)} 分
          </div>
        </div>

        {/* Tile 3: Coral Unclassified Alert (or Matcha Done) */}
        {unknownBlock ? (
          <button
            type="button"
            className="wc-bento-tile is-coral"
            onClick={() => setDrawer((d) => (d === "unknown" ? "none" : "unknown"))}
          >
            <span className="wc-bento-eyebrow">待归类</span>
            <strong className="wc-bento-tile-num tabular-nums">
              {minutes(summary.unidentified_ms)} 分 →
            </strong>
          </button>
        ) : (
          <div className="wc-bento-tile is-matcha">
            <span className="wc-bento-eyebrow">账目</span>
            <strong className="wc-bento-tile-num">
              <Check size={14} /> 已清零
            </strong>
          </div>
        )}

        {/* Tile 4: Cream Quick Todo */}
        <button
          type="button"
          className="wc-bento-tile is-cream"
          onClick={() => setDrawer((d) => (d === "todo" ? "none" : "todo"))}
        >
          <span className="wc-bento-eyebrow">TODO · {openTodos}</span>
          <strong className="wc-bento-tile-num">
            <Plus size={14} /> 记一条
          </strong>
        </button>
      </div>

      {drawer === "unknown" && unknownBlock && (
        <div className="wc-bento-drawer">
          <div className="wc-bento-drawer-head">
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
        <form className="wc-bento-drawer" onSubmit={submitTodo}>
          <div className="wc-bento-input-row">
            <input
              type="text"
              autoFocus
              placeholder="输入待办，回车保存"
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
