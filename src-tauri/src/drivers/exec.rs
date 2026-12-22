//! Statement-at-a-time SQL execution shared by the Postgres, MySQL and SQLite drivers.
//!
//! Each statement is sent **as written** (`sqlx::raw_sql(stmt).fetch_many`) instead of being
//! wrapped in `SELECT * FROM (…) AS _q`, so DML, DDL, `SHOW`, `EXPLAIN` and a bare `SELECT 1;`
//! all work — the TablePlus behaviour the query tab was missing.

use std::collections::HashMap;

use arrow::array::StringArray;
use arrow::datatypes::{DataType, Field, Schema};
use arrow::record_batch::RecordBatch;

use super::{DResult, DriverError, QueryError, StmtOutput};

/// Rename duplicate column names so Arrow (which requires unique field names) accepts them:
/// `id`, `id (2)`, `id (3)` — the same disambiguation TablePlus shows.
pub fn dedup_names(names: &[String]) -> Vec<String> {
    let mut seen: HashMap<String, usize> = HashMap::new();
    names
        .iter()
        .map(|n| {
            let c = seen.entry(n.clone()).or_insert(0);
            *c += 1;
            if *c == 1 {
                n.clone()
            } else {
                format!("{n} ({c})")
            }
        })
        .collect()
}

/// Build an all-Utf8 (nullable) Arrow batch from row-major text cells. `None` stays an Arrow null.
pub fn text_batch(names: &[String], rows: &[Vec<Option<String>>]) -> DResult<RecordBatch> {
    let fields: Vec<Field> = names.iter().map(|n| Field::new(n, DataType::Utf8, true)).collect();
    let arrays: Vec<arrow::array::ArrayRef> = (0..names.len())
        .map(|i| {
            let col: StringArray =
                rows.iter().map(|r| r.get(i).cloned().flatten()).collect();
            std::sync::Arc::new(col) as arrow::array::ArrayRef
        })
        .collect();
    // `try_new` rejects a zero-column batch with rows; a zero-row batch is fine either way.
    RecordBatch::try_new(std::sync::Arc::new(Schema::new(fields)), arrays)
        .map_err(|e| DriverError::Db(e.to_string()))
}

/// Render a raw cell: valid UTF-8 as text, anything else as `0x` + lowercase hex.
pub fn cell_text(bytes: &[u8]) -> String {
    match std::str::from_utf8(bytes) {
        Ok(s) => s.to_string(),
        Err(_) => {
            let mut out = String::with_capacity(2 + bytes.len() * 2);
            out.push_str("0x");
            for b in bytes {
                out.push_str(&format!("{b:02x}"));
            }
            out
        }
    }
}

/// The statement's leading keyword, uppercased, skipping whitespace and `--` / `/* */` comments.
pub fn first_keyword(stmt: &str) -> String {
    let mut s = stmt;
    loop {
        s = s.trim_start();
        if let Some(rest) = s.strip_prefix("--") {
            s = rest.find('\n').map_or("", |i| &rest[i + 1..]);
        } else if let Some(rest) = s.strip_prefix("/*") {
            s = rest.find("*/").map_or("", |i| &rest[i + 2..]);
        } else {
            break;
        }
    }
    s.split(|c: char| !(c.is_alphanumeric() || c == '_'))
        .next()
        .unwrap_or("")
        .to_uppercase()
}

/// True when the statement changes connection state that must not leak back into the pool.
pub fn touches_session(stmt: &str) -> bool {
    matches!(
        first_keyword(stmt).as_str(),
        "BEGIN"
            | "START"
            | "SET"
            | "RESET"
            | "USE"
            | "COMMIT"
            | "ROLLBACK"
            | "SAVEPOINT"
            | "RELEASE"
            | "LOCK"
            | "PREPARE"
            | "DEALLOCATE"
    )
}

/// True when `stmt` is `ROLLBACK [WORK | TRANSACTION] TO [SAVEPOINT] <name>` (leaves the outer transaction open).
pub fn is_rollback_to_savepoint(stmt: &str) -> bool {
    let mut s = stmt;
    let mut tokens: Vec<String> = Vec::new();
    while tokens.len() < 4 {
        loop {
            s = s.trim_start();
            if let Some(rest) = s.strip_prefix("--") {
                s = rest.find('\n').map_or("", |i| &rest[i + 1..]);
            } else if let Some(rest) = s.strip_prefix("/*") {
                s = rest.find("*/").map_or("", |i| &rest[i + 2..]);
            } else {
                break;
            }
        }
        let len = s.find(|c: char| !(c.is_alphanumeric() || c == '_')).unwrap_or(s.len());
        if len == 0 {
            break;
        }
        tokens.push(s[..len].to_uppercase());
        s = &s[len..];
    }
    if tokens.first().map(String::as_str) != Some("ROLLBACK") {
        return false;
    }
    let idx = match tokens.get(1).map(String::as_str) {
        Some("WORK" | "TRANSACTION") => 2,
        _ => 1,
    };
    tokens.get(idx).map(String::as_str) == Some("TO")
}

