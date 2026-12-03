import type { MouseEvent } from "react";
import { KomaGlanceWidget } from "./KomaGlanceWidget";
import type { DesktopDockMode, WidgetConceptProps } from "./types";

interface DesktopWidgetWindowProps extends WidgetConceptProps {
  dockMode: DesktopDockMode;
  onStartDragging: () => void;
  onToggleDarkroom?: () => void;
}

/**
 * Dedicated transparent frameless view rendered when Tauri opens `?window=widget`.
 * Renders Koma's quiet V4 glance widget (top island pill or draggable floating card).
 */
export function DesktopWidgetWindow({
  dockMode,
  onStartDragging,
  onToggleDarkroom,
  ...widgetProps
}: DesktopWidgetWindowProps) {
  const mode = dockMode === "free" ? "free" : "top_island";

  const handleMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || mode !== "free") return;
    if ((e.target as HTMLElement).closest("button")) return;
    onStartDragging();
  };

  return (
    <div
      className={`koma-widget-canvas is-${mode}`}
      onMouseDown={handleMouseDown}
    >
      <KomaGlanceWidget
        mode={mode}
        summary={widgetProps.summary}
        plans={widgetProps.plans}
        widget={widgetProps.widget}
        onOpenMainPanel={widgetProps.onOpenMainPanel}
        onToggleDarkroom={onToggleDarkroom}
      />
    </div>
  );
}
