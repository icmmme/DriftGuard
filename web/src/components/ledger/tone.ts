import type { AttributionDto, AttributionStatus, BuiltBlockDto, PlanDto } from "../../types/ledger";

/**
 * Colour semantics shared by every theme:
 * - plans own colour (plan-0..3)
 * - system states own texture (routine = neutral, unknown = hatch, private = dots)
 * - idle time is simply empty rail
 */
export type Tone = "plan-0" | "plan-1" | "plan-2" | "plan-3" | "routine" | "unknown" | "private";
export type LiveStatus = AttributionStatus | "blacklisted";

export const MIN_MS = 60_000;

const SYSTEM_CATEGORY_NAMES = new Set(["待归类时间", "未识别", "仅计时（黑名单）", "可能空闲"]);

export function minutes(ms: number): number {
  return Math.max(0, Math.round(ms / MIN_MS));
}

export function planIndex(planId: string, plans: PlanDto[]): number {
  return plans.findIndex((p) => p.id === planId);
}

export function planToneByIndex(idx: number): Tone {
  return `plan-${((idx % 4) + 4) % 4}` as Tone;
}

export function maskPlan(name: string, idx: number, mask: boolean): string {
  return mask ? `计划 ${String.fromCharCode(65 + idx)}` : name;
}

export function routineLabel(name: string): string {
  return name === "日常" ? "日常" : `日常 · ${name}`;
}

export function isRoutineCategory(name: string, plans: PlanDto[]): boolean {
  return !SYSTEM_CATEGORY_NAMES.has(name) && !plans.some((p) => p.name === name);
}

function isUnknownAttr(attr: AttributionDto | undefined): boolean {
  return !attr || attr.plan_id === "unidentified";
}

export function blockTone(block: BuiltBlockDto, plans: PlanDto[]): Tone {
  if (block.is_blacklisted) return "private";
  const attr = block.attributions[0];
  if (block.unidentified || isUnknownAttr(attr)) return "unknown";
  const idx = planIndex(attr.plan_id, plans);
  return idx >= 0 ? planToneByIndex(idx) : "routine";
}

export function blockLabel(block: BuiltBlockDto, plans: PlanDto[], mask: boolean): string {
  if (block.is_blacklisted) return "仅计时";
  const attr = block.attributions[0];
  if (block.unidentified || isUnknownAttr(attr)) return "待归类";
  const idx = planIndex(attr.plan_id, plans);
  if (idx >= 0) return maskPlan(plans[idx].name, idx, mask);
  return mask ? "日常" : routineLabel(attr.plan_name);
}

export function blockStatus(block: BuiltBlockDto): LiveStatus {
  if (block.is_blacklisted) return "blacklisted";
  if (block.unidentified) return "tentative";
  return block.attributions.some((a) => a.status === "tentative") ? "tentative" : "final";
}

export function statusLabel(status: LiveStatus): string {
  if (status === "blacklisted") return "仅计时";
  if (status === "tentative") return "暂定";
  return "已确定";
}

export interface Gap {
  start: number;
  end: number;
  ms: number;
}

/** Visual-only helper: finds empty stretches on the rail between consecutive blocks. */
export function findGaps(sortedBlocks: BuiltBlockDto[], minMs = 5 * MIN_MS): Gap[] {
  const gaps: Gap[] = [];
  for (let i = 1; i < sortedBlocks.length; i += 1) {
    const start = sortedBlocks[i - 1].end_utc_ms;
    const end = sortedBlocks[i].start_utc_ms;
    if (end - start >= minMs) gaps.push({ start, end, ms: end - start });
  }
  return gaps;
}