/// Compute whether a persistent per-tab session remains inside an open transaction after running
/// `stmts` with outcomes `outs`. Stops at the first errored statement, preserving the current
/// transaction state (an error inside an open transaction keeps it open / aborted until explicit
/// `ROLLBACK` or `COMMIT`).
pub fn next_tx_state(prev_in_tx: bool, stmts: &[String], outs: &[StmtOutput]) -> bool {
    let mut in_tx = prev_in_tx;
    for (stmt, out) in stmts.iter().zip(outs.iter()) {
        if out.error.is_some() {
            break;
        }
        match first_keyword(stmt).as_str() {
            "BEGIN" | "START" => in_tx = true,
            "COMMIT" | "END" => in_tx = false,
            "ROLLBACK" if !is_rollback_to_savepoint(stmt) => in_tx = false,
            _ => {}
        }
    }
    in_tx
}

/// True when `stmts` opened a transaction it never closed (so the server will roll it back).
pub fn left_open(stmts: &[String]) -> bool {
    stmts.iter().fold(false, |open, s| match first_keyword(s).as_str() {
        "BEGIN" | "START" => true,
        "COMMIT" | "ROLLBACK" => false,
        _ => open,
    })
}

/// Keywords whose statements return a result set even when it has zero rows. Postgres'
/// simple-query protocol never yields a RowDescription, so a zero-row SELECT arrives with no
/// column names at all — for these we re-derive the names with a throwaway `prepare`.
const RESULT_KEYWORDS: [&str; 8] =
    ["SELECT", "WITH", "TABLE", "VALUES", "SHOW", "EXPLAIN", "DESCRIBE", "PRAGMA"];

/// `50000` → `50,000`.
fn thousands(n: usize) -> String {
    let s = n.to_string();
    let mut out = String::with_capacity(s.len() + s.len() / 3);
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(c);
    }
    out
}

/// A statement that only reads, so stopping it partway loses nothing. Stopping a writer
/// would abort it — its changes rolled back — so `WITH` counts only when it names no DML
/// keyword anywhere (a data-modifying CTE; a false alarm just means reading to the end).
/// ponytail: a SELECT calling a function that writes is taken as read-only.
fn read_only(stmt: &str) -> bool {
    match first_keyword(stmt).as_str() {
        "SELECT" | "TABLE" | "VALUES" | "SHOW" => true,
        "WITH" => {
            let u = stmt.to_uppercase();
            !["INSERT", "UPDATE", "DELETE", "MERGE"].iter().any(|k| u.contains(k))
        }
        _ => false,
    }
}

/// Run `stmts` one at a time over `conn`, each sent verbatim via the simple/text protocol.
///
/// Collects up to `cap` rows per statement. The **last** statement (or one followed only by
/// `ROLLBACK`, whose ROLLBACK is then skipped), when [`read_only`], stops
/// reading at the first row past the cap and reports `total_rows: None` — `SELECT * FROM` a
/// trillion-row table must not read every row to count them — and asks for `reset`, since the
/// connection is left mid-result: closing it ends the server's work too. Any other statement
/// keeps draining and counting, because dropping a sqlx stream early leaves unread protocol
/// messages that the next statement would have to drain anyway — and an error during that
/// drain hard-closes the connection.
///
/// `cell` extracts one cell as display text, `affected` reads the per-database rows-affected
/// (there is no common trait for it), and `classify` turns a `sqlx::Error` into either a
/// per-statement [`QueryError`] or a fatal [`DriverError`] (used for cancellation).
///
/// Returns the outputs plus `reset`: true when the connection must not go back to the pool.
pub async fn run_sqlx<DB, C, A, E>(
    conn: &mut DB::Connection,
    stmts: &[String],
    cap: usize,
    cell: C,
    affected: A,
    classify: E,
) -> Result<(Vec<StmtOutput>, bool), DriverError>
where
    DB: sqlx::Database,
    for<'a> &'a mut DB::Connection: sqlx::Executor<'a, Database = DB>,
    C: Fn(&DB::Row, usize) -> Result<Option<String>, sqlx::Error>,
    A: Fn(&DB::QueryResult) -> u64,
    E: Fn(sqlx::Error, &str) -> Result<QueryError, DriverError>,
{
    run_sqlx_inner::<DB, C, A, E>(conn, stmts, cap, cell, affected, classify, false).await
}

