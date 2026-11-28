import { useState, type MouseEvent } from "react";
import { formatDurationZh } from "../../types/ledger";
import { minutes } from "../ledger/tone";
import { renderConceptWidget } from "./WidgetLab";
import {
  WIDGET_CONCEPTS,
  type DesktopDockMode,
  type WidgetConceptId,
  type WidgetConceptProps,
} from "./types";

interface DesktopWidgetWindowProps extends WidgetConceptProps {
  activeConcept: WidgetConceptId;
  dockMode: DesktopDockMode;
  onStartDragging: () => void;
  onNotifyDockExpanded: (expanded: boolean, w: number, h: number) => void;
}

const INTERACTIVE_SELECTOR =
  'button, input, select, textarea, a, [role="button"], .dg-dial-arc, .wc-chrono-arc, .dg-drawer, .dg-theme-menu';

/**
 * Dedicated transparent frameless view rendered when Tauri opens `?window=widget`.
 * Any non-interactive area on the widget surface can be grabbed to drag freely across the desktop.
 */
export function DesktopWidgetWindow({
  activeConcept,
  dockMode,
  onStartDragging,
  onNotifyDockExpanded,
  ...widgetProps
}: DesktopWidgetWindowProps) {
  const [expanded, setExpanded] = useState(dockMode === "free" || dockMode === "hotkey_only");
  const meta = WIDGET_CONCEPTS.find((c) => c.id === activeConcept) ?? WIDGET_CONCEPTS[0];
  const [fullW, fullH] = meta.windowSize;
  const total = formatDurationZh(widgetProps.summary.total_ms);

  const expand = () => {
    if (!expanded) {
      setExpanded(true);
      onNotifyDockExpanded(true, fullW, fullH + 16);
    }
  };

  const collapse = () => {
    if (dockMode === "edge_dock") {
      setExpanded(false);
      onNotifyDockExpanded(false, 16, 96);
    } else if (dockMode === "top_island") {
      setExpanded(false);
      onNotifyDockExpanded(false, 250, 42);
    }
  };

  const handleSurfaceMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest(INTERACTIVE_SELECTOR)) return;
    onStartDragging();
  };

  if (dockMode === "edge_dock" && !expanded) {
    return (
      <div
        className="desktop-edge-ear"
        title={`DriftGuard · ${widgetProps.widget.current_label} · 今日 ${total.text}`}
        onMouseEnter={expand}
        onClick={expand}
      >
        <i />
      </div>
    );
  }

  if (dockMode === "top_island" && !expanded) {
    return (
      <button
        type="button"
        className="desktop-top-island"
        onMouseEnter={expand}
        onClick={expand}
      >
        <span className="desktop-island-dot" />
        <strong>{widgetProps.widget.current_label}</strong>
        <span className="tabular-nums">{minutes(widgetProps.widget.segment_duration_ms)}m</span>
        <span className="desktop-island-sep" />
        <span className="tabular-nums">{total.text}</span>
      </button>
    );
  }

  const handleDrawerOpenChange = (open: boolean) => {
    if (!expanded) return;
    onNotifyDockExpanded(true, fullW, open ? fullH + 220 : fullH);
  };

  return (
    <div
      className="desktop-widget-root"
      onMouseDown={handleSurfaceMouseDown}
      onMouseLeave={() => {
        if (dockMode === "edge_dock" || dockMode === "top_island") {
          collapse();
        }
      }}
    >
      {renderConceptWidget(activeConcept, {
        ...widgetProps,
        onDrawerOpenChange: handleDrawerOpenChange,
      })}
    </div>
  );
}
