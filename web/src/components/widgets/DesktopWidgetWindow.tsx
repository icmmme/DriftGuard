import type { MouseEvent } from "react";
import { KomaGlanceWidget } from "./KomaGlanceWidget";
import type { DesktopDockMode, WidgetConceptProps } from "./types";

interface DesktopWidgetWindowProps extends WidgetConceptProps {
  dockMode: DesktopDockMode;
  onStartDragging: () => void;
}

/**
 * Dedicated transparent frameless view rendered when Tauri opens `?window=widget`.
 * Renders Koma's pure-glance floating widget (either top Dynamic Island or draggable global orb).
 * Double-clicking opens the main panel; dragging works anywhere on the orb surface.
 */
export function DesktopWidgetWindow({
  dockMode,
  onStartDragging,
  ...widgetProps
}: DesktopWidgetWindowProps) {
  const mode = dockMode === "free" ? "free" : "top_island";

  const handleMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || mode !== "free") return;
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
      />
    </div>
  );
}
