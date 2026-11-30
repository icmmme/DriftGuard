import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, ChevronRight, Shield } from "lucide-react";
import { CorrectionChips } from "../components/ledger/CorrectionChips";
import { DayDial } from "../components/ledger/DayDial";
import { DayTimeline } from "../components/ledger/DayTimeline";
import { FocusHeatmap } from "../components/ledger/FocusHeatmap";
import { LedgerReceipt } from "../components/ledger/LedgerReceipt";
import {
  blockLabel,
  blockStatus,
  blockTone,
  minutes,
  planToneByIndex,
  routineLabel,
  statusLabel,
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
  onCorrectBlock: (blockKey: string | string[], planId: string) => void;
  onOpenOutbound: () => void;
}

type DetailTab = "activities" | "timeline";

function activityTone(item: ActivityBreakdownItemDto, plans: PlanDto[]): Tone {
  if (item.is_unidentified || item.plan_id === "unidentified") return "unknown";
  if (item.plan_id === "blacklisted") return "private";
  const idx = plans.findIndex((p) => p.id === item.plan_id);
  return idx >= 0 ? planToneByIndex(idx) : "routine";
}

function activityBadgeLabel(item: ActivityBreakdownItemDto, plans: PlanDto[]): string {
  if (item.is_unidentified || item.plan_id === "unidentified") return "待归类";
  if (item.plan_id === "blacklisted") return "仅计时";
  const found = plans.find((p) => p.id === item.plan_id);
  return found ? found.name : routineLabel(item.plan_name);
}

