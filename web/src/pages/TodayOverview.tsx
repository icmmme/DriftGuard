import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { CorrectionChips } from "../components/ledger/CorrectionChips";
import { FocusHeatmap } from "../components/ledger/FocusHeatmap";
import {
  blockLabel,
  blockTone,
  minutes,
  planToneByIndex,
  routineLabel,
  type Tone,
} from "../components/ledger/tone";
import type {
  ActivityBreakdownItemDto,
  BuiltBlockDto,
  DailySummaryDto,
  HeatmapDayDto,
  OutboundLogDto,
  PlanDto,
} from "../types/ledger";
import { formatDurationZh, formatLocalTime, sourceLabel } from "../types/ledger";

interface TodayOverviewProps {
  summary: DailySummaryDto;
  plans: PlanDto[];
  blocks: BuiltBlockDto[];
  activities: ActivityBreakdownItemDto[];
  heatmap: HeatmapDayDto[];
  outboundLogs: OutboundLogDto[];
  filterPlanId: string | null;
  onClearFilter: () => void;
  onCorrectBlock: (blockKey: string | string[], planId: string) => void;
}

type DetailTab = "activities" | "timeline";

function activityTone(item: ActivityBreakdownItemDto, plans: PlanDto[]): Tone {
  if (item.is_unidentified || item.plan_id === "unidentified") return "unknown";
  if (item.plan_id === "blacklisted") return "private";
  const idx = plans.findIndex((p) => p.id === item.plan_id);
  return idx >= 0 ? planToneByIndex(idx) : "routine";
}

function activityBadgeLabel(item: ActivityBreakdownItemDto, plans: PlanDto[]): string {
  if (item.is_unidentified || item.plan_id === "unidentified") return "其他窗口";
  if (item.plan_id === "blacklisted") return "仅计时";
  const found = plans.find((p) => p.id === item.plan_id);
  return found ? found.name : routineLabel(item.plan_name);
}

function formatEditorialDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const weekday = d.toLocaleDateString("en-US", { weekday: "long" });
  const monthDay = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${weekday} · ${monthDay}`;
}

export function TodayOverview({
  summary,
  plans,
  blocks,
  activities,
  heatmap,
  outboundLogs,
  filterPlanId,
  onClearFilter,
  onCorrectBlock,
}: TodayOverviewProps) {
  const [detailTab, setDetailTab] = useState<DetailTab>("activities");
  const [dialMode, setDialMode] = useState<"focus" | "total">("focus");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [classifyingActId, setClassifyingActId] = useState<string | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const selectedRow = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (detailTab === "timeline" && selectedKey) {
      selectedRow.current?.scrollIntoView({ block: "nearest" });
    }
  }, [detailTab, selectedKey]);

  const total = formatDurationZh(summary.total_ms);
  const planTotalMs = plans.reduce((acc, p) => acc + p.today_ms, 0);
  const focused = formatDurationZh(planTotalMs);
  const focusPct = summary.total_ms > 0 ? Math.round((planTotalMs / summary.total_ms) * 100) : 0;

  const filteredActivities = [...activities]
    .filter((item) => {
      if (!filterPlanId) return true;
      if (filterPlanId === "__routine__") {
        return !plans.some((p) => p.id === item.plan_id);
      }
      return item.plan_id === filterPlanId;
    })
    .sort((a, b) => b.duration_ms - a.duration_ms);

  const orderedBlocks = [...blocks]
    .filter((b) => {
      if (!filterPlanId) return true;
      const primary = b.attributions[0]?.plan_id ?? "";
      if (filterPlanId === "__routine__") {
        return !plans.some((p) => p.id === primary);
      }
      return primary === filterPlanId;
    })
    .sort((a, b) => b.end_utc_ms - a.end_utc_ms);

  const flowBlocks = [...blocks].filter((b) => !b.is_idle && b.duration_ms > 0);
  const activeFilterName =
    filterPlanId === "__routine__"
      ? "日常活动"
      : plans.find((p) => p.id === filterPlanId)?.name ?? null;

  return (
    <div className="ed-page-stack">
      <header className="ed-header">
        <div>
          <div className="ed-kicker">{formatEditorialDate(summary.date)}</div>
          <h2 className="ed-title">Today’s Ledger</h2>
          <div className="ed-metrics">
            <div className="ed-metric">
              <strong className="tabular-nums">{total.text}</strong>
              <span>Total</span>
            </div>
            <div className="ed-metric">
              <strong className="tabular-nums">{focused.text}</strong>
              <span>Focused</span>
            </div>
            <div className="ed-metric">
              <strong>{outboundLogs.length === 0 ? "Local" : `${outboundLogs.length} 次`}</strong>
              <span>Privacy</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          className="arc-dial-card"
          title="点击切换表盘指标"
          onClick={() => setDialMode((m) => (m === "focus" ? "total" : "focus"))}
        >
          <span className="arc-knob">
            <strong className="tabular-nums">
              {dialMode === "focus" ? `${focusPct}%` : `${(summary.total_ms / 3_600_000).toFixed(1)}h`}
            </strong>
            <small>{dialMode === "focus" ? "FOCUS" : "TOTAL"}</small>
          </span>
        </button>
      </header>

      {/* Proportional Flow Bar with Hourly Ruler */}
      <div className="ed-flow-wrap">
        <div className="ed-flow-bar">
          {flowBlocks.length === 0 ? (
            <i className="tone-routine" style={{ flex: 1, opacity: 0.25 }} />
          ) : (
            flowBlocks.map((b) => {
              const tone = blockTone(b, plans);
              return (
                <i
                  key={b.block_key}
                  className={`ed-flow-seg tone-${tone}`}
                  style={{ flex: Math.max(1, b.duration_ms) }}
                  title={`${formatLocalTime(b.start_utc_ms)}–${formatLocalTime(b.end_utc_ms)} · ${blockLabel(b, plans, false)} (${minutes(b.duration_ms)}m)`}
                  onClick={() => {
                    setSelectedKey(b.block_key);
                    setDetailTab("timeline");
                  }}
                />
              );
            })
          )}
        </div>
        <div className="ed-ruler">
          <span>09:00</span>
          <span>12:00</span>
          <span>15:00</span>
          <span>18:00</span>
        </div>
      </div>

      {/* Activity List */}
      <section>
        <div className="ed-list-head">
          <div className="ed-list-head-left">
            <span>{activeFilterName ? `Activity · ${activeFilterName}` : "Activity"}</span>
            {activeFilterName && (
              <button type="button" className="ed-clear-filter" onClick={onClearFilter}>
                显示全部
              </button>
            )}
          </div>
          <div className="arc-seg" role="tablist" aria-label="记录视图">
            <button
              type="button"
              role="tab"
              aria-selected={detailTab === "activities"}
              className={detailTab === "activities" ? "on" : ""}
              onClick={() => setDetailTab("activities")}
            >
              By App
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={detailTab === "timeline"}
              className={detailTab === "timeline" ? "on" : ""}
              onClick={() => setDetailTab("timeline")}
            >
              Timeline
            </button>
          </div>
        </div>

        {detailTab === "activities" ? (
          <div className="ed-rows">
            {filteredActivities.length === 0 ? (
              <div className="ed-empty">暂无匹配的电脑活动记录，使用电脑几秒后会自动出现。</div>
            ) : (
              filteredActivities.map((item) => {
                const tone = activityTone(item, plans);
                const badge = activityBadgeLabel(item, plans);
                const keys = new Set(item.block_keys ?? [item.block_key]);
                const linked = blocks.filter(
                  (b) => keys.has(b.block_key) && !b.is_blacklisted && !b.is_idle
                );
                const wholeBlocks =
                  linked.length === keys.size &&
                  linked.reduce((sum, b) => sum + b.duration_ms, 0) === item.duration_ms;
                const linkedBlock = linked[0];
                const isClassifying = classifyingActId === item.id;
                const dur = formatDurationZh(item.duration_ms);

                return (
                  <div key={item.id} className="ed-row-group">
                    <div className="ed-row">
                      <span className={`ed-dot tone-${tone}`} />
                      <span className="ed-row-app">
                        {item.app}
                        {item.detail ? <small> · {item.detail}</small> : null}
                      </span>
                      <span className="ed-row-tag">{badge}</span>
                      <div className="ed-row-right">
                        {linkedBlock && plans.length > 0 && (
                          <button
                            type="button"
                            className="arc-fix-btn"
                            onClick={() => setClassifyingActId(isClassifying ? null : item.id)}
                          >
                            {isClassifying ? "收起" : "归类"}
                          </button>
                        )}
                        <span>{dur.text}</span>
                      </div>
                    </div>

                    {isClassifying && linkedBlock && (
                      <div className="ed-inline-fix">
                        {wholeBlocks ? (
                          <>
                            <span className="muted-text">
                              将 {linked.length} 段（{dur.text}）归入：
                            </span>
                            <CorrectionChips
                              block={linkedBlock}
                              plans={plans}
                              onPick={(planId) => {
                                onCorrectBlock([...keys], planId);
                                setClassifyingActId(null);
                              }}
                            />
                          </>
                        ) : (
                          <>
                            <span className="muted-text">该事务与其他活动共用时段，查看整段：</span>
                            {linked.map((b) => (
                              <button
                                key={b.block_key}
                                type="button"
                                className="dg-chip"
                                onClick={() => {
                                  setDetailTab("timeline");
                                  setSelectedKey(b.block_key);
                                  setClassifyingActId(null);
                                }}
                              >
                                {formatLocalTime(b.start_utc_ms)}–{formatLocalTime(b.end_utc_ms)} ·{" "}
                                {formatDurationZh(b.duration_ms).text}
                              </button>
                            ))}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="ed-rows">
            {orderedBlocks.map((b) => {
              const tone = blockTone(b, plans);
              const isSelected = selectedKey === b.block_key;
              const primary = b.attributions[0];
              const dur = formatDurationZh(b.duration_ms);
              return (
                <div
                  key={b.block_key}
                  ref={isSelected ? selectedRow : undefined}
                  className="ed-row-group"
                >
                  <div
                    className={`ed-row${isSelected ? " is-selected" : ""}`}
                    onClick={() => setSelectedKey(isSelected ? null : b.block_key)}
                  >
                    <span className={`ed-dot tone-${tone}`} />
                    <span className="ed-row-app">
                      <span className="tabular-nums">
                        {formatLocalTime(b.start_utc_ms)}–{formatLocalTime(b.end_utc_ms)}
                      </span>
                      {primary?.evidence ? <small> · {primary.evidence}</small> : null}
                    </span>
                    <span className="ed-row-tag">
                      {blockLabel(b, plans, false)}
                      {primary ? ` · ${sourceLabel(primary.source)}` : ""}
                    </span>
                    <div className="ed-row-right">
                      <span>{dur.text}</span>
                    </div>
                  </div>
                  {isSelected && !b.is_idle && !b.is_blacklisted && plans.length > 0 && (
                    <div className="ed-inline-fix">
                      <span className="muted-text">改归入：</span>
                      <CorrectionChips
                        block={b}
                        plans={plans}
                        onPick={(planId) => onCorrectBlock(b.block_key, planId)}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Collapsible 24-Week Focus Heatmap (Progressive Disclosure) */}
      <div className="ed-heatmap-fold">
        <button
          type="button"
          className="ed-fold-toggle"
          aria-expanded={showHeatmap}
          onClick={() => setShowHeatmap((v) => !v)}
        >
          {showHeatmap ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <span>Focus Trend · 近 24 周投入热力图</span>
        </button>
        {showHeatmap && (
          <div className="ed-heatmap-body">
            <FocusHeatmap days={heatmap} plans={plans} todayIso={summary.date} />
          </div>
        )}
      </div>
    </div>
  );
}
