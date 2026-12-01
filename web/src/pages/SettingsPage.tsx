import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Plus, RefreshCw, X } from "lucide-react";
import { desktopApi, type UpdateInfo } from "../api/tauri";
import type { DesktopDockMode } from "../components/widgets/types";
import type {
  OutboundLogDto,
  OutboundPrivacyLevel,
  PrivacySettingsDto,
} from "../types/ledger";
import { OutboundLogPage } from "./OutboundLogPage";

interface SettingsPageProps {
  settings: PrivacySettingsDto;
  outboundLogs: OutboundLogDto[];
  dockMode: DesktopDockMode;
  onSelectDockMode: (mode: DesktopDockMode) => void;
  onSaveSettings: (partial: Partial<PrivacySettingsDto>) => void;
}

const DOCK_OPTIONS: Array<{ id: DesktopDockMode; label: string }> = [
  { id: "top_island", label: "顶部灵动岛" },
  { id: "free", label: "桌面小块" },
  { id: "hotkey_only", label: "仅快捷键" },
];

const RECOGNITION_MODES: Array<{
  value: OutboundPrivacyLevel;
  label: string;
  hint: string;
}> = [
  {
    value: "local_only",
    label: "仅本地",
    hint: "完全离线运行，不发送任何窗口信息到网络",
  },
  {
    value: "text_only",
    label: "AI 辅助",
    hint: "仅当本地规则拿不准时，用 AI 辅助判断（不传截图）",
  },
  {
    value: "allow_screenshots",
    label: "AI + 识图",
    hint: "文字线索仍不明确时，才补充当前窗口裁剪图",
  },
];

const IGNORE_SWITCHES: Array<{
  id: string;
  label: string;
  desc: string;
  processes: string[];
  keywords: string[];
}> = [
  {
    id: "passwords",
    label: "忽略密码管理器",
    desc: "自动跳过各类密码与密钥管理应用",
    processes: ["keepassxc.exe", "1password.exe", "bitwarden.exe"],
    keywords: [],
  },
  {
    id: "incognito",
    label: "忽略无痕浏览窗口",
    desc: "自动跳过浏览器的隐私与无痕模式",
    processes: [],
    keywords: ["InPrivate", "无痕", "隐身"],
  },
];