export function TodayOverview({
  summary,
  plans,
  blocks,
  activities,
  heatmap,
  outboundLogs,
  onCorrectBlock,
  onOpenOutbound,
}: TodayOverviewProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [unknownOpen, setUnknownOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>("activities");
  const [classifyingActId, setClassifyingActId] = useState<string | null>(null);
  const selectedRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (detailTab === "timeline" && selectedKey) {
      selectedRow.current?.scrollIntoView({ block: "nearest" });
    }
  }, [detailTab, selectedKey]);

  const orderedBlocks = [...blocks].sort((a, b) => b.end_utc_ms - a.end_utc_ms);
  const sortedActivities = [...activities].sort((a, b) => b.duration_ms - a.duration_ms);
  const unknownBlocks = blocks.filter((b) => blockTone(b, plans) === "unknown");
  const longestBlockMs = blocks.reduce((max, b) => Math.max(max, b.duration_ms), 0);
  const totalOutboundTokens = outboundLogs.reduce((acc, log) => acc + log.tokens, 0);
  const maxActMs = Math.max(1, sortedActivities[0]?.duration_ms ?? 1);

  return (
    <div className="today-shell">
      {/* Top Row: 24h Day Dial (Left) + Receipt & Outbound Sidebar (Right) */}
      <div className="today-top-grid">
        <section className="card today-dial-card">
          <div className="today-card-head">
            <div>
              <div className="today-hero-title">
                <h1>今天</h1>
                <time className="tabular-nums">{summary.date}</time>
                {summary.tentative_ms > 0 && (
                  <span className="dg-soft-badge is-tentative tabular-nums">
                    含 {minutes(summary.tentative_ms)} 分暂定
                  </span>
                )}
              </div>
              <p className="muted-text">写代码、查资料、改简历。散落在窗口里的片段，汇成一条时间线。</p>
            </div>
          </div>

          <div className="today-dial-stage">
            <DayDial
              size="large"
              blocks={blocks}
              plans={plans}
              totalMs={summary.total_ms}
              dateLabel={summary.date}
              selectedKey={selectedKey}
              onSelect={(k) => {
                setSelectedKey(k);
                if (k) setDetailTab("timeline");
              }}
            />

            <div className="today-dial-stats">
              <div className="dial-stat">
                <span>有效使用</span>
                <strong className="tabular-nums">{formatDurationZh(summary.total_ms).text}</strong>
              </div>
              <div className="dial-stat">
                <span>最长连续</span>
                <strong className="tabular-nums">{minutes(longestBlockMs)} 分</strong>
              </div>
              <div className="dial-stat">
                <span>离开留白</span>
                <strong className="tabular-nums">{minutes(summary.possible_idle_ms)} 分</strong>
              </div>
            </div>
          </div>

          <div className="today-dial-rail-wrap">
            <DayTimeline
              size="large"
              blocks={blocks}
              plans={plans}
              selectedKey={selectedKey}
              onSelect={(k) => {
                setSelectedKey(k);
                if (k) setDetailTab("timeline");
              }}
            />
          </div>
        </section>

        <aside className="today-sidebar">
          <section className="card">
            <div className="today-card-head">
              <h2>今日对账</h2>
            </div>

            <LedgerReceipt
              summary={summary}
              plans={plans}
              density="comfortable"
              unknownOpen={unknownOpen}
              onToggleUnknown={() => setUnknownOpen((v) => !v)}
              unknownSlot={
                unknownOpen && unknownBlocks.length > 0 ? (
                  <div className="dg-drawer dg-drawer-anim">
                    {unknownBlocks.map((ub) => (
                      <div key={ub.block_key} className="dg-unknown-item">
                        <div className="dg-drawer-head">
                          <span>
                            <strong className="tabular-nums">
                              {formatLocalTime(ub.start_utc_ms)}–{formatLocalTime(ub.end_utc_ms)}
                            </strong>
                            {" · "}
                            {minutes(ub.duration_ms)} 分
                          </span>
                        </div>
                        <p className="dg-evidence">
                          {ub.attributions[0]?.evidence ?? "待归类片段"}
                        </p>
                        <CorrectionChips
                          block={ub}
                          plans={plans}
                          onPick={(planId) => {
                            onCorrectBlock(ub.block_key, planId);
                            setUnknownOpen(false);
                          }}
                        />
                      </div>
                    ))}
                  </div>
                ) : null
              }
            />
          </section>

          <section className="card today-outbound-card">
            <div className="today-card-head">
              <h2>今天发出了什么</h2>
              <button type="button" className="btn-ghost btn-xs" onClick={onOpenOutbound}>
                查看回执 <ArrowUpRight size={13} />
              </button>
            </div>

            {outboundLogs.length === 0 ? (
              <p className="muted-text">今日纯本地运行，未向外部发送任何记录。</p>
            ) : (
              <div className="today-outbound-summary">
                <div className="today-outbound-stat tabular-nums">
                  <span>{outboundLogs.length} 次纯文字 · 0 张截图</span>
                  <span>·</span>
                  <strong>{totalOutboundTokens.toLocaleString()} tokens</strong>
                </div>
                <ul className="today-outbound-mini">
                  {outboundLogs.slice(0, 2).map((log) => (
                    <li key={log.id}>
                      <time className="dg-mono">{formatLocalTime(log.utc_ms)}</time>
                      <span>{log.result_summary}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </aside>
      </div>

      {/* Middle Row: 12-Week Focus Heatmap */}
      <FocusHeatmap days={heatmap} plans={plans} todayIso={summary.date} />

      {/* Bottom Row: Detailed Activities vs Chronological Timeline */}
      <section className="card">
        <div className="today-card-head">
          <div>
            <h2>今日时间去向</h2>
            <p className="muted-text">
              {detailTab === "activities"
                ? "按具体应用与项目/网页聚合，看清每一段时间花在了什么事上"
                : "按时间先后排列，展开可查看穿插切屏与归属依据"}
            </p>
          </div>

          <div className="dg-seg-pills" role="tablist" aria-label="明细视图切换">
            <button
              type="button"
              role="tab"
              aria-selected={detailTab === "activities"}
              className={`dg-seg-pill${detailTab === "activities" ? " is-active" : ""}`}
              onClick={() => setDetailTab("activities")}
            >
              具体事务
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={detailTab === "timeline"}
              className={`dg-seg-pill${detailTab === "timeline" ? " is-active" : ""}`}
              onClick={() => setDetailTab("timeline")}
            >
              按时间顺序（{orderedBlocks.length}）
            </button>
          </div>
        </div>

        {detailTab === "activities" ? (
          <div className="activity-list">
            {sortedActivities.map((item) => {
              const tone = activityTone(item, plans);
              const badge = activityBadgeLabel(item, plans);
              const pct = Math.max(4, Math.round((item.duration_ms / maxActMs) * 100));
              const keys = new Set(item.block_keys ?? [item.block_key]);
              const linked = blocks.filter(b => keys.has(b.block_key) && !b.is_blacklisted && !b.is_idle);
              const wholeBlocks = linked.length === keys.size &&
                linked.reduce((sum, b) => sum + b.duration_ms, 0) === item.duration_ms;
              const linkedBlock = linked[0];
              const isClassifying = classifyingActId === item.id;

              return (
                <div key={item.id} className="activity-row">
                  <div className="activity-main">
                    <div className="activity-left">
                      <i className={`dg-swatch tone-${tone}`} />
                      <div className="activity-text">
                        <div className="activity-title-line">
                          <span className="activity-app">{item.app}</span>
                          <span className="activity-sep">·</span>
                          <span className="activity-detail">{item.detail}</span>
                        </div>
                        <div className="activity-bar-track">
                          <div
                            className={`activity-bar-fill tone-${tone}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="activity-right">
                      {item.is_unidentified && linkedBlock ? (
                        <button
                          type="button"
                          className="dg-chip"
                          onClick={() =>
                            setClassifyingActId(isClassifying ? null : item.id)
                          }
                        >
                          <i className="dg-swatch tone-unknown" />
                          一键归类
                        </button>
                      ) : (
                        <span className="activity-plan-pill">{badge}</span>
                      )}
                      <strong className="activity-dur tabular-nums">
                        {minutes(item.duration_ms)} 分
                      </strong>
                    </div>
                  </div>

                  {isClassifying && linkedBlock && (
                    <div className="activity-inline-fix dg-drawer-anim">
                      {wholeBlocks ? <>
                        <span className="muted-text">将 {linked.length} 段共 {formatDurationZh(item.duration_ms).text} 归入</span>
                        <CorrectionChips block={linkedBlock} plans={plans} onPick={planId => {
                          onCorrectBlock([...keys], planId);
                          setClassifyingActId(null);
                        }} />
                      </> : <>
                        <span className="muted-text">该事务与其他活动共用时间段，选择要查看的整段</span>
                        {linked.map(b => <button type="button" className="dg-chip" key={b.block_key}
                          onClick={() => {setDetailTab("timeline"); setSelectedKey(b.block_key); setClassifyingActId(null);}}>
                          {formatLocalTime(b.start_utc_ms)}–{formatLocalTime(b.end_utc_ms)} · {formatDurationZh(b.duration_ms).text}
                        </button>)}
                      </>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="today-block-list">
            {orderedBlocks.map((b) => {
              const isOpen = selectedKey === b.block_key;
              const tone = blockTone(b, plans);
              const status = blockStatus(b);
              const label = blockLabel(b, plans, false);
              const primary = b.attributions[0];

              return (
                <div
                  key={b.block_key}
                  ref={isOpen ? selectedRow : undefined}
                  className={`today-block${isOpen ? " is-open" : ""}${
                    b.is_blacklisted ? " is-private" : ""
                  }`}
                >
                  <button
                    type="button"
                    className="today-block-trigger"
                    aria-expanded={isOpen}
                    onClick={() => setSelectedKey(isOpen ? null : b.block_key)}
                  >
                    <i className={`dg-swatch tone-${tone}`} />
                    <time className="today-block-time dg-mono">
                      {formatLocalTime(b.start_utc_ms)}–{formatLocalTime(b.end_utc_ms)}
                    </time>
                    <span className="today-block-label">
                      <strong>{label}</strong>
                      {b.interleave_summary.length > 0 && (
                        <span className="today-block-interleave">
                          含穿插 {b.interleave_summary[0].switch_count} 次
                        </span>
                      )}
                    </span>
                    <span className={`today-block-status is-${status}`}>
                      {statusLabel(status)}
                    </span>
                    <span className="today-block-dur tabular-nums">
                      {minutes(b.duration_ms)} 分
                    </span>
                    <span className="today-block-chev">
                      {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="today-block-body dg-drawer-anim">
                      {b.is_blacklisted ? (
                        <p className="dg-evidence dg-evidence-row">
                          <Shield size={13} /> 黑名单隐私边界：只记录起止与时长，未读取标题或内容。
                        </p>
                      ) : (
                        <>
                          <div className="today-block-meta">
                            {primary && (
                              <span className="source-chip">
                                {sourceLabel(primary.source)} ·{" "}
                                {Math.round(primary.confidence * 100)}%
                              </span>
                            )}
                            <span className="source-chip tabular-nums">
                              合并 {b.segment_count} 个片段
                            </span>
                          </div>
                          {b.attributions.map((attr, idx) => (
                            <p key={idx} className="dg-evidence">
                              <strong>{attr.plan_name}</strong>：{attr.evidence}
                            </p>
                          ))}
                          {b.interleave_summary.length > 0 && (
                            <p className="dg-evidence">
                              穿插明细：
                              {b.interleave_summary
                                .map(
                                  (t) =>
                                    `${t.label} ${minutes(t.duration_ms)} 分（${t.switch_count} 次切换）`
                                )
                                .join("、")}
                            </p>
                          )}
                          <div className="today-block-correct">
                            <span className="muted-text">修正归属</span>
                            <CorrectionChips
                              block={b}
                              plans={plans}
                              onPick={(planId) => onCorrectBlock(b.block_key, planId)}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
