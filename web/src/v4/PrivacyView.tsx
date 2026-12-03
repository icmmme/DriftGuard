import { useEffect, useState, type FormEvent } from "react";
import { desktopApi, type UpdateInfo } from "../api/tauri";
import { DOCK_MODES, type DesktopDockMode } from "../components/widgets/types";
import type { AppSnapshot, OutboundPrivacyLevel, PrivacySettingsDto } from "../types/ledger";
import { formatCnDate } from "./format";

interface PrivacyViewProps {
  snapshot: AppSnapshot;
  dockMode: DesktopDockMode;
  onSelectDockMode: (mode: DesktopDockMode) => void;
  onSavePrivacy: (partial: Partial<PrivacySettingsDto>) => Promise<void>;
  onToast: (msg: string, undo?: (() => void) | null) => void;
  onOpenMenu: () => void;
  navOpen: boolean;
}

const LEVELS: Array<{ id: OutboundPrivacyLevel; title: string; desc: string }> = [
  { id: "local_only", title: "纯本地（推荐）", desc: "绝不向外部模型发送任何窗口标题或文本。" },
  { id: "text_only", title: "仅发脱敏文字", desc: "仅将未知长片段经本地脱敏后发往文字模型。" },
  { id: "allow_screenshots", title: "允许裁剪截图", desc: "最后兜底使用视觉模型，用完立即销毁图片。" },
];

