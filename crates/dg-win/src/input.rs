use chrono::Utc;
use dg_core::{MonoMs, UtcMs};
use windows::Win32::System::SystemInformation::GetTickCount64;
use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};

/// Return current wall-clock UTC timestamp and monotonic tick count in milliseconds.
#[must_use]
#[allow(unsafe_code)]
pub fn now_utc_and_mono() -> (UtcMs, MonoMs) {
    let utc = UtcMs::new(Utc::now().timestamp_millis());
    // SAFETY: `GetTickCount64` takes no arguments and always succeeds.
    let mono = MonoMs::new(unsafe { GetTickCount64() });
    (utc, mono)
}

/// Read the system tick count of the last keyboard/mouse input event via `GetLastInputInfo`.
///
/// Never uses `WH_KEYBOARD_LL` so keystrokes cannot be inspected or flagged by AV.
#[must_use]
#[allow(unsafe_code)]
pub fn read_last_input_tick_ms() -> Option<u64> {
    let mut info = LASTINPUTINFO {
        cbSize: u32::try_from(std::mem::size_of::<LASTINPUTINFO>()).unwrap_or(8),
        dwTime: 0,
    };
    // SAFETY: `info.cbSize` is initialized to `size_of::<LASTINPUTINFO>()` and
    // `&mut info` points to valid writable stack memory.
    let ok = unsafe { GetLastInputInfo(&mut info) };
    if ok.as_bool() {
        Some(u64::from(info.dwTime))
    } else {
        None
    }
}
