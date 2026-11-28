import { useState } from "react";
import { ChevronDown, ChevronRight, Edit3, Shield } from "lucide-react";
import type { BuiltBlockDto, DailySummaryDto, PlanDto } from "../types/ledger";
import { formatDurationMs, formatLocalTime, sourceLabel } from "../types/ledger";

interface TodayPageProps {
  summary: DailySummaryDto;
  blocks: BuiltBlockDto[];
  plans: PlanDto[];
  onCorrectBlock: (blockKey: string, planId: string) => void;
}

const CATEGORY_COLORS = ["#2563eb", "#0f766e", "#64748b", "#94a3b8", "#d97706"];

export function TodayPage({ summary, blocks, plans, onCorrectBlock }: TodayPageProps) {
  const [expandedBlocks, setExpandedBlocks] = useState<Record<string, boolean>>({});
  const [editingBlock, setEditingBlock] = useState<string | null>(null);

  const toggleExpand = (key: string) => {
    setExpandedBlocks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const categoryEntries = Object.entries(summary.by_category);

  return (
    <div className="page-stack">
      <section className="card">
        <div className="card-header">
          <div>
            <h2>今日电脑时间账本（{summary.date}）</h2>
            <p className="muted-text">
              只统计电脑有效使用时长 · 同一时刻单一归属 · 各分类之和严格等于总时长
            </p>
          </div>
          {summary.tentative_ms > 0 && (
            <span className="pill-amber">
              其中 {formatDurationMs(summary.tentative_ms)} 为暂定/推测
            </span>
          )}
        </div>

        <div className="summary-grid">
          <div className="stat-box">
            <span className="stat-label">当日电脑使用总时长</span>
            <strong className="stat-value tabular-nums">
              {formatDurationMs(summary.total_ms)}
            </strong>
          </div>
          <div className="stat-box">
            <span className="stat-label">已归属（计划 / 活动）</span>
            <strong className="stat-value tabular-nums">
              {formatDurationMs(summary.identified_ms)}
            </strong>
          </div>
          <div className="stat-box">
            <span className="stat-label">未识别</span>
            <strong className="stat-value tabular-nums">
              {formatDurationMs(summary.unidentified_ms)}
            </strong>
          </div>
          <div className="stat-box">
            <span className="stat-label">仅计时（黑名单）</span>
            <strong className="stat-value tabular-nums">
              {formatDurationMs(summary.blacklisted_ms)}
            </strong>
          </div>
          <div className="stat-box">
            <span className="stat-label">可能空闲</span>
            <strong className="stat-value tabular-nums">
              {formatDurationMs(summary.possible_idle_ms)}
            </strong>
          </div>
        </div>

        <div className="distribution-bar" aria-label="时间分布">
          {categoryEntries.map(([name, ms], idx) => {
            const pct = summary.total_ms > 0 ? (ms / summary.total_ms) * 100 : 0;
            return (
              <div
                key={name}
                className="distribution-segment"
                style={{
                  width: `${pct}%`,
                  backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
                }}
                title={`${name}: ${formatDurationMs(ms)}`}
              />
            );
          })}
        </div>

        <div className="legend-row">
          {categoryEntries.map(([name, ms], idx) => (
            <div key={name} className="legend-item">
              <span
                className="legend-dot"
                style={{ backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }}
              />
              <span>{name}</span>
              <span className="tabular-nums muted-text">{formatDurationMs(ms)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3>活动块时间线</h3>
            <p className="muted-text">
              高频切屏已按双门槛防洗白规则独立拆出，偶发微打断折叠为块内穿插标签
            </p>
          </div>
        </div>

        <div className="timeline-list">
          {blocks.map((bb) => {
            const isExpanded = Boolean(expandedBlocks[bb.block_key]);
            const isEditing = editingBlock === bb.block_key;
            const hasTentative = bb.attributions.some((a) => a.status === "tentative");

            return (
              <div
                key={bb.block_key}
                className={`timeline-item ${bb.is_blacklisted ? "timeline-blacklisted" : ""}`}
              >
                <div className="timeline-main">
                  <div className="timeline-time tabular-nums">
                    <span>
                      {formatLocalTime(bb.start_utc_ms)} – {formatLocalTime(bb.end_utc_ms)}
                    </span>
                    <span className="muted-text">（{formatDurationMs(bb.duration_ms)}）</span>
                  </div>

                  <div className="timeline-attrs">
                    {bb.attributions.map((attr, idx) => (
                      <div key={`${attr.plan_id}-${idx}`} className="attr-row">
                        <span className="attr-name">{attr.plan_name}</span>
                        <span className="tabular-nums attr-dur">
                          {formatDurationMs(attr.duration_ms)}
                        </span>
                        <span className={`status-pill status-${attr.status}`}>
                          {attr.status === "final" ? "已确定" : "整理中 · 暂定"}
                        </span>
                        <span className="source-chip">
                          {sourceLabel(attr.source)} · {Math.round(attr.confidence * 100)}%
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="timeline-actions">
                    {!bb.is_blacklisted && (
                      <button
                        type="button"
                        className="btn-ghost btn-xs"
                        onClick={() =>
                          setEditingBlock(isEditing ? null : bb.block_key)
                        }
                      >
                        <Edit3 size={13} /> 修正
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-ghost btn-xs"
                      onClick={() => toggleExpand(bb.block_key)}
                    >
                      {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      依据与明细（{bb.segment_count}段）
                    </button>
                  </div>
                </div>

                {bb.interleave_summary.length > 0 && (
                  <div className="interleave-bar">
                    <span>含穿插：</span>
                    {bb.interleave_summary.map((tag) => (
                      <button
                        key={tag.label}
                        type="button"
                        className="interleave-tag"
                        onClick={() => toggleExpand(bb.block_key)}
                      >
                        {tag.label} {formatDurationMs(tag.duration_ms)} · {tag.switch_count}次切换
                      </button>
                    ))}
                    {hasTentative && (
                      <span className="muted-text">· 支持事后自动精修</span>
                    )}
                  </div>
                )}

                {isEditing && (
                  <div className="correction-drawer">
                    <span>将该活动块整体修正为：</span>
                    <select
                      className="select-sm"
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          onCorrectBlock(bb.block_key, e.target.value);
                          setEditingBlock(null);
                        }
                      }}
                    >
                      <option value="" disabled>
                        选择目标计划...
                      </option>
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {isExpanded && (
                  <div className="evidence-drawer">
                    {bb.is_blacklisted && (
                      <div className="evidence-note">
                        <Shield size={13} /> 黑名单隐私边界：只记录边界与时长，未采集窗口标题或正文。
                      </div>
                    )}
                    {bb.attributions.map((attr, idx) => (
                      <div key={idx} className="evidence-line">
                        <strong>{attr.plan_name}</strong>：{attr.evidence}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
