import { useState } from "react";
import { Check, Grid2X2, Maximize, Pin } from "lucide-react";
import type { ThemeId } from "../../themes/themes";
import { LedgerWidget } from "../LedgerWidget";
import { BentoWidget } from "./BentoWidget";
import { BraunWidget } from "./BraunWidget";
import { ChronoWidget } from "./ChronoWidget";
import { EvaWidget } from "./EvaWidget";
import { FlipClockWidget } from "./FlipClockWidget";
import { PixelWidget } from "./PixelWidget";
import { PrismWidget } from "./PrismWidget";
import { ReceiptWidget } from "./ReceiptWidget";
import { TelemetryWidget } from "./TelemetryWidget";
import { ZenWashiWidget } from "./ZenWashiWidget";
import {
  DOCK_MODES,
  WIDGET_CONCEPTS,
  type DesktopDockMode,
  type WidgetConceptId,
  type WidgetConceptProps,
} from "./types";

function ClassicScopedWidget(props: WidgetConceptProps & { scopedTheme: ThemeId }) {
  const { scopedTheme, ...rest } = props;
  return (
    <div className="wc-classic-scope" data-theme={scopedTheme}>
      <LedgerWidget
        variant="stage"
        theme={scopedTheme}
        onSelectTheme={() => undefined}
        {...rest}
      />
    </div>
  );
}

export function renderConceptWidget(id: WidgetConceptId, props: WidgetConceptProps) {
  switch (id) {
    case "paper-card":
      return <ClassicScopedWidget scopedTheme="paper" {...props} />;
    case "dark-card":
      return <ClassicScopedWidget scopedTheme="dark" {...props} />;
    case "eink-card":
      return <ClassicScopedWidget scopedTheme="paper" {...props} />;
    case "braun":
      return <BraunWidget {...props} />;
    case "receipt":
      return <ReceiptWidget {...props} />;
    case "prism":
      return <PrismWidget {...props} />;
    case "chrono":
      return <ChronoWidget {...props} />;
    case "telemetry":
      return <TelemetryWidget {...props} />;
    case "bento":
      return <BentoWidget {...props} />;
    case "eva":
      return <EvaWidget {...props} />;
    case "flip":
      return <FlipClockWidget {...props} />;
    case "pixel":
      return <PixelWidget {...props} />;
    case "zen":
      return <ZenWashiWidget {...props} />;
  }
}

interface WidgetLabProps extends WidgetConceptProps {
  activeConcept: WidgetConceptId;
  onSelectConcept: (id: WidgetConceptId) => void;
  dockMode: DesktopDockMode;
  onSelectDockMode: (mode: DesktopDockMode) => void;
  alwaysOnTop: boolean;
  onToggleAlwaysOnTop: () => void;
}

