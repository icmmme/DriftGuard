import type {
  AppSnapshot,
  BuiltBlockDto,
  OutboundPrivacyLevel,
  PlanDto,
  PrivacySettingsDto,
  TodoDto,
} from "../types/ledger";

const BASE_DAY = new Date(2026, 10, 28, 9, 0, 0, 0).getTime();
const MIN = 60_000;

function createInitialSnapshot(): AppSnapshot {
  const plans: PlanDto[] = [
    {
      id: "prod",
      name: "个人产品",
      description: "DriftGuard 桌面时间账本（Rust + Tauri + React）",
      keywords: ["driftguard", "rust", "sqlite", "tauri"],
      repos: ["Timanage"],
      domains: ["docs.rs"],
      today_ms: 100 * MIN,
      total_ms: 1840 * MIN,
    },
    {
      id: "interview",
      name: "面试准备",
      description: "算法刷题、系统设计与简历打磨",
      keywords: ["leetcode", "面试", "系统设计", "八股文"],
      repos: [],
      domains: ["leetcode.cn"],
      today_ms: 50 * MIN,
      total_ms: 920 * MIN,
    },
  ];

  const blocks: BuiltBlockDto[] = [
    {
      block_key: `${BASE_DAY}:1000`,
      start_utc_ms: BASE_DAY,
      end_utc_ms: BASE_DAY + 48 * MIN,
      duration_ms: 48 * MIN,
      attributions: [
        {
          plan_id: "prod",
          plan_name: "个人产品",
          duration_ms: 48 * MIN,
          status: "final",
          source: "rule",
          confidence: 0.95,
          evidence: "命中工作区 Timanage（VS Code）",
        },
      ],
      interleave_summary: [
        {
          label: "沟通协作",
          duration_ms: 1 * MIN,
          switch_count: 2,
        },
      ],
      segment_count: 6,
    },
    {
      block_key: `${BASE_DAY + 48 * MIN}:2880000`,
      start_utc_ms: BASE_DAY + 48 * MIN,
      end_utc_ms: BASE_DAY + 84 * MIN,
      duration_ms: 36 * MIN,
      attributions: [
        {
          plan_id: "prod",
          plan_name: "个人产品",
          duration_ms: 28 * MIN,
          status: "tentative",
          source: "text_llm",
          confidence: 0.84,
          evidence: "编辑器与 docs.rs/rusqlite 连续活动块推理",
        },
        {
          plan_id: "category:沟通协作",
          plan_name: "沟通协作",
          duration_ms: 8 * MIN,
          status: "final",
          source: "rule",
          confidence: 0.98,
          evidence: "高频切屏超过防洗白阈值（9次切换），独立拆出",
        },
      ],
      interleave_summary: [
        {
          label: "沟通协作",
          duration_ms: 8 * MIN,
          switch_count: 9,
        },
      ],
      segment_count: 19,
    },
    {
      block_key: `${BASE_DAY + 150 * MIN}:9000000`,
      start_utc_ms: BASE_DAY + 150 * MIN,
      end_utc_ms: BASE_DAY + 200 * MIN,
      duration_ms: 50 * MIN,
      attributions: [
        {
          plan_id: "interview",
          plan_name: "面试准备",
          duration_ms: 50 * MIN,
          status: "final",
          source: "rule",
          confidence: 0.95,
          evidence: "命中域名 leetcode.cn 与关键词「系统设计」",
        },
      ],
      interleave_summary: [],
      segment_count: 4,
    },
    {
      block_key: `${BASE_DAY + 205 * MIN}:12300000`,
      start_utc_ms: BASE_DAY + 205 * MIN,
      end_utc_ms: BASE_DAY + 215 * MIN,
      duration_ms: 10 * MIN,
      attributions: [
        {
          plan_id: "category:仅计时（黑名单）",
          plan_name: "仅计时（黑名单）",
          duration_ms: 10 * MIN,
          status: "final",
          source: "rule",
          confidence: 1.0,
          evidence: "命中进程黑名单（keepassxc.exe），未读取内容",
        },
      ],
      interleave_summary: [],
      segment_count: 1,
      is_blacklisted: true,
    },
    {
      block_key: `${BASE_DAY + 220 * MIN}:13200000`,
      start_utc_ms: BASE_DAY + 220 * MIN,
      end_utc_ms: BASE_DAY + 244 * MIN,
      duration_ms: 24 * MIN,
      attributions: [
        {
          plan_id: "prod",
          plan_name: "个人产品",
          duration_ms: 24 * MIN,
          status: "tentative",
          source: "cache",
          confidence: 0.9,
          evidence: "命中活跃规则缓存 workspace:timanage",
        },
      ],
      interleave_summary: [],
      segment_count: 2,
    },
  ];

  const todos: TodoDto[] = [
    {
      id: "todo_1",
      title: "下午寄快递",
      due_date: "2026-11-28",
      plan_id: null,
      completed: false,
    },
    {
      id: "todo_2",
      title: "梳理 DPAPI 密钥存储单元测试",
      due_date: "2026-11-28",
      plan_id: "prod",
      completed: true,
    },
    {
      id: "todo_3",
      title: "复盘 LRU Cache 与并发锁题型",
      due_date: "2026-11-28",
      plan_id: "interview",
      completed: false,
    },
  ];

  const rule_cache = [
    {
      feature_key: "workspace:timanage",
      plan_id: "prod",
      source: "user_correction" as const,
      hit_count: 6,
      status: "active" as const,
    },
    {
      feature_key: "domain_path:docs.rs/rusqlite",
      plan_id: "prod",
      source: "text_llm" as const,
      hit_count: 3,
      status: "active" as const,
    },
    {
      feature_key: "domain_path:zhihu.com/question",
      plan_id: "interview",
      source: "text_llm" as const,
      hit_count: 1,
      status: "candidate" as const,
    },
  ];

  const outbound_logs = [
    {
      id: "out_1",
      utc_ms: BASE_DAY + 85 * MIN,
      model: "deepseek-chat",
      mode: "text" as const,
      tokens: 1420,
      redacted_payload:
        '{"block":"09:48-10:24","apps":["code.exe","chrome.exe"],"hints":["docs.rs/rusqlite","SQLite WAL busy_timeout [REDACTED_ID]"]}',
      result_summary: "归入「个人产品」(置信度 0.84)",
    },
    {
      id: "out_2",
      utc_ms: BASE_DAY + 202 * MIN,
      model: "deepseek-chat",
      mode: "text" as const,
      tokens: 980,
      redacted_payload:
        '{"block":"11:30-12:20","apps":["chrome.exe"],"hints":["leetcode.cn/problems/lru-cache","系统设计笔记"]}',
      result_summary: "归入「面试准备」(置信度 0.92)",
    },
  ];

  const settings: PrivacySettingsDto = {
    outbound_level: "text_only",
    blacklist_processes: ["keepassxc.exe", "1password.exe", "bitwarden.exe"],
    blacklist_keywords: ["InPrivate", "无痕", "隐身", "网上银行"],
    text_model_base_url: "https://api.deepseek.com/v1",
    text_model_name: "deepseek-chat",
    vision_model_base_url: "",
    vision_model_name: "",
    retention_days: 30,
  };

  return {
    summary: {
      date: "2026-11-28",
      total_ms: 168 * MIN,
      identified_ms: 150 * MIN,
      unidentified_ms: 0,
      blacklisted_ms: 10 * MIN,
      possible_idle_ms: 8 * MIN,
      tentative_ms: 52 * MIN,
      by_category: {
        个人产品: 100 * MIN,
        面试准备: 50 * MIN,
        沟通协作: 8 * MIN,
        "仅计时（黑名单）": 10 * MIN,
      },
    },
    blocks,
    plans,
    todos,
    rule_cache,
    outbound_logs,
    settings,
    widget: {
      current_label: "个人产品",
      current_status: "tentative",
      segment_duration_ms: 24 * MIN,
      today_total_ms: 168 * MIN,
      top_plans: [
        { id: "prod", name: "个人产品", today_ms: 100 * MIN },
        { id: "interview", name: "面试准备", today_ms: 50 * MIN },
      ],
    },
  };
}

