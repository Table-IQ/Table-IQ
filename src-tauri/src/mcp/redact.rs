//! Per-connection PII column/field redaction enforced in Rust before MCP tool
//! responses are budgeted and serialized.
//!
//! Uses an iterative O(N*M) case-insensitive glob matcher (`*` and `?`) instead
//! of regexes, avoiding compile overhead and catastrophic backtracking.

use std::collections::HashSet;

use serde_json::Value;

use crate::ipc::connect::Rows;

pub const DEFAULT_PII_PATTERNS: &[&str] = &[
    "*password*",
    "*passwd*",
    "*secret*",
    "*token*",
    "*api_key*",
    "*apikey*",
    "*ssn*",
    "*email*",
    "*phone*",
    "*mobile*",
    "*credit_card*",
    "*card_number*",
];

pub const MAX_PII_PATTERNS: usize = 64;
pub const MAX_PII_PATTERN_LEN: usize = 128;
pub const REDACTED_VALUE: &str = "[REDACTED]";

/// Iterative case-insensitive glob matcher supporting `*` (any sequence of chars)
/// and `?` (any single char). Blank patterns never match.
pub fn glob_match_ci(pattern: &str, text: &str) -> bool {
    let p: Vec<char> = pattern.trim().chars().flat_map(|c| c.to_lowercase()).collect();
    if p.is_empty() {
        return false;
    }
    let t: Vec<char> = text.chars().flat_map(|c| c.to_lowercase()).collect();
    let (mut pi, mut ti) = (0usize, 0usize);
    let mut star_pi: Option<usize> = None;
    let mut star_ti = 0usize;

    while ti < t.len() {
        if pi < p.len() && (p[pi] == '?' || p[pi] == t[ti]) {
            pi += 1;
            ti += 1;
        } else if pi < p.len() && p[pi] == '*' {
            star_pi = Some(pi);
            pi += 1;
            star_ti = ti;
        } else if let Some(sp) = star_pi {
            pi = sp + 1;
            star_ti += 1;
            ti = star_ti;
        } else {
            return false;
        }
    }
    while pi < p.len() && p[pi] == '*' {
        pi += 1;
    }
    pi == p.len()
}

/// True if `name` matches any default PII pattern or any non-empty custom glob.
pub fn matches_pii(name: &str, custom: &[String]) -> bool {
    DEFAULT_PII_PATTERNS.iter().any(|p| glob_match_ci(p, name))
        || custom.iter().map(|s| s.trim()).filter(|s| !s.is_empty()).any(|p| glob_match_ci(p, name))
}

/// Mask every non-NULL cell in matching SQL columns with [`REDACTED_VALUE`].
/// SQL `NULL` (`None`) stays `None`. Returns deduplicated masked column names
/// in their original column order.
pub fn redact_rows(rows: &mut Rows, custom: &[String]) -> Vec<String> {
    let mut masked_indices = Vec::new();
    let mut masked_names = Vec::new();
    let mut seen = HashSet::new();

    for (idx, col) in rows.columns.iter().enumerate() {
        if matches_pii(col, custom) {
            masked_indices.push(idx);
            if seen.insert(col.clone()) {
                masked_names.push(col.clone());
            }
        }
    }
    if masked_indices.is_empty() {
        return Vec::new();
    }
    for row in &mut rows.rows {
        for &idx in &masked_indices {
            if let Some(cell @ Some(_)) = row.get_mut(idx) {
                *cell = Some(REDACTED_VALUE.to_string());
            }
        }
    }
    masked_names
}

/// Recursively mask matching JSON object keys in MongoDB documents (preserving
/// `Value::Null`). Returns sorted, deduplicated masked field names.
pub fn redact_mongo_docs(docs: &mut [Value], custom: &[String]) -> Vec<String> {
    let mut seen = HashSet::new();
    for doc in docs {
        redact_value(doc, custom, &mut seen);
    }
    let mut names: Vec<String> = seen.into_iter().collect();
    names.sort();
    names
}