export function WidgetLab({
  activeConcept,
  onSelectConcept,
  dockMode,
  onSelectDockMode,
  alwaysOnTop,
  onToggleAlwaysOnTop,
  ...widgetProps
}: WidgetLabProps) {
  const [layout, setLayout] = useState<"gallery" | "solo">("gallery");
  const currentMeta =
    WIDGET_CONCEPTS.find((c) => c.id === activeConcept) ?? WIDGET_CONCEPTS[0];
  const currentDock = DOCK_MODES.find((d) => d.id === dockMode) ?? DOCK_MODES[0];

  return (
    <div className="wlab-shell">
      <div className="wlab-bar">
        <div>
          <h1>浮窗预设样式库 · {WIDGET_CONCEPTS.length} 套皮肤（含 3 套经典仪表卡）</h1>
          <p className="muted-text">
            所有皮肤共享实时账本数据，桌面端通过无边框透明窗口展示真实轮廓（圆盘/锯齿/切角）
          </p>
        </div>

        <div className="dg-seg-pills" role="tablist" aria-label="浏览方式">
          <button
            type="button"
            role="tab"
            aria-selected={layout === "gallery"}
            className={`dg-seg-pill${layout === "gallery" ? " is-active" : ""}`}
            onClick={() => setLayout("gallery")}
          >
            <Grid2X2 size={13} /> 全部皮肤墙（{WIDGET_CONCEPTS.length}）
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={layout === "solo"}
            className={`dg-seg-pill${layout === "solo" ? " is-active" : ""}`}
            onClick={() => setLayout("solo")}
          >
            <Maximize size={13} /> 单卡聚焦
          </button>
        </div>
      </div>

      {/* Desktop Access Layer Selector */}
      <section className="card dock-bar-card">
        <div className="dock-bar-head">
          <div>
            <strong>桌面接入形态（Windows Tauri 浮窗）</strong>
            <span className="muted-text"> · 当前：{currentDock.shortDesc}</span>
          </div>
          <button
            type="button"
            className={`btn-xs ${alwaysOnTop ? "btn-primary" : "btn-ghost"}`}
            aria-pressed={alwaysOnTop}
            onClick={onToggleAlwaysOnTop}
          >
            <Pin size={12} /> {alwaysOnTop ? "已开启置顶" : "普通桌面层"}
          </button>
        </div>

        <div className="dock-mode-grid" role="radiogroup" aria-label="桌面停靠模式">
          {DOCK_MODES.map((m) => {
            const active = m.id === dockMode;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`dock-mode-btn${active ? " is-active" : ""}`}
                onClick={() => onSelectDockMode(m.id)}
              >
                <strong>{m.label}</strong>
                <small>{m.shortDesc}</small>
              </button>
            );
          })}
        </div>
      </section>

      {layout === "gallery" ? (
        <div className="wlab-grid">
          {WIDGET_CONCEPTS.map((c) => {
            const isPicked = c.id === activeConcept;
            return (
              <article
                key={c.id}
                className={`wlab-slot${isPicked ? " is-picked" : ""}`}
              >
                <div
                  className={`wlab-canvas${c.stageDark ? " is-dark" : ""}`}
                  style={{ background: c.stageBg }}
                >
                  {renderConceptWidget(c.id, widgetProps)}
                </div>

                <div className="wlab-meta">
                  <div className="wlab-meta-head">
                    <span className="wlab-code dg-mono">{c.code}</span>
                    <strong>{c.name}</strong>
                  </div>
                  <div className="wlab-ref-line">{c.reference}</div>
                  <p className="wlab-vibe">{c.vibe}</p>
                  <div className="wlab-meta-actions">
                    <button
                      type="button"
                      className={`btn-xs ${isPicked ? "btn-primary" : "btn-ghost"}`}
                      onClick={() => onSelectConcept(c.id)}
                    >
                      {isPicked ? (
                        <>
                          <Check size={12} /> 当前使用中
                        </>
                      ) : (
                        "设为当前浮窗"
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-xs"
                      onClick={() => {
                        onSelectConcept(c.id);
                        setLayout("solo");
                      }}
                    >
                      单独聚焦
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="wlab-solo">
          <div className="dg-seg-pills wlab-solo-switcher">
            {WIDGET_CONCEPTS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`dg-seg-pill${c.id === activeConcept ? " is-active" : ""}`}
                onClick={() => onSelectConcept(c.id)}
              >
                <span className="dg-mono">{c.code}</span> {c.name.split(" ")[0]}
              </button>
            ))}
          </div>

          <div
            className={`wlab-solo-stage${currentMeta.stageDark ? " is-dark" : ""}`}
            style={{ background: currentMeta.stageBg }}
          >
            {renderConceptWidget(activeConcept, widgetProps)}
          </div>

          <p className="muted-text">
            <strong>
              {currentMeta.code} · {currentMeta.name}
            </strong>{" "}
            — 参考 {currentMeta.reference}（{currentMeta.vibe}）
          </p>
        </div>
      )}
    </div>
  );
}
