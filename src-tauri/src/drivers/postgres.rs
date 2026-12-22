//! Postgres `SqlDriver`. Decimal is carried as exact text (plan spec #3) — no float
//! round-trip.

use std::collections::HashMap;
use std::sync::Arc;

use arrow::array::StringArray;
use arrow::datatypes::DataType;
use arrow::record_batch::RecordBatch;
use async_trait::async_trait;
use sqlx::postgres::{PgDatabaseError, PgErrorPosition, PgPoolOptions, PgQueryResult, PgRow};
use sqlx::{Executor, Pool, Postgres, Row};

use super::{
    build_insert_sql, build_keyset, build_order_by, build_where_clause, exec, CancelToken, Change,
    ChangesResult, ColumnDetail,
    ColumnFilter, ColumnInfo, DResult, DriverError, EditSpec, IndexInfo, ObjectInfo,
    ObjectKind, QueryError, RowCount, SchemaInfo, SchemaModel, SortKey, SqlDriver, StmtOutput,
    TableStat, TableStructure, TabSession, TriggerInfo, EXACT_COUNT_MAX,
};

/// Above this, a `table_stats` catalog read gives up rather than block the lobby.
const STATS_TIMEOUT_MS: u64 = 5_000;

/// One leaf's estimated row count: `c` is the leaf's `pg_class` row, `s.bs` the block size.
/// Never-ANALYZEd (`reltuples = -1`; before PG 14, `reltuples = 0` with `relpages = 0`) is
/// estimated from its size: pages × tuples-per-page, a tuple being its fixed-width columns
/// (32 bytes per variable-width one) plus 28 bytes of header and line pointer. Shared,
/// byte-identical, between `estimate_rows` and `table_stats`.
const PG_LEAF_ROW_ESTIMATE: &str = "CASE \
    WHEN c.reltuples > 0 AND c.relpages > 0 \
      THEN c.reltuples::float8 / c.relpages * floor(pg_relation_size(c.oid) / s.bs) \
    WHEN c.reltuples > 0 OR (c.reltuples = 0 AND c.relpages > 0) THEN c.reltuples::float8 \
    ELSE floor(pg_relation_size(c.oid) / s.bs) * floor(s.bs / (28 + ( \
      SELECT COALESCE(SUM(CASE WHEN a.attlen > 0 THEN a.attlen ELSE 32 END), 0) \
      FROM pg_attribute a \
      WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped))) \
    END";

/// Postgres reports "canceling statement due to user request" as SQLSTATE 57014; that is a
/// clean cancellation, not a query error.
fn is_cancel(e: &sqlx::Error) -> bool {
    matches!(e, sqlx::Error::Database(dbe) if dbe.code().as_deref() == Some("57014"))
}

/// Build a parameterized, identifier-safe optimistic-concurrency UPDATE.
/// Params: $1 = new value; $2.. = pk values (in `pk` order); last = original cell value.
fn build_update_sql(
    schema: &str,
    table: &str,
    set_col: &str,
    set_udt: &str,
    pk: &[(String, String)], // (name, udt)
) -> String {
    let mut p = 1;
    let set = format!("{} = ${}::{}", quote_ident(set_col), p, set_udt);
    p += 1;
    let mut wheres = Vec::new();
    for (name, udt) in pk {
        wheres.push(format!("{} = ${}::{}", quote_ident(name), p, udt));
        p += 1;
    }
    // NULL-safe optimistic match on the ORIGINAL cell value, compared on the
    // column's TEXT rendering. `orig_value` was produced by the display query's
    // `col::text` cast, so `col::text` round-trips it exactly — and this avoids
    // casting back to the column's own type, which breaks for types with no
    // equality operator (notably `json`: "operator does not exist: json = json").
    wheres.push(format!(
        "{}::text IS NOT DISTINCT FROM ${}::text",
        quote_ident(set_col),
        p,
    ));
    format!(
        "UPDATE {}.{} SET {} WHERE {}",
        quote_ident(schema),
        quote_ident(table),
        set,
        wheres.join(" AND ")
    )
}

/// Build a parameterized, identifier-safe DELETE matching a row by its primary key.
/// PK columns are matched on their TEXT rendering (`col::text IS NOT DISTINCT FROM $n::text`)
/// — NULL-safe and type-agnostic. This deliberately differs from `build_update_sql`'s
/// PK clause (`col = $n::udt`): the pk values handed in are the display query's
/// `col::text` renderings, so matching back on `::text` round-trips them exactly and
/// avoids per-type cast lookups. Params: $1.. = pk values in `pk_cols` order.
fn build_delete_sql(schema: &str, table: &str, pk_cols: &[String]) -> String {
    let mut p = 1;
    let wheres: Vec<String> = pk_cols
        .iter()
        .map(|c| {
            let w = format!("{}::text IS NOT DISTINCT FROM ${}::text", quote_ident(c), p);
            p += 1;
            w
        })
        .collect();
    format!(
        "DELETE FROM {}.{} WHERE {}",
        quote_ident(schema),
        quote_ident(table),
        wheres.join(" AND ")
    )
}

/// One staged change as `(sql, binds)`, built and bound exactly like `apply_edit` /
/// `delete_row` / `insert_row` build and bind theirs.
fn pg_change_sql(
    schema: &str,
    table: &str,
    change: &Change,
    udts: &HashMap<String, String>,
) -> (String, Vec<Option<String>>) {
    let udt = |c: &str| udts.get(c).cloned().unwrap_or_else(|| "text".into());
    match change {
        Change::UpdateRow { pk, edits } => super::build_row_update_sql(
            &format!("{}.{}", quote_ident(schema), quote_ident(table)), pk, edits, &quote_ident, &pg_placeholder(udts),
            &|c, i| format!("{} = ${i}::{}", quote_ident(c), udt(c)),
            &|c, i| format!("{}::text IS NOT DISTINCT FROM ${i}::text", quote_ident(c)),
        ),
        Change::Update { edit } => {
            let pk: Vec<(String, String)> = edit.pk.iter().map(|(n, _)| (n.clone(), udt(n))).collect();
            let sql = build_update_sql(schema, table, &edit.column, &udt(&edit.column), &pk);
            let mut binds = vec![edit.new_value.clone()];
            binds.extend(edit.pk.iter().map(|(_, v)| v.clone()));
            binds.push(edit.orig_value.clone());
            (sql, binds)
        }
        Change::Delete { pk } => {
            let cols: Vec<String> = pk.iter().map(|(n, _)| n.clone()).collect();
            (build_delete_sql(schema, table, &cols), pk.iter().map(|(_, v)| v.clone()).collect())
        }
        Change::Insert { values } => {
            build_insert_sql(schema, table, values, &quote_ident, &pg_placeholder(udts), true)
        }
    }
}

/// Unwrap `sqlx::Error::Database` to the bare server message — sqlx otherwise prefixes it with
/// "error returned from database:", which `DriverError::Db` used to prefix again.
fn db(e: sqlx::Error) -> DriverError {
    match e.as_database_error() {
        Some(dbe) => DriverError::Db(dbe.message().to_string()),
        None => DriverError::Db(e.to_string()),
    }
}

/// One cell of a simple-query row. `raw_sql` uses the text protocol, so the bytes are already
/// the server's display rendering — the same text the old `col::text` cast produced.
fn pg_cell(row: &PgRow, i: usize) -> Result<Option<String>, sqlx::Error> {
    use sqlx::ValueRef;
    let raw = row.try_get_raw(i)?;
    if raw.is_null() {
        return Ok(None);
    }
    let bytes = raw.as_bytes().map_err(sqlx::Error::Decode)?;
    Ok(Some(exec::cell_text(bytes)))
}

/// Per-statement error detail. Postgres reports a 1-based **character** offset into the
/// statement; we keep it and also derive the 1-based line so the editor can point at it.
/// A cancellation aborts the whole run instead of becoming a statement error.
fn pg_stmt_err(e: sqlx::Error, stmt: &str) -> Result<QueryError, DriverError> {
    if is_cancel(&e) {
        return Err(DriverError::Cancelled);
    }
    let dbe = e.as_database_error();
    let message = dbe.map_or_else(|| e.to_string(), |d| d.message().to_string());
    let position = dbe
        .and_then(|d| d.try_downcast_ref::<PgDatabaseError>())
        .and_then(|p| match p.position() {
            Some(PgErrorPosition::Original(n)) => u32::try_from(n).ok(),
            _ => None,
        });
    // Offset → line: count the newlines in the first `position - 1` characters.
    let line = position.map(|p| {
        1 + stmt
            .chars()
            .take(p.saturating_sub(1) as usize)
            .filter(|c| *c == '\n')
            .count() as u32
    });
    Ok(QueryError { message, line, position })
}


/// Quote a SQL identifier safely (double-quote, escape embedded quotes).
fn quote_ident(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

/// Placeholder factory for [`build_where_clause`] / [`build_insert_sql`]: `$n::<udt>`.
/// Postgres will not coerce a text bind, so every value carries its column's own type —
/// without this a filter on a bigint column raises "operator does not exist: bigint = text"
/// and "+ Row" into any non-text column fails the same way. A column the map doesn't know
/// (`""`, which the builder passes for the LIKE/ILIKE comparisons that are textual by
/// construction) falls back to `text`.
fn pg_placeholder(udts: &HashMap<String, String>) -> impl Fn(usize, &str) -> String + '_ {
    move |i, col| {
        format!("${i}::{}", quote_ident(udts.get(col).map_or("text", String::as_str)))
    }
}

/// Left side of a LIKE/ILIKE comparison. Postgres has no `bigint LIKE text` operator at
/// all, so the column is compared on its text rendering.
fn pg_text_expr(col: &str) -> String {
    format!("{}::text", quote_ident(col))
}

/// The last page column of a PK-less table: each row's `ctid`, the keyset cursor there.
pub const CTID_COL: &str = "__tiq_ctid";