let state: AppSnapshot = createInitialSnapshot();

function cloneState(): AppSnapshot {
  return structuredClone(state);
}

export const bridge = {
  async getSnapshot(): Promise<AppSnapshot> {
    return cloneState();
  },

  async addTodo(title: string, planId: string | null): Promise<AppSnapshot> {
    const trimmed = title.trim();
    if (!trimmed) return cloneState();
    state.todos.unshift({
      id: `todo_${Date.now()}`,
      title: trimmed,
      due_date: state.summary.date,
      plan_id: planId,
      completed: false,
    });
    return cloneState();
  },

  async toggleTodo(todoId: string): Promise<AppSnapshot> {
    state.todos = state.todos.map((t) =>
      t.id === todoId ? { ...t, completed: !t.completed } : t
    );
    return cloneState();
  },

  async addPlan(input: {
    name: string;
    description: string;
    repos: string[];
    domains: string[];
    keywords: string[];
  }): Promise<AppSnapshot> {
    const id = `plan_${Date.now()}`;
    state.plans.push({
      id,
      name: input.name.trim(),
      description: input.description.trim(),
      repos: input.repos,
      domains: input.domains,
      keywords: input.keywords,
      today_ms: 0,
      total_ms: 0,
    });
    return cloneState();
  },

  async submitCorrection(blockKey: string, planId: string): Promise<AppSnapshot> {
    const targetPlan = state.plans.find((p) => p.id === planId);
    const label = targetPlan ? targetPlan.name : planId;
    state.blocks = state.blocks.map((b) => {
      if (b.block_key !== blockKey) return b;
      return {
        ...b,
        attributions: [
          {
            plan_id: planId,
            plan_name: label,
            duration_ms: b.duration_ms,
            status: "final",
            source: "user_correction",
            confidence: 1.0,
            evidence: "用户在时间线手动修正（已锁定覆盖自动归属）",
          },
        ],
      };
    });
    return cloneState();
  },

  async blacklistRuleCache(featureKey: string): Promise<AppSnapshot> {
    state.rule_cache = state.rule_cache.map((r) =>
      r.feature_key === featureKey ? { ...r, status: "blacklisted" } : r
    );
    return cloneState();
  },

  async savePrivacySettings(
    partial: Partial<PrivacySettingsDto> & { outbound_level?: OutboundPrivacyLevel }
  ): Promise<AppSnapshot> {
    state.settings = { ...state.settings, ...partial };
    return cloneState();
  },
};