export function SettingsPage({
  settings,
  outboundLogs,
  dockMode,
  onSelectDockMode,
  onSaveSettings,
}: SettingsPageProps) {
  const [newRule, setNewRule] = useState("");
  const [textBaseUrl, setTextBaseUrl] = useState(settings.text_model_base_url);
  const [textModel, setTextModel] = useState(settings.text_model_name);
  const [visionBaseUrl, setVisionBaseUrl] = useState(settings.vision_model_base_url);
  const [visionModel, setVisionModel] = useState(settings.vision_model_name);
  const [showMoreIgnore, setShowMoreIgnore] = useState(false);
  const [showOutboundAudit, setShowOutboundAudit] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const [appVersion, setAppVersion] = useState("0.1.0");
  const [updateState, setUpdateState] = useState<
    "idle" | "checking" | "up_to_date" | "available" | "installing" | "error"
  >("idle");
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  useEffect(() => {
    void desktopApi.getAppVersion().then(setAppVersion).catch(() => {});
  }, []);

  const handleCheckUpdate = async () => {
    setUpdateState("checking");
    setUpdateError(null);
    try {
      const info = await desktopApi.checkForUpdate();
      setAppVersion(info.current_version);
      setUpdateInfo(info);
      setUpdateState(info.available ? "available" : "up_to_date");
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : String(err));
      setUpdateState("error");
    }
  };

  const handleInstallUpdate = async () => {
    setUpdateState("installing");
    setUpdateError(null);
    try {
      await desktopApi.installUpdate();
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : String(err));
      setUpdateState("error");
    }
  };

  const isSwitchOn = (item: (typeof IGNORE_SWITCHES)[number]) =>
    item.processes.every((p) => settings.blacklist_processes.includes(p)) &&
    item.keywords.every((k) => settings.blacklist_keywords.includes(k));

  const toggleSwitch = (item: (typeof IGNORE_SWITCHES)[number]) => {
    const active = isSwitchOn(item);
    if (active) {
      onSaveSettings({
        blacklist_processes: settings.blacklist_processes.filter((x) => !item.processes.includes(x)),
        blacklist_keywords: settings.blacklist_keywords.filter((x) => !item.keywords.includes(x)),
      });
    } else {
      onSaveSettings({
        blacklist_processes: Array.from(new Set([...settings.blacklist_processes, ...item.processes])),
        blacklist_keywords: Array.from(new Set([...settings.blacklist_keywords, ...item.keywords])),
      });
    }
  };

  const commitModel = () => {
    onSaveSettings({
      text_model_base_url: textBaseUrl,
      text_model_name: textModel,
      vision_model_base_url: visionBaseUrl,
      vision_model_name: visionModel,
    });
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1600);
  };

  const activeRec = RECOGNITION_MODES.find((r) => r.value === settings.outbound_level);

  return (
    <div className="ed-page-stack">
      <header className="ed-header ed-header-compact">
        <div>
          <div className="ed-kicker">Settings</div>
          <h2 className="ed-title ed-title-sm">偏好设置</h2>
        </div>
      </header>

      {/* Group 1: General & Widget */}
      <section className="stg-group">
        <div className="stg-group-title">通用与浮窗</div>
        <div className="stg-box">
          <div className="stg-row">
            <div className="stg-row-text">
              <strong>桌面显示形态</strong>
              <span>按 Alt + D 可随时显示或隐藏浮窗</span>
            </div>
            <div className="arc-seg">
              {DOCK_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={dockMode === opt.id ? "on" : ""}
                  onClick={() => onSelectDockMode(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="stg-row">
            <div className="stg-row-text">
              <strong>历史记录保留</strong>
              <span>到期自动清理窗口细节，仅保留每日汇总</span>
            </div>
            <div className="arc-seg">
              {[7, 30, 90, 365].map((days) => (
                <button
                  key={days}
                  type="button"
                  className={settings.retention_days === days ? "on" : ""}
                  onClick={() => onSaveSettings({ retention_days: days })}
                >
                  {days === 365 ? "1 年" : `${days} 天`}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Group 2: Smart Recognition */}
      <section className="stg-group">
        <div className="stg-group-title">自动识别</div>
        <div className="stg-box">
          <div className="stg-row">
            <div className="stg-row-text">
              <strong>识别方式</strong>
              <span>{activeRec?.hint}</span>
            </div>
            <div className="arc-seg">
              {RECOGNITION_MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  className={settings.outbound_level === m.value ? "on" : ""}
                  onClick={() => onSaveSettings({ outbound_level: m.value })}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {settings.outbound_level !== "local_only" && (
            <form
              className="stg-sub-drawer"
              onSubmit={(e) => {
                e.preventDefault();
                commitModel();
              }}
            >
              <input
                type="text"
                className="arc-input"
                placeholder="兼容接口地址 (Base URL)"
                value={textBaseUrl}
                onChange={(e) => setTextBaseUrl(e.target.value)}
              />
              <input
                type="text"
                className="arc-input"
                placeholder="文本模型名称"
                value={textModel}
                onChange={(e) => setTextModel(e.target.value)}
              />
              <button type="submit" className="arc-btn-ghost">
                {savedToast ? "已保存 ✓" : "保存"}
              </button>

              {settings.outbound_level === "allow_screenshots" && (
                <>
                  <input
                    type="text"
                    className="arc-input"
                    placeholder="视觉接口地址（选填）"
                    value={visionBaseUrl}
                    onChange={(e) => setVisionBaseUrl(e.target.value)}
                  />
                  <input
                    type="text"
                    className="arc-input"
                    placeholder="视觉模型名称（选填）"
                    value={visionModel}
                    onChange={(e) => setVisionModel(e.target.value)}
                  />
                  <span />
                </>
              )}
            </form>
          )}

          {(settings.outbound_level !== "local_only" || outboundLogs.length > 0) && (
            <>
              <div className="stg-row stg-row-sub">
                <button
                  type="button"
                  className="ed-fold-toggle"
                  onClick={() => setShowOutboundAudit((v) => !v)}
                >
                  {showOutboundAudit ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <span>今日请求记录 ({outboundLogs.length})</span>
                </button>
              </div>

              {showOutboundAudit && (
                <div className="stg-audit-wrap">
                  <OutboundLogPage logs={outboundLogs} />
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Group 3: Privacy & Ignored Windows */}
      <section className="stg-group">
        <div className="stg-group-title">隐私保护 · 命中后只计时长，不记录窗口内容</div>
        <div className="stg-box">
          {IGNORE_SWITCHES.map((item) => {
            const on = isSwitchOn(item);
            return (
              <div key={item.id} className="stg-row">
                <div className="stg-row-text">
                  <strong>{item.label}</strong>
                  <span>{item.desc}</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  className={`mac-switch${on ? " is-on" : ""}`}
                  onClick={() => toggleSwitch(item)}
                >
                  <i />
                </button>
              </div>
            );
          })}

          <div className="stg-row stg-row-sub">
            <button
              type="button"
              className="ed-fold-toggle"
              onClick={() => setShowMoreIgnore((v) => !v)}
            >
              {showMoreIgnore ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              <span>
                自定义忽略应用或关键词（{settings.blacklist_processes.length + settings.blacklist_keywords.length}）
              </span>
            </button>
          </div>

          {showMoreIgnore && (
            <div className="stg-ignore-drawer">
              <div className="stg-tag-list">
                {settings.blacklist_processes.map((p) => (
                  <span key={`p-${p}`} className="stg-tag-chip">
                    {p}
                    <button
                      type="button"
                      aria-label={`移除 ${p}`}
                      onClick={() =>
                        onSaveSettings({
                          blacklist_processes: settings.blacklist_processes.filter((x) => x !== p),
                        })
                      }
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
                {settings.blacklist_keywords.map((k) => (
                  <span key={`k-${k}`} className="stg-tag-chip">
                    {k}
                    <button
                      type="button"
                      aria-label={`移除 ${k}`}
                      onClick={() =>
                        onSaveSettings({
                          blacklist_keywords: settings.blacklist_keywords.filter((x) => x !== k),
                        })
                      }
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
              <form
                className="stg-add-rule"
                onSubmit={(e) => {
                  e.preventDefault();
                  const val = newRule.trim();
                  if (!val) return;
                  if (val.toLowerCase().endsWith(".exe")) {
                    onSaveSettings({
                      blacklist_processes: Array.from(
                        new Set([...settings.blacklist_processes, val])
                      ),
                    });
                  } else {
                    onSaveSettings({
                      blacklist_keywords: Array.from(
                        new Set([...settings.blacklist_keywords, val])
                      ),
                    });
                  }
                  setNewRule("");
                }}
              >
                <input
                  type="text"
                  className="arc-input"
                  placeholder="输入进程名或窗口标题关键词，回车添加"
                  value={newRule}
                  onChange={(e) => setNewRule(e.target.value)}
                />
                <button type="submit" className="arc-btn-ghost">
                  <Plus size={14} />
                </button>
              </form>
            </div>
          )}
        </div>
      </section>

      {/* Group 4: Version & Built-in Updates */}
      <section className="stg-group">
        <div className="stg-group-title">版本与更新</div>
        <div className="stg-box">
          <div className="stg-row">
            <div className="stg-row-text">
              <strong>当前版本 v{appVersion}</strong>
              <span>
                {updateState === "checking" && "正在检查新版本…"}
                {updateState === "up_to_date" && "当前已是最新版本"}
                {updateState === "available" &&
                  `发现新版本 v${updateInfo?.version ?? ""}，支持应用内一键下载并重启更新`}
                {updateState === "installing" && "正在下载并安装更新，完成后将自动重启…"}
                {updateState === "error" && (updateError ?? "检查更新失败，请稍后重试")}
                {updateState === "idle" && "从 GitHub Releases 检查并自动更新本地客户端"}
              </span>
            </div>

            {updateState === "available" ? (
              <button
                type="button"
                className="arc-btn-primary"
                onClick={() => void handleInstallUpdate()}
              >
                立即更新
              </button>
            ) : (
              <button
                type="button"
                className="arc-btn-ghost"
                disabled={updateState === "checking" || updateState === "installing"}
                onClick={() => void handleCheckUpdate()}
              >
                <RefreshCw size={13} />
                <span>{updateState === "checking" ? "检查中…" : "检查更新"}</span>
              </button>
            )}
          </div>

          {updateState === "available" && updateInfo?.body && (
            <div className="stg-row stg-row-sub">
              <div className="stg-row-text">
                <strong>更新说明</strong>
                <span>{updateInfo.body}</span>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
