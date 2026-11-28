import type { DesktopDockMode, WidgetConceptId } from "../components/widgets/types";

interface TauriInternals {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: TauriInternals;
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && typeof window.__TAURI_INTERNALS__?.invoke === "function";
}

export async function tauriInvoke<T>(
  cmd: string,
  args?: Record<string, unknown>
): Promise<T> {
  const internals = window.__TAURI_INTERNALS__;
  if (!internals?.invoke) {
    throw new Error(`Tauri runtime unavailable for command: ${cmd}`);
  }
  return internals.invoke<T>(cmd, args);
}

export const desktopApi = {
  isDesktop: isTauriRuntime,

  async openMainPanel(): Promise<void> {
    if (!isTauriRuntime()) return;
    await tauriInvoke<void>("open_main_panel");
  },

  async setDockMode(mode: DesktopDockMode, width: number, height: number): Promise<void> {
    if (!isTauriRuntime()) return;
    await tauriInvoke<void>("set_widget_dock_mode", { mode, width, height });
  },

  async setAlwaysOnTop(enabled: boolean): Promise<void> {
    if (!isTauriRuntime()) return;
    await tauriInvoke<void>("set_widget_always_on_top", { enabled });
  },

  async resizeWidget(width: number, height: number, anchorRight?: boolean): Promise<void> {
    if (!isTauriRuntime()) return;
    await tauriInvoke<void>("resize_widget_window", {
      width,
      height,
      anchorRight: Boolean(anchorRight),
    });
  },

  async syncSkin(skin: WidgetConceptId, width: number, height: number): Promise<void> {
    if (!isTauriRuntime()) return;
    await tauriInvoke<void>("sync_widget_skin", { skin, width, height });
  },

  async startDragging(): Promise<void> {
    if (!isTauriRuntime()) return;
    await tauriInvoke<void>("start_widget_drag");
  },
};
