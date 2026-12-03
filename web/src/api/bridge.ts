import type {
  ActivityBreakdownItemDto,
  AppSnapshot,
  BuiltBlockDto,
  HeatmapDayDto,
  OutboundPrivacyLevel,
  PlanDto,
  PrivacySettingsDto,
  TodoDto,
} from "../types/ledger";
import { isTauriRuntime, tauriInvoke } from "./tauri";

const BASE_DAY = new Date(2026, 10, 28, 9, 0, 0, 0).getTime();
const MIN = 60_000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatDateIso(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Deterministic 24-week (168-day) mock history ending on 2026-11-28 with realistic 4-level spread. */
function buildMockHeatmap(todayProdMs: number, todayInterviewMs: number, todayTotalMs: number): HeatmapDayDto[] {
  const days: HeatmapDayDto[] = [];
  const end = new Date(2026, 10, 28);

  for (let offset = 167; offset >= 0; offset -= 1) {
    const d = new Date(end);
    d.setDate(end.getDate() - offset);
    const iso = formatDateIso(d);

    if (offset === 0) {
      days.push({
        date: iso,
        total_ms: todayTotalMs,
        by_plan: { prod: todayProdMs, interview: todayInterviewMs },
      });
      continue;
    }

    const dow = d.getDay();
    const seed = (offset * 41 + d.getDate() * 17 + (d.getMonth() + 1) * 11) % 100;
    const isRestDay = (dow === 0 && seed < 55) || (dow === 6 && seed < 28) || seed < 14;

    if (isRestDay) {
      days.push({ date: iso, total_ms: 0, by_plan: {} });
      continue;
    }

    // Spread realistically across light (30-60m), medium (70-130m), solid (140-210m), deep (220-320m)
    const wave = Math.sin(offset / 9) * 0.5 + 0.5;
    const intensity = (seed / 100) * 0.65 + wave * 0.35;
    const totalMins = Math.round(25 + intensity * 260);
    const prodShare = 0.45 + ((seed % 5) * 0.08);
    const interviewShare = seed % 3 === 0 ? 0 : 0.22 + ((seed % 4) * 0.05);
    const prodMs = Math.round(totalMins * prodShare) * MIN;
    const interviewMs = Math.round(totalMins * interviewShare) * MIN;
    const totalMs = Math.max(prodMs + interviewMs, totalMins * MIN);

    days.push({
      date: iso,
      total_ms: totalMs,
      by_plan: {
        ...(prodMs > 0 ? { prod: prodMs } : {}),
        ...(interviewMs > 0 ? { interview: interviewMs } : {}),
      },
    });
  }

  return days;
}

/**
 * Simulates Rust-side ledger aggregation so React stays strictly zero-accounting.
 * Invariant: identified_ms + unidentified_ms + blacklisted_ms === total_ms,
 * and sum(by_category) === total_ms.
 */
function recomputeMockSnapshot(draft: AppSnapshot): AppSnapshot {
  const planTodayMs = new Map<string, number>();
  for (const plan of draft.plans) {
    planTodayMs.set(plan.id, 0);
  }

  let totalMs = 0;
  let identifiedMs = 0;
  let unidentifiedMs = 0;
  let blacklistedMs = 0;
  let tentativeMs = 0;
  const byCategory: Record<string, number> = {};

  const blockAttrMap = new Map<string, { plan_id: string; plan_name: string; unidentified: boolean }>();

  for (const block of draft.blocks) {
    totalMs += block.duration_ms;

    const firstAttr = block.attributions[0];
    blockAttrMap.set(block.block_key, {
      plan_id: block.is_blacklisted ? "blacklisted" : firstAttr?.plan_id ?? "unidentified",
      plan_name: block.is_blacklisted ? "仅计时" : firstAttr?.plan_name ?? "待归类",
      unidentified: Boolean(block.unidentified || firstAttr?.plan_id === "unidentified"),
    });

    if (block.is_blacklisted) {
      blacklistedMs += block.duration_ms;
      byCategory["仅计时（黑名单）"] =
        (byCategory["仅计时（黑名单）"] ?? 0) + block.duration_ms;
      continue;
    }

    for (const attr of block.attributions) {
      if (attr.plan_id === "unidentified") {
        unidentifiedMs += attr.duration_ms;
        byCategory["待归类时间"] = (byCategory["待归类时间"] ?? 0) + attr.duration_ms;
      } else {
        identifiedMs += attr.duration_ms;
        byCategory[attr.plan_name] = (byCategory[attr.plan_name] ?? 0) + attr.duration_ms;
        if (planTodayMs.has(attr.plan_id)) {
          planTodayMs.set(
            attr.plan_id,
            (planTodayMs.get(attr.plan_id) ?? 0) + attr.duration_ms
          );
        }
      }

      if (attr.status === "tentative") {
        tentativeMs += attr.duration_ms;
      }
    }
  }

  const baseNonTodayTotals = new Map<string, number>([
    ["prod", 1740 * MIN],
    ["interview", 870 * MIN],
  ]);

  const plans = draft.plans.map((p) => {
    const today = planTodayMs.get(p.id) ?? 0;
    const prevTotal = baseNonTodayTotals.get(p.id) ?? Math.max(0, p.total_ms - p.today_ms);
    return {
      ...p,
      today_ms: today,
      total_ms: prevTotal + today,
    };
  });

  const activities = draft.activities.map((item) => {
    const synced = blockAttrMap.get(item.block_key);
    if (!synced) return item;
    return {
      ...item,
      plan_id: synced.plan_id,
      plan_name: synced.plan_name,
      is_unidentified: synced.unidentified,
    };
  });

  const heatmap = draft.heatmap.map((day) =>
    day.date === draft.summary.date
      ? {
          ...day,
          total_ms: totalMs,
          by_plan: Object.fromEntries(
            plans.filter((p) => p.today_ms > 0).map((p) => [p.id, p.today_ms])
          ),
        }
      : day
  );

  const latestBlock = draft.blocks[draft.blocks.length - 1];
  const latestAttr = latestBlock?.attributions[0];
  const widgetStatus: AppSnapshot["widget"]["current_status"] = latestBlock?.is_blacklisted
    ? "blacklisted"
    : latestAttr?.status === "tentative"
    ? "tentative"
    : "final";

  const topPlans = [...plans]
    .sort((a, b) => b.today_ms - a.today_ms)
    .slice(0, 3)
    .map((p) => ({ id: p.id, name: p.name, today_ms: p.today_ms }));

  return {
    ...draft,
    plans,
    activities,
    heatmap,
    summary: {
      ...draft.summary,
      total_ms: totalMs,
      identified_ms: identifiedMs,
      unidentified_ms: unidentifiedMs,
      blacklisted_ms: blacklistedMs,
      tentative_ms: tentativeMs,
      by_category: byCategory,
    },
    widget: {
      current_label: latestAttr ? latestAttr.plan_name : "未识别活动",
      current_status: widgetStatus,
      segment_duration_ms: latestBlock ? latestBlock.duration_ms : 0,
      today_total_ms: totalMs,
      top_plans: topPlans,
    },
  };
}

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

  const k1 = `${BASE_DAY}:2700000`;
  const k2 = `${BASE_DAY + 45 * MIN}:480000`;
  const k3 = `${BASE_DAY + 53 * MIN}:2100000`;
  const k4 = `${BASE_DAY + 88 * MIN}:600000`;
  const k5 = `${BASE_DAY + 98 * MIN}:1200000`;
  const k6 = `${BASE_DAY + 138 * MIN}:3000000`;

  // 09:00 -> 12:08 wall clock: 168m active + 20m idle gap (10:58 - 11:18)
  const blocks: BuiltBlockDto[] = [
    {
      block_key: k1,
      start_utc_ms: BASE_DAY,
      end_utc_ms: BASE_DAY + 45 * MIN,
      duration_ms: 45 * MIN,
      attributions: [
        {
          plan_id: "prod",
          plan_name: "个人产品",
          duration_ms: 45 * MIN,
          status: "final",
          source: "rule",
          confidence: 0.96,
          evidence: "命中工作区 Timanage（VS Code）与仓库规则",
        },
      ],
      interleave_summary: [
        {
          label: "沟通协作",
          duration_ms: 1 * MIN,
          switch_count: 2,
        },
      ],
      segment_count: 5,
    },
    {
      block_key: k2,
      start_utc_ms: BASE_DAY + 45 * MIN,
      end_utc_ms: BASE_DAY + 53 * MIN,
      duration_ms: 8 * MIN,
      attributions: [
        {
          plan_id: "category:沟通协作",
          plan_name: "沟通协作",
          duration_ms: 8 * MIN,
          status: "final",
          source: "rule",
          confidence: 0.98,
          evidence: "高频切屏超过防洗白双门槛（9次切换），独立拆出为沟通协作",
        },
      ],
      interleave_summary: [
        {
          label: "微信 / 邮件",
          duration_ms: 8 * MIN,
          switch_count: 9,
        },
      ],
      segment_count: 9,
    },
    {
      block_key: k3,
      start_utc_ms: BASE_DAY + 53 * MIN,
      end_utc_ms: BASE_DAY + 88 * MIN,
      duration_ms: 35 * MIN,
      attributions: [
        {
          plan_id: "prod",
          plan_name: "个人产品",
          duration_ms: 35 * MIN,
          status: "final",
          source: "cache",
          confidence: 0.92,
          evidence: "命中活跃规则缓存 workspace:timanage 与 docs.rs/rusqlite",
        },
      ],
      interleave_summary: [],
      segment_count: 4,
    },
    {
      block_key: k4,
      start_utc_ms: BASE_DAY + 88 * MIN,
      end_utc_ms: BASE_DAY + 98 * MIN,
      duration_ms: 10 * MIN,
      unidentified: true,
      attributions: [
        {
          plan_id: "unidentified",
          plan_name: "待归类时间",
          duration_ms: 10 * MIN,
          status: "tentative",
          source: "lexical_match",
          confidence: 0.42,
          evidence: "浏览器多标签阅读架构文章（zhihu.com / blog），置信度未达自动归入阈值",
        },
      ],
      interleave_summary: [],
      segment_count: 3,
    },
    {
      block_key: k5,
      start_utc_ms: BASE_DAY + 98 * MIN,
      end_utc_ms: BASE_DAY + 118 * MIN,
      duration_ms: 20 * MIN,
      attributions: [
        {
          plan_id: "prod",
          plan_name: "个人产品",
          duration_ms: 20 * MIN,
          status: "tentative",
          source: "text_llm",
          confidence: 0.84,
          evidence: "文本模型基于 Rust 编译与 SQLite 迁移上下文暂定归入",
        },
      ],
      interleave_summary: [],
      segment_count: 3,
    },
    {
      block_key: k6,
      start_utc_ms: BASE_DAY + 138 * MIN,
      end_utc_ms: BASE_DAY + 188 * MIN,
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
  ];

  // Granular "what specifically took time today" items summing to 168m
  const activities: ActivityBreakdownItemDto[] = [
    {
      id: "act_1",
      app: "VS Code",
      detail: "Timanage · Rust 核心账本与测试",
      duration_ms: 68 * MIN,
      plan_id: "prod",
      plan_name: "个人产品",
      block_key: k1,
    },
    {
      id: "act_2",
      app: "Chrome",
      detail: "leetcode.cn · LRU Cache 与并发锁",
      duration_ms: 36 * MIN,
      plan_id: "interview",
      plan_name: "面试准备",
      block_key: k6,
    },
    {
      id: "act_3",
      app: "Chrome",
      detail: "docs.rs/rusqlite · SQLite WAL 文档",
      duration_ms: 32 * MIN,
      plan_id: "prod",
      plan_name: "个人产品",
      block_key: k3,
    },
    {
      id: "act_4",
      app: "Notion",
      detail: "系统设计笔记 · 高并发限流",
      duration_ms: 14 * MIN,
      plan_id: "interview",
      plan_name: "面试准备",
      block_key: k6,
    },
    {
      id: "act_5",
      app: "Chrome",
      detail: "zhihu.com · 桌面端架构讨论帖",
      duration_ms: 10 * MIN,
      plan_id: "unidentified",
      plan_name: "待归类",
      block_key: k4,
      is_unidentified: true,
    },
    {
      id: "act_6",
      app: "微信 / 邮件",
      detail: "消息回复与日常沟通",
      duration_ms: 8 * MIN,
      plan_id: "category:沟通协作",
      plan_name: "沟通协作",
      block_key: k2,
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
      utc_ms: BASE_DAY + 119 * MIN,
      time_range: "10:38 – 10:58（20 分钟）",
      model: "deepseek-chat",
      mode: "text" as const,
      tokens: 1420,
      estimated_cost_cny: 0.0024,
      apps: ["VS Code", "Chrome"],
      hints: ["docs.rs/rusqlite", "SQLite WAL busy_timeout"],
      redacted_items: ["本地路径与会话编号已自动遮挡"],
      redacted_payload:
        '{"block":"10:38-10:58","apps":["code.exe","chrome.exe"],"hints":["docs.rs/rusqlite","SQLite WAL busy_timeout [REDACTED_ID]"]}',
      result_summary: "暂定归入「个人产品」（把握度 84%）",
    },
    {
      id: "out_2",
      utc_ms: BASE_DAY + 188 * MIN,
      time_range: "11:18 – 12:08（50 分钟）",
      model: "deepseek-chat",
      mode: "text" as const,
      tokens: 980,
      estimated_cost_cny: 0.0016,
      apps: ["Chrome", "Notion"],
      hints: ["leetcode.cn/problems/lru-cache", "系统设计笔记"],
      redacted_items: ["未包含账号邮箱与正文片段"],
      redacted_payload:
        '{"block":"11:18-12:08","apps":["chrome.exe","notion.exe"],"hints":["leetcode.cn/problems/lru-cache","系统设计笔记"]}',
      result_summary: "归入「面试准备」（把握度 95%）",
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

  return recomputeMockSnapshot({
    summary: {
      date: "2026-11-28",
      total_ms: 168 * MIN,
      identified_ms: 158 * MIN,
      unidentified_ms: 10 * MIN,
      blacklisted_ms: 0,
      possible_idle_ms: 20 * MIN,
      tentative_ms: 30 * MIN,
      by_category: {},
    },
    blocks,
    plans,
    todos,
    rule_cache,
    outbound_logs,
    activities,
    heatmap: buildMockHeatmap(100 * MIN, 50 * MIN, 168 * MIN),
    settings,
    widget: {
      current_label: "面试准备",
      current_status: "final",
      segment_duration_ms: 50 * MIN,
      today_total_ms: 168 * MIN,
      top_plans: [],
    },
  });
}

let state: AppSnapshot = createInitialSnapshot();
let mockDarkroomUntilMs = 0;

function cloneState(): AppSnapshot {
  const copy = structuredClone(state);
  const rem = Math.max(0, mockDarkroomUntilMs - Date.now());
  copy.widget.darkroom_remaining_ms = rem;
  if (rem > 0) {
    copy.widget.current_status = "blacklisted";
    copy.widget.current_label = "暗房仅计时";
  }
  return copy;
}

export const bridge = {
  async setDarkroomTimer(minutes: number): Promise<number> {
    if (isTauriRuntime()) {
      return tauriInvoke<number>("set_darkroom_timer", { minutes });
    }
    if (minutes <= 0) {
      mockDarkroomUntilMs = 0;
      return 0;
    }
    const dur = minutes * 60_000;
    mockDarkroomUntilMs = Date.now() + dur;
    return dur;
  },

  async getSnapshot(): Promise<AppSnapshot> {
    if (isTauriRuntime()) {
      return tauriInvoke<AppSnapshot>("get_app_snapshot");
    }
    return cloneState();
  },

  async addTodo(title: string, planId: string | null): Promise<AppSnapshot> {
    const trimmed = title.trim();
    if (!trimmed) return this.getSnapshot();
    if (isTauriRuntime()) {
      return tauriInvoke<AppSnapshot>("add_todo", { title: trimmed, planId });
    }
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
    if (isTauriRuntime()) {
      return tauriInvoke<AppSnapshot>("toggle_todo", { todoId });
    }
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
    if (isTauriRuntime()) {
      return tauriInvoke<AppSnapshot>("add_plan", { input });
    }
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
    state = recomputeMockSnapshot(state);
    return cloneState();
  },

  async updatePlan(input: {
    id: string;
    name: string;
    description: string;
    repos: string[];
    domains: string[];
    keywords: string[];
  }): Promise<AppSnapshot> {
    if (isTauriRuntime()) {
      return tauriInvoke<AppSnapshot>("update_plan", { input });
    }
    const nextName = input.name.trim();
    state.plans = state.plans.map((p) =>
      p.id === input.id
        ? {
            ...p,
            name: nextName,
            description: input.description.trim(),
            repos: input.repos,
            domains: input.domains,
            keywords: input.keywords,
          }
        : p
    );
    state.blocks = state.blocks.map((b) => ({
      ...b,
      attributions: b.attributions.map((a) =>
        a.plan_id === input.id ? { ...a, plan_name: nextName } : a
      ),
    }));
    state = recomputeMockSnapshot(state);
    return cloneState();
  },

  async deletePlan(planId: string): Promise<AppSnapshot> {
    if (isTauriRuntime()) {
      return tauriInvoke<AppSnapshot>("delete_plan", { planId });
    }
    state.plans = state.plans.filter((p) => p.id !== planId);
    state.rule_cache = state.rule_cache.filter((r) => r.plan_id !== planId);
    state.todos = state.todos.map((t) =>
      t.plan_id === planId ? { ...t, plan_id: null } : t
    );
    state.blocks = state.blocks.map((b) => {
      if (b.is_blacklisted || b.is_idle) return b;
      const primary = b.attributions[0];
      if (!primary || primary.plan_id !== planId) return b;
      return {
        ...b,
        unidentified: true,
        attributions: [
          {
            plan_id: "unidentified",
            plan_name: "待归类时间",
            duration_ms: b.duration_ms,
            status: "tentative",
            source: "lexical_match",
            confidence: 0.42,
            evidence: "关联目标已删除，等待重新确认",
          },
        ],
      };
    });
    state = recomputeMockSnapshot(state);
    return cloneState();
  },

  async submitCorrection(blockKey: string | string[], planId: string): Promise<AppSnapshot> {
    const keys = new Set(Array.isArray(blockKey) ? blockKey : [blockKey]);
    if (isTauriRuntime()) {
      return tauriInvoke<AppSnapshot>("submit_correction", { blockKeys: [...keys], planId });
    }
    const targetPlan = state.plans.find((p) => p.id === planId);
    const isUnid = planId === "unidentified";
    const label = targetPlan
      ? targetPlan.name
      : isUnid
      ? "待归类时间"
      : planId.startsWith("category:")
      ? planId.slice("category:".length)
      : planId;

    state.blocks = state.blocks.map((b) => {
      if (!keys.has(b.block_key) || b.is_blacklisted || b.is_idle) return b;
      return {
        ...b,
        unidentified: isUnid,
        attributions: [
          {
            plan_id: planId,
            plan_name: label,
            duration_ms: b.duration_ms,
            status: isUnid ? "tentative" : "final",
            source: isUnid ? "lexical_match" : "user_correction",
            confidence: isUnid ? 0.42 : 1.0,
            evidence: isUnid
              ? "已退回待归类状态，等待重新确认"
              : "用户手动修正归属（已锁定，优先级最高）",
          },
        ],
      };
    });
    state = recomputeMockSnapshot(state);
    return cloneState();
  },

  async deleteBlock(blockKey: string, startUtcMs: number, endUtcMs: number): Promise<AppSnapshot> {
    if (isTauriRuntime()) {
      return tauriInvoke<AppSnapshot>("delete_block", { blockKey, startUtcMs, endUtcMs });
    }
    state.blocks = state.blocks.filter((b) => b.block_key !== blockKey);
    state.activities = state.activities.filter((a) => a.block_key !== blockKey);
    state = recomputeMockSnapshot(state);
    return cloneState();
  },

  async blacklistRuleCache(featureKey: string): Promise<AppSnapshot> {
    if (isTauriRuntime()) {
      return tauriInvoke<AppSnapshot>("blacklist_rule_cache", { featureKey });
    }
    state.rule_cache = state.rule_cache.map((r) =>
      r.feature_key === featureKey ? { ...r, status: "blacklisted" } : r
    );
    return cloneState();
  },

  async savePrivacySettings(
    partial: Partial<PrivacySettingsDto> & { outbound_level?: OutboundPrivacyLevel }
  ): Promise<AppSnapshot> {
    if (isTauriRuntime()) {
      return tauriInvoke<AppSnapshot>("save_privacy_settings", { partial });
    }
    state.settings = { ...state.settings, ...partial };
    return cloneState();
  },
};
