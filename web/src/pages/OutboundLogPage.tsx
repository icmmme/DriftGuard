import { useState } from "react";
import { CheckCircle2, Code2, EyeOff, FileText, Lock, Send } from "lucide-react";
import type { OutboundLogDto } from "../types/ledger";
import { formatLocalTime } from "../types/ledger";

interface OutboundLogPageProps {
  logs: OutboundLogDto[];
}

const DAILY_TOKEN_BUDGET = 200_000;

export function OutboundLogPage({ logs }: OutboundLogPageProps) {
  const [expandedRaw, setExpandedRaw] = useState<Record<string, boolean>>({});

  const totalTokens = logs.reduce((acc, item) => acc + item.tokens, 0);
  const totalCost = logs.reduce((acc, item) => acc + item.estimated_cost_cny, 0);
  const visionCount = logs.filter((l) => l.mode === "vision").length;
  const textCount = logs.length - visionCount;
  const redactedCount = logs.reduce((acc, item) => acc + item.redacted_items.length, 0);
  const budgetPct = Math.min(100, Number(((totalTokens / DAILY_TOKEN_BUDGET) * 100).toFixed(1)));

  const toggleRaw = (id: string) => {
    setExpandedRaw((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="page-stack">
      {/* 3 Human-readable Privacy Receipt Summary Cards */}
      <section className="audit-kpi-grid">
        <div className="card audit-kpi-card">
          <div className="audit-kpi-head">
            <Send size={15} />
            <span>今日外发次数</span>
          </div>
          <strong className="audit-kpi-val tabular-nums">{logs.length} 次</strong>
          <p className="muted-text">
            {textCount} 次纯文字 · {visionCount} 张截图
          </p>
        </div>

        <div className="card audit-kpi-card">
          <div className="audit-kpi-head">
            <Lock size={15} />
            <span>自动隐私脱敏</span>
          </div>
          <strong className="audit-kpi-val tabular-nums">{redactedCount} 处保护</strong>
          <p className="muted-text">黑名单进程、无痕窗口与账号路径已自动拦截</p>
        </div>

        <div className="card audit-kpi-card">
          <div className="audit-kpi-head">
            <FileText size={15} />
            <span>今日估算成本与额度</span>
          </div>
          <strong className="audit-kpi-val tabular-nums">约 ¥{totalCost.toFixed(4)}</strong>
          <div className="audit-budget-bar">
            <div className="audit-budget-fill" style={{ width: `${Math.max(2, budgetPct)}%` }} />
          </div>
          <p className="muted-text tabular-nums">
            已用 {totalTokens.toLocaleString()} tokens（占日限额 {budgetPct}%）
          </p>
        </div>
      </section>

      {/* Human-Readable Outbound Receipt List */}
      <section className="card">
        <div className="card-header">
          <div>
            <h3>今天发出了什么</h3>
            <p className="muted-text">
              只有本地规则无法确定归属的长时段，才会把脱敏后的简短线索发给模型；每一笔都在此留底
            </p>
          </div>
        </div>

        {logs.length === 0 ? (
          <div className="audit-empty">
            <CheckCircle2 size={18} />
            <span>今日所有归类都在本地完成，没有向外部接口发送任何数据。</span>
          </div>
        ) : (
          <div className="outbound-list">
            {logs.map((log) => {
              const showRaw = Boolean(expandedRaw[log.id]);
              return (
                <article key={log.id} className="audit-card">
                  <div className="audit-card-head">
                    <span className="dg-mono audit-time">{formatLocalTime(log.utc_ms)}</span>
                    <strong>{log.time_range}</strong>
                    <span className="pill-neutral">{log.model}</span>
                    <span className="pill-neutral">
                      {log.mode === "text" ? "仅发文字" : "图文视觉"}
                    </span>
                    <span className="audit-tokens tabular-nums">
                      {log.tokens} tokens · ¥{log.estimated_cost_cny.toFixed(4)}
                    </span>
                  </div>

                  <div className="audit-card-grid">
                    <div className="audit-field">
                      <span className="audit-field-label">发出的软件名</span>
                      <div className="audit-tag-row">
                        {log.apps.map((app) => (
                          <span key={app} className="audit-tag">
                            {app}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="audit-field">
                      <span className="audit-field-label">发出的脱敏线索</span>
                      <div className="audit-tag-row">
                        {log.hints.map((hint) => (
                          <span key={hint} className="audit-tag">
                            {hint}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="audit-field">
                      <span className="audit-field-label">已屏蔽 / 未发送</span>
                      <div className="audit-tag-row">
                        {log.redacted_items.map((item) => (
                          <span key={item} className="audit-tag is-protected">
                            <EyeOff size={11} /> {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="audit-card-foot">
                    <div className="audit-result">
                      <CheckCircle2 size={14} />
                      <span>模型结论：{log.result_summary}</span>
                    </div>
                    <button
                      type="button"
                      className="btn-ghost btn-xs"
                      onClick={() => toggleRaw(log.id)}
                    >
                      <Code2 size={13} /> {showRaw ? "收起原始报文" : "查看原始报文"}
                    </button>
                  </div>

                  {showRaw && <pre className="outbound-payload">{log.redacted_payload}</pre>}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