/// What every page of a table needs from the catalog, cached per table (see
/// [`super::MetaCache`]).
struct PgMeta {
    udts: Vec<(String, String)>,
    pk: Vec<String>,
    /// `ctid` identifies a row of this relation: a plain table or matview with no
    /// inheritance children (a parent's scan spans relations whose ctids collide), on
    /// Postgres 14+ — before it there is no TID Range Scan, so a ctid seek scans the table.
    ctid_ok: bool,
}

pub struct PgDriver {
    pool: Pool<Postgres>,
    /// Where `cancel` runs: one connection, opened on first use. On `pool` a cancel would
    /// wait behind the very pages it is meant to stop.
    cancel_pool: Pool<Postgres>,
    meta: super::MetaCache<std::sync::Arc<PgMeta>>,
    /// [`super::WINDOW_TIMEOUT_MS`]; only tests shorten it.
    window_timeout_ms: u64,
    /// The probe's `SELECT version()` answered.
    detect_ok: bool,
    /// The profile id the version text names (`profiles::detect`), if any.
    detected: Option<String>,
    /// `ConnConfig.profile`, as saved.
    saved: Option<String>,
    /// What a `BEGIN` on the probe connection said: `Some(false)` only if the server refused it.
    tx_probe: Option<bool>,
    /// A degraded estimate has been logged (see [`super::degrade`]).
    degrade_logged: std::sync::atomic::AtomicBool,
    /// A pooled connection rejected `SET standard_conforming_strings = on`, or did not report
    /// it on afterwards (compat sessions only): a backslash may be an escape here, so import
    /// is refused.
    scs_rejected: std::sync::Arc<std::sync::atomic::AtomicBool>,
    /// A compat server refused a pinned page's BEGIN or its `set_config` (RisingWave, QuestDB,
    /// Materialize; see `begin_pinned`): pages and counts run unpinned from then on, bounded on
    /// the client instead.
    pin_unsupported: std::sync::atomic::AtomicBool,
    /// A compat session's BEGIN reported its transaction once (see `begin_pinned`).
    begin_checked: std::sync::atomic::AtomicBool,
}

/// The session GUCs every pooled connection pins (see `connect_as`).
const SESSION_SETS: &str = "SET TimeZone = 'UTC'; SET DateStyle = 'ISO, MDY'; \
                            SET extra_float_digits = 3; \
                            SET standard_conforming_strings = on;";

/// The one of [`SESSION_SETS`] the import path's literals depend on.
const SCS: &str = "standard_conforming_strings";

/// [`SESSION_SETS`] one statement at a time, as a compat session sends them.
fn session_sets() -> impl Iterator<Item = &'static str> {
    SESSION_SETS.split(';').map(str::trim).filter(|s| !s.is_empty())
}

/// The bound on a count the grid asks for on its own (`count_rows` without `force_exact`).
const COUNT_TIMEOUT_MS: u64 = 2000;

/// The server lacks a function, type or syntax the base engine has: undefined function
/// (42883), feature not supported (0A000), syntax (42601), datatype mismatch (42804), and
/// QuestDB, which answers every error with 00000. Only these let a compat catalog read fall
/// back; anything else (a missing table, a denied privilege, a retry, an outage) is an error.
fn unsupported(e: &dyn sqlx::error::DatabaseError) -> bool {
    matches!(e.code().as_deref(), Some("42883" | "0A000" | "42601" | "42804" | "00000"))
}

/// A compat server's own refusal of a pinned page's BEGIN or `set_config`, which unpins the
/// session: `BeginFailed`, or a server error outside the transient classes (connection 08,
/// transaction rollback 40, resources 53, operator intervention 57, system 58, internal XX).
fn refusal(e: &sqlx::Error) -> bool {
    match e {
        sqlx::Error::BeginFailed => true,
        sqlx::Error::Database(d) => !d.code().is_some_and(|c| ["08", "40", "53", "57", "58", "XX"].iter().any(|k| c.starts_with(k))),
        _ => false,
    }
}

/// Wait until `token` is cancelled (polled: nothing on the server can be told to stop).
async fn cancelled(token: &CancelToken) {
    while !token.is_cancelled() {
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }
}

/// A failed cancellable page: 57014 is a cancel when the token says so or the server says
/// "due to user request" (someone else's `pg_cancel_backend`), and otherwise the statement
/// timeout.
fn window_err(e: sqlx::Error, token: &CancelToken, timeout_ms: u64) -> DriverError {
    if !is_cancel(&e) {
        db(e)
    } else if token.is_cancelled()
        || e.as_database_error().is_some_and(|d| d.message().contains("user request"))
    {
        DriverError::Cancelled
    } else {
        DriverError::Db(format!("query timed out after {timeout_ms} ms"))
    }
}

impl PgDriver {
    pub async fn connect(url: &str) -> DResult<Self> {
        Self::connect_as(url, None).await
    }

    /// [`PgDriver::connect`] for a saved connection: `saved_profile` is its
    /// `ConnConfig.profile`.
    pub async fn connect_as(url: &str, saved_profile: Option<&str>) -> DResult<Self> {
        // Validate with a single direct connection FIRST so the real Postgres
        // error (connection refused / auth failed / database does not exist)
        // surfaces immediately. `PgPoolOptions::connect` would instead retry in
        // the pool until `acquire_timeout` (default 30s) and return the opaque
        // "pool timed out while waiting for an open connection", hiding the cause.
        let (version, tx_probe) = {
            use sqlx::Connection;
            let deadline = tokio::time::Instant::now() + super::CONNECT_TIMEOUT;
            let mut probe = tokio::time::timeout_at(deadline, sqlx::postgres::PgConnection::connect(url))
                .await
                .map_err(|_| {
                    DriverError::Db(format!("timed out connecting to {}", super::url_host_port(url)))
                })?
                .map_err(|e| DriverError::Db(e.to_string()))?;
            // The version text names the product, inside the same bound. Simple protocol: a
            // wire-compatible server need not support prepared statements.
            let row = tokio::time::timeout_at(deadline, probe.fetch_one(sqlx::raw_sql("SELECT version()"))).await;
            // A product without transactions may still accept the connection: ask it, inside
            // the same bound, on the connection about to be closed. Skipped when the version
            // query left the connection in an unknown state.
            let tx_probe = if matches!(row, Ok(Ok(_))) {
                let begin = tokio::time::timeout_at(deadline, probe.execute(sqlx::raw_sql("BEGIN"))).await;
                let verdict = super::tx_probe_verdict(begin);
                if verdict == Some(true) {
                    let _ = tokio::time::timeout_at(deadline, probe.execute(sqlx::raw_sql("ROLLBACK"))).await;
                }
                verdict
            } else {
                None
            };
            let _ = probe.close().await;
            (row.ok().and_then(Result::ok).and_then(|r| pg_cell(&r, 0).ok().flatten()), tx_probe)
        };
        let detect_ok = version.is_some();
        if !detect_ok {
            crate::applog::log(
                "warn",
                &format!(
                    "the version query failed or timed out on {}: product not detected, \
                     the session is treated as compatible",
                    super::url_host_port(url)
                ),
            );
        }
        let detected = version.and_then(|v| crate::profiles::detect("postgres", &v)).map(str::to_string);
        let saved = saved_profile.map(str::to_string);
        if let (Some(s), Some(d)) = (saved.as_deref().filter(|s| crate::profiles::lookup(s).is_some()), &detected) {
            if s != d {
                crate::applog::log("warn", &format!("saved profile {s}, but the server reports {d}"));
            }
        }
        let compat = super::compat_session(detect_ok, saved.as_deref(), detected.as_deref());
        // Pin the session GUCs that affect `col::text` rendering on EVERY pooled
        // connection. The display query and the optimistic-concurrency edit
        // (`col::text IS NOT DISTINCT FROM $n::text`) must agree byte-for-byte, but
        // they may run on different connections in the pool. Without this, a role-
        // or pooler-set TimeZone / DateStyle / extra_float_digits could make a
        // timestamptz/float render differently between the two queries, so a
        // correct edit would silently match 0 rows. UTC + ISO + max float digits
        // make the text form deterministic and stable across the pool.
        // `standard_conforming_strings` is pinned for a different reason: it makes a
        // backslash an ordinary character in a literal, which is what the import path's
        // `sql_literal` assumes when it escapes only the quote.
        // A compat session sends them one at a time and keeps going past the ones the
        // server rejects: a product without `DateStyle` still connects. A session that does
        // not then report `standard_conforming_strings` on is remembered, and import is
        // refused on it.
        let scs_rejected = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let rejected = scs_rejected.clone();
        let pool = PgPoolOptions::new()
            .max_connections(4)
            .acquire_timeout(std::time::Duration::from_secs(10))
            .after_connect(move |conn, _meta| {
                let rejected = rejected.clone();
                Box::pin(async move {
                    if !compat {
                        return conn.execute(SESSION_SETS).await.map(|_| ());
                    }
                    for set in session_sets() {
                        match conn.execute(set).await {
                            Ok(_) => {}
                            Err(sqlx::Error::Database(e)) => {
                                crate::applog::log("warn", &format!("{set} rejected: {}", e.message()));
                                if set.contains(SCS) {
                                    rejected.store(true, std::sync::atomic::Ordering::Relaxed);
                                }
                            }
                            Err(e) => return Err(e),
                        }
                    }
                    // Accepted is not applied: a server can take the SET and ignore it.
                    // Import stays off unless the session itself says the setting is on.
                    let on = match conn.fetch_optional(sqlx::raw_sql("SHOW standard_conforming_strings")).await {
                        Ok(row) => row.and_then(|r| pg_cell(&r, 0).ok().flatten()).is_some_and(|v| v == "on"),
                        Err(sqlx::Error::Database(_)) => false,
                        Err(e) => return Err(e),
                    };
                    if !on {
                        rejected.store(true, std::sync::atomic::Ordering::Relaxed);
                    }
                    Ok(())
                })
            })
            .connect(url)
            .await
            .map_err(|e| DriverError::Db(e.to_string()))?;
        let cancel_pool = PgPoolOptions::new()
            .max_connections(1)
            .acquire_timeout(std::time::Duration::from_secs(10))
            .connect_lazy_with((*pool.connect_options()).clone());
        Ok(Self {
            pool,
            cancel_pool,
            meta: Default::default(),
            window_timeout_ms: super::WINDOW_TIMEOUT_MS,
            detect_ok,
            detected,
            saved,
            tx_probe,
            degrade_logged: Default::default(),
            scs_rejected,
            pin_unsupported: Default::default(),
            begin_checked: Default::default(),
        })
    }