export function PrivacyView({
  snapshot,
  dockMode,
  onSelectDockMode,
  onSavePrivacy,
  onToast,
  onOpenMenu,
  navOpen,
}: PrivacyViewProps) {
  const [newProc, setNewProc] = useState("");
  const [inlineMsg, setInlineMsg] = useState("");
  const [appVersion, setAppVersion] = useState("0.2.0");
  const [updateState, setUpdateState] = useState<UpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  useEffect(() => {
    void desktopApi.getAppVersion().then(setAppVersion).catch(() => {});
  }, []);

  const procs = snapshot.settings.blacklist_processes;
  const dateInfo = formatCnDate(snapshot.summary.date);

  const handleAddProc = (e: FormEvent) => {
    e.preventDefault();
    const val = newProc.trim();
    if (!val) return;
    if (procs.some((p) => p.toLowerCase() === val.toLowerCase())) {
      setInlineMsg(`「${val}」已在黑名单中（未重复添加）`);
      return;
    }
    setInlineMsg("");
    const prev = [...procs];
    const next = [...procs, val];
    setNewProc("");
    void onSavePrivacy({ blacklist_processes: next }).then(() => {
      onToast(`已将「${val}」加入黑名单`, () => {
        void onSavePrivacy({ blacklist_processes: prev }).then(() => {
          onToast(`已撤销添加「${val}」`, null);
        });
      });
    });
  };

  const handleRemoveProc = (target: string) => {
    const prev = [...procs];
    const next = procs.filter((p) => p !== target);
    setInlineMsg("");
    void onSavePrivacy({ blacklist_processes: next }).then(() => {
      onToast(`已将「${target}」移出黑名单`, () => {
        void onSavePrivacy({ blacklist_processes: prev }).then(() => {
          onToast(`已恢复黑名单应用「${target}」`, null);
        });
      });
    });
  };

  const handleCheckUpdate = () => {
    setCheckingUpdate(true);
    void desktopApi
      .checkForUpdate()
      .then((info) => setUpdateState(info))
      .finally(() => setCheckingUpdate(false));
  };

  return (
    <>
      <div className="head-row">
        <div className="head-left">
          <button
            type="button"
            className="menu-btn"
            aria-label="打开导航"
            aria-expanded={navOpen}
            onClick={onOpenMenu}
          >
            ☰
          </button>
          <h1 className="page-title">外发与隐私</h1>
        </div>
        <div className="total-block">
          <div className="total-sub">所有记录仅存于本机 SQLite</div>
        </div>
      </div>

      <div className="group-head">
        <span>数据外发级别</span>
      </div>
      <div className="privacy-levels" style={{ marginTop: 12 }}>
        {LEVELS.map((l) => (
          <button
            key={l.id}
            type="button"
            className={`priv-opt ${snapshot.settings.outbound_level === l.id ? "active" : ""}`}
            onClick={() => void onSavePrivacy({ outbound_level: l.id })}
          >
            <strong>{l.title}</strong>
            <span>{l.desc}</span>
          </button>
        ))}
      </div>

      <div className="group-head">
        <span>黑名单应用（仅计时，不采集标题与内容）</span>
        <span className="sum">{procs.length} 项</span>
      </div>
      <div className="chip-row" style={{ marginTop: 12 }}>
        {procs.length > 0 ? (
          procs.map((b) => (
            <span className="subtle-chip" key={b}>
              <span>{b}</span>
              <button
                type="button"
                aria-label={`移除 ${b}`}
                title={`移除 ${b}`}
                onClick={() => handleRemoveProc(b)}
              >
                ×
              </button>
            </span>
          ))
        ) : (
          <span className="index-meta">暂无黑名单应用</span>
        )}
      </div>

      <form className="bl-add-row" onSubmit={handleAddProc}>
        <input
          id="blInput"
          className="bl-input"
          type="text"
          placeholder="输入进程或应用名，如 Telegram.exe"
          aria-label="添加黑名单应用"
          value={newProc}
          onChange={(e) => {
            setNewProc(e.target.value);
            if (inlineMsg) setInlineMsg("");
          }}
        />
        <button type="submit" className="act-btn">
          添加应用
        </button>
      </form>
      <div className="bl-inline-msg" id="blMsg" role="alert">
        {inlineMsg}
      </div>

      <div className="group-head">
        <span>{dateInfo.short} 外发审计</span>
        <span className="sum">{snapshot.outbound_logs.length} 次</span>
      </div>
      {snapshot.outbound_logs.length === 0 ? (
        <div className="plain-row">
          <div className="plain-row-sub">
            {dateInfo.short} 全部记录均由本机规则与词面匹配完成，未向外部发送任何文本或图像。
          </div>
        </div>
      ) : (
        <div className="plain-list">
          {snapshot.outbound_logs.map((log) => (
            <div className="plain-row" key={log.id} style={{ flexDirection: "column", gap: 6 }}>
              <div
                style={{
                  display: "flex",
                  width: "100%",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                }}
              >
                <span className="plain-row-title">
                  {log.time_range} · {log.model}
                </span>
                <span className="index-meta">
                  {log.tokens} tokens · ¥{log.estimated_cost_cny.toFixed(4)}
                </span>
              </div>
              <div className="plain-row-sub">{log.result_summary}</div>
              <details className="frag-details" style={{ width: "100%" }}>
                <summary>查看脱敏外发原文（已处理：{log.redacted_items.join("、") || "无"}）</summary>
                <pre
                  style={{
                    margin: "6px 0 0",
                    fontSize: 11.5,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-all",
                    color: "var(--muted)",
                  }}
                >
                  {log.redacted_payload}
                </pre>
              </details>
            </div>
          ))}
        </div>
      )}

      <div className="group-head" style={{ marginTop: 28 }}>
        <span>桌面浮窗形态与版本</span>
        <span className="sum">v{appVersion}</span>
      </div>
      <div className="plain-row" style={{ alignItems: "center", flexWrap: "wrap" }}>
        <div className="drawer-actions">
          {DOCK_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`act-btn ${dockMode === m.id ? "primary" : ""}`}
              title={m.shortDesc}
              onClick={() => onSelectDockMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="drawer-actions">
          <button
            type="button"
            className="act-btn"
            disabled={checkingUpdate}
            onClick={handleCheckUpdate}
          >
            {checkingUpdate ? "检查中..." : "检查更新"}
          </button>
          {updateState?.available ? (
            <button
              type="button"
              className="act-btn primary"
              onClick={() => void desktopApi.installUpdate()}
            >
              安装 v{updateState.version}
            </button>
          ) : updateState ? (
            <span className="index-meta">已是最新</span>
          ) : null}
        </div>
      </div>
    </>
  );
}