fn redact_value(val: &mut Value, custom: &[String], seen: &mut HashSet<String>) {
    match val {
        Value::Object(map) => {
            for (k, v) in map.iter_mut() {
                if matches_pii(k, custom) {
                    if !v.is_null() {
                        *v = Value::String(REDACTED_VALUE.to_string());
                    }
                    seen.insert(k.clone());
                } else {
                    redact_value(v, custom, seen);
                }
            }
        }
        Value::Array(items) => {
            for item in items {
                redact_value(item, custom, seen);
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn glob_matcher_handles_wildcards_case_and_blank_patterns() {
        assert!(glob_match_ci("*email*", "user_EMAIL_address"));
        assert!(glob_match_ci("user_?d", "USER_1D"));
        assert!(glob_match_ci("*salary*", "base_salary_usd"));
        assert!(!glob_match_ci("*email*", "id"));
        assert!(!glob_match_ci("*email*", "order_total"));
        assert!(!glob_match_ci("", "email"));
        assert!(!glob_match_ci("   ", "email"));
        assert!(!glob_match_ci("token", "tokens"));
        assert!(glob_match_ci("*token*", "refresh_token_hash"));
    }

    #[test]
    fn sql_row_redaction_masks_sensitive_columns_and_preserves_null() {
        let mut rows = Rows {
            columns: vec![
                "id".into(),
                "name".into(),
                "email".into(),
                "password_hash".into(),
                "internal_notes".into(),
            ],
            rows: vec![
                vec![
                    Some("1".into()),
                    Some("Ada".into()),
                    Some("ada@example.com".into()),
                    Some("bcrypt$xyz".into()),
                    Some("vip customer".into()),
                ],
                vec![
                    Some("2".into()),
                    Some("Linus".into()),
                    None,
                    Some("bcrypt$abc".into()),
                    None,
                ],
            ],
            truncated: false,
        };
        let masked = redact_rows(&mut rows, &["*note*".into(), " ".into()]);
        assert_eq!(masked, vec!["email", "password_hash", "internal_notes"]);
        assert_eq!(rows.rows[0][0].as_deref(), Some("1"));
        assert_eq!(rows.rows[0][1].as_deref(), Some("Ada"));
        assert_eq!(rows.rows[0][2].as_deref(), Some(REDACTED_VALUE));
        assert_eq!(rows.rows[0][3].as_deref(), Some(REDACTED_VALUE));
        assert_eq!(rows.rows[0][4].as_deref(), Some(REDACTED_VALUE));
        assert_eq!(rows.rows[1][2], None, "NULL stays NULL");
        assert_eq!(rows.rows[1][3].as_deref(), Some(REDACTED_VALUE));
        assert_eq!(rows.rows[1][4], None, "NULL stays NULL");
    }

    #[test]
    fn mongo_redaction_masks_nested_objects_and_arrays_recursively() {
        let mut docs = vec![
            json!({
                "name": "Ada",
                "email": "ada@example.com",
                "profile": {
                    "phone": "555-0100",
                    "city": "London",
                    "backup_email": null
                },
                "sessions": [
                    { "session_token": "tok-1", "active": true },
                    { "api_key": "sk-live", "label": "cli" }
                ],
                "tax_id": "123-45"
            }),
        ];
        let masked = redact_mongo_docs(&mut docs, &["tax_id".into()]);
        assert_eq!(
            masked,
            vec!["api_key", "backup_email", "email", "phone", "session_token", "tax_id"]
        );
        assert_eq!(docs[0]["name"], "Ada");
        assert_eq!(docs[0]["email"], REDACTED_VALUE);
        assert_eq!(docs[0]["profile"]["phone"], REDACTED_VALUE);
        assert_eq!(docs[0]["profile"]["city"], "London");
        assert!(docs[0]["profile"]["backup_email"].is_null());
        assert_eq!(docs[0]["sessions"][0]["session_token"], REDACTED_VALUE);
        assert_eq!(docs[0]["sessions"][0]["active"], true);
        assert_eq!(docs[0]["sessions"][1]["api_key"], REDACTED_VALUE);
        assert_eq!(docs[0]["tax_id"], REDACTED_VALUE);
    }
}
