import { useId, useState, type FormEvent } from "react";
import { ArrowUpRight, Plus, Sparkles, X } from "lucide-react";
import { formatDurationZh } from "../../types/ledger";
import { CorrectionChips } from "../ledger/CorrectionChips";
import { blockTone, minutes } from "../ledger/tone";
import type { WidgetConceptProps } from "./types";

/**
 * Concept 03: Prism Aura (Grainient.supply + VisionOS Live Activity)
 * Organic multi-stop mesh gradient + inline SVG film grain + luminous glass capsule.
 */
export function PrismWidget({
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
  const noiseId = useId().replace(/:/g, "");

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
    <div className="wc-prism">
      {/* Subtle film grain overlay (offline SVG filter) */}
      <svg className="wc-prism-grain" aria-hidden="true">
        <filter id={noiseId}>
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#${noiseId})`} />
      </svg>

      <div className="wc-prism-content">
        <div className="wc-prism-top">
          <span className="wc-prism-live">
            <i />
            {widget.current_label} · {minutes(widget.segment_duration_ms)}m
          </span>
          {onOpenMainPanel && (
            <button
              type="button"
              className="wc-prism-icon"
              title="打开主面板"
              onClick={onOpenMainPanel}
            >
              <ArrowUpRight size={14} />
            </button>
          )}
        </div>

        <div className="wc-prism-hero">
          <div className="wc-prism-num tabular-nums">
            {total.hours}
            <small>:</small>
            {String(total.mins).padStart(2, "0")}
          </div>
          <div className="wc-prism-caption">
            <span>今日专注</span>
            <small>{summary.date.slice(5).replace("-", " / ")}</small>
          </div>
        </div>

        {/* Translucent glowing proportion ribbon */}
        <div className="wc-prism-ribbon" aria-hidden="true">
          {plans.slice(0, 2).map((p, idx) => (
            <span
              key={p.id}
              className={`wc-prism-seg is-p${idx}`}
              style={{ flex: Math.max(1, p.today_ms) }}
              title={`${p.name} ${minutes(p.today_ms)} 分`}
            />
          ))}
          {summary.unidentified_ms > 0 && (
            <span
              className="wc-prism-seg is-unk"
              style={{ flex: summary.unidentified_ms }}
              title={`待归类 ${minutes(summary.unidentified_ms)} 分`}
            />
          )}
        </div>

        <div className="wc-prism-chips-row">
          {plans.slice(0, 2).map((p, idx) => (
            <span key={p.id} className="wc-prism-stat">
              <i className={`is-p${idx}`} />
              {p.name} <b>{minutes(p.today_ms)}m</b>
            </span>
          ))}
        </div>

        <div className="wc-prism-actions">
          {unknownBlock ? (
            <button
              type="button"
              className="wc-prism-pill is-warn"
              onClick={() => setDrawer((d) => (d === "unknown" ? "none" : "unknown"))}
            >
              <Sparkles size={12} /> 待归类 {minutes(summary.unidentified_ms)}m
            </button>
          ) : (
            <span className="wc-prism-pill is-calm">已全部归类 ✓</span>
          )}

          <button
            type="button"
            className="wc-prism-pill"
            onClick={() => setDrawer((d) => (d === "todo" ? "none" : "todo"))}
          >
            <Plus size={13} /> 记待办 · {openTodos}
          </button>
        </div>

        {drawer === "unknown" && unknownBlock && (
          <div className="wc-prism-drawer">
            <div className="wc-prism-drawer-head">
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
          <form className="wc-prism-drawer" onSubmit={submitTodo}>
            <div className="wc-prism-input-row">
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
    </div>
  );
}
