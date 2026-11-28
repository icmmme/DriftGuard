import type { OutboundLogDto } from "../types/ledger";
import { formatLocalTime } from "../types/ledger";

interface OutboundLogPageProps {
  logs: OutboundLogDto[];
}

export function OutboundLogPage({ logs }: OutboundLogPageProps) {
  const totalTokens = logs.reduce((acc, item) => acc + item.tokens, 0);

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h3>今天发出了什么（外部模型审计日志）</h3>
          <p className="muted-text">
            所有发送给外部接口的内容均经过脱敏处理，并在此完整留档供核验
          </p>
        </div>
        <span className="pill-neutral tabular-nums">
          今日累计外发 {totalTokens.toLocaleString()} / 200,000 tokens
        </span>
      </div>

      {logs.length === 0 ? (
        <p className="muted-text">今日尚未向外部模型发送任何请求（当前运行在纯本地层）。</p>
      ) : (
        <div className="outbound-list">
          {logs.map((log) => (
            <div key={log.id} className="outbound-item">
              <div className="outbound-head">
                <span className="tabular-nums">{formatLocalTime(log.utc_ms)}</span>
                <span className="pill-neutral">{log.model}</span>
                <span className="pill-neutral">
                  {log.mode === "text" ? "仅文字" : "图文视觉"}
                </span>
                <span className="tabular-nums muted-text">{log.tokens} tokens</span>
                <span className="outbound-result">{log.result_summary}</span>
              </div>
              <pre className="outbound-payload">{log.redacted_payload}</pre>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