/// Variant of [`run_sqlx`] for persistent per-tab SQL sessions: drains every stream cleanly
/// (so `TEMP TABLE`, `SET`, and open transactions stay healthy on the same connection) and does
/// not append the auto-rollback notice for an open `BEGIN`.
pub async fn run_sqlx_persistent<DB, C, A, E>(
    conn: &mut DB::Connection,
    stmts: &[String],
    cap: usize,
    cell: C,
    affected: A,
    classify: E,
) -> Result<(Vec<StmtOutput>, bool), DriverError>
where
    DB: sqlx::Database,
    for<'a> &'a mut DB::Connection: sqlx::Executor<'a, Database = DB>,
    C: Fn(&DB::Row, usize) -> Result<Option<String>, sqlx::Error>,
    A: Fn(&DB::QueryResult) -> u64,
    E: Fn(sqlx::Error, &str) -> Result<QueryError, DriverError>,
{
    run_sqlx_inner::<DB, C, A, E>(conn, stmts, cap, cell, affected, classify, true).await
}

async fn run_sqlx_inner<DB, C, A, E>(
    conn: &mut DB::Connection,
    stmts: &[String],
    cap: usize,
    cell: C,
    affected: A,
    classify: E,
    persistent: bool,
) -> Result<(Vec<StmtOutput>, bool), DriverError>
where
    DB: sqlx::Database,
    for<'a> &'a mut DB::Connection: sqlx::Executor<'a, Database = DB>,
    C: Fn(&DB::Row, usize) -> Result<Option<String>, sqlx::Error>,
    A: Fn(&DB::QueryResult) -> u64,
    E: Fn(sqlx::Error, &str) -> Result<QueryError, DriverError>,
{
    use futures_util::StreamExt;
    use sqlx::{Column, Executor, Row, Statement, TypeInfo};

    let mut outs: Vec<StmtOutput> = Vec::with_capacity(stmts.len());
    let mut reset = false;
    for (si, stmt) in stmts.iter().enumerate() {
        // sqlx-sqlite runs (and logs) the statement on its own worker thread, outside the SQL
        // log's task-local scope; Postgres and MySQL reach the log through sqlx's own event.
        if DB::NAME == "SQLite" {
            crate::sql_log::note(stmt);
        }
        reset |= touches_session(stmt);
        // Last, or followed only by ROLLBACK (the read-only wrapper): nothing after it needs
        // the connection, so stopping early loses nothing — the ROLLBACK is skipped and the
        // connection closed, which rolls back just the same.
        let only_rollback_after = stmts[si + 1..].iter().all(|s| first_keyword(s) == "ROLLBACK");
        let stop_at_cap = !persistent && only_rollback_after && read_only(stmt);
        let mut stopped = false;
        let start = std::time::Instant::now();
        let (mut names, mut types): (Vec<String>, Vec<String>) = (Vec::new(), Vec::new());
        let mut rows: Vec<Vec<Option<String>>> = Vec::new();
        let mut total: u64 = 0;
        let mut rows_affected: Option<u64> = None;
        let mut failed: Option<sqlx::Error> = None;
        {
            let mut stream = sqlx::raw_sql(stmt.as_str()).fetch_many(&mut *conn);
            while let Some(item) = stream.next().await {
                match item {
                    Ok(sqlx::Either::Left(qr)) => {
                        rows_affected = Some(rows_affected.unwrap_or(0) + affected(&qr));
                    }
                    Ok(sqlx::Either::Right(row)) => {
                        total += 1;
                        if names.is_empty() {
                            for c in row.columns() {
                                names.push(c.name().to_string());
                                types.push(c.type_info().name().to_string());
                            }
                            names = dedup_names(&names);
                        }
                        if stop_at_cap && rows.len() == cap {
                            stopped = true;
                            break;
                        }
                        // Past the cap we still consume the row — only the decode is skipped.
                        if rows.len() < cap && failed.is_none() {
                            let mut vals = Vec::with_capacity(row.columns().len());
                            for i in 0..row.columns().len() {
                                match cell(&row, i) {
                                    Ok(v) => vals.push(v),
                                    Err(e) => {
                                        failed = Some(e);
                                        break;
                                    }
                                }
                            }
                            if failed.is_none() {
                                rows.push(vals);
                            }
                        }
                    }
                    // sqlx ends the stream after an error, so there is nothing left to drain.
                    Err(e) => {
                        failed = Some(e);
                        break;
                    }
                }
            }
        }
        let exec_ms = start.elapsed().as_millis() as u64;
        reset |= stopped;
        let skip_rest = stopped && si + 1 < stmts.len();
        if let Some(e) = failed {
            let err = classify(e, stmt)?;
            reset = true;
            outs.push(StmtOutput {
                exec_ms,
                error: Some(err),
                ..Default::default()
            });
            break;
        }
        // A zero-row result set yields no rows to read names from; ask the server instead.
        if names.is_empty() && RESULT_KEYWORDS.contains(&first_keyword(stmt).as_str()) {
            if let Ok(prepared) = (&mut *conn).prepare(stmt.as_str()).await {
                for c in prepared.columns() {
                    names.push(c.name().to_string());
                    types.push(c.type_info().name().to_string());
                }
                names = dedup_names(&names);
            }
        }
        let batch = if names.is_empty() { None } else { Some(text_batch(&names, &rows)?) };
        outs.push(StmtOutput {
            // A statement with a result set reports its rows through `row_count`/`total_rows`.
            // Postgres' CommandComplete also carries a count for SELECT, but surfacing that as
            // "rows affected" would have the UI claim `SELECT 1` affected a row.
            rows_affected: if batch.is_some() { None } else { rows_affected },
            columns: names.into_iter().zip(types).collect(),
            batch,
            row_count: rows.len(),
            total_rows: (!stopped).then_some(total),
            truncated: stopped || total > rows.len() as u64,
            exec_ms,
            error: None,
            // `read_only` trusts a SELECT, but one calling a function can write — and
            // stopping cancels it, so those writes are rolled back.
            notice: stopped.then(|| {
                format!(
                    "Stopped reading after {} rows; the statement was cancelled, so any writes it \
                     made (e.g. via functions) were rolled back.",
                    thousands(cap)
                )
            }),
        });
        if skip_rest {
            break;
        }
    }
    // An unterminated BEGIN dies with the connection (which `reset` closes), so say so.
    if !persistent && left_open(&stmts[..outs.len()]) {
        if let Some(last) = outs.last_mut() {
            let tx = "Transaction was not committed and has been rolled back";
            last.notice = Some(match last.notice.take() {
                Some(n) => format!("{tx}. {n}"),
                None => tx.into(),
            });
        }
    }
    Ok((outs, reset))
}

