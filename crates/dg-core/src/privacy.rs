use serde::{Deserialize, Serialize};
use std::fmt;

/// Wrapper for sensitive user strings (window titles, URLs, OCR snippets).
///
/// `Debug` and `Display` never print the underlying plaintext so accidental
/// logging via `tracing` cannot leak sensitive data.
#[derive(Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(transparent)]
pub struct Redacted<T>(T);

impl<T> Redacted<T> {
    #[must_use]
    pub const fn new(inner: T) -> Self {
        Self(inner)
    }

    /// Explicitly access the underlying sensitive value for controlled persistence or matching.
    #[must_use]
    pub const fn expose(&self) -> &T {
        &self.0
    }

    #[must_use]
    pub fn into_inner(self) -> T {
        self.0
    }
}

impl Redacted<String> {
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    #[must_use]
    pub fn len(&self) -> usize {
        self.0.len()
    }
}

impl<T: AsRef<str>> fmt::Debug for Redacted<T> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "[REDACTED len={}]", self.0.as_ref().len())
    }
}

impl<T: AsRef<str>> fmt::Display for Redacted<T> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "[REDACTED len={}]", self.0.as_ref().len())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn debug_and_display_never_reveal_plaintext() {
        let secret = "My Secret Bank Password 998877";
        let wrapped = Redacted::new(secret.to_string());
        let dbg_out = format!("{wrapped:?}");
        let disp_out = format!("{wrapped}");

        assert!(!dbg_out.contains("Secret"));
        assert!(!dbg_out.contains("998877"));
        assert!(!disp_out.contains("Secret"));
        assert!(!disp_out.contains("998877"));
        assert_eq!(dbg_out, format!("[REDACTED len={}]", secret.len()));
        assert_eq!(disp_out, dbg_out);
        assert_eq!(wrapped.expose(), secret);
    }
}
