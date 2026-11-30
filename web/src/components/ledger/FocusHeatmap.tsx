import { useState } from "react";
import type { HeatmapDayDto, PlanDto } from "../../types/ledger";
import { formatDurationZh } from "../../types/ledger";
import { planToneByIndex } from "./tone";

interface FocusHeatmapProps {
  days: HeatmapDayDto[];
  plans: PlanDto[];
  todayIso: string;
}

function intensityLevel(ms: number): 0 | 1 | 2 | 3 | 4 {
  const mins = ms / 60_000;
  if (mins <= 0) return 0;
  if (mins < 65) return 1;
  if (mins < 130) return 2;
  if (mins < 205) return 3;
  return 4;
}

function shortDayLabel(iso: string): string {
  const parts = iso.split("-");
  if (parts.length === 3) return `${Number(parts[1])}月${Number(parts[2])}日`;
  return iso;
}

export function FocusHeatmap({ days, plans, todayIso }: FocusHeatmapProps) {
  const [filterPlanId, setFilterPlanId] = useState<string>("all");
  const [activeDate, setActiveDate] = useState<string | null>(null);

  const selectedPlanIdx = plans.findIndex((p) => p.id === filterPlanId);
  const accentVar =
    selectedPlanIdx >= 0 ? `var(--tone-${planToneByIndex(selectedPlanIdx)})` : "var(--tone-plan-0)";

  const dayMs = (d: HeatmapDayDto) =>
    filterPlanId === "all" ? d.total_ms : d.by_plan[filterPlanId] ?? 0;

  const activeDaysCount = days.filter((d) => dayMs(d) > 0).length;
  const focusedDay = days.find((d) => d.date === activeDate) ?? null;

  // Group into 12 columns of 7 days (Mon..Sun visual grid)
  const weeks: HeatmapDayDto[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }

  return (
    <section className="card heatmap-card">
      <div className="today-card-head">
        <div>
          <h2>近 24 周专注热力图</h2>
          <p className="muted-text tabular-nums">
            {focusedDay ? (
              <>
                <strong>{shortDayLabel(focusedDay.date)}</strong>
                {focusedDay.date === todayIso ? "（今天）" : ""} ·{" "}
                {dayMs(focusedDay) > 0
                  ? `${
                      selectedPlanIdx >= 0 ? plans[selectedPlanIdx].name : "累计投入"
                    } ${formatDurationZh(dayMs(focusedDay)).text}`
                  : "当日无电脑记录"}
              </>
            ) : (
              `近 ${days.length} 天有记录 ${activeDaysCount} 天 · 悬停格子查看每日投入`
            )}
          </p>
        </div>

        {plans.length > 3 ? (
          <select className="select-sm heatmap-plan-filter" aria-label="热力图按计划筛选"
            value={filterPlanId} onChange={e => setFilterPlanId(e.target.value)}>
            <option value="all">全部计划</option>
            {plans.map(plan => <option value={plan.id} key={plan.id}>{plan.name}</option>)}
          </select>
        ) : <div className="dg-seg-pills" role="tablist" aria-label="热力图按计划筛选">
          <button
            type="button"
            role="tab"
            aria-selected={filterPlanId === "all"}
            className={`dg-seg-pill${filterPlanId === "all" ? " is-active" : ""}`}
            onClick={() => setFilterPlanId("all")}
          >
            全部
          </button>
          {plans.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={filterPlanId === p.id}
              className={`dg-seg-pill${filterPlanId === p.id ? " is-active" : ""}`}
              onClick={() => setFilterPlanId(p.id)}
            >
              <i className={`dg-swatch tone-${planToneByIndex(idx)}`} />
              {p.name}
            </button>
          ))}
        </div>}
      </div>

      <div
        className="heatmap-grid-wrap"
        style={{ "--hm-color": accentVar } as React.CSSProperties}
        onMouseLeave={() => setActiveDate(null)}
      >
        <div className="heatmap-weekdays" aria-hidden="true">
          <span>一</span>
          <span />
          <span>三</span>
          <span />
          <span>五</span>
          <span />
          <span>日</span>
        </div>

        <div className="heatmap-weeks" role="grid" aria-label="近 12 周投入热力图">
          {weeks.map((week, wIdx) => (
            <div key={wIdx} className="heatmap-col" role="row">
              {week.map((day) => {
                const ms = dayMs(day);
                const level = intensityLevel(ms);
                const isToday = day.date === todayIso;
                return (
                  <button
                    key={day.date}
                    type="button"
                    role="gridcell"
                    className={`heatmap-cell hm-lvl-${level}${isToday ? " is-today" : ""}`}
                    aria-label={`${day.date} ${
                      ms > 0 ? formatDurationZh(ms).text : "无记录"
                    }`}
                    onMouseEnter={() => setActiveDate(day.date)}
                    onFocus={() => setActiveDate(day.date)}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="heatmap-legend" style={{ "--hm-color": accentVar } as React.CSSProperties}>
        <span>少</span>
        <i className="heatmap-cell hm-lvl-0" />
        <i className="heatmap-cell hm-lvl-1" />
        <i className="heatmap-cell hm-lvl-2" />
        <i className="heatmap-cell hm-lvl-3" />
        <i className="heatmap-cell hm-lvl-4" />
        <span>多</span>
      </div>
    </section>
  );
}
