import { useState } from "react";
import { Check, Lock, Plus, Send, ShieldCheck, X } from "lucide-react";
import type { OutboundPrivacyLevel, PrivacySettingsDto } from "../types/ledger";

interface SettingsPageProps {
  settings: PrivacySettingsDto;
  onSaveSettings: (partial: Partial<PrivacySettingsDto>) => void;
}

const OUTBOUND_LEVELS: Array<{
  value: OutboundPrivacyLevel;
  title: string;
  desc: string;
  sentItems: string[];
}> = [
  {
    value: "local_only",
    title: "纯本地（零外发）",
    desc: "所有归类只用本地规则、缓存和关键词匹配，绝不联网。",
    sentItems: ["无任何数据离开你的电脑"],
  },
  {
    value: "text_only",
    title: "只发脱敏文字（推荐）",
    desc: "仅在本地拿不准的长时段，发送脱敏后的软件名、域名路径与标题线索。",
    sentItems: ["脱敏后的软件名与网页域名", "去除路径/编号后的简短窗口线索"],
  },
  {
    value: "allow_screenshots",
    title: "允许必要时发截图",
    desc: "文字线索仍看不清时，再发送裁剪后的当前窗口截图给视觉模型。",
    sentItems: ["脱敏后的软件名与网页域名", "必要时附带一张裁剪后的当前窗口截图"],
  },
];

const ALWAYS_LOCAL_ITEMS = [
  "密码管理器、无痕/隐私浏览窗口",
  "聊天正文、邮件正文、剪贴板与按键内容",
  "本地 SQLite 账本数据库与历史明细",
];

const PRIVACY_PRESETS: Array<{
  id: string;
  label: string;
  hint: string;
  processes: string[];
  keywords: string[];
}> = [
  {
    id: "passwords",
    label: "密码管理器",
    hint: "KeePassXC / 1Password / Bitwarden",
    processes: ["keepassxc.exe", "1password.exe", "bitwarden.exe"],
    keywords: [],
  },
  {
    id: "incognito",
    label: "浏览器无痕窗口",
    hint: "InPrivate / 无痕 / 隐身",
    processes: [],
    keywords: ["InPrivate", "无痕", "隐身"],
  },
  {
    id: "banking",
    label: "网银与支付页面",
    hint: "网上银行 / 支付宝 / 收银台",
    processes: [],
    keywords: ["网上银行", "收银台"],
  },
  {
    id: "chat",
    label: "私人聊天窗口",
    hint: "WeChat / Telegram",
    processes: ["WeChat.exe", "Telegram.exe"],
    keywords: [],
  },
];

const MODEL_PRESETS = [
  {
    id: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    note: "性价比高，中文归类准",
  },
  {
    id: "qwen",
    label: "通义千问",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
    note: "国内直连稳定",
  },
  {
    id: "glm",
    label: "智谱 GLM",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-4-flash",
    note: "响应快、免费/低价档丰富",
  },
  {
    id: "ollama",
    label: "本地 Ollama（不出网）",
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "qwen2.5:7b",
    note: "数据完全留在本机",
  },
];

const RETENTION_OPTIONS = [
  { days: 7, label: "7 天" },
  { days: 30, label: "30 天（推荐）" },
  { days: 90, label: "90 天" },
  { days: 365, label: "1 年" },
];