    /// See [`super::compat_session`].
    fn compat(&self) -> bool {
        super::compat_session(self.detect_ok, self.saved.as_deref(), self.detected.as_deref())
    }

    /// Shorten the page timeouts, so a test can reach them quickly.
    #[doc(hidden)]
    pub fn with_window_timeout_ms(mut self, ms: u64) -> Self {
        self.window_timeout_ms = ms;
        self
    }

    /// Set up a page's transaction in ONE round trip and return the PID: the
    /// session is named after the token (`application_name`, which `cancel` matches — the
    /// page SQL itself stays the same text for every token, so it is prepared once per
    /// connection), a timeout bounds the statement, and `tid_scan` turns seq scans off (see
    /// `window`). `set_config(…, true)` is `SET LOCAL`: it needs the caller's transaction and
    /// reverts when it ends. Returns the PID; the caller records it (see `begin_pinned`).
    async fn pin(
        conn: &mut sqlx::PgConnection,
        token: Option<&CancelToken>,
        timeout_ms: Option<u64>,
        tid_scan: bool,
    ) -> Result<i64, sqlx::Error> {
        // `::int8`: CockroachDB's pg_backend_pid() is an INT8, which does not decode as i32.
        let pid: i64 = sqlx::query_scalar(
            "SELECT pg_backend_pid()::int8 FROM \
             set_config('application_name', COALESCE($1, current_setting('application_name')), true) a, \
             set_config('statement_timeout', COALESCE($2, current_setting('statement_timeout')), true) t, \
             set_config('enable_seqscan', \
                        CASE WHEN $3 THEN 'off' ELSE current_setting('enable_seqscan') END, true) s",
        )
        .bind(token.map(CancelToken::label))
        .bind(timeout_ms.map(|ms| ms.to_string()))
        .bind(tid_scan)
        .fetch_one(&mut *conn)
        .await?;
        Ok(pid)
    }

    /// [`Self::pin`] in a new transaction, or `None` on a compat product without `set_config`:
    /// the caller then runs unpinned, so the Stop button cannot reach the server and only a
    /// client-side bound ends the statement.
    // ponytail: unpinned pages are not cancelled server-side (a timed-out one closes its
    // connection instead), and any server error from `pin` unpins a compat session, not only
    // a missing `set_config`; a product-specific cancel and a SQLSTATE match if either matters.
    async fn begin_pinned(
        &self,
        token: Option<&CancelToken>,
        timeout_ms: Option<u64>,
        tid_scan: bool,
    ) -> DResult<Option<sqlx::Transaction<'static, sqlx::Postgres>>> {
        use std::sync::atomic::Ordering::Relaxed;
        if token.is_some_and(CancelToken::is_cancelled) {
            return Err(DriverError::Cancelled);
        }
        if self.pin_unsupported.load(Relaxed) {
            return Ok(None);
        }
        // Only the server's own refusal unpins the session: RisingWave answers BEGIN without the
        // in-transaction status sqlx checks for (`BeginFailed`), QuestDB and Materialize have no
        // `set_config` (a database error). A dropped link or a pool timeout is just an error.
        // The BEGIN is first tried once on a held connection: after `BeginFailed` the server may
        // still be in a transaction sqlx never counted, so that connection is closed, not pooled.
        if self.compat() && !self.begin_checked.load(Relaxed) {
            let mut conn = self.pool.acquire().await.map_err(db)?;
            let r = sqlx::Connection::begin(&mut *conn).await.map(drop);
            match r {
                Ok(()) => self.begin_checked.store(true, Relaxed),
                Err(e) if refusal(&e) => {
                    conn.close_on_drop();
                    return Ok(self.unpin(&e));
                }
                Err(e) => {
                    conn.close_on_drop();
                    return Err(db(e));
                }
            }
        }
        let mut tx = match self.pool.begin().await {
            Ok(tx) => tx,
            Err(e) if self.compat() && refusal(&e) => return Ok(self.unpin(&e)),
            Err(e) => return Err(db(e)),
        };
        match Self::pin(&mut tx, token, timeout_ms, tid_scan).await {
            Ok(pid) => {
                // Recorded, then the flag checked (the `CancelToken` protocol).
                if let Some(token) = token {
                    token.set_backend_id(pid);
                    if token.is_cancelled() {
                        return Err(DriverError::Cancelled);
                    }
                }
                Ok(Some(tx))
            }
            Err(e) if self.compat() && refusal(&e) => Ok(self.unpin(&e)),
            Err(e) => Err(db(e)),
        }
    }

    /// A count under the client-side bound alone, on one connection that is closed if the bound
    /// is reached (the server may still be counting). `Err(None)` is the bound.
    async fn bounded_count(
        &self,
        qy: sqlx::query::QueryScalar<'_, Postgres, i64, sqlx::postgres::PgArguments>,
    ) -> DResult<Result<i64, Option<sqlx::Error>>> {
        let mut conn = self.pool.acquire().await.map_err(db)?;
        let bound = std::time::Duration::from_millis(COUNT_TIMEOUT_MS);
        Ok(match tokio::time::timeout(bound, qy.fetch_one(&mut *conn)).await {
            Ok(r) => r.map_err(Some),
            Err(_) => {
                conn.close_on_drop();
                Err(None)
            }
        })
    }

    /// Unpin the rest of this session (see `begin_pinned`); always `None`.
    fn unpin<T>(&self, why: &sqlx::Error) -> Option<T> {
        crate::applog::log("warn", &format!("pages run unpinned on this session: {why}"));
        self.pin_unsupported.store(true, std::sync::atomic::Ordering::Relaxed);
        None
    }

    /// [`PgMeta`] for one relation, from the cache after the first page. A missing
    /// relation is an error and is not cached, so creating it later just works.
    async fn browse_meta(&self, schema: &str, table: &str) -> DResult<std::sync::Arc<PgMeta>> {
        if let Some(m) = self.meta.get(schema, table) {
            return Ok(m);
        }
        let udts = self.column_udts(schema, table).await?;
        if udts.is_empty() {
            return Err(DriverError::Db(format!("no such table {schema}.{table}")));
        }
        let pk = self.primary_key(schema, table).await?;
        // A compat session never pages by ctid: the column may not exist there, or not
        // mean a heap position.
        let ctid_ok: bool = !self.compat()
            && sqlx::query_scalar(
                "SELECT c.relkind IN ('r', 'm') AND NOT c.relhassubclass \
                   AND current_setting('server_version_num')::int >= 140000 FROM pg_class c \
                 JOIN pg_namespace n ON n.oid = c.relnamespace \
                 WHERE n.nspname = $1 AND c.relname = $2",
            )
            .bind(schema)
            .bind(table)
            .fetch_one(&self.pool)
            .await
            .map_err(db)?;
        let m = std::sync::Arc::new(PgMeta { udts, pk, ctid_ok });
        self.meta.put(schema, table, m.clone());
        Ok(m)
    }

    /// One page of a table; see [`SqlDriver::open_window_cancellable`] for `token`. A page
    /// that failed on a stale cached column list (see `window_once`) is retried once.
    #[allow(clippy::too_many_arguments)]
    async fn window(
        &self,
        schema: &str,
        table: &str,
        offset: usize,
        len: usize,
        filters: &[ColumnFilter],
        order: &[SortKey],
        after: Option<&[Option<String>]>,
        token: Option<&CancelToken>,
    ) -> DResult<RecordBatch> {
        let cached = self.meta.get(schema, table).is_some();
        let res = self.window_once(schema, table, offset, len, filters, order, after, token).await;
        if res.is_err() && cached && self.meta.get(schema, table).is_none() {
            return self.window_once(schema, table, offset, len, filters, order, after, token).await;
        }
        res
    }

    #[allow(clippy::too_many_arguments)]
    async fn window_once(
        &self,
        schema: &str,
        table: &str,
        offset: usize,
        len: usize,
        filters: &[ColumnFilter],
        order: &[SortKey],
        after: Option<&[Option<String>]>,
        token: Option<&CancelToken>,
    ) -> DResult<RecordBatch> {
        let meta = self.browse_meta(schema, table).await?;
        let mut cols: Vec<String> = meta.udts.iter().map(|(c, _)| c.clone()).collect();
        let udts: HashMap<String, String> = meta.udts.iter().cloned().collect();
        let pk = &meta.pk;
        let order_sql = build_order_by(order, pk, &cols, &quote_ident)?;

        // Display-first browse: cast every column to text (lossless string view,
        // consistent with the decimal-as-text rule). Identifiers are quoted.
        let select_list = cols
            .iter()
            .map(|c| format!("{0}::text AS {0}", quote_ident(c)))
            .collect::<Vec<_>>()
            .join(", ");
        // Filter binds come first ($1..), then the keyset's, then the offset/limit.
        let (mut where_sql, mut binds) = build_where_clause(
            filters,
            &cols,
            &quote_ident,
            &pg_placeholder(&udts),
            &pg_text_expr,
            1,
        );
        // No PK, sort or filter: key on `ctid`. There is deliberately no ORDER BY ctid —
        // Postgres can't produce that order from an index, so it would sort the whole
        // table per page. `ctid > $n` runs as a TID Range Scan, which walks the heap in
        // ctid order from the cursor on; an unordered first page is the same heap order.
        let by_ctid = meta.ctid_ok && pk.is_empty() && order.is_empty() && filters.is_empty();
        let seek = match after {
            Some([Some(tid)]) if by_ctid => {
                Some((format!("_t.ctid > ${}::tid", binds.len() + 1), vec![Some(tid.clone())]))
            }
            Some(a) => build_keyset(order, pk, a, &quote_ident, &pg_placeholder(&udts), binds.len() + 1, false),
            None => None,
        };
        let mut offset = offset;
        if let Some((k, kb)) = seek {
            where_sql = if where_sql.is_empty() { k } else { format!("{where_sql} AND {k}") };
            binds.extend(kb);
            offset = 0;
        } else if by_ctid {
            // Without it the first (or an OFFSET) page is a plain Seq Scan, which on a table
            // past shared_buffers/4 is a synchronized one: it starts wherever another scan
            // of the table is, and the next page's `ctid >` then skips the blocks before.
            // Its selectivity is ~1, so the planner still prefers that Seq Scan: every ctid
            // page runs with `enable_seqscan = off` (see `pin`).
            where_sql = "_t.ctid >= '(0,0)'::tid".into();
        }
        let (inner, select_list) = if by_ctid {
            cols.push(CTID_COL.into());
            let c = quote_ident(CTID_COL);
            (format!("_t.*, _t.ctid AS {c}"), format!("{select_list}, {c}::text AS {c}"))
        } else {
            ("*".to_string(), select_list)
        };
        // RisingWave takes no placeholder in OFFSET/LIMIT, so its page inlines the two integers;
        // QuestDB has no OFFSET at all, and its `LIMIT lo, hi` takes row bounds.
        let product = self.product();
        let inline = matches!(product.as_deref(), Some("questdb" | "risingwave"));
        let paging = if product.as_deref() == Some("questdb") {
            format!("LIMIT {offset}, {}", offset.saturating_add(len))
        } else if inline {
            format!("OFFSET {offset} LIMIT {len}")
        } else {
            format!("OFFSET ${} LIMIT ${}", binds.len() + 1, binds.len() + 2)
        };
        // Order (and filter) on the REAL columns inside the subquery, THEN cast to text —
        // ordering by the text cast would sort numbers lexicographically.
        let q = format!(
            "SELECT {select_list} FROM \
             (SELECT {inner} FROM {}.{} AS _t{}{order_sql} {paging}) AS _w",
            quote_ident(schema),
            quote_ident(table),
            if where_sql.is_empty() { String::new() } else { format!(" WHERE {where_sql}") },
        );
        // An inlined page is new text at every offset: not worth a slot in the statement cache.
        let mut qy = sqlx::query(&q).persistent(!inline);
        for b in &binds {
            qy = qy.bind(b.clone());
        }
        if !inline {
            qy = qy.bind(offset as i64).bind(len as i64);
        }
        let ms = self.window_timeout_ms * if filters.is_empty() { 2 } else { 1 };
        // Pinned, so `cancel` can target the PID, and bounded — both SET LOCAL, so in a
        // transaction. Dropping it (rather than awaiting `rollback`) queues the ROLLBACK,
        // which the pool flushes as the connection comes back: the page's answer does
        // not wait a round trip for it, and nobody gets the connection before it lands.
        let mut tx = if token.is_none() && !by_ctid {
            None
        } else {
            self.begin_pinned(token, token.map(|_| ms), by_ctid).await?
        };
        let res = match (tx.as_mut(), token) {
            (Some(tx), Some(t)) => super::recheck_cancel(self, t, qy.fetch_all(&mut **tx)).await,
            (Some(tx), None) => qy.fetch_all(&mut **tx).await,
            (None, Some(_)) => {
                // Bounded here, and a page that runs past it closes its connection rather than
                // hold it until the server finishes.
                // Stop (or a newer page) drops it the same way.
                let mut conn = self.pool.acquire().await.map_err(db)?;
                let t = token.expect("this arm has a token");
                let bound = std::time::Duration::from_millis(ms);
                let done = tokio::select! {
                    r = tokio::time::timeout(bound, qy.fetch_all(&mut *conn)) => r.ok(),
                    () = cancelled(t) => None,
                };
                match done {
                    Some(r) => r,
                    None => {
                        conn.close_on_drop();
                        return Err(if t.is_cancelled() {
                            DriverError::Cancelled
                        } else {
                            DriverError::Db(format!("query timed out after {ms} ms"))
                        });
                    }
                }
            }
            (None, None) => qy.fetch_all(&self.pool).await,
        };
        let rows = res.map_err(|e| {
            // A column or the table itself is gone (42703 / 42P01): the cached list is stale.
            if matches!(e.as_database_error().and_then(|d| d.code()).as_deref(), Some("42703" | "42P01")) {
                self.meta.forget(schema, table);
            }
            match token {
                Some(t) => window_err(e, t, ms),
                None => db(e),
            }
        })?;

        text_rows_to_batch(&cols, &rows)
    }

    /// Ordered `(column, udt_name)` for one relation — the single catalog lookup that gives
    /// both the browse column list and the cast target for every typed bind. Read from
    /// `pg_attribute` rather than `information_schema.columns`, which hides materialized
    /// views (the browser lists them, so the grid has to be able to open them).
    /// Empty ⇒ no such relation.
    async fn column_udts(&self, schema: &str, table: &str) -> DResult<Vec<(String, String)>> {
        let rows = sqlx::query(
            "SELECT a.attname AS column_name, t.typname AS udt_name \
             FROM pg_class c \
             JOIN pg_namespace n ON n.oid = c.relnamespace \
             JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped \
             JOIN pg_type t ON t.oid = a.atttypid \
             WHERE n.nspname = $1 AND c.relname = $2 \
             ORDER BY a.attnum",
        )
        .bind(schema)
        .bind(table)
        .fetch_all(&self.pool)
        .await
        .map_err(db)?;
        rows.iter()
            .map(|r| Ok((r.try_get("column_name").map_err(db)?, r.try_get("udt_name").map_err(db)?)))
            .collect()
    }
}

