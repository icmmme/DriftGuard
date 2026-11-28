use std::mem::size_of;
use windows::Win32::Foundation::RECT;
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
    ReleaseDC, SelectObject, SetStretchBltMode, StretchBlt, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
    DIB_RGB_COLORS, HALFTONE, HGDIOBJ, SRCCOPY,
};
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowRect};

/// Low-overhead perceptual screen change detector using an 8x8 luminance hash.
///
/// Only invoked on-demand during level-2 idle probing; never stores image frames.
#[derive(Debug, Default)]
pub struct ScreenChangeDetector {
    last_hash: Option<u64>,
}

impl ScreenChangeDetector {
    #[must_use]
    pub const fn new() -> Self {
        Self { last_hash: None }
    }

    pub fn reset(&mut self) {
        self.last_hash = None;
    }

    /// Capture the current foreground window bounds downscaled to 8x8 and return
    /// `true` if its perceptual hash differs by at least 6 bits from the previous probe.
    #[must_use]
    pub fn check_foreground_changed(&mut self) -> bool {
        let Some(curr) = capture_foreground_dhash8() else {
            return false;
        };
        let changed = self
            .last_hash
            .is_some_and(|prev| (prev ^ curr).count_ones() >= 6);
        self.last_hash = Some(curr);
        changed
    }
}

#[allow(unsafe_code)]
fn capture_foreground_dhash8() -> Option<u64> {
    // SAFETY: `GetForegroundWindow` is thread-safe and returns null if no foreground exists.
    let hwnd = unsafe { GetForegroundWindow() };
    if hwnd.is_invalid() {
        return None;
    }

    let mut rect = RECT::default();
    // SAFETY: `hwnd` is non-null and `rect` is valid writable stack memory.
    if unsafe { GetWindowRect(hwnd, &mut rect) }.is_err() {
        return None;
    }
    let width = rect.right.saturating_sub(rect.left);
    let height = rect.bottom.saturating_sub(rect.top);
    if width <= 0 || height <= 0 {
        return None;
    }

    // SAFETY: `GetDC(None)` acquires the desktop screen DC; paired with `ReleaseDC`.
    let screen_dc = unsafe { GetDC(None) };
    if screen_dc.is_invalid() {
        return None;
    }

    // SAFETY: `CreateCompatibleDC` paired with `DeleteDC`.
    let mem_dc = unsafe { CreateCompatibleDC(screen_dc) };
    if mem_dc.is_invalid() {
        // SAFETY: `screen_dc` was acquired above.
        let _ = unsafe { ReleaseDC(None, screen_dc) };
        return None;
    }

    // SAFETY: `CreateCompatibleBitmap` paired with `DeleteObject`.
    let mem_bmp = unsafe { CreateCompatibleBitmap(screen_dc, 8, 8) };
    if mem_bmp.is_invalid() {
        // SAFETY: Clean up `mem_dc` and `screen_dc` on failure.
        let _ = unsafe { DeleteDC(mem_dc) };
        // SAFETY: Same as above.
        let _ = unsafe { ReleaseDC(None, screen_dc) };
        return None;
    }

    // SAFETY: Select `mem_bmp` into `mem_dc` and restore `old_obj` before deleting.
    let old_obj = unsafe { SelectObject(mem_dc, HGDIOBJ(mem_bmp.0)) };
    // SAFETY: Set stretch mode on valid `mem_dc`.
    let _ = unsafe { SetStretchBltMode(mem_dc, HALFTONE) };
    // SAFETY: Copy and downscale foreground window rect from `screen_dc` into 8x8 `mem_dc`.
    let blt_ok = unsafe {
        StretchBlt(
            mem_dc, 0, 0, 8, 8, screen_dc, rect.left, rect.top, width, height, SRCCOPY,
        )
    };

    let mut pixels = [0_u8; 8 * 8 * 4];
    let mut dib_lines = 0_i32;
    if blt_ok.as_bool() {
        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: u32::try_from(size_of::<BITMAPINFOHEADER>()).unwrap_or(40),
                biWidth: 8,
                biHeight: -8, // top-down
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        // SAFETY: `pixels` is 256 bytes, matching 8x8x32bpp DIB.
        dib_lines = unsafe {
            GetDIBits(
                mem_dc,
                mem_bmp,
                0,
                8,
                Some(pixels.as_mut_ptr().cast()),
                &mut bmi,
                DIB_RGB_COLORS,
            )
        };
    }

    // SAFETY: Restore previous GDI object and release all GDI handles.
    let _ = unsafe { SelectObject(mem_dc, old_obj) };
    // SAFETY: `mem_bmp` created above.
    let _ = unsafe { DeleteObject(HGDIOBJ(mem_bmp.0)) };
    // SAFETY: `mem_dc` created above.
    let _ = unsafe { DeleteDC(mem_dc) };
    // SAFETY: `screen_dc` acquired above.
    let _ = unsafe { ReleaseDC(None, screen_dc) };

    if dib_lines != 8 {
        return None;
    }

    let mut lumas = [0_u32; 64];
    let mut sum = 0_u32;
    for (idx, chunk) in pixels.as_chunks::<4>().0.iter().enumerate() {
        let b = u32::from(chunk[0]);
        let g = u32::from(chunk[1]);
        let r = u32::from(chunk[2]);
        let luma = (b + 2 * g + r) / 4;
        lumas[idx] = luma;
        sum = sum.saturating_add(luma);
    }
    let mean = sum / 64;

    let mut hash = 0_u64;
    for (idx, &luma) in lumas.iter().enumerate() {
        if luma >= mean {
            hash |= 1_u64 << idx;
        }
    }
    Some(hash)
}
