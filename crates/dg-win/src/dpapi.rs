use std::fs;
use std::path::Path;
use std::ptr;
use thiserror::Error;
use windows::Win32::Foundation::{LocalFree, HLOCAL, HWND};
use windows::Win32::Security::Cryptography::{
    BCryptGenRandom, CryptProtectData, CryptUnprotectData, BCRYPT_USE_SYSTEM_PREFERRED_RNG,
    CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};

#[derive(Debug, Error)]
pub enum DpapiError {
    #[error("DPAPI protect failed")]
    ProtectFailed,
    #[error("DPAPI unprotect failed")]
    UnprotectFailed,
    #[error("OS random key generation failed")]
    RandomFailed,
    #[error("invalid master key length")]
    InvalidKeyLength,
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
}

/// Protect arbitrary bytes with the current Windows user's DPAPI key.
#[allow(unsafe_code)]
pub fn protect_bytes(plain: &[u8]) -> Result<Vec<u8>, DpapiError> {
    let mut input = plain.to_vec();
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(input.len()).map_err(|_| DpapiError::ProtectFailed)?,
        pbData: input.as_mut_ptr(),
    };
    let mut out_blob = CRYPT_INTEGER_BLOB::default();

    // SAFETY: `in_blob` points to valid `input` buffer for the duration of the call;
    // `out_blob` receives a DPAPI-allocated buffer freed below with `LocalFree`.
    let res = unsafe {
        CryptProtectData(
            &in_blob,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
    };
    if res.is_err() || out_blob.pbData.is_null() {
        return Err(DpapiError::ProtectFailed);
    }

    let len = usize::try_from(out_blob.cbData).unwrap_or(0);
    // SAFETY: `out_blob.pbData` is non-null and valid for `out_blob.cbData` bytes until `LocalFree`.
    let protected = unsafe { std::slice::from_raw_parts(out_blob.pbData, len) }.to_vec();
    // SAFETY: `out_blob.pbData` was allocated by `CryptProtectData`.
    let _ = unsafe { LocalFree(HLOCAL(out_blob.pbData.cast())) };

    Ok(protected)
}

/// Restore DPAPI-protected bytes for the current Windows user.
#[allow(unsafe_code)]
pub fn unprotect_bytes(cipher: &[u8]) -> Result<Vec<u8>, DpapiError> {
    let mut input = cipher.to_vec();
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(input.len()).map_err(|_| DpapiError::UnprotectFailed)?,
        pbData: input.as_mut_ptr(),
    };
    let mut out_blob = CRYPT_INTEGER_BLOB::default();

    // SAFETY: `in_blob` points to valid `input` buffer for the duration of the call;
    // `out_blob` receives a DPAPI-allocated buffer freed below with `LocalFree`.
    let res = unsafe {
        CryptUnprotectData(
            &in_blob,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
    };
    if res.is_err() || out_blob.pbData.is_null() {
        return Err(DpapiError::UnprotectFailed);
    }

    let len = usize::try_from(out_blob.cbData).unwrap_or(0);
    // SAFETY: `out_blob.pbData` is non-null and valid for `out_blob.cbData` bytes until `LocalFree`.
    let plain = unsafe { std::slice::from_raw_parts(out_blob.pbData, len) }.to_vec();
    // SAFETY: `out_blob.pbData` was allocated by `CryptUnprotectData`.
    let _ = unsafe { LocalFree(HLOCAL(out_blob.pbData.cast())) };

    // Keep unused import warning away while preserving pointer cleanliness.
    let _ = ptr::NonNull::new(HWND::default().0);
    Ok(plain)
}

/// Load an existing DPAPI-protected 32-byte master key, or generate and protect a new one.
#[allow(unsafe_code)]
pub fn load_or_create_master_key(key_file: &Path) -> Result<[u8; 32], DpapiError> {
    if key_file.exists() {
        let cipher = fs::read(key_file)?;
        let plain = unprotect_bytes(&cipher)?;
        let arr: [u8; 32] = plain.try_into().map_err(|_| DpapiError::InvalidKeyLength)?;
        return Ok(arr);
    }

    if let Some(parent) = key_file.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)?;
        }
    }

    let mut key = [0_u8; 32];
    // SAFETY: `key` is a valid 32-byte writable buffer and `BCRYPT_USE_SYSTEM_PREFERRED_RNG`
    // uses the Windows system CSPRNG without requiring an explicit algorithm handle.
    let status = unsafe { BCryptGenRandom(None, &mut key, BCRYPT_USE_SYSTEM_PREFERRED_RNG) };
    if status.is_err() {
        return Err(DpapiError::RandomFailed);
    }

    let protected = protect_bytes(&key)?;
    fs::write(key_file, protected)?;
    Ok(key)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dpapi_roundtrip_protects_and_restores_secret() {
        let secret = b"driftguard-stage1b-dpapi-secret-key";
        let cipher = protect_bytes(secret).unwrap();
        assert_ne!(cipher, secret);
        let plain = unprotect_bytes(&cipher).unwrap();
        assert_eq!(plain, secret);
    }

    #[test]
    fn master_key_creates_and_reloads_identically() {
        let path = std::env::temp_dir().join("dg_test_master_key.dpapi");
        let _ = fs::remove_file(&path);

        let k1 = load_or_create_master_key(&path).unwrap();
        let k2 = load_or_create_master_key(&path).unwrap();
        assert_eq!(k1, k2);
        let _ = fs::remove_file(&path);
    }
}