struct PgTabSession {
    opts: sqlx::postgres::PgConnectOptions,
    cancel_pool: Pool<Postgres>,
    compat: bool,
    product: Option<String>,
    conn: tokio::sync::Mutex<Option<sqlx::PgConnection>>,
    in_tx: std::sync::atomic::AtomicBool,
}

impl PgTabSession {
    async fn open_conn(&self) -> DResult<sqlx::PgConnection> {
        let mut conn = sqlx::ConnectOptions::connect(&self.opts).await.map_err(db)?;
        if !self.compat {
            conn.execute(SESSION_SETS).await.map_err(db)?;
        } else {
            for set in session_sets() {
                let _ = conn.execute(set).await;
            }
        }
        Ok(conn)
    }
}

#[async_trait]
impl TabSession for PgTabSession {
    async fn run_statements(
        &self,
        stmts: &[String],
        cap: usize,
        token: &CancelToken,
    ) -> DResult<Vec<StmtOutput>> {
        let mut guard = self.conn.lock().await;
        if guard.is_none() {
            *guard = Some(self.open_conn().await?);
        }
        let conn = guard.as_mut().expect("opened above");
        match sqlx::query_scalar::<_, i64>("SELECT pg_backend_pid()::int8").fetch_one(&mut *conn).await {
            Ok(pid) => token.set_backend_id(pid),
            Err(sqlx::Error::Database(_)) if self.product.as_deref() == Some("questdb") => {}
            Err(e) => {
                *guard = None;
                self.in_tx.store(false, std::sync::atomic::Ordering::Relaxed);
                return Err(db(e));
            }
        }
        if token.is_cancelled() {
            return Err(DriverError::Cancelled);
        }
        match exec::run_sqlx_persistent::<Postgres, _, _, _>(
            conn,
            stmts,
            cap,
            pg_cell,
            PgQueryResult::rows_affected,
            pg_stmt_err,
        )
        .await
        {
            Ok((outs, _)) => {
                let prev = self.in_tx.load(std::sync::atomic::Ordering::Relaxed);
                self.in_tx.store(exec::next_tx_state(prev, stmts, &outs), std::sync::atomic::Ordering::Relaxed);
                Ok(outs)
            }
            Err(e) => {
                if matches!(e, DriverError::Db(_)) {
                    *guard = None;
                    self.in_tx.store(false, std::sync::atomic::Ordering::Relaxed);
                }
                Err(e)
            }
        }
    }

    fn in_transaction(&self) -> bool {
        self.in_tx.load(std::sync::atomic::Ordering::Relaxed)
    }

    async fn cancel(&self, token: &CancelToken) -> DResult<()> {
        let Some(pid) = token.backend_id() else {
            return Ok(());
        };
        sqlx::query("SELECT pg_cancel_backend($1)")
            .bind(pid as i32)
            .execute(&self.cancel_pool)
            .await
            .map_err(db)?;
        Ok(())
    }

    async fn close(&self) {
        let maybe_conn = self.conn.lock().await.take();
        if let Some(mut conn) = maybe_conn {
            if self.in_tx.swap(false, std::sync::atomic::Ordering::Relaxed) {
                let _ = conn.execute("ROLLBACK").await;
            }
            let _ = sqlx::Connection::close(conn).await;
        }
    }
}

