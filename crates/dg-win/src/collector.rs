use crate::foreground::read_foreground_snapshot;
use crate::input::{now_utc_and_mono, read_last_input_tick_ms};
use dg_core::SystemSignal;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{mpsc as std_mpsc, Arc, OnceLock};
use std::thread::{self, JoinHandle};
use std::time::Duration;
use thiserror::Error;
use tokio::sync::mpsc;
use tracing::{debug, warn};
use windows::Win32::Foundation::{LPARAM, WPARAM};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
use windows::Win32::UI::WindowsAndMessaging::{
    GetMessageW, PostThreadMessageW, EVENT_OBJECT_NAMECHANGE, EVENT_SYSTEM_FOREGROUND, MSG,
    WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS, WM_QUIT,
};

static HOOK_NOTIFY_TX: OnceLock<std_mpsc::SyncSender<()>> = OnceLock::new();

#[derive(Debug, Error)]
pub enum WinCollectorError {
    #[error("WinEventHook collector already started in this process")]
    AlreadyRunning,
    #[error("failed to register SetWinEventHook")]
    HookRegistrationFailed,
}

/// Handle to stop the background Windows collector cleanly.
pub struct CollectorHandle {
    stop_flag: Arc<AtomicBool>,
    hook_thread_id: Arc<AtomicU32>,
    hook_thread: Option<JoinHandle<()>>,
    sampler_thread: Option<JoinHandle<()>>,
}

impl CollectorHandle {
    pub fn shutdown(mut self) {
        self.stop_internal();
    }

    #[allow(unsafe_code)]
    fn stop_internal(&mut self) {
        self.stop_flag.store(true, Ordering::SeqCst);
        let tid = self.hook_thread_id.load(Ordering::SeqCst);
        if tid != 0 {
            // SAFETY: `tid` is the Win32 thread ID of our message-pump thread and
            // `PostThreadMessageW(..., WM_QUIT, ...)` cleanly terminates `GetMessageW`.
            let _ = unsafe { PostThreadMessageW(tid, WM_QUIT, WPARAM(0), LPARAM(0)) };
        }
        if let Some(h) = self.hook_thread.take() {
            let _ = h.join();
        }
        if let Some(h) = self.sampler_thread.take() {
            let _ = h.join();
        }
    }
}

impl Drop for CollectorHandle {
    fn drop(&mut self) {
        self.stop_internal();
    }
}

pub struct WinCollector;

impl WinCollector {
    /// Start the event-driven Win32 foreground hook, 1s input sampler, and 30s heartbeat.
    #[allow(unsafe_code)]
    pub fn start(
        signal_tx: mpsc::Sender<SystemSignal>,
    ) -> Result<CollectorHandle, WinCollectorError> {
        let (notify_tx, notify_rx) = std_mpsc::sync_channel::<()>(1);
        HOOK_NOTIFY_TX
            .set(notify_tx)
            .map_err(|_| WinCollectorError::AlreadyRunning)?;

        let stop_flag = Arc::new(AtomicBool::new(false));
        let hook_thread_id = Arc::new(AtomicU32::new(0));

        let hook_stop = Arc::clone(&stop_flag);
        let hook_tid_ref = Arc::clone(&hook_thread_id);
        let (ready_tx, ready_rx) = std_mpsc::sync_channel::<Result<(), WinCollectorError>>(1);

        let hook_thread = thread::Builder::new()
            .name("dg-win-hook".to_string())
            .spawn(move || {
                // SAFETY: `GetCurrentThreadId` returns the calling thread's Win32 ID.
                let tid = unsafe { GetCurrentThreadId() };
                hook_tid_ref.store(tid, Ordering::SeqCst);

                // SAFETY: Out-of-context WinEventHook runs on this dedicated message loop thread.
                // `win_event_proc` only triggers a non-blocking `try_send(())`.
                let hook_fg: HWINEVENTHOOK = unsafe {
                    SetWinEventHook(
                        EVENT_SYSTEM_FOREGROUND,
                        EVENT_SYSTEM_FOREGROUND,
                        None,
                        Some(win_event_proc),
                        0,
                        0,
                        WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
                    )
                };
                // SAFETY: Same as above for `EVENT_OBJECT_NAMECHANGE` (window title updates).
                let hook_name: HWINEVENTHOOK = unsafe {
                    SetWinEventHook(
                        EVENT_OBJECT_NAMECHANGE,
                        EVENT_OBJECT_NAMECHANGE,
                        None,
                        Some(win_event_proc),
                        0,
                        0,
                        WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
                    )
                };

                if hook_fg.is_invalid() || hook_name.is_invalid() {
                    if !hook_fg.is_invalid() {
                        // SAFETY: Valid hook handle registered above.
                        let _ = unsafe { UnhookWinEvent(hook_fg) };
                    }
                    if !hook_name.is_invalid() {
                        // SAFETY: Valid hook handle registered above.
                        let _ = unsafe { UnhookWinEvent(hook_name) };
                    }
                    let _ = ready_tx.send(Err(WinCollectorError::HookRegistrationFailed));
                    return;
                }

                let _ = ready_tx.send(Ok(()));

                let mut msg = MSG::default();
                while !hook_stop.load(Ordering::SeqCst) {
                    // SAFETY: `msg` is a valid stack `MSG`; `GetMessageW` returns 0 on `WM_QUIT` or -1 on error.
                    let ret = unsafe { GetMessageW(&mut msg, None, 0, 0) };
                    if ret.0 <= 0 {
                        break;
                    }
                }

                // SAFETY: Both hook handles were verified valid and belong to this thread.
                let _ = unsafe { UnhookWinEvent(hook_fg) };
                // SAFETY: Same as above.
                let _ = unsafe { UnhookWinEvent(hook_name) };
            })
            .map_err(|_| WinCollectorError::HookRegistrationFailed)?;

        match ready_rx.recv() {
            Ok(Ok(())) => {}
            Ok(Err(err)) => {
                stop_flag.store(true, Ordering::SeqCst);
                let _ = hook_thread.join();
                return Err(err);
            }
            Err(_) => {
                stop_flag.store(true, Ordering::SeqCst);
                let _ = hook_thread.join();
                return Err(WinCollectorError::HookRegistrationFailed);
            }
        }

        let sampler_stop = Arc::clone(&stop_flag);
        let sampler_thread = thread::Builder::new()
            .name("dg-win-sampler".to_string())
            .spawn(move || {
                run_sampler_loop(sampler_stop, notify_rx, signal_tx);
            })
            .ok();

        Ok(CollectorHandle {
            stop_flag,
            hook_thread_id,
            hook_thread: Some(hook_thread),
            sampler_thread,
        })
    }
}