export function SettingsPage({ settings, onSaveSettings }: SettingsPageProps) {
  const [newProc, setNewProc] = useState("");
  const [newKeyword, setNewKeyword] = useState("");
  const [showVision, setShowVision] = useState(
    Boolean(settings.vision_model_base_url || settings.vision_model_name)
  );

  const currentLevel =
    OUTBOUND_LEVELS.find((o) => o.value === settings.outbound_level) ?? OUTBOUND_LEVELS[1];

  const isPresetActive = (preset: (typeof PRIVACY_PRESETS)[number]) => {
    const procOk = preset.processes.every((p) => settings.blacklist_processes.includes(p));
    const kwOk = preset.keywords.every((k) => settings.blacklist_keywords.includes(k));
    return procOk && kwOk;
  };

  const togglePreset = (preset: (typeof PRIVACY_PRESETS)[number]) => {
    const active = isPresetActive(preset);
    if (active) {
      onSaveSettings({
        blacklist_processes: settings.blacklist_processes.filter(
          (p) => !preset.processes.includes(p)
        ),
        blacklist_keywords: settings.blacklist_keywords.filter(
          (k) => !preset.keywords.includes(k)
        ),
      });
    } else {
      onSaveSettings({
        blacklist_processes: Array.from(
          new Set([...settings.blacklist_processes, ...preset.processes])
        ),
        blacklist_keywords: Array.from(
          new Set([...settings.blacklist_keywords, ...preset.keywords])
        ),
      });
    }
  };

  const addBlacklistProcess = (e: React.FormEvent) => {
    e.preventDefault();
    const val = newProc.trim();
    if (!val || settings.blacklist_processes.includes(val)) return;
    onSaveSettings({
      blacklist_processes: [...settings.blacklist_processes, val],
    });
    setNewProc("");
  };

  const addBlacklistKeyword = (e: React.FormEvent) => {
    e.preventDefault();
    const val = newKeyword.trim();
    if (!val || settings.blacklist_keywords.includes(val)) return;
    onSaveSettings({
      blacklist_keywords: [...settings.blacklist_keywords, val],
    });
    setNewKeyword("");
  };

  return (
    <div className="page-stack">
      {/* 1. Data Boundary Level + Live Visual Comparison */}
      <section className="card">
        <div className="card-header">
          <div>
            <h3>数据外发边界</h3>
            <p className="muted-text">
              选定档位后，下方会明确标出哪些数据永远留在本机、哪些会被脱敏发出
            </p>
          </div>
        </div>

        <div className="radio-grid">
          {OUTBOUND_LEVELS.map((opt) => (
            <label
              key={opt.value}
              className={`radio-card ${
                settings.outbound_level === opt.value ? "radio-card-active" : ""
              }`}
            >
              <input
                type="radio"
                name="outbound_level"
                checked={settings.outbound_level === opt.value}
                onChange={() => onSaveSettings({ outbound_level: opt.value })}
              />
              <div>
                <strong>{opt.title}</strong>
                <p className="muted-text">{opt.desc}</p>
              </div>
            </label>
          ))}
        </div>

        <div className="boundary-compare">
          <div className="boundary-col is-local">
            <div className="boundary-col-head">
              <Lock size={14} />
              <strong>始终留在你的电脑里</strong>
            </div>
            <ul>
              {ALWAYS_LOCAL_ITEMS.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="boundary-col is-sent">
            <div className="boundary-col-head">
              <Send size={14} />
              <strong>当前档位可能发给模型</strong>
            </div>
            <ul>
              {currentLevel.sentItems.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 2. Blacklist with One-Click Common Privacy Scenarios */}
      <section className="card">
        <div className="card-header">
          <div>
            <h3>隐私黑名单（只记时长，不看内容）</h3>
            <p className="muted-text">
              命中以下场景时，系统立即忽略窗口标题与网页地址，只统计使用了几分钟
            </p>
          </div>
        </div>

        <div className="preset-grid">
          {PRIVACY_PRESETS.map((preset) => {
            const active = isPresetActive(preset);
            return (
              <button
                key={preset.id}
                type="button"
                className={`preset-toggle${active ? " is-active" : ""}`}
                aria-pressed={active}
                onClick={() => togglePreset(preset)}
              >
                <span className="preset-toggle-check">
                  {active ? <Check size={13} /> : <ShieldCheck size={13} />}
                </span>
                <span className="preset-toggle-text">
                  <strong>{preset.label}</strong>
                  <small>{preset.hint}</small>
                </span>
              </button>
            );
          })}
        </div>

        <div className="two-col-grid settings-custom-blacklist">
          <div>
            <h4 className="settings-subhead">自定义屏蔽软件</h4>
            <form className="inline-form" onSubmit={addBlacklistProcess}>
              <input
                type="text"
                className="input-sm"
                placeholder="输入进程名，如 keepassxc.exe"
                value={newProc}
                onChange={(e) => setNewProc(e.target.value)}
              />
              <button type="submit" className="btn-primary btn-xs">
                <Plus size={13} /> 添加
              </button>
            </form>
            <div className="chip-list">
              {settings.blacklist_processes.map((proc) => (
                <span key={proc} className="pill-neutral">
                  {proc}
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`移除 ${proc}`}
                    onClick={() =>
                      onSaveSettings({
                        blacklist_processes: settings.blacklist_processes.filter(
                          (x) => x !== proc
                        ),
                      })
                    }
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div>
            <h4 className="settings-subhead">自定义屏蔽标题 / 网页关键词</h4>
            <form className="inline-form" onSubmit={addBlacklistKeyword}>
              <input
                type="text"
                className="input-sm"
                placeholder="输入关键词，如 工资单"
                value={newKeyword}
                onChange={(e) => setNewKeyword(e.target.value)}
              />
              <button type="submit" className="btn-primary btn-xs">
                <Plus size={13} /> 添加
              </button>
            </form>
            <div className="chip-list">
              {settings.blacklist_keywords.map((kw) => (
                <span key={kw} className="pill-neutral">
                  {kw}
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`移除 ${kw}`}
                    onClick={() =>
                      onSaveSettings({
                        blacklist_keywords: settings.blacklist_keywords.filter((x) => x !== kw),
                      })
                    }
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Model Setup with One-Click Provider Presets */}
      <section className="card">
        <div className="card-header">
          <div>
            <h3>AI 归类模型（可选）</h3>
            <p className="muted-text">
              点选下方常见服务商自动填好接口地址；如果选「本地 Ollama」，数据完全不出本机
            </p>
          </div>
        </div>

        <div className="provider-row">
          {MODEL_PRESETS.map((p) => {
            const active = settings.text_model_base_url === p.baseUrl;
            return (
              <button
                key={p.id}
                type="button"
                className={`provider-pill${active ? " is-active" : ""}`}
                onClick={() =>
                  onSaveSettings({
                    text_model_base_url: p.baseUrl,
                    text_model_name: p.model,
                  })
                }
              >
                <strong>{p.label}</strong>
                <small>{p.note}</small>
              </button>
            );
          })}
        </div>

        <div className="two-col-grid">
          <label className="field-label">
            接口地址（OpenAI 兼容）
            <input
              type="text"
              className="input-md"
              value={settings.text_model_base_url}
              onChange={(e) => onSaveSettings({ text_model_base_url: e.target.value })}
            />
          </label>
          <label className="field-label">
            模型名称
            <input
              type="text"
              className="input-md"
              value={settings.text_model_name}
              onChange={(e) => onSaveSettings({ text_model_name: e.target.value })}
            />
          </label>
        </div>

        <div className="vision-toggle-wrap">
          <label className="field-label-inline">
            <input
              type="checkbox"
              checked={showVision}
              onChange={(e) => {
                setShowVision(e.target.checked);
                if (!e.target.checked) {
                  onSaveSettings({ vision_model_base_url: "", vision_model_name: "" });
                }
              }}
            />
            <span>启用视觉模型兜底（仅在文字线索看不清且允许截图时调用）</span>
          </label>

          {showVision && (
            <div className="two-col-grid" style={{ marginTop: 10 }}>
              <label className="field-label">
                视觉模型接口地址
                <input
                  type="text"
                  className="input-md"
                  placeholder="例如 https://open.bigmodel.cn/api/paas/v4"
                  value={settings.vision_model_base_url}
                  onChange={(e) => onSaveSettings({ vision_model_base_url: e.target.value })}
                />
              </label>
              <label className="field-label">
                视觉模型名称
                <input
                  type="text"
                  className="input-md"
                  placeholder="例如 glm-4.6v-flash / qwen3-vl-flash"
                  value={settings.vision_model_name}
                  onChange={(e) => onSaveSettings({ vision_model_name: e.target.value })}
                />
              </label>
            </div>
          )}
        </div>

        <div className="retention-row">
          <div className="retention-head">
            <div>
              <strong>窗口标题明细保留时长</strong>
              <p className="muted-text">
                到期自动清理细粒度窗口标题，每天各计划的总时长账单永久保留
              </p>
            </div>
            <div className="dg-seg-pills">
              {RETENTION_OPTIONS.map((opt) => (
                <button
                  key={opt.days}
                  type="button"
                  className={`dg-seg-pill${
                    settings.retention_days === opt.days ? " is-active" : ""
                  }`}
                  onClick={() => onSaveSettings({ retention_days: opt.days })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