#[async_trait]
impl SqlDriver for PgDriver {
    async fn open_tab_session(&self) -> DResult<Arc<dyn TabSession>> {
        let session = PgTabSession {
            opts: (*self.pool.connect_options()).clone(),
            cancel_pool: self.cancel_pool.clone(),
            compat: self.compat(),
            product: self.product(),
            conn: tokio::sync::Mutex::new(None),
            in_tx: std::sync::atomic::AtomicBool::new(false),
        };
        let conn = session.open_conn().await?;
        *session.conn.lock().await = Some(conn);
        Ok(Arc::new(session))
    }
    fn product(&self) -> Option<String> {
        crate::profiles::session_profile("postgres", self.saved.as_deref(), self.detected.as_deref())
    }
    fn detected_product(&self) -> Option<String> {
        self.detected.clone()
    }
    fn caps(&self) -> crate::profiles::Caps {
        crate::profiles::caps_with_probe(self.saved.as_deref(), self.detected.as_deref(), self.tx_probe)
    }
    fn agent_access(&self) -> Result<(), String> {
        crate::profiles::agent_block("postgres", self.saved.as_deref(), self.detected.as_deref(), self.detect_ok)
            .map_or(Ok(()), Err)
    }
    fn literals_safe(&self) -> bool {
        !self.scs_rejected.load(std::sync::atomic::Ordering::Relaxed)
    }

    async fn run_statements(
        &self,
        stmts: &[String],
        cap: usize,
        token: &CancelToken,
    ) -> DResult<Vec<StmtOutput>> {
        // Pin one pooled connection for the whole script so we can target it by backend PID,
        // and so BEGIN/…/COMMIT actually land on the same session.
        let mut conn = self.pool.acquire().await.map_err(db)?;
        // `::int8`: see `pin`.
        match sqlx::query_scalar::<_, i64>("SELECT pg_backend_pid()::int8").fetch_one(&mut *conn).await {
            Ok(pid) => token.set_backend_id(pid),
            // QuestDB has no backend PID: the script runs, and Stop cannot reach it.
            Err(sqlx::Error::Database(_)) if self.product().as_deref() == Some("questdb") => {}
            Err(e) => return Err(db(e)),
        }
        // Recorded, then the flag checked (the `CancelToken` protocol): a caller that gave up
        // while this waited for a pooled connection has said it was cancelled — never run it.
        if token.is_cancelled() {
            return Err(DriverError::Cancelled);
        }

        let res = exec::run_sqlx::<Postgres, _, _, _>(
            &mut conn,
            stmts,
            cap,
            pg_cell,
            PgQueryResult::rows_affected,
            pg_stmt_err,
        )
        .await;
        match res {
            // A dirty connection (an error, or BEGIN/SET left behind) must not go back to the
            // pool: closing it makes the server roll back and drop the session state.
            Ok((outs, reset)) => {
                if reset {
                    conn.close_on_drop();
                }
                Ok(outs)
            }
            Err(e) => {
                conn.close_on_drop();
                Err(e)
            }
        }
    }

    /// One catalog pass over `pg_namespace ⋈ pg_class ⋈ pg_attribute`. `information_schema`
    /// (what this replaces) hid materialized views and empty schemas, lost every type
    /// detail (`character varying` with no length, `ARRAY`, `USER-DEFINED`) and needed an
    /// O(n²) scan to attach each column to its table.
    async fn introspect(&self) -> DResult<SchemaModel> {
        let sql = |pk_sel: &str, ty: &str, join: &str| {
            format!(
                "SELECT n.nspname AS schema_name, \
                        c.relname AS object_name, \
                        c.relkind::text AS relkind, \
                        a.attname AS column_name, \
                        {ty} AS data_type, \
                        a.attnotnull AS notnull, \
                        {pk_sel} AS is_pk \
                 FROM pg_namespace n \
                 LEFT JOIN pg_class c \
                   ON c.relnamespace = n.oid AND c.relkind IN ('r', 'p', 'v', 'm', 'f') \
                 LEFT JOIN pg_attribute a \
                   ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped \
                 {join} \
                 WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') \
                   AND n.nspname NOT LIKE 'pg\\_toast%' \
                 ORDER BY n.nspname, c.relname, a.attnum"
            )
        };
        let full = sql(
            "COALESCE(i.indisprimary, false)",
            "format_type(a.atttypid, a.atttypmod)",
            "LEFT JOIN pg_index i ON i.indrelid = c.oid AND i.indisprimary AND a.attnum = ANY(i.indkey)",
        );
        let rows = match sqlx::query(&full).fetch_all(&self.pool).await {
            // QuestDB has no `= ANY(int2vector)` and its `format_type` answers NULL: a compat
            // product without them browses with no primary keys rather than not at all.
            Err(sqlx::Error::Database(e)) if self.compat() => {
                crate::applog::log("warn", &format!("catalog read without primary keys: {e}"));
                let plain = sql(
                    "false",
                    "COALESCE(format_type(a.atttypid, a.atttypmod), t.typname, 'unknown')",
                    "LEFT JOIN pg_type t ON t.oid = a.atttypid",
                );
                sqlx::query(&plain).fetch_all(&self.pool).await.map_err(db)?
            }
            r => r.map_err(db)?,
        };

        // The rows arrive grouped by the ORDER BY; the two maps index into the vectors so
        // attaching a column is O(1) instead of a linear scan of the schema's objects.
        let mut schemas: Vec<SchemaInfo> = Vec::new();
        let mut schema_ix: HashMap<String, usize> = HashMap::new();
        let mut object_ix: HashMap<(String, String), usize> = HashMap::new();
        for r in &rows {
            let schema: String = r.try_get("schema_name").map_err(db)?;
            let si = *schema_ix.entry(schema.clone()).or_insert_with(|| {
                // An empty non-system schema still gets a node (LEFT JOIN ⇒ all columns NULL).
                schemas.push(SchemaInfo { name: schema.clone(), objects: Vec::new() });
                schemas.len() - 1
            });
            let Some(object): Option<String> = r.try_get("object_name").map_err(db)? else {
                continue;
            };
            let oi = match object_ix.get(&(schema.clone(), object.clone())) {
                Some(i) => *i,
                None => {
                    // Materialized views ('m') browse exactly like views.
                    let kind = match r.try_get::<String, _>("relkind").map_err(db)?.as_str() {
                        "v" | "m" => ObjectKind::View,
                        _ => ObjectKind::Table,
                    };
                    schemas[si].objects.push(ObjectInfo {
                        name: object.clone(),
                        kind,
                        columns: Vec::new(),
                    });
                    let i = schemas[si].objects.len() - 1;
                    object_ix.insert((schema.clone(), object.clone()), i);
                    i
                }
            };
            // A relation with no columns (a 0-column table) yields one all-NULL column row.
            let Some(column): Option<String> = r.try_get("column_name").map_err(db)? else {
                continue;
            };
            schemas[si].objects[oi].columns.push(ColumnInfo {
                name: column,
                data_type: r.try_get("data_type").map_err(db)?,
                nullable: !r.try_get::<bool, _>("notnull").map_err(db)?,
                pk: r.try_get("is_pk").map_err(db)?,
            });
        }
        Ok(SchemaModel { schemas })
    }

    /// Exact `COUNT(*)` under a 2s server-side timeout, falling back to the planner's
    /// estimate. The `reltuples` shortcut this replaces reported **0** for a table that
    /// had never been ANALYZEd and for every view (both carry `reltuples = -1`), so the
    /// grid then fetched nothing — so the shortcut is now taken only past
    /// [`EXACT_COUNT_MAX`], where a count could never finish in time anyway.
    async fn count_rows(
        &self,
        schema: &str,
        table: &str,
        filters: &[ColumnFilter],
        force_exact: Option<&CancelToken>,
    ) -> DResult<RowCount> {
        if force_exact.is_none() && filters.is_empty() {
            if let Some(n) = self.estimate_rows(schema, table).await? {
                if n > EXACT_COUNT_MAX {
                    return Ok(RowCount { count: Some(n), exact: false });
                }
            }
        }
        let meta = self.browse_meta(schema, table).await?;
        let udts: HashMap<String, String> = meta.udts.iter().cloned().collect();
        let cols: Vec<String> = meta.udts.iter().map(|(c, _)| c.clone()).collect();
        let (where_sql, binds) = build_where_clause(
            filters,
            &cols,
            &quote_ident,
            &pg_placeholder(&udts),
            &pg_text_expr,
            1,
        );
        let q = format!(
            "SELECT COUNT(*)::bigint FROM {}.{}{}",
            quote_ident(schema),
            quote_ident(table),
            if where_sql.is_empty() { String::new() } else { format!(" WHERE {where_sql}") },
        );
        let make = || {
            let mut qy = sqlx::query_scalar::<_, i64>(&q);
            for b in &binds {
                qy = qy.bind(b.clone());
            }
            qy
        };
        let qy = make();
        if let Some(token) = force_exact {
            // Unbounded, so pinned to one connection whose PID `cancel` can target — named
            // in a transaction, as a page is (see `pin`).
            let res = match self.begin_pinned(Some(token), None, false).await? {
                Some(mut tx) => super::recheck_cancel(self, token, qy.fetch_one(&mut *tx)).await,
                // Unpinned: Stop cannot reach the server, so it drops the count here and
                // closes the connection instead of handing it back mid-statement.
                None => {
                    let mut conn = self.pool.acquire().await.map_err(db)?;
                    let done = tokio::select! {
                        r = qy.fetch_one(&mut *conn) => Some(r),
                        () = cancelled(token) => None,
                    };
                    match done {
                        Some(r) => r,
                        None => {
                            conn.close_on_drop();
                            return Err(DriverError::Cancelled);
                        }
                    }
                }
            };
            return match res {
                Ok(n) => Ok(RowCount { count: Some(n), exact: true }),
                Err(e) if is_cancel(&e) => Err(DriverError::Cancelled),
                Err(e) => Err(db(e)),
            };
        }
        // SET LOCAL needs a transaction; it also reverts on its own when this one ends. Sent
        // with the BEGIN in one round trip; the ROLLBACK is queued on drop (see `window`).
        let begin = format!("BEGIN; SET LOCAL statement_timeout = {COUNT_TIMEOUT_MS}");
        let bound = std::time::Duration::from_millis(COUNT_TIMEOUT_MS);
        let res: Result<i64, Option<sqlx::Error>> = if !self.compat() {
            let mut tx = self.pool.begin_with(begin).await.map_err(db)?;
            qy.fetch_one(&mut *tx).await.map_err(Some)
        } else {
            // A compat session begins on a connection it holds, so one whose BEGIN or SET LOCAL
            // the server refused (an aborted or uncounted transaction) is closed, not pooled; a
            // product that refuses it (see `begin_pinned`) counts under a client-side bound of
            // the same length instead. The server's own bound is not trusted alone either.
            if self.pin_unsupported.load(std::sync::atomic::Ordering::Relaxed) {
                self.bounded_count(make()).await?
            } else {
                let mut conn = self.pool.acquire().await.map_err(db)?;
                let outcome = {
                    let begun = sqlx::Connection::begin_with(&mut *conn, begin).await;
                    match begun {
                        // The server's own bound fires first; this one only catches a server
                        // that ignored the SET LOCAL.
                        Ok(mut tx) => Ok(match tokio::time::timeout(bound + std::time::Duration::from_millis(1500), make().fetch_one(&mut *tx)).await {
                            Ok(r) => r.map_err(Some),
                            Err(_) => Err(None),
                        }),
                        Err(e) => Err(e),
                    }
                };
                match outcome {
                    Ok(res) => {
                        if matches!(res, Err(None)) {
                            conn.close_on_drop();
                        }
                        res
                    }
                    Err(e) if refusal(&e) => {
                        // Released before the fallback takes its own: never two at once.
                        conn.close_on_drop();
                        drop(conn);
                        self.unpin::<()>(&e);
                        self.bounded_count(make()).await?
                    }
                    Err(e) => {
                        conn.close_on_drop();
                        return Err(db(e));
                    }
                }
            }
        };
        // 57014 is the statement_timeout firing — this query carries no cancel token; `None` is
        // the client-side bound. The catalog estimate is the whole table's, so a filtered count
        // has none.
        match res {
            Ok(n) => Ok(RowCount { count: Some(n), exact: true }),
            Err(Some(e)) if !is_cancel(&e) => Err(db(e)),
            Err(_) => Ok(RowCount {
                count: if filters.is_empty() { self.estimate_rows(schema, table).await? } else { None },
                exact: false,
            }),
        }
    }

