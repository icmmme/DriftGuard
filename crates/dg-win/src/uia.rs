use std::sync::mpsc;
use std::thread;
use std::time::Duration;
use windows::core::VARIANT;
use windows::Win32::Foundation::RPC_E_CHANGED_MODE;
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED,
};
use windows::Win32::UI::Accessibility::{
    CUIAutomation, IUIAutomation, IUIAutomationValuePattern, TreeScope_Descendants,
    UIA_ControlTypePropertyId, UIA_EditControlTypeId, UIA_ValuePatternId,
};
use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;

/// Fallback browser address-bar reader via Windows UI Automation with strict timeout circuit-breaker.
///
/// Only runs for `chrome.exe` / `msedge.exe` when the optional browser extension is not installed.
/// Always degrades silently to `None` on timeout or UIA failure.
#[must_use]
pub fn probe_browser_url_with_timeout(
    process_name: Option<&str>,
    timeout: Duration,
) -> Option<String> {
    let is_supported_browser = process_name.is_some_and(|p| {
        p.eq_ignore_ascii_case("chrome.exe") || p.eq_ignore_ascii_case("msedge.exe")
    });
    if !is_supported_browser {
        return None;
    }

    probe_with_worker(timeout, read_browser_address_bar_uia)
}

fn probe_with_worker<F>(timeout: Duration, work: F) -> Option<String>
where
    F: FnOnce() -> Option<String> + Send + 'static,
{
    let (tx, rx) = mpsc::sync_channel::<Option<String>>(1);
    let spawn_res = thread::Builder::new()
        .name("dg-uia-probe".to_string())
        .spawn(move || {
            let _ = tx.send(work());
        });
    if spawn_res.is_err() {
        return None;
    }
    rx.recv_timeout(timeout).ok().flatten()
}

#[allow(unsafe_code)]
fn read_browser_address_bar_uia() -> Option<String> {
    // SAFETY: Initialize COM on this short-lived worker thread; uninitialize only if `Ok`.
    let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    let should_uninit = hr.is_ok();
    if hr.is_err() && hr != RPC_E_CHANGED_MODE {
        return None;
    }

    let url = query_foreground_edit_url();

    if should_uninit {
        // SAFETY: Paired with `CoInitializeEx` returning `Ok` above.
        unsafe { CoUninitialize() };
    }
    url
}

#[allow(unsafe_code)]
fn query_foreground_edit_url() -> Option<String> {
    // SAFETY: `GetForegroundWindow` is thread-safe.
    let hwnd = unsafe { GetForegroundWindow() };
    if hwnd.is_invalid() {
        return None;
    }

    // SAFETY: Create UIAutomation root object on initialized COM thread.
    let uia: IUIAutomation =
        unsafe { CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER) }.ok()?;
    // SAFETY: Valid `uia` and `hwnd`.
    let root = unsafe { uia.ElementFromHandle(hwnd) }.ok()?;

    let edit_var = VARIANT::from(UIA_EditControlTypeId.0);
    // SAFETY: Create property condition for `Edit` controls.
    let cond = unsafe { uia.CreatePropertyCondition(UIA_ControlTypePropertyId, &edit_var) }.ok()?;
    // SAFETY: Find all Edit descendants within foreground browser window.
    let edits = unsafe { root.FindAll(TreeScope_Descendants, &cond) }.ok()?;
    // SAFETY: Valid `IUIAutomationElementArray`.
    let count = unsafe { edits.Length() }.ok()?;

    for idx in 0..count.min(16) {
        // SAFETY: Index `idx` is bounded by `0..count`.
        let Ok(el) = (unsafe { edits.GetElement(idx) }) else {
            continue;
        };
        // SAFETY: Request `ValuePattern` on Edit element.
        let Ok(val_pat) =
            (unsafe { el.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId) })
        else {
            continue;
        };
        // SAFETY: Read current string value from ValuePattern.
        let Ok(bstr) = (unsafe { val_pat.CurrentValue() }) else {
            continue;
        };
        let text = bstr.to_string();
        let trimmed = text.trim();
        if looks_like_url(trimmed) {
            return Some(trimmed.to_string());
        }
    }
    None
}

fn looks_like_url(s: &str) -> bool {
    if s.is_empty() || s.contains(' ') {
        return false;
    }
    s.starts_with("http://")
        || s.starts_with("https://")
        || s.starts_with("localhost")
        || (s.contains('.') && !s.starts_with('.'))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn non_browser_process_returns_none_immediately() {
        assert_eq!(
            probe_browser_url_with_timeout(Some("code.exe"), Duration::from_millis(200)),
            None
        );
        assert_eq!(
            probe_browser_url_with_timeout(None, Duration::from_millis(200)),
            None
        );
    }

    #[test]
    fn timeout_circuit_breaker_returns_none_promptly() {
        let start = std::time::Instant::now();
        let res = probe_with_worker(Duration::from_millis(40), || {
            thread::sleep(Duration::from_millis(300));
            Some("https://example.com".to_string())
        });
        assert_eq!(res, None);
        assert!(start.elapsed() < Duration::from_millis(200));
    }
}