#[cfg(test)]
mod tests {
    use super::*;
    use arrow::array::Array;

    #[test]
    fn dedup_renames_repeats() {
        let n: Vec<String> = ["id", "id", "name", "id"].iter().map(|s| s.to_string()).collect();
        assert_eq!(dedup_names(&n), vec!["id", "id (2)", "name", "id (3)"]);
    }

    #[test]
    fn text_batch_keeps_nulls_and_empty_strings() {
        let names: Vec<String> = vec!["a".into(), "b".into()];
        let rows = vec![vec![None, Some(String::new())], vec![Some("x".into()), None]];
        let b = text_batch(&names, &rows).unwrap();
        assert_eq!(b.num_rows(), 2);
        let a = b.column(0).as_any().downcast_ref::<StringArray>().unwrap();
        let bb = b.column(1).as_any().downcast_ref::<StringArray>().unwrap();
        assert!(a.is_null(0), "NULL must stay an Arrow null");
        assert!(!bb.is_null(0) && bb.value(0).is_empty(), "'' must stay an empty string");
        assert_eq!(a.value(1), "x");
        assert!(bb.is_null(1));
    }

    #[test]
    fn text_batch_zero_rows_still_has_columns() {
        let names: Vec<String> = vec!["a".into()];
        let b = text_batch(&names, &[]).unwrap();
        assert_eq!(b.num_rows(), 0);
        assert_eq!(b.schema().field(0).name(), "a");
    }

    #[test]
    fn cell_text_utf8_and_hex() {
        assert_eq!(cell_text(b"hello"), "hello");
        assert_eq!(cell_text(&[]), "");
        assert_eq!(cell_text(&[0xde, 0xad, 0xbe, 0xef]), "0xdeadbeef");
    }