    /// Leaf `reltuples` summed down the `pg_inherits` tree (a partitioned parent has no
    /// storage of its own), scaled like the planner does by the leaf's growth since ANALYZE
    /// (current pages / `relpages`). A never-ANALYZEd leaf (`reltuples = -1`; before PG 14,
    /// `reltuples = 0` with `relpages = 0`) is estimated from its size: pages ×
    /// tuples-per-page, a tuple being its fixed-width columns (32 bytes per variable-width
    /// one) plus 28 bytes of header and line pointer. Views: `None` — and so is any error
    /// on a compat session ([`super::degrade`]).
    async fn estimate_rows(&self, schema: &str, table: &str) -> DResult<Option<i64>> {
        let sql = format!(
            "WITH RECURSIVE rel AS ( \
               SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace \
               WHERE n.nspname = $1 AND c.relname = $2 AND c.relkind IN ('r', 'p', 'm') \
               UNION ALL \
               SELECT i.inhrelid FROM pg_inherits i JOIN rel ON i.inhparent = rel.oid) \
             SELECT COALESCE(SUM({est}), 0)::bigint \
             FROM rel JOIN pg_class c ON c.oid = rel.oid \
             CROSS JOIN (SELECT current_setting('block_size')::float8 AS bs) s \
             WHERE c.relkind IN ('r', 'm') \
             HAVING EXISTS (SELECT 1 FROM rel)",
            est = PG_LEAF_ROW_ESTIMATE
        );
        let res = sqlx::query_scalar(&sql)
            .bind(schema)
            .bind(table)
            .fetch_optional(&self.pool)
            .await
            .map_err(db);
        super::degrade(self.compat(), &self.degrade_logged, res, schema, table)
    }

    /// Every base table (and materialized view) in `schema`, top-level meaning "not a child
    /// in `pg_inherits`" — a declarative partition or legacy-inheritance child is excluded
    /// and instead summed into its top ancestor. Rows: [`PG_LEAF_ROW_ESTIMATE`] per leaf,
    /// summed. Bytes: `pg_total_relation_size` (table + indexes + toast) per leaf, summed.
    /// Bounded by [`STATS_TIMEOUT_MS`]; on a timeout the error is returned as-is — except
    /// on a compat session, where any error here becomes no tables ([`super::degrade`]).
    async fn table_stats(&self, schema: &str) -> DResult<Vec<TableStat>> {
        let sql = format!(
            "WITH RECURSIVE tops AS ( \
               SELECT c.oid AS top, c.relname FROM pg_class c \
               JOIN pg_namespace n ON n.oid = c.relnamespace \
               WHERE n.nspname = $1 AND c.relkind IN ('r', 'p', 'm') \
                 AND NOT EXISTS (SELECT 1 FROM pg_inherits i WHERE i.inhrelid = c.oid)), \
             tree AS ( \
               SELECT top, top AS oid FROM tops \
               UNION ALL SELECT t.top, i.inhrelid FROM tree t JOIN pg_inherits i ON i.inhparent = t.oid) \
             SELECT tops.relname, \
                    COALESCE(SUM(CASE WHEN c.relkind IN ('r', 'm') THEN {est} END), 0)::float8, \
                    COALESCE(SUM(pg_total_relation_size(c.oid)), 0)::bigint \
             FROM tree JOIN tops USING (top) JOIN pg_class c ON c.oid = tree.oid \
             CROSS JOIN (SELECT current_setting('block_size')::float8 AS bs) s \
             GROUP BY tops.relname ORDER BY 3 DESC",
            est = PG_LEAF_ROW_ESTIMATE
        );
        let res = async {
            let mut tx = self
                .pool
                .begin_with(format!("BEGIN; SET LOCAL statement_timeout = {STATS_TIMEOUT_MS}"))
                .await
                .map_err(db)?;
            let rows: Vec<(String, f64, i64)> =
                sqlx::query_as(&sql).bind(schema).fetch_all(&mut *tx).await.map_err(db)?;
            Ok(rows
                .into_iter()
                .map(|(name, rows, bytes)| TableStat { name, rows: Some(rows as i64), bytes: Some(bytes) })
                .collect())
        }
        .await;
        super::degrade(self.compat(), &self.degrade_logged, res, schema, "*")
    }

    async fn open_window_filtered(
        &self,
        schema: &str,
        table: &str,
        offset: usize,
        len: usize,
        filters: &[ColumnFilter],
        order: &[SortKey],
        after: Option<&[Option<String>]>,
    ) -> DResult<RecordBatch> {
        self.window(schema, table, offset, len, filters, order, after, None).await
    }

    async fn open_window_cancellable(
        &self,
        schema: &str,
        table: &str,
        offset: usize,
        len: usize,
        filters: &[ColumnFilter],
        order: &[SortKey],
        after: Option<&[Option<String>]>,
        token: &CancelToken,
    ) -> DResult<RecordBatch> {
        self.window(schema, table, offset, len, filters, order, after, Some(token)).await
    }

    fn forget_meta(&self) {
        self.meta.clear();
    }

    async fn cancel(&self, token: &CancelToken) -> DResult<()> {
        // No backend id yet means the query hasn't reached the server — nothing to cancel.
        let Some(pid) = token.backend_id() else {
            return Ok(());
        };
        // The cancel request must come from a *second* connection (plan spec #6). A named
        // session (see `pin`) is matched in the same step, so a connection that has since
        // moved on to another query — its transaction over, its name reverted — is left alone.
        sqlx::query(
            "SELECT pg_cancel_backend(pid) FROM pg_stat_activity \
             WHERE pid = $1 AND ($2::text IS NULL OR (state = 'active' AND application_name = $2))",
        )
        .bind(pid as i32)
        .bind(token.scope())
        .execute(&self.cancel_pool)
        .await
        .map_err(db)?;
        Ok(())
    }

    async fn primary_key(&self, schema: &str, table: &str) -> DResult<Vec<String>> {
        let qualified = format!("{}.{}", quote_ident(schema), quote_ident(table));
        let sql = |order: &str| {
            format!(
                "SELECT a.attname FROM pg_index i \
                 JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey) \
                 WHERE i.indrelid = $1::regclass AND i.indisprimary ORDER BY {order}"
            )
        };
        let fetch = |q: String| {
            let qualified = qualified.clone();
            async move { sqlx::query_scalar::<_, String>(&q).bind(qualified).fetch_all(&self.pool).await }
        };
        match fetch(sql("array_position(i.indkey, a.attnum)")).await {
            // openGauss has no `array_position`: key columns in table order instead. QuestDB has
            // no `= ANY(int2vector)` either, and so, as in `introspect`, no primary key.
            Err(sqlx::Error::Database(e)) if self.compat() && unsupported(e.as_ref()) => {
                match fetch(sql("a.attnum")).await {
                    Err(sqlx::Error::Database(e)) if unsupported(e.as_ref()) => Ok(Vec::new()),
                    r => r.map_err(db),
                }
            }
            r => r.map_err(db),
        }
    }

    async fn apply_edit(&self, schema: &str, table: &str, edit: &EditSpec) -> DResult<u64> {
        if edit.pk.is_empty() {
            return Err(DriverError::Db("cannot edit without a primary key".into()));
        }
        // udt_name per column (valid cast targets: int8, numeric, timestamptz, …).
        let udts: HashMap<String, String> =
            self.column_udts(schema, table).await?.into_iter().collect();
        let udt = |c: &str| udts.get(c).cloned().unwrap_or_else(|| "text".into());
        let set_udt = udt(&edit.column);
        let pk_with_udt: Vec<(String, String)> =
            edit.pk.iter().map(|(n, _)| (n.clone(), udt(n))).collect();

        let sql = build_update_sql(schema, table, &edit.column, &set_udt, &pk_with_udt);

        let mut q = sqlx::query(&sql).bind(edit.new_value.clone());
        for (_, v) in &edit.pk {
            q = q.bind(v.clone());
        }
        q = q.bind(edit.orig_value.clone());
        let res = q.execute(&self.pool).await.map_err(db)?;
        Ok(res.rows_affected())
    }

