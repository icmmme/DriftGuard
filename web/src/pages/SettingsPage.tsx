import { useState } from "react";
import { Plus, X } from "lucide-react";
import type { OutboundPrivacyLevel, PrivacySettingsDto } from "../types/ledger";

interface SettingsPageProps {
  settings: PrivacySettingsDto;
  onSaveSettings: (partial: Partial<PrivacySettingsDto>) => void;
}

const OUTBOUND_LEVELS: Array<{
  value: OutboundPrivacyLevel;
  title: string;
  desc: string;
}> = [
  {
    value: "local_only",
    title: "纯本地",
    desc: "不向外部发送任何数据，仅使用本地规则、缓存与 BM25 词面匹配。",
  },
  {
    value: "text_only",
    title: "只发文字（默认推荐）",
    desc: "仅对长时未识别块外发脱敏后的窗口标题、域名路径与本地 OCR 文字片段。",
  },
  {
    value: "allow_screenshots",
    title: "允许发截图",
    desc: "文字仍看不清的长时段，额外发送裁剪后的当前窗口截图给视觉模型。",
  },
];

export function SettingsPage({ settings, onSaveSettings }: SettingsPageProps) {
  const [newProc, setNewProc] = useState("");
  const [newKeyword, setNewKeyword] = useState("");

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
      <section className="card">
        <div className="card-header">
          <div>
            <h3>数据外发级别</h3>
            <p className="muted-text">
              读取层（规则、缓存、BM25）始终本地运行；外发仅影响深度层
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
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3>黑名单（仅计时，不采集内容）</h3>
            <p className="muted-text">
              命中的进程或标题关键词会立即清空标题与上下文，不落盘、不外发
            </p>
          </div>
        </div>

        <div className="two-col-grid">
          <div>
            <h4>黑名单进程</h4>
            <form className="inline-form" onSubmit={addBlacklistProcess}>
              <input
                type="text"
                className="input-sm"
                placeholder="例如：keepassxc.exe"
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
            <h4>黑名单标题/域名关键词</h4>
            <form className="inline-form" onSubmit={addBlacklistKeyword}>
              <input
                type="text"
                className="input-sm"
                placeholder="例如：网上银行"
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

      <section className="card">
        <div className="card-header">
          <div>
            <h3>模型接入（OpenAI 兼容接口）</h3>
            <p className="muted-text">
              可接入 DeepSeek、通义、智谱、豆包或本地 Ollama；视觉模型留空则跳过截图分析
            </p>
          </div>
        </div>

        <div className="two-col-grid">
          <div className="field-stack">
            <h4>文本模型（主力）</h4>
            <label className="field-label">
              Base URL
              <input
                type="text"
                className="input-md"
                value={settings.text_model_base_url}
                onChange={(e) => onSaveSettings({ text_model_base_url: e.target.value })}
              />
            </label>
            <label className="field-label">
              Model Name
              <input
                type="text"
                className="input-md"
                value={settings.text_model_name}
                onChange={(e) => onSaveSettings({ text_model_name: e.target.value })}
              />
            </label>
          </div>

          <div className="field-stack">
            <h4>视觉模型（可选兜底）</h4>
            <label className="field-label">
              Base URL
              <input
                type="text"
                className="input-md"
                placeholder="留空则跳过截图视觉分析"
                value={settings.vision_model_base_url}
                onChange={(e) => onSaveSettings({ vision_model_base_url: e.target.value })}
              />
            </label>
            <label className="field-label">
              Model Name
              <input
                type="text"
                className="input-md"
                placeholder="例如：glm-4.6v-flash / qwen3-vl-flash"
                value={settings.vision_model_name}
                onChange={(e) => onSaveSettings({ vision_model_name: e.target.value })}
              />
            </label>
          </div>
        </div>

        <div className="retention-row">
          <label className="field-label-inline">
            原始窗口标题明细保留天数：
            <input
              type="number"
              className="input-xs tabular-nums"
              min={1}
              max={365}
              value={settings.retention_days}
              onChange={(e) =>
                onSaveSettings({ retention_days: Number(e.target.value) || 30 })
              }
            />
            <span className="muted-text">天（超期自动清理明细，仅保留时长汇总）</span>
          </label>
        </div>
      </section>
    </div>
  );
}
