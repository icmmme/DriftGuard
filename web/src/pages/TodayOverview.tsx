import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { CorrectionChips } from "../components/ledger/CorrectionChips";
import { FocusHeatmap } from "../components/ledger/FocusHeatmap";
import {
  blockFilterId,
  blockLabel,
  blockTone,
  FILTER_BLACKLISTED,
  FILTER_ROUTINE,
  FILTER_UNIDENTIFIED,
  isBlacklistedPlanId,
  isUnidentifiedPlanId,
  matchBlockForFilter,
  matchesActivityFilter,
  minutes,
  planToneByIndex,
  routineLabel,
  type Tone,
} from "../components/ledger/tone";
import type {
  ActivityBreakdownItemDto,
  AttributionDto,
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
  onSelectFilter: (planId: string | null) => void;
  onClearFilter: () => void;
  onCorrectBlock: (blockKey: string | string[], planId: string) => void;
}

type DetailTab = "activities" | "timeline";

interface RulerTick {
  key: string;
  label: string;
  pct: number;
  edge: "start" | "mid" | "end";
}

interface AppActivityGroup {
  app: string;
  items: ActivityBreakdownItemDto[];
  totalMs: number;
  primaryTone: Tone;
  tagLabel: string;
}

function activityTone(item: ActivityBreakdownItemDto, plans: PlanDto[]): Tone {
  if (isBlacklistedPlanId(item.plan_id)) return "private";
  if (item.is_unidentified || isUnidentifiedPlanId(item.plan_id)) return "unknown";
  const idx = plans.findIndex((p) => p.id === item.plan_id);
  return idx >= 0 ? planToneByIndex(idx) : "routine";
}

function activityBadgeLabel(item: ActivityBreakdownItemDto, plans: PlanDto[]): string {
  if (isBlacklistedPlanId(item.plan_id)) return "仅计时";
  if (item.is_unidentified || isUnidentifiedPlanId(item.plan_id)) return "待归类";
  const found = plans.find((p) => p.id === item.plan_id);
  return found ? found.name : routineLabel(item.plan_name);
}

function attributionTone(
  block: BuiltBlockDto,
  attr: AttributionDto | undefined,
  plans: PlanDto[]
): Tone {
  if (block.is_blacklisted || (attr && isBlacklistedPlanId(attr.plan_id))) return "private";
  if (!attr || isUnidentifiedPlanId(attr.plan_id) || (block.unidentified && block.attributions.length <= 1)) {
    return "unknown";
  }
  const idx = plans.findIndex((p) => p.id === attr.plan_id);
  return idx >= 0 ? planToneByIndex(idx) : "routine";
}

function attributionLabel(
  block: BuiltBlockDto,
  attr: AttributionDto | undefined,
  plans: PlanDto[]
): string {
  if (block.is_blacklisted || (attr && isBlacklistedPlanId(attr.plan_id))) return "仅计时";
  if (!attr || isUnidentifiedPlanId(attr.plan_id) || (block.unidentified && block.attributions.length <= 1)) {
    return "待归类";
  }
  const found = plans.find((p) => p.id === attr.plan_id);
  return found ? found.name : routineLabel(attr.plan_name);
}

function formatEditorialDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const weekday = d.toLocaleDateString("en-US", { weekday: "long" });
  const monthDay = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${weekday} · ${monthDay}`;
}

function localDateIso(utcMs: number): string {
  const d = new Date(utcMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function floorToLocalHour(utcMs: number): number {
  const d = new Date(utcMs);
  d.setMinutes(0, 0, 0);
  return d.getTime();
}

function ceilToLocalHour(utcMs: number): number {
  const d = new Date(utcMs);
  if (d.getMinutes() === 0 && d.getSeconds() === 0 && d.getMilliseconds() === 0) {
    return d.getTime();
  }
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return d.getTime();
}

function formatRulerHour(utcMs: number, rangeStart: number): string {
  const d = new Date(utcMs);
  if (utcMs > rangeStart && d.getHours() === 0 && d.getMinutes() === 0) {
    return "24:00";
  }
  return formatLocalTime(utcMs);
}

export function computeFlowTimeline(
  flowBlocks: BuiltBlockDto[],
  summaryDate: string,
  nowMs = Date.now()
): { rangeStart: number; rangeEnd: number; rangeSpan: number; ticks: RulerTick[] } {
  if (flowBlocks.length === 0) {
    return {
      rangeStart: 0,
      rangeEnd: 1,
      rangeSpan: 1,
      ticks: [
        { key: "09:00", label: "09:00", pct: 0, edge: "start" },
        { key: "12:00", label: "12:00", pct: 33.333, edge: "mid" },
        { key: "15:00", label: "15:00", pct: 66.667, edge: "mid" },
        { key: "18:00", label: "18:00", pct: 100, edge: "end" },
      ],
    };
  }

  const earliestStart = Math.min(...flowBlocks.map((b) => b.start_utc_ms));
  const latestEnd = Math.max(...flowBlocks.map((b) => b.end_utc_ms));
  const isToday = localDateIso(nowMs) === summaryDate;
  const effectiveEnd = isToday ? Math.max(latestEnd, nowMs) : latestEnd;

  const rangeStart = floorToLocalHour(earliestStart);
  const rangeEnd = Math.max(rangeStart + 3_600_000, ceilToLocalHour(effectiveEnd));
  const rangeSpan = Math.max(1, rangeEnd - rangeStart);

  const totalHours = Math.max(1, Math.round(rangeSpan / 3_600_000));
  const stepHours = totalHours <= 6 ? 1 : totalHours <= 12 ? 2 : totalHours <= 18 ? 3 : 4;

  const rawTicks: Array<{ utcMs: number; pct: number }> = [];
  const cursor = new Date(rangeStart);
  while (cursor.getTime() <= rangeEnd) {
    const ms = cursor.getTime();
    rawTicks.push({ utcMs: ms, pct: ((ms - rangeStart) / rangeSpan) * 100 });
    cursor.setHours(cursor.getHours() + stepHours);
  }

  const last = rawTicks[rawTicks.length - 1];
  if (!last || (last.utcMs < rangeEnd && 100 - last.pct >= 8)) {
    rawTicks.push({ utcMs: rangeEnd, pct: 100 });
  }

  const ticks: RulerTick[] = rawTicks.map((t) => ({
    key: String(t.utcMs),
    label: formatRulerHour(t.utcMs, rangeStart),
    pct: t.pct,
    edge: t.pct <= 0.1 ? "start" : t.pct >= 99.9 ? "end" : "mid",
  }));

  return { rangeStart, rangeEnd, rangeSpan, ticks };
}

function resolveFilterName(filterPlanId: string | null, plans: PlanDto[]): string | null {
  if (!filterPlanId) return null;
  if (filterPlanId === FILTER_ROUTINE) return "日常活动";
  if (filterPlanId === FILTER_UNIDENTIFIED) return "待归类";
  if (filterPlanId === FILTER_BLACKLISTED) return "仅计时";
  return plans.find((p) => p.id === filterPlanId)?.name ?? null;
}

export function TodayOverview({
  summary,
  plans,
  blocks,
  activities,
  heatmap,
  outboundLogs,
  filterPlanId,
  onSelectFilter,
  onClearFilter,
  onCorrectBlock,
}: TodayOverviewProps) {
  const [detailTab, setDetailTab] = useState<DetailTab>("activities");
  const [dialMode, setDialMode] = useState<"focus" | "total">("focus");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [classifyingActId, setClassifyingActId] = useState<string | null>(null);
  const [expandedApps, setExpandedApps] = useState<Set<string>>(() => new Set());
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
    .filter((item) => matchesActivityFilter(item, filterPlanId))
    .sort((a, b) => b.duration_ms - a.duration_ms);

  const appGroupsMap = new Map<string, ActivityBreakdownItemDto[]>();
  for (const item of filteredActivities) {
    const existing = appGroupsMap.get(item.app);
    if (existing) {
      existing.push(item);
    } else {
      appGroupsMap.set(item.app, [item]);
    }
  }
  const appGroups: AppActivityGroup[] = Array.from(appGroupsMap.entries())
    .map(([app, items]) => {
      const totalMs = items.reduce((sum, i) => sum + i.duration_ms, 0);
      const uniqueBadges = Array.from(new Set(items.map((i) => activityBadgeLabel(i, plans))));
      const tagLabel =
        uniqueBadges.length <= 1
          ? uniqueBadges[0] ?? ""
          : `${uniqueBadges[0]} 等 ${uniqueBadges.length} 类`;
      return {
        app,
        items,
        totalMs,
        primaryTone: activityTone(items[0], plans),
        tagLabel,
      };
    })
    .sort((a, b) => b.totalMs - a.totalMs);

  const orderedBlocks = [...blocks]
    .map((b) => ({ block: b, ...matchBlockForFilter(b, filterPlanId, plans) }))
    .filter((entry) => entry.matched && entry.durationMs > 0)
    .sort((a, b) => b.block.end_utc_ms - a.block.end_utc_ms);

  const flowBlocks = [...blocks]
    .filter((b) => !b.is_idle && b.duration_ms > 0)
    .sort((a, b) => a.start_utc_ms - b.start_utc_ms);
  const flowTimeline = computeFlowTimeline(flowBlocks, summary.date);
  const activeFilterName = resolveFilterName(filterPlanId, plans);

  const toggleAppGroup = (app: string) => {
    setExpandedApps((prev) => {
      const next = new Set(prev);
      if (next.has(app)) {
        next.delete(app);
      } else {
        next.add(app);
      }
      return next;
    });
  };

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

      {/* True-Clock Flow Bar with Aligned Hourly Ruler */}
      <div className="ed-flow-wrap">
        <div className="ed-flow-bar">
          {flowBlocks.length === 0 ? (
            <i className="ed-flow-empty tone-routine" />
          ) : (
            flowBlocks.map((b) => {
              const tone = blockTone(b, plans);
              const targetFilter = blockFilterId(b, plans);
              const isDimmed =
                filterPlanId !== null && !matchBlockForFilter(b, filterPlanId, plans).matched;
              const leftPct = Math.max(
                0,
                Math.min(100, ((b.start_utc_ms - flowTimeline.rangeStart) / flowTimeline.rangeSpan) * 100)
              );
              const widthPct = Math.max(
                0,
                Math.min(100 - leftPct, (b.duration_ms / flowTimeline.rangeSpan) * 100)
              );
              return (
                <i
                  key={b.block_key}
                  className={`ed-flow-seg tone-${tone}${isDimmed ? " is-dimmed" : ""}`}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  title={`${formatLocalTime(b.start_utc_ms)}–${formatLocalTime(b.end_utc_ms)} · ${blockLabel(b, plans, false)} (${minutes(b.duration_ms)}m)`}
                  onClick={() => {
                    onSelectFilter(targetFilter);
                    setSelectedKey(b.block_key);
                    setDetailTab("timeline");
                  }}
                />
              );
            })
          )}
        </div>
        <div className="ed-ruler">
          {flowTimeline.ticks.map((tick) => (
            <span
              key={tick.key}
              className={`ed-ruler-tick is-${tick.edge}`}
              style={{ left: `${tick.pct}%` }}
            >
              {tick.label}
            </span>
          ))}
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
            {appGroups.length === 0 ? (
              <div className="ed-empty">暂无匹配的电脑活动记录，使用电脑几秒后会自动出现。</div>
            ) : (
              appGroups.map((group) => {
                const isExpanded = expandedApps.has(group.app);
                const groupDur = formatDurationZh(group.totalMs);
                return (
                  <div key={group.app} className="ed-row-group">
                    <div
                      className="ed-row ed-row-parent"
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      onClick={() => toggleAppGroup(group.app)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleAppGroup(group.app);
                        }
                      }}
                    >
                      <span className={`ed-dot tone-${group.primaryTone}`} />
                      <span className="ed-row-app">
                        {group.app}
                        <small> · {group.items.length} 条</small>
                      </span>
                      <span className="ed-row-tag">{group.tagLabel}</span>
                      <div className="ed-row-right">
                        {isExpanded ? (
                          <ChevronDown size={14} className="ed-row-chevron" />
                        ) : (
                          <ChevronRight size={14} className="ed-row-chevron" />
                        )}
                        <span>{groupDur.text}</span>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="ed-sub-rows">
                        {group.items.map((item) => {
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
                            <div key={item.id} className="ed-sub-group">
                              <div className="ed-row ed-sub-row">
                                <span className={`ed-dot tone-${tone}`} />
                                <span className="ed-row-app">{item.detail || item.app}</span>
                                <span className="ed-row-tag">{badge}</span>
                                <div className="ed-row-right">
                                  {linkedBlock && plans.length > 0 && (
                                    <button
                                      type="button"
                                      className="arc-fix-btn"
                                      onClick={() =>
                                        setClassifyingActId(isClassifying ? null : item.id)
                                      }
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
                                      <span className="muted-text">
                                        该事务与其他活动共用时段，查看整段：
                                      </span>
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
                                          {formatLocalTime(b.start_utc_ms)}–
                                          {formatLocalTime(b.end_utc_ms)} ·{" "}
                                          {formatDurationZh(b.duration_ms).text}
                                        </button>
                                      ))}
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="ed-rows">
            {orderedBlocks.length === 0 ? (
              <div className="ed-empty">暂无匹配的时段记录。</div>
            ) : (
              orderedBlocks.map(({ block: b, durationMs, matchedAttr }) => {
                const isSplitFiltered = filterPlanId !== null && b.attributions.length > 1;
                const primary = isSplitFiltered ? matchedAttr ?? b.attributions[0] : b.attributions[0];
                const tone = isSplitFiltered
                  ? attributionTone(b, primary, plans)
                  : blockTone(b, plans);
                const label = isSplitFiltered
                  ? attributionLabel(b, primary, plans)
                  : blockLabel(b, plans, false);
                const isSelected = selectedKey === b.block_key;
                const dur = formatDurationZh(durationMs);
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
                        {label}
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
              })
            )}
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