fn run_sampler_loop(
    stop_flag: Arc<AtomicBool>,
    notify_rx: std_mpsc::Receiver<()>,
    signal_tx: mpsc::Sender<SystemSignal>,
) {
    let mut was_locked = false;
    let mut heartbeat_counter: u32 = 0;

    // Emit initial foreground state right away.
    emit_foreground(&signal_tx, &mut was_locked);

    while !stop_flag.load(Ordering::SeqCst) {
        // Wait up to 1s for a WinEvent notification so input ticks run at ~1Hz
        // while window switches wake up immediately.
        match notify_rx.recv_timeout(Duration::from_secs(1)) {
            Ok(()) => {
                // Drain any coalesced burst notifications.
                while notify_rx.try_recv().is_ok() {}
                emit_foreground(&signal_tx, &mut was_locked);
            }
            Err(std_mpsc::RecvTimeoutError::Timeout) => {
                let (utc_ms, mono_ms) = now_utc_and_mono();
                if let Some(last_input_tick_ms) = read_last_input_tick_ms() {
                    if signal_tx
                        .blocking_send(SystemSignal::InputTick {
                            utc_ms,
                            mono_ms,
                            last_input_tick_ms,
                        })
                        .is_err()
                    {
                        break;
                    }
                }
                heartbeat_counter = heartbeat_counter.saturating_add(1);
                if heartbeat_counter >= 30 {
                    heartbeat_counter = 0;
                    // Also refresh foreground in case a title change was missed.
                    emit_foreground(&signal_tx, &mut was_locked);
                    if signal_tx
                        .blocking_send(SystemSignal::Heartbeat { utc_ms, mono_ms })
                        .is_err()
                    {
                        break;
                    }
                }
            }
            Err(std_mpsc::RecvTimeoutError::Disconnected) => break,
        }
    }
    debug!("dg-win sampler loop exited");
}

fn emit_foreground(signal_tx: &mpsc::Sender<SystemSignal>, was_locked: &mut bool) {
    let Some(snap) = read_foreground_snapshot() else {
        return;
    };
    if snap.is_self {
        return;
    }

    let (utc_ms, mono_ms) = now_utc_and_mono();
    if snap.is_lock_screen {
        if !*was_locked {
            *was_locked = true;
            if signal_tx
                .blocking_send(SystemSignal::SessionLocked { utc_ms, mono_ms })
                .is_err()
            {
                warn!("failed to send SessionLocked signal");
            }
        }
        return;
    }

    if *was_locked {
        *was_locked = false;
        let _ = signal_tx.blocking_send(SystemSignal::SessionUnlocked { utc_ms, mono_ms });
    }

    let _ = signal_tx.blocking_send(SystemSignal::ForegroundChanged {
        utc_ms,
        mono_ms,
        process_name: snap.process_name,
        title: snap.title,
        metadata_json: None,
    });
}

/// Win32 `WINEVENTPROC` callback.
///
/// Must stay non-blocking and minimal: only pokes a capacity-1 `SyncSender`.
#[allow(unsafe_code)]
unsafe extern "system" fn win_event_proc(
    _h_win_event_hook: HWINEVENTHOOK,
    _event: u32,
    _hwnd: windows::Win32::Foundation::HWND,
    id_object: i32,
    id_child: i32,
    _id_event_thread: u32,
    _dwms_event_time: u32,
) {
    // Filter out sub-element name changes (OBJID_WINDOW == 0, CHILDID_SELF == 0).
    if id_object != 0 || id_child != 0 {
        return;
    }
    if let Some(tx) = HOOK_NOTIFY_TX.get() {
        let _ = tx.try_send(());
    }
}