    async fn delete_row(
        &self,
        schema: &str,
        table: &str,
        pk: &[(String, Option<String>)],
    ) -> DResult<u64> {
        if pk.is_empty() {
            return Err(DriverError::Db("cannot delete without a primary key".into()));
        }
        let pk_cols: Vec<String> = pk.iter().map(|(n, _)| n.clone()).collect();
        let sql = build_delete_sql(schema, table, &pk_cols);
        let mut q = sqlx::query(&sql);
        for (_, v) in pk {
            q = q.bind(v.clone());
        }
        Ok(q.execute(&self.pool).await.map_err(db)?.rows_affected())
    }

    async fn apply_changes(&self, schema: &str, table: &str, changes: &[Change]) -> DResult<ChangesResult> {
        super::check_keys(changes)?;
        let udts: HashMap<String, String> = self.column_udts(schema, table).await?.into_iter().collect();
        let stmts: Vec<_> = changes.iter().map(|c| pg_change_sql(schema, table, c, &udts)).collect();
        let mut tx = self.pool.begin().await.map_err(db)?;
        let mut out = ChangesResult::default();
        for i in super::change_order(changes) {
            let (sql, binds) = &stmts[i];
            let mut q = sqlx::query(sql);
            for b in binds {
                q = q.bind(b.clone());
            }
            let step = match q.execute(&mut *tx).await {
                Ok(r) => super::tally(&mut out, i, &changes[i], r.rows_affected()),
                Err(e) => Err(super::change_err(i, db(e))),
            };
            if let Err(e) = step {
                let _ = tx.rollback().await;
                return Err(e);
            }
        }
        tx.commit().await.map_err(db)?;
        Ok(out)
    }

    async fn run_script(&self, sql: &str) -> DResult<u64> {
        Ok(sqlx::raw_sql(sql).execute(&self.pool).await.map_err(db)?.rows_affected())
    }

    async fn insert_row(
        &self,
        schema: &str,
        table: &str,
        values: &[(String, Option<String>)],
    ) -> DResult<u64> {
        let udts: HashMap<String, String> =
            self.column_udts(schema, table).await?.into_iter().collect();
        let (sql, binds) =
            build_insert_sql(schema, table, values, &quote_ident, &pg_placeholder(&udts), true);
        let mut q = sqlx::query(&sql);
        for b in &binds {
            q = q.bind(b.clone());
        }
        let res = q.execute(&self.pool).await.map_err(db)?;
        Ok(res.rows_affected())
    }

