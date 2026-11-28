import { Check } from "lucide-react";
import type { BuiltBlockDto, PlanDto } from "../../types/ledger";
import { maskPlan, planToneByIndex, type Tone } from "./tone";

export const ROUTINE_TARGET_ID = "category:日常";

interface CorrectionChipsProps {
  block: BuiltBlockDto;
  plans: PlanDto[];
  mask?: boolean;
  onPick: (planId: string) => void;
}

export function CorrectionChips({ block, plans, mask = false, onPick }: CorrectionChipsProps) {
  const currentId = block.unidentified ? "unidentified" : block.attributions[0]?.plan_id ?? "unidentified";
  const currentIsRoutine = currentId.startsWith("category:");

  const options: Array<{ id: string; label: string; tone: Tone; current: boolean }> = [
    ...plans.map((p, idx) => ({
      id: p.id,
      label: maskPlan(p.name, idx, mask),
      tone: planToneByIndex(idx),
      current: p.id === currentId,
    })),
    { id: ROUTINE_TARGET_ID, label: "日常", tone: "routine", current: currentIsRoutine },
  ];

  return (
    <div className="dg-chips" role="group" aria-label="选择归属">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          className={`dg-chip${o.current ? " is-current" : ""}`}
          aria-pressed={o.current}
          disabled={o.current}
          onClick={() => onPick(o.id)}
        >
          <i className={`dg-swatch tone-${o.tone}`} />
          {o.label}
          {o.current && <Check size={12} />}
        </button>
      ))}
    </div>
  );
}
