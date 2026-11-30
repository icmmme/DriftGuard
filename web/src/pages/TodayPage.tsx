import type {
  ActivityBreakdownItemDto,
  BuiltBlockDto,
  DailySummaryDto,
  HeatmapDayDto,
  OutboundLogDto,
  PlanDto,
} from "../types/ledger";
import { TodayOverview } from "./TodayOverview";

interface TodayPageProps {
  summary: DailySummaryDto;
  blocks: BuiltBlockDto[];
  plans: PlanDto[];
  activities: ActivityBreakdownItemDto[];
  heatmap: HeatmapDayDto[];
  outboundLogs: OutboundLogDto[];
  onCorrectBlock: (blockKey: string | string[], planId: string) => void;
  onOpenOutbound: () => void;
}

export function TodayPage({
  summary,
  blocks,
  plans,
  activities,
  heatmap,
  outboundLogs,
  onCorrectBlock,
  onOpenOutbound,
}: TodayPageProps) {
  return (
    <TodayOverview
      summary={summary}
      plans={plans}
      blocks={blocks}
      activities={activities}
      heatmap={heatmap}
      outboundLogs={outboundLogs}
      onCorrectBlock={onCorrectBlock}
      onOpenOutbound={onOpenOutbound}
    />
  );
}
