use windows::Win32::Foundation::RPC_E_CHANGED_MODE;
use windows::Win32::Media::Audio::Endpoints::IAudioMeterInformation;
use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
};

/// On-demand check whether the default Windows audio output endpoint is currently playing audio.
///
/// Intended to be invoked only when level-2 idle probing triggers (after ~2 minutes of no input).
/// Silently returns `false` on any COM/audio device error.
#[must_use]
#[allow(unsafe_code)]
pub fn is_system_audio_playing() -> bool {
    // SAFETY: `CoInitializeEx` initializes COM on the current worker thread.
    // We only call `CoUninitialize` if this call initialized COM (`hr.is_ok()`).
    let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    let should_uninit = hr.is_ok();
    if hr.is_err() && hr != RPC_E_CHANGED_MODE {
        return false;
    }

    let result = query_peak_value().is_some_and(|peak| peak > 0.001);

    if should_uninit {
        // SAFETY: Paired with `CoInitializeEx` returning `Ok` above on the same thread.
        unsafe { CoUninitialize() };
    }
    result
}

#[allow(unsafe_code)]
fn query_peak_value() -> Option<f32> {
    // SAFETY: Standard COM activation for `MMDeviceEnumerator`; COM is initialized on this thread.
    let enumerator: IMMDeviceEnumerator =
        unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) }.ok()?;
    // SAFETY: Valid COM enumerator pointer, querying default render console endpoint.
    let device = unsafe { enumerator.GetDefaultAudioEndpoint(eRender, eConsole) }.ok()?;
    // SAFETY: Activating `IAudioMeterInformation` on a valid `IMMDevice`.
    let meter: IAudioMeterInformation = unsafe { device.Activate(CLSCTX_ALL, None) }.ok()?;
    // SAFETY: Valid `IAudioMeterInformation` COM interface.
    unsafe { meter.GetPeakValue() }.ok()
}
