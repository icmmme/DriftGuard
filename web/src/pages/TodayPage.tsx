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
  filterPlanId: string | null;
  onSelectFilter: (planId: string | null) => void;
  onClearFilter: () => void;
  onCorrectBlock: (blockKey: string | string[], planId: string) => void;
}

export function TodayPage(props: TodayPageProps) {
  return <TodayOverview {...props} />;
}