    /// FK edges straight off `pg_constraint`. `information_schema` cannot express a
    /// composite key: its `key_column_usage`/`constraint_column_usage` join has no
    /// ordinal key, so a 2-column FK came back as a 4-row cross product. Unnesting
    /// `conkey`/`confkey` together WITH ORDINALITY pairs them by position instead.
    async fn foreign_keys(&self) -> DResult<Vec<super::ForeignKey>> {
        let rows = sqlx::query(
            "SELECT c.conname AS constraint_name, \
                    fs.nspname AS from_schema, ft.relname AS from_table, fa.attname AS from_column, \
                    ts.nspname AS to_schema,   tt.relname AS to_table,   ta.attname AS to_column \
             FROM pg_constraint c \
             JOIN pg_class ft ON ft.oid = c.conrelid \
             JOIN pg_namespace fs ON fs.oid = ft.relnamespace \
             JOIN pg_class tt ON tt.oid = c.confrelid \
             JOIN pg_namespace ts ON ts.oid = tt.relnamespace \
             CROSS JOIN LATERAL unnest(c.conkey, c.confkey) WITH ORDINALITY AS k(fromattnum, toattnum, ord) \
             JOIN pg_attribute fa ON fa.attrelid = c.conrelid AND fa.attnum = k.fromattnum \
             JOIN pg_attribute ta ON ta.attrelid = c.confrelid AND ta.attnum = k.toattnum \
             WHERE c.contype = 'f' \
               AND fs.nspname NOT IN ('pg_catalog', 'information_schema') \
             ORDER BY fs.nspname, ft.relname, c.conname, k.ord",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(db)?;
        Ok(rows
            .iter()
            .map(|r| super::ForeignKey {
                constraint: r.try_get("constraint_name").unwrap_or_default(),
                from_schema: r.try_get("from_schema").unwrap_or_default(),
                from_table: r.try_get("from_table").unwrap_or_default(),
                from_column: r.try_get("from_column").unwrap_or_default(),
                to_schema: r.try_get("to_schema").unwrap_or_default(),
                to_table: r.try_get("to_table").unwrap_or_default(),
                to_column: r.try_get("to_column").unwrap_or_default(),
            })
            .collect())
    }

    /// Structure tab. The relation is identified by one `$1::regclass` bind of its quoted,
    /// qualified name — so the lookup is schema-scoped without any identifier reaching the
    /// SQL text. `pg_get_expr`/`pg_get_indexdef`/`pg_get_triggerdef` decompile the catalog
    /// exactly the way `psql \d` does.
    async fn describe_table(&self, schema: &str, table: &str) -> DResult<TableStructure> {
        let qualified = format!("{}.{}", quote_ident(schema), quote_ident(table));

        let cols = sqlx::query(
            "SELECT a.attname AS name, \
                    format_type(a.atttypid, a.atttypmod) AS data_type, \
                    NOT a.attnotnull AS nullable, \
                    pg_get_expr(d.adbin, d.adrelid) AS default_expr, \
                    COALESCE(i.indisprimary, false) AS is_pk, \
                    col_description(a.attrelid, a.attnum) AS comment \
             FROM pg_attribute a \
             LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum \
             LEFT JOIN pg_index i \
               ON i.indrelid = a.attrelid AND i.indisprimary AND a.attnum = ANY(i.indkey) \
             WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped \
             ORDER BY a.attnum",
        )
        .bind(&qualified)
        .fetch_all(&self.pool)
        .await
        .map_err(db)?;

        // `indnkeyatts` excludes INCLUDE columns; pg_get_indexdef(oid, n, true) renders the
        // n-th key — a column name, or the expression for an expression index.
        let idx = sqlx::query(
            "SELECT ci.relname AS name, ix.indisunique AS is_unique, ix.indisprimary AS is_primary, \
                    pg_get_indexdef(ix.indexrelid) AS definition, \
                    (SELECT array_agg(pg_get_indexdef(ix.indexrelid, k.ord::int, true) ORDER BY k.ord) \
                       FROM generate_series(1, ix.indnkeyatts) AS k(ord)) AS columns \
             FROM pg_index ix \
             JOIN pg_class ci ON ci.oid = ix.indexrelid \
             WHERE ix.indrelid = $1::regclass \
             ORDER BY ix.indisprimary DESC, ci.relname",
        )
        .bind(&qualified)
        .fetch_all(&self.pool)
        .await
        .map_err(db)?;

        // `tgtype` is a bitmask: 2 = BEFORE, 64 = INSTEAD OF, 4/8/16/32 = INSERT/DELETE/
        // UPDATE/TRUNCATE. `NOT tgisinternal` drops the triggers Postgres creates to enforce
        // foreign keys — the user never wrote those.
        let trg = sqlx::query(
            "SELECT t.tgname AS name, \
                    CASE WHEN (t.tgtype::int & 64) <> 0 THEN 'INSTEAD OF' \
                         WHEN (t.tgtype::int & 2) <> 0 THEN 'BEFORE' ELSE 'AFTER' END \
                      || ' ' || array_to_string(ARRAY[ \
                           CASE WHEN (t.tgtype::int & 4) <> 0 THEN 'INSERT' END, \
                           CASE WHEN (t.tgtype::int & 8) <> 0 THEN 'DELETE' END, \
                           CASE WHEN (t.tgtype::int & 16) <> 0 THEN 'UPDATE' END, \
                           CASE WHEN (t.tgtype::int & 32) <> 0 THEN 'TRUNCATE' END], ' OR ') \
                      AS timing_event, \
                    pg_get_triggerdef(t.oid) AS definition \
             FROM pg_trigger t \
             WHERE t.tgrelid = $1::regclass AND NOT t.tgisinternal \
             ORDER BY t.tgname",
        )
        .bind(&qualified)
        .fetch_all(&self.pool)
        .await
        .map_err(db)?;

        Ok(TableStructure {
            columns: cols
                .iter()
                .map(|r| {
                    Ok(ColumnDetail {
                        name: r.try_get("name").map_err(db)?,
                        data_type: r.try_get("data_type").map_err(db)?,
                        nullable: r.try_get("nullable").map_err(db)?,
                        default: r.try_get("default_expr").map_err(db)?,
                        is_pk: r.try_get("is_pk").map_err(db)?,
                        comment: r.try_get("comment").map_err(db)?,
                    })
                })
                .collect::<DResult<Vec<_>>>()?,
            indexes: idx
                .iter()
                .map(|r| {
                    Ok(IndexInfo {
                        name: r.try_get("name").map_err(db)?,
                        columns: r
                            .try_get::<Option<Vec<String>>, _>("columns")
                            .map_err(db)?
                            .unwrap_or_default(),
                        unique: r.try_get("is_unique").map_err(db)?,
                        primary: r.try_get("is_primary").map_err(db)?,
                        definition: r.try_get("definition").map_err(db)?,
                    })
                })
                .collect::<DResult<Vec<_>>>()?,
            triggers: trg
                .iter()
                .map(|r| {
                    Ok(TriggerInfo {
                        name: r.try_get("name").map_err(db)?,
                        timing_event: r.try_get("timing_event").map_err(db)?,
                        definition: r.try_get("definition").map_err(db)?,
                    })
                })
                .collect::<DResult<Vec<_>>>()?,
        })
    }

    async fn explain_json(&self, sql: &str) -> DResult<String> {
        // EXPLAIN (FORMAT JSON) returns one row with a json column (the plan array).
        let v: serde_json::Value =
            sqlx::query_scalar(&format!("EXPLAIN (FORMAT JSON) {sql}"))
                .fetch_one(&self.pool)
                .await
                .map_err(db)?;
        Ok(v.to_string())
    }

    async fn list_databases(&self) -> DResult<Vec<String>> {
        let names: Vec<String> = sqlx::query_scalar(
            "SELECT datname FROM pg_database \
             WHERE NOT datistemplate AND datallowconn \
             ORDER BY datname",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(db)?;
        Ok(names)
    }
}

/// Build an all-Utf8 (nullable) Arrow batch from text-cast rows. `cols` is the select list,
/// in order, so column `i` of every row is `cols[i]`.
///
/// Cells go through the same `pg_cell` the query tab uses, so the two tabs cannot disagree
/// about a byte. It used to be `try_get::<Option<String>>().unwrap_or_default()`, which
/// would have turned a decode failure into an Arrow null the grid draws as NULL — as MySQL
/// and SQLite both did. Postgres itself is stricter: it transcodes to the client encoding
/// and raises `invalid byte sequence for encoding "UTF8"` rather than sending bytes that do
/// not fit, so the mask was unreachable here. Reachable or not, a decode failure must not be
/// silently renamed NULL in a tool whose job is to show what is in the database.
fn text_rows_to_batch(cols: &[String], rows: &[PgRow]) -> DResult<RecordBatch> {
    let mut fields = Vec::with_capacity(cols.len());
    let mut arrays: Vec<arrow::array::ArrayRef> = Vec::with_capacity(cols.len());
    for (i, c) in cols.iter().enumerate() {
        fields.push(arrow::datatypes::Field::new(c, DataType::Utf8, true));
        let mut vals: Vec<Option<String>> = Vec::with_capacity(rows.len());
        for r in rows {
            vals.push(pg_cell(r, i).map_err(db)?);
        }
        arrays.push(std::sync::Arc::new(vals.into_iter().collect::<StringArray>()));
    }
    RecordBatch::try_new(std::sync::Arc::new(arrow::datatypes::Schema::new(fields)), arrays)
        .map_err(|e| DriverError::Db(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::{build_delete_sql, build_update_sql, pg_change_sql, session_sets, SCS};
    use crate::drivers::{Change, EditSpec};
    use std::collections::HashMap;

    #[test]
    fn a_compat_session_sends_each_set_on_its_own() {
        assert_eq!(
            session_sets().collect::<Vec<_>>(),
            [
                "SET TimeZone = 'UTC'",
                "SET DateStyle = 'ISO, MDY'",
                "SET extra_float_digits = 3",
                "SET standard_conforming_strings = on",
            ]
        );
        assert_eq!(session_sets().filter(|s| s.contains(SCS)).count(), 1, "the one import depends on");
    }

    #[test]
    fn change_sql_reuses_the_edit_builders_and_bind_order() {
        let udts: HashMap<String, String> =
            [("id".to_string(), "int4".to_string()), ("name".to_string(), "text".to_string())].into();
        let edit = EditSpec {
            pk: vec![("id".into(), Some("7".into()))],
            column: "name".into(),
            new_value: Some("B".into()),
            orig_value: Some("b".into()),
        };
        let (sql, binds) = pg_change_sql("public", "t", &Change::Update { edit }, &udts);
        assert_eq!(sql, build_update_sql("public", "t", "name", "text", &[("id".into(), "int4".into())]));
        assert_eq!(binds, vec![Some("B".into()), Some("7".into()), Some("b".into())]);

        let (sql, binds) =
            pg_change_sql("public", "t", &Change::Delete { pk: vec![("id".into(), Some("7".into()))] }, &udts);
        assert_eq!(sql, build_delete_sql("public", "t", &["id".into()]));
        assert_eq!(binds, vec![Some("7".into())]);

        let values = vec![("id".into(), Some("9".into())), ("name".into(), None)];
        let (sql, binds) = pg_change_sql("public", "t", &Change::Insert { values }, &udts);
        assert_eq!(sql, "INSERT INTO \"public\".\"t\" (\"id\", \"name\") VALUES ($1::\"int4\", $2::\"text\")");
        assert_eq!(binds, vec![Some("9".into()), None]);
    }

    #[test]
    fn delete_sql_is_parameterized_and_quoted() {
        let sql = build_delete_sql("public", "edit_demo", &["id".into()]);
        assert_eq!(
            sql,
            "DELETE FROM \"public\".\"edit_demo\" \
             WHERE \"id\"::text IS NOT DISTINCT FROM $1::text"
        );
    }

    #[test]
    fn delete_sql_handles_composite_pk() {
        let sql = build_delete_sql("s", "t", &["a".into(), "b".into()]);
        assert_eq!(
            sql,
            "DELETE FROM \"s\".\"t\" \
             WHERE \"a\"::text IS NOT DISTINCT FROM $1::text \
             AND \"b\"::text IS NOT DISTINCT FROM $2::text"
        );
    }

    #[test]
    fn update_sql_is_parameterized_and_quoted() {
        let sql = build_update_sql(
            "public",
            "edit_demo",
            "name",
            "text",
            &[("id".into(), "int4".into())],
        );
        assert_eq!(
            sql,
            "UPDATE \"public\".\"edit_demo\" SET \"name\" = $1::text \
             WHERE \"id\" = $2::int4 AND \"name\"::text IS NOT DISTINCT FROM $3::text"
        );
    }

    #[test]
    fn update_sql_handles_composite_pk() {
        let sql = build_update_sql(
            "s",
            "t",
            "v",
            "int8",
            &[("a".into(), "int4".into()), ("b".into(), "text".into())],
        );
        assert!(sql.contains("\"a\" = $2::int4 AND \"b\" = $3::text"));
        assert!(sql.ends_with("\"v\"::text IS NOT DISTINCT FROM $4::text"));
    }

    // Full driver round-trip against a live Postgres (env-gated; run against a
    // throwaway docker instance, never prod). Reproduces the Slice 33 edit bug:
    // editing a `json` column used to throw "operator does not exist: json = json".
    // Set TIQ_PG_TEST_URL to enable, e.g.:
    //   TIQ_PG_TEST_URL=postgres://postgres:pw@127.0.0.1:55432/cartiq?sslmode=disable \
    //     cargo test -p gridbolt apply_edit_types_live -- --ignored --nocapture
    #[tokio::test]
    #[ignore = "needs a live throwaway Postgres via TIQ_PG_TEST_URL"]
    async fn apply_edit_types_live() {
        use super::PgDriver;
        use crate::drivers::{EditSpec, SqlDriver};
        let url = std::env::var("TIQ_PG_TEST_URL").expect("set TIQ_PG_TEST_URL");
        let drv = PgDriver::connect(&url).await.expect("connect");
        // Fresh fixture.
        drv.run_script("DROP TABLE IF EXISTS tiq_edit_live").await.ok();
        drv.run_script(
            "CREATE TABLE tiq_edit_live (id int4 PRIMARY KEY, name text, meta json)",
        )
        .await
        .expect("create");
        drv.run_script("INSERT INTO tiq_edit_live VALUES (1, 'KVETOO', '{\"a\":1}')")
            .await
            .expect("insert");

        // 1) text column edit.
        let e1 = EditSpec {
            pk: vec![("id".into(), Some("1".into()))],
            column: "name".into(),
            new_value: Some("KVETOO2".into()),
            orig_value: Some("KVETOO".into()),
        };
        let n1 = drv.apply_edit("public", "tiq_edit_live", &e1).await.expect("text edit");
        assert_eq!(n1, 1, "text-column edit must affect exactly 1 row");

        // 2) json column edit — orig_value is the `col::text` rendering, matching
        //    what the display query returns.
        let e2 = EditSpec {
            pk: vec![("id".into(), Some("1".into()))],
            column: "meta".into(),
            new_value: Some("{\"a\":2}".into()),
            orig_value: Some("{\"a\":1}".into()),
        };
        let n2 = drv.apply_edit("public", "tiq_edit_live", &e2).await.expect("json edit");
        assert_eq!(n2, 1, "json-column edit must affect exactly 1 row (was 0 before fix)");

        // 3) stale orig → optimistic-concurrency miss (0 rows), no error.
        let e3 = EditSpec {
            pk: vec![("id".into(), Some("1".into()))],
            column: "name".into(),
            new_value: Some("X".into()),
            orig_value: Some("STALE".into()),
        };
        let n3 = drv.apply_edit("public", "tiq_edit_live", &e3).await.expect("stale edit runs");
        assert_eq!(n3, 0, "stale orig_value must match 0 rows");

        drv.run_script("DROP TABLE tiq_edit_live").await.ok();
    }

    // Connecting to a closed port must surface the REAL connection error
    // ("connection refused"), not sqlx's masked "pool timed out while waiting for
    // an open connection" — and it must fail fast, not after the 30s pool retry
    // window. Port 1 is reserved + never listening, so this is deterministic and
    // needs no live server.
    #[tokio::test]
    async fn connect_surfaces_real_error_not_pool_timeout() {
        use super::PgDriver;
        let url = "postgres://postgres@127.0.0.1:1/postgres?sslmode=disable";
        let start = std::time::Instant::now();
        let err = match PgDriver::connect(url).await {
            Ok(_) => panic!("connecting to a closed port must fail"),
            Err(e) => e.to_string(),
        };
        assert!(
            !err.to_lowercase().contains("pool timed out"),
            "real error was masked by the pool: {err}"
        );
        assert!(
            start.elapsed() < std::time::Duration::from_secs(15),
            "took {:?} — the pool retry loop is still masking the error",
            start.elapsed()
        );
    }
}
