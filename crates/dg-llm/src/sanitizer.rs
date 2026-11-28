/// Sanitize outbound text before sending any context to an external LLM endpoint.
///
/// Replaces emails, Chinese 11-digit mobile numbers, 18-digit IDs / long numeric
/// sequences (>= 10 digits), and common secret/token prefixes while preserving
/// technical identifiers such as repository names and domains.
#[must_use]
pub fn sanitize_outbound_text(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;

    while !rest.is_empty() {
        // 1. Bearer tokens
        if let Some(after_bearer) = strip_prefix_ascii_ci(rest, "Bearer ") {
            let tok_len = take_token_len(after_bearer);
            if tok_len >= 8 {
                out.push_str("Bearer [REDACTED_SECRET]");
                rest = &after_bearer[tok_len..];
                continue;
            }
        }

        // 2. Secret prefixes (`sk-`, `ghp_`, `gho_`) at token boundary
        if is_boundary_before(&out) {
            let mut matched_secret = false;
            for prefix in ["sk-", "ghp_", "gho_"] {
                if rest.starts_with(prefix) {
                    let tok_len = take_token_len(rest);
                    if tok_len >= prefix.len() + 8 {
                        out.push_str("[REDACTED_SECRET]");
                        rest = &rest[tok_len..];
                        matched_secret = true;
                        break;
                    }
                }
            }
            if matched_secret {
                continue;
            }
        }

        // 3. Email addresses
        if is_email_boundary_before(&out) {
            if let Some(email_len) = match_email_len(rest) {
                out.push_str("[REDACTED_EMAIL]");
                rest = &rest[email_len..];
                continue;
            }
        }

        // 4. Numeric identifiers (18-char ID, 11-digit CN mobile, >=10-digit numbers)
        if is_digit_boundary_before(&out) {
            if let Some((num_len, replacement)) = match_sensitive_number(rest) {
                out.push_str(replacement);
                rest = &rest[num_len..];
                continue;
            }
        }

        let Some(ch) = rest.chars().next() else {
            break;
        };
        out.push(ch);
        rest = &rest[ch.len_utf8()..];
    }

    out
}

fn strip_prefix_ascii_ci<'a>(s: &'a str, prefix: &str) -> Option<&'a str> {
    if s.len() < prefix.len() {
        return None;
    }
    let (head, tail) = s.split_at(prefix.len());
    if head.eq_ignore_ascii_case(prefix) {
        Some(tail)
    } else {
        None
    }
}

fn is_boundary_before(out: &str) -> bool {
    out.chars()
        .next_back()
        .is_none_or(|c| !c.is_ascii_alphanumeric() && c != '_' && c != '-')
}

fn is_email_boundary_before(out: &str) -> bool {
    out.chars()
        .next_back()
        .is_none_or(|c| !c.is_ascii_alphanumeric() && c != '.' && c != '_' && c != '+' && c != '-')
}

fn is_digit_boundary_before(out: &str) -> bool {
    out.chars().next_back().is_none_or(|c| !c.is_ascii_digit())
}

fn take_token_len(s: &str) -> usize {
    s.char_indices()
        .find(|&(_, c)| !(c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.')))
        .map_or(s.len(), |(idx, _)| idx)
}

fn match_email_len(s: &str) -> Option<usize> {
    let first = s.chars().next()?;
    if !first.is_ascii_alphanumeric() {
        return None;
    }
    let bytes = s.as_bytes();
    let mut i = 0;
    let mut at_pos = None;
    let mut dot_after_at = false;

    while i < bytes.len() {
        let b = bytes[i];
        if b == b'@' {
            if at_pos.is_some() || i == 0 {
                return None;
            }
            at_pos = Some(i);
            i += 1;
            continue;
        }
        let valid_local = b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'+' | b'-');
        let valid_domain = b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-');
        if at_pos.is_none() {
            if !valid_local {
                return None;
            }
        } else if valid_domain {
            if b == b'.' && i > at_pos.unwrap_or(0) + 1 {
                dot_after_at = true;
            }
        } else {
            break;
        }
        i += 1;
    }

    let at = at_pos?;
    if !dot_after_at || i <= at + 3 || bytes[i - 1] == b'.' {
        return None;
    }
    Some(i)
}

fn match_sensitive_number(s: &str) -> Option<(usize, &'static str)> {
    let bytes = s.as_bytes();
    if bytes.is_empty() || !bytes[0].is_ascii_digit() {
        return None;
    }

    let mut digits_len = 0;
    while digits_len < bytes.len() && bytes[digits_len].is_ascii_digit() {
        digits_len += 1;
    }

    // Check 18-char Chinese ID card (17 digits + X/x)
    if digits_len == 17
        && bytes.get(17).is_some_and(|&b| b == b'X' || b == b'x')
        && bytes.get(18).is_none_or(|b| !b.is_ascii_alphanumeric())
    {
        return Some((18, "[REDACTED_NUM]"));
    }

    if bytes.get(digits_len).is_some_and(u8::is_ascii_alphanumeric) {
        return None;
    }

    if digits_len == 11 && bytes[0] == b'1' && (b'3'..=b'9').contains(&bytes[1]) {
        return Some((11, "[REDACTED_PHONE]"));
    }

    if digits_len >= 10 {
        return Some((digits_len, "[REDACTED_NUM]"));
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_pii_and_secrets_while_preserving_tech_context() {
        let raw = "Working on Timanage docs.rs/rusqlite leetcode.cn 127.0.0.1:8080 \
                   user@example.com 13812345678 11010119900101123X 6222021234567890 \
                   sk-proj1234567890 ghp_abcdef12345678 Bearer tok_secret_998877";
        let clean = sanitize_outbound_text(raw);

        assert!(clean.contains("Timanage"));
        assert!(clean.contains("docs.rs/rusqlite"));
        assert!(clean.contains("leetcode.cn"));
        assert!(clean.contains("127.0.0.1:8080"));

        assert!(!clean.contains("user@example.com"));
        assert!(!clean.contains("13812345678"));
        assert!(!clean.contains("11010119900101123X"));
        assert!(!clean.contains("6222021234567890"));
        assert!(!clean.contains("sk-proj1234567890"));
        assert!(!clean.contains("ghp_abcdef12345678"));
        assert!(!clean.contains("tok_secret_998877"));

        assert!(clean.contains("[REDACTED_EMAIL]"));
        assert!(clean.contains("[REDACTED_PHONE]"));
        assert!(clean.contains("[REDACTED_NUM]"));
        assert!(clean.contains("[REDACTED_SECRET]"));
    }
}