    #[test]
    fn first_keyword_skips_comments_and_whitespace() {
        assert_eq!(first_keyword("select 1"), "SELECT");
        assert_eq!(first_keyword("  \n\t update t set a=1"), "UPDATE");
        assert_eq!(first_keyword("-- a comment\nSELECT 1"), "SELECT");
        assert_eq!(first_keyword("/* block */ insert into t"), "INSERT");
        assert_eq!(first_keyword("/* one */ -- two\n  begin"), "BEGIN");
        assert_eq!(first_keyword(""), "");
        assert_eq!(first_keyword("-- only a comment"), "");
    }

    #[test]
    fn touches_session_flags_state_changing_statements() {
        for s in [
            "BEGIN", "start transaction", "SET x = 1", "RESET ALL", "USE db", "COMMIT",
            "ROLLBACK", "SAVEPOINT a", "RELEASE a", "LOCK TABLE t", "PREPARE p AS SELECT 1",
            "DEALLOCATE p",
        ] {
            assert!(touches_session(s), "{s} should touch the session");
        }
        for s in ["SELECT 1", "INSERT INTO t VALUES (1)", "CREATE TABLE t (a int)"] {
            assert!(!touches_session(s), "{s} should not touch the session");
        }
    }

    #[test]
    fn read_only_statements_can_stop_early_writers_cannot() {
        for q in ["SELECT * FROM t", "-- c\nselect 1", "TABLE t", "VALUES (1)", "SHOW ALL",
                  "WITH x AS (SELECT 1) SELECT * FROM x"] {
            assert!(read_only(q), "{q}");
        }
        for q in ["INSERT INTO t SELECT 1 RETURNING *", "UPDATE t SET a = 1 RETURNING a",
                  "DELETE FROM t RETURNING *", "WITH x AS (DELETE FROM t RETURNING *) SELECT * FROM x",
                  "EXPLAIN ANALYZE DELETE FROM t", "CALL p()"] {
            assert!(!read_only(q), "{q}");
        }
    }

    #[test]
    fn thousands_groups_digits() {
        assert_eq!(thousands(0), "0");
        assert_eq!(thousands(100), "100");
        assert_eq!(thousands(1000), "1,000");
        assert_eq!(thousands(50_000), "50,000");
        assert_eq!(thousands(1_234_567), "1,234,567");
    }

    #[test]
    fn left_open_detects_uncommitted_transaction() {
        let v = |xs: &[&str]| -> Vec<String> { xs.iter().map(|s| s.to_string()).collect() };
        assert!(left_open(&v(&["BEGIN", "INSERT INTO t VALUES (1)"])));
        assert!(!left_open(&v(&["BEGIN", "INSERT INTO t VALUES (1)", "COMMIT"])));
        assert!(!left_open(&v(&["BEGIN", "ROLLBACK"])));
        assert!(!left_open(&v(&["SELECT 1"])));
        assert!(left_open(&v(&["BEGIN", "COMMIT", "START TRANSACTION"])));
    }

    #[test]
    fn rollback_to_savepoint_and_next_tx_state() {
        assert!(is_rollback_to_savepoint("ROLLBACK TO sp1"));
        assert!(is_rollback_to_savepoint("rollback work to savepoint sp1"));
        assert!(is_rollback_to_savepoint("/* c */ ROLLBACK TRANSACTION TO sp1"));
        assert!(!is_rollback_to_savepoint("ROLLBACK"));
        assert!(!is_rollback_to_savepoint("ROLLBACK WORK"));

        let v = |xs: &[&str]| -> Vec<String> { xs.iter().map(|s| s.to_string()).collect() };
        let ok = |n: usize| -> Vec<StmtOutput> { (0..n).map(|_| StmtOutput::default()).collect() };
        let err_last = vec![
            StmtOutput::default(),
            StmtOutput {
                error: Some(QueryError { message: "boom".into(), line: None, position: None }),
                ..Default::default()
            },
        ];

        assert!(next_tx_state(false, &v(&["BEGIN", "SELECT 1"]), &ok(2)));
        assert!(next_tx_state(false, &v(&["BEGIN", "BAD SQL"]), &err_last));
        assert!(!next_tx_state(false, &v(&["SELECT 1", "BAD SQL"]), &err_last));
        assert!(next_tx_state(true, &v(&["ROLLBACK TO sp1"]), &ok(1)));
        assert!(!next_tx_state(true, &v(&["ROLLBACK"]), &ok(1)));
        assert!(!next_tx_state(true, &v(&["COMMIT"]), &ok(1)));
        assert!(!next_tx_state(true, &v(&["END"]), &ok(1)));
    }
}
