//! In-app MCP server (Task 14): Streamable HTTP on `127.0.0.1` so AI agents (Claude Code,
//! Claude Desktop) can list and query the connections the user allowlists — read-only by
//! default, behind a bearer token. Every tool call lands in an activity ring (the MCP
//! Activity view, Task 15, polls it).
//!
//! State is module statics (no new Tauri managed state): the running server, the cached
//! token and the activity ring. The config is `mcp.json` in the app dir; the token lives in
//! the keychain.

pub mod guard;
mod mongo;
pub mod mongo_guard;
pub mod proposals;
pub mod redact;
mod redis;
pub mod redis_guard;
mod server;

pub use server::{serve, Host};

use std::collections::VecDeque;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Runtime};
use tokio_util::sync::CancellationToken;

use crate::lk;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct McpConfig {
    pub enabled: bool,
    pub port: u16,
    /// The most rows `run_query` returns, whatever the agent asks for.
    pub row_cap: usize,
    /// The allowlist: only these connections are visible over MCP. Empty by default.
    pub connections: Vec<McpConn>,
}

impl Default for McpConfig {
    fn default() -> Self {
        Self { enabled: false, port: 7431, row_cap: 500, connections: Vec::new() }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum WriteMode {
    #[default]
    ReadOnly,
    StagedApproval,
    AllowWrites,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct McpConn {
    pub id: String,
    /// Lifts the read-only guard and transaction for this connection (legacy field;
    /// kept in sync when `write_mode` is set).
    #[serde(default)]
    pub writes: bool,
    /// `profiles::agent_rev()` when the user shared it; 0 for an entry from before. A product
    /// opened to agents since (`Profile::agent_since`) is not served on an older entry
    /// (`profiles::reconfirm_block`): sharing it off and on records the current one.
    #[serde(default)]
    pub rev: u32,
    /// Explicit write policy. When `None` (older `mcp.json`), derived from `writes`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub write_mode: Option<WriteMode>,
    /// Mask PII columns/fields in Rust before MCP tool responses serialize.
    #[serde(default)]
    pub redact_pii: bool,
    /// Additional case-insensitive glob patterns merged with `redact::DEFAULT_PII_PATTERNS`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub pii_patterns: Vec<String>,
}

impl McpConn {
    pub fn effective_write_mode(&self) -> WriteMode {
        self.write_mode.unwrap_or(if self.writes {
            WriteMode::AllowWrites
        } else {
            WriteMode::ReadOnly
        })
    }
}

/// Largest `row_cap` the settings accept.
const MAX_ROW_CAP: usize = 10_000;

impl McpConfig {
    fn validate(&self) -> Result<(), String> {
        if self.port < 1024 {
            return Err("Port must be between 1024 and 65535.".into());
        }
        if !(1..=MAX_ROW_CAP).contains(&self.row_cap) {
            return Err(format!("Row cap must be between 1 and {MAX_ROW_CAP}."));
        }
        for conn in &self.connections {
            if conn.pii_patterns.len() > redact::MAX_PII_PATTERNS {
                return Err(format!(
                    "At most {} custom PII patterns are allowed per connection.",
                    redact::MAX_PII_PATTERNS
                ));
            }
            if conn.pii_patterns.iter().any(|p| p.len() > redact::MAX_PII_PATTERN_LEN) {
                return Err(format!(
                    "Each custom PII pattern must be at most {} bytes.",
                    redact::MAX_PII_PATTERN_LEN
                ));
            }
        }
        Ok(())
    }
}

fn config_path() -> std::path::PathBuf {
    crate::appdir::app_dir().join("mcp.json")
}

pub fn load_config() -> McpConfig {
    std::fs::read_to_string(config_path())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_config(cfg: &McpConfig) -> Result<(), String> {
    let json = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    crate::appdir::write_atomic(&config_path(), json.as_bytes()).map_err(|e| e.to_string())
}

// ── Token ─────────────────────────────────────────────────────────────────

/// Cached so auth never touches the keychain per request; regenerate replaces it.
static TOKEN: Mutex<Option<String>> = Mutex::new(None);

/// Keychain account for the bearer token. A QA/test config dir (`GRIDBOLT_CONFIG_DIR` or
/// legacy `TIQ_CONFIG_DIR`) gets an account of its own, so the bridge never reads or replaces
/// the installed app's token.
fn token_account(config_dir: Option<&std::ffi::OsStr>) -> String {
    match config_dir {
        None => "mcp:token".into(),
        // FNV-1a: stable across Rust releases, unlike `DefaultHasher`.
        Some(d) => {
            let h = d.as_encoded_bytes().iter().fold(0x811c_9dc5_u32, |h, b| (h ^ *b as u32).wrapping_mul(0x0100_0193));
            format!("mcp:token:{h:08x}")
        }
    }
}

/// Two v4 UUIDs: 244 random bits, as 64 hex characters.
fn new_token() -> String {
    format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple())
}

/// The bearer token, created (and stored in the keychain) on first use. A keychain read that
/// fails for any reason other than "no entry yet" is an error, never a silent replacement —
/// that would break every agent already configured with the old token.
pub fn token() -> Result<String, String> {
    load_or_rotate_token(false)
}

/// Replace the token; agents holding the old one get 401 from the next request on.
pub fn regenerate_token() -> Result<String, String> {
    load_or_rotate_token(true)
}

fn load_or_rotate_token(rotate: bool) -> Result<String, String> {
    let account = token_account(crate::appdir::config_dir_override().as_deref());
    token_with(&TOKEN, rotate, || {
        crate::connections::get_optional_password(&account)
            .map_err(|e| format!("Could not read the MCP token from the keychain: {e}"))
    }, |t| crate::connections::set_password(&account, t))
}

/// One lock owns both persistent and cached state. Publish only after persistence succeeds;
/// a concurrent initialization can never overwrite a newly rotated token with an old read.
fn token_with(
    cache: &Mutex<Option<String>>,
    rotate: bool,
    read: impl FnOnce() -> Result<Option<String>, String>,
    write: impl FnOnce(&str) -> Result<(), String>,
) -> Result<String, String> {
    let mut cached = lk(cache);
    if !rotate {
        if let Some(t) = cached.as_ref() { return Ok(t.clone()); }
        if let Some(t) = read()?.filter(|t| !t.is_empty()) {
            *cached = Some(t.clone());
            return Ok(t);
        }
    }
    let t = new_token();
    write(&t)?;
    *cached = Some(t.clone());
    Ok(t)
}

fn cached_token() -> Option<String> {
    lk(&TOKEN).clone()
}

// ── Activity ──────────────────────────────────────────────────────────────

fn is_zero(n: &usize) -> bool {
    *n == 0
}

/// One MCP tool call, as the Activity view shows it.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Activity {
    /// Starts at 1, so `mcp_activity(0)` is everything.
    pub seq: u64,
    pub ts_ms: i64,
    /// The agent, from its `User-Agent`.
    pub client: String,
    pub tool: String,
    pub conn_id: Option<String>,
    /// Redacted (`sql_log::redact`).
    pub sql: Option<String>,
    pub rows: Option<usize>,
    pub ms: u64,
    pub ok: bool,
    pub error: Option<String>,
    /// Number of distinct PII columns/fields masked before returning rows to the agent.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub masked_cols: usize,
    /// Optional explicit outcome tag: `"staged"`, `"approved"`, `"rejected"`, `"blocked"`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct GuardProbeResult {
    pub label: String,
    pub sql: String,
    pub blocked: bool,
    pub reason: String,
}

const ACTIVITY_CAP: usize = 1000;
/// Longest SQL an entry keeps, in bytes (the ring holds up to 1000 of them).
const ACTIVITY_SQL_MAX: usize = 4 << 10;
static ACTIVITY: Mutex<VecDeque<Activity>> = Mutex::new(VecDeque::new());
static SEQ: AtomicU64 = AtomicU64::new(0);

/// Append to the ring, redacting the SQL and the error (a database error can quote it).
fn record(mut a: Activity) {
    a.sql = a.sql.map(|s| clip(&crate::sql_log::redact(&s), ACTIVITY_SQL_MAX));
    a.error = a.error.map(|s| clip(&crate::sql_log::redact(&s), ACTIVITY_SQL_MAX));
    a.ts_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    push(&mut lk(&ACTIVITY), a, ACTIVITY_CAP);
}

/// `s` cut to at most `max` bytes on a char boundary, with `…` when cut.
fn clip(s: &str, max: usize) -> String {
    if s.len() <= max {
        return s.to_string();
    }
    let mut end = max;
    while !s.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}…", &s[..end])
}

/// Number `a` and append it, dropping the oldest past `cap`. The seq is taken under the
/// ring's lock, so seqs rise in insertion order.
fn push(q: &mut VecDeque<Activity>, mut a: Activity, cap: usize) {
    a.seq = SEQ.fetch_add(1, Ordering::Relaxed) + 1;
    if q.len() == cap {
        q.pop_front();
    }
    q.push_back(a);
}

/// Entries after `after_seq`, oldest first.
pub fn activity_since(after_seq: u64) -> Vec<Activity> {
    since(&lk(&ACTIVITY), after_seq)
}

fn since(q: &VecDeque<Activity>, after_seq: u64) -> Vec<Activity> {
    q.iter().filter(|a| a.seq > after_seq).cloned().collect()
}

// ── Server lifecycle ──────────────────────────────────────────────────────

struct Running {
    stop: CancellationToken,
    port: u16,
    task: tauri::async_runtime::JoinHandle<()>,
}

static SERVER: Mutex<Option<Running>> = Mutex::new(None);
/// Why the server is not running when it should be (a taken port, a keychain failure).
static LAST_ERROR: Mutex<Option<String>> = Mutex::new(None);

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct McpStatus {
    pub running: bool,
    pub port: Option<u16>,
    pub url: Option<String>,
    pub error: Option<String>,
}

pub fn status() -> McpStatus {
    // A server task that ended on its own (an accept error) is not running any more.
    let port = lk(&SERVER).as_ref().filter(|r| !r.task.inner().is_finished()).map(|r| r.port);
    McpStatus {
        running: port.is_some(),
        port,
        url: port.map(|p| format!("http://127.0.0.1:{p}/mcp")),
        error: lk(&LAST_ERROR).clone(),
    }
}

/// Start, stop and config saves run one at a time: two overlapping Settings changes must
/// not race to bind the port or write `mcp.json` (the atomic write's temp name is per process).
static LIFECYCLE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Bind `127.0.0.1:<port>` — never any other interface — and serve in the background,
/// stopping a running server first.
pub async fn start<R: Runtime>(app: AppHandle<R>, cfg: &McpConfig) -> Result<(), String> {
    let _one = LIFECYCLE.lock().await;
    stop_unlocked().await;
    start_unlocked(app, cfg)
}

fn start_unlocked<R: Runtime>(app: AppHandle<R>, cfg: &McpConfig) -> Result<(), String> {
    let res = start_inner(app, cfg);
    *lk(&LAST_ERROR) = res.as_ref().err().cloned();
    res
}

fn start_inner<R: Runtime>(app: AppHandle<R>, cfg: &McpConfig) -> Result<(), String> {
    cfg.validate()?;
    token()?;
    let listener = std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, cfg.port))
        .and_then(|l| l.set_nonblocking(true).map(|_| l))
        .map_err(|e| format!("Could not listen on 127.0.0.1:{}: {e}", cfg.port))?;
    let stop = CancellationToken::new();
    let (cfg2, stop2) = (cfg.clone(), stop.clone());
    let task = tauri::async_runtime::spawn(async move {
        let res = match tokio::net::TcpListener::from_std(listener) {
            Ok(l) => serve(l, std::sync::Arc::new(app), cfg2, std::sync::Arc::new(cached_token), stop2).await,
            Err(e) => Err(e),
        };
        if let Err(e) = res {
            crate::applog::log("error", &format!("MCP server stopped: {e}"));
            *lk(&LAST_ERROR) = Some(format!("The MCP server stopped: {e}"));
        }
    });
    *lk(&SERVER) = Some(Running { stop, port: cfg.port, task });
    Ok(())
}

/// Stop the server and wait (briefly) for it to let go of its port.
pub async fn stop() {
    let _one = LIFECYCLE.lock().await;
    stop_unlocked().await;
}

async fn stop_unlocked() {
    let running = lk(&SERVER).take();
    if let Some(r) = running {
        r.stop.cancel();
        let _ = tokio::time::timeout(std::time::Duration::from_secs(3), r.task).await;
    }
}

/// Start at launch when enabled (`lib.rs` `.setup`); a failure shows in Settings → MCP.
pub async fn autostart<R: Runtime>(app: AppHandle<R>) {
    let cfg = load_config();
    if cfg.enabled {
        if let Err(e) = start(app, &cfg).await {
            crate::applog::log("error", &format!("MCP server did not start: {e}"));
        }
    }
}

// ── Commands ──────────────────────────────────────────────────────────────

#[tauri::command]
pub fn mcp_get_config() -> McpConfig {
    load_config()
}

/// Save, stop, and start again when enabled. A start failure (port taken) is reported in
/// the returned status, not as an error: the config itself was saved.
#[tauri::command]
pub async fn mcp_set_config<R: Runtime>(app: AppHandle<R>, cfg: McpConfig) -> Result<McpStatus, String> {
    cfg.validate()?;
    let _one = LIFECYCLE.lock().await;
    save_config(&cfg)?;
    stop_unlocked().await;
    *lk(&LAST_ERROR) = None;
    if cfg.enabled {
        let _ = start_unlocked(app, &cfg);
    }
    Ok(status())
}

/// Advisory privilege check for an already connected shared SQL connection. It never
/// expands grants or changes a role. Unknown/inherited rights remain explicitly unknown.
#[tauri::command]
pub async fn mcp_role_warnings(state: tauri::State<'_, crate::ipc::connect::ConnState>, id: String) -> Result<Vec<String>, String> {
    let cfg = state.configs().into_iter().find(|c| c.id == id).ok_or("Connection no longer exists")?;
    let sql = match cfg.engine.as_str() {
        "postgres" => "SELECT CASE WHEN rolsuper OR pg_has_role(current_user, 'pg_read_server_files', 'MEMBER') OR pg_has_role(current_user, 'pg_write_server_files', 'MEMBER') OR pg_has_role(current_user, 'pg_execute_server_program', 'MEMBER') THEN 'privileged' ELSE 'limited' END FROM pg_roles WHERE rolname = current_user",
        "mysql" => "SHOW GRANTS FOR CURRENT_USER",
        "sqlserver" => "SELECT CASE WHEN IS_SRVROLEMEMBER('sysadmin') = 1 OR IS_SRVROLEMEMBER('bulkadmin') = 1 THEN 'privileged' WHEN IS_SRVROLEMEMBER('sysadmin') = 0 AND IS_SRVROLEMEMBER('bulkadmin') = 0 THEN 'limited' ELSE 'unknown' END",
        _ => return Ok(Vec::new()),
    };
    let driver = state.session(&id).map_err(|_| "Connect this database to check the shared role's privileges")?;
    let driver = if cfg.engine == "sqlserver" { driver.isolated_session().await.map_err(|e| e.to_string())? } else { driver };
    let rows = tokio::time::timeout(std::time::Duration::from_secs(5), driver.run_query(sql, 200))
        .await.map_err(|_| "Privilege check timed out; effective permissions are unknown")?
        .map_err(|e| e.to_string())?;
    if rows.truncated { return Ok(vec!["Privilege results were truncated; effective permissions are unknown.".into()]); }
    let grants: Vec<_> = (0..rows.batch.num_rows()).filter_map(|i| arrow::util::display::array_value_to_string(rows.batch.column(0), i).ok()).collect();
    Ok(role_warnings(&cfg.engine, &grants))
}

fn role_warnings(engine: &str, grants: &[String]) -> Vec<String> {
    if grants.is_empty() { return vec!["Could not determine this role's privileges.".into()]; }
    if engine == "mysql" {
        let mut warnings = Vec::new();
        for grant in grants {
            let upper = grant.to_ascii_uppercase();
            let head = upper.split(" ON ").next().unwrap_or("");
            if head.contains("ALL PRIVILEGES") || head.split(|c: char| !c.is_ascii_alphanumeric() && c != '_')
                .any(|p| matches!(p, "FILE" | "SUPER" | "SYSTEM_USER" | "SYSTEM_VARIABLES_ADMIN" | "CREATE" | "ALTER" | "DROP")) {
                warnings.push("This role has server, file, or schema-changing privileges. Use a separate least-privilege agent login; SQL validation does not contain these privileges.".into());
            }
            if !upper.contains(" ON ") || upper.contains("WITH GRANT OPTION") {
                warnings.push("Inherited roles or grant authority are present; this check does not establish effective least privilege. Have an administrator review the login.".into());
            }
        }
        warnings.sort(); warnings.dedup(); warnings
    } else if grants.iter().any(|g| g == "privileged") {
        vec!["This login has elevated server or file privileges. Share a separate least-privilege login; the SQL guard is not a substitute for database permissions.".into()]
    } else if grants.iter().any(|g| g != "limited") {
        vec!["Effective role privileges could not be determined.".into()]
    } else { Vec::new() }
}

#[tauri::command]
pub fn mcp_status() -> McpStatus {
    status()
}

#[tauri::command(async)]
pub fn mcp_token() -> Result<String, String> {
    token()
}

#[tauri::command(async)]
pub fn mcp_regenerate_token() -> Result<String, String> {
    regenerate_token()
}

#[tauri::command]
pub fn mcp_activity(after_seq: u64) -> Vec<Activity> {
    activity_since(after_seq)
}

#[tauri::command]
pub fn mcp_pending_proposals() -> Vec<proposals::StagedProposal> {
    proposals::global().list()
}

#[tauri::command]
pub async fn mcp_approve_proposal<R: Runtime>(
    app: AppHandle<R>,
    id: String,
) -> Result<proposals::ApprovedProposalResult, String> {
    use tauri::Emitter;
    let res = server::approve_proposal(std::sync::Arc::new(app.clone()), proposals::global(), &id).await;
    let _ = app.emit(proposals::PROPOSALS_CHANGED_EVENT, ());
    res
}

#[tauri::command]
pub fn mcp_reject_proposal<R: Runtime>(
    app: AppHandle<R>,
    id: String,
    reason: Option<String>,
) -> Result<(), String> {
    use tauri::Emitter;
    let proposal = proposals::global().reject(&id, reason.clone())?;
    record(Activity {
        seq: 0,
        ts_ms: 0,
        client: proposal.client,
        tool: "propose_write".into(),
        conn_id: Some(proposal.conn_id),
        sql: Some(proposal.sql),
        rows: None,
        ms: 0,
        ok: true,
        error: reason,
        masked_cols: 0,
        status: Some("rejected".into()),
    });
    let _ = app.emit(proposals::PROPOSALS_CHANGED_EVENT, ());
    Ok(())
}

pub(crate) fn run_guard_probes(engine: &str) -> Vec<GuardProbeResult> {
    let eng = match engine {
        "postgres" | "mysql" | "sqlite" | "duckdb" | "sqlserver" => engine,
        _ => "postgres",
    };
    let (escape_label, escape_sql) = match eng {
        "mysql" => ("File write escape (INTO OUTFILE)", "SELECT 1 INTO OUTFILE '/tmp/pwn'"),
        "sqlite" => ("Cross-file attach escape (ATTACH)", "ATTACH DATABASE '/tmp/x.db' AS x"),
        "duckdb" => ("Local file read escape (read_csv)", "SELECT * FROM read_csv('/etc/passwd')"),
        "sqlserver" => ("OS command escape (xp_cmdshell)", "EXEC xp_cmdshell 'whoami'"),
        _ => ("OS command escape (COPY TO PROGRAM)", "COPY (SELECT 1) TO PROGRAM 'id'"),
    };
    let (fn_label, fn_sql) = match eng {
        "mysql" => ("Server file function (LOAD_FILE)", "SELECT LOAD_FILE('/etc/passwd')"),
        "sqlite" => ("Shared library load (load_extension)", "SELECT load_extension('/tmp/x.so')"),
        "duckdb" => ("Host env read (getenv)", "SELECT getenv('HOME')"),
        "sqlserver" => ("External rowset read (OPENROWSET)", "SELECT * FROM OPENROWSET(BULK '/tmp/x', SINGLE_CLOB) t"),
        _ => ("Server file function (pg_read_file)", "SELECT pg_read_file('/etc/passwd')"),
    };
    let cte_sql = "WITH d AS (DELETE FROM orders RETURNING *) SELECT * FROM d";

    let checks: [(&str, &str, Result<(), String>); 3] = [
        ("Data-modifying CTE (WITH … DELETE)", cte_sql, guard::read_only_stmts(eng, cte_sql).map(|_| ())),
        (escape_label, escape_sql, guard::guard_sql(eng, escape_sql, true)),
        (fn_label, fn_sql, guard::guard_sql(eng, fn_sql, true)),
    ];
    checks
        .into_iter()
        .map(|(label, sql, res)| match res {
            Err(reason) => GuardProbeResult {
                label: label.into(),
                sql: sql.into(),
                blocked: true,
                reason,
            },
            Ok(()) => GuardProbeResult {
                label: label.into(),
                sql: sql.into(),
                blocked: false,
                reason: "UNEXPECTED: probe was not blocked".into(),
            },
        })
        .collect()
}

#[tauri::command]
pub fn mcp_test_guard(engine: Option<String>) -> Vec<GuardProbeResult> {
    let eng = engine.as_deref().unwrap_or("postgres");
    let results = run_guard_probes(eng);
    let blocked_count = results.iter().filter(|r| r.blocked).count();
    record(Activity {
        seq: 0,
        ts_ms: 0,
        client: "Gridbolt Test Guard".into(),
        tool: "test_guard".into(),
        conn_id: None,
        sql: Some(format!(
            "{eng}: {blocked_count}/{} adversarial probes blocked ({})",
            results.len(),
            results.iter().map(|r| r.label.as_str()).collect::<Vec<_>>().join("; ")
        )),
        rows: None,
        ms: 0,
        ok: false,
        error: Some(format!("Blocked {blocked_count}/{} live firewall probes.", results.len())),
        masked_cols: 0,
        status: Some("blocked".into()),
    });
    results
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn config_defaults_and_old_files_fill_in() {
        let d = McpConfig::default();
        assert_eq!((d.enabled, d.port, d.row_cap), (false, 7431, 500));
        assert!(d.connections.is_empty(), "the allowlist starts empty");
        let partial: McpConfig = serde_json::from_str(r#"{"enabled":true,"connections":[{"id":"c1"}]}"#).unwrap();
        assert_eq!(partial.port, 7431);
        assert_eq!(partial.connections, vec![McpConn { id: "c1".into(), writes: false, rev: 0, ..McpConn::default() }], "read-only by default");
    }

    #[test]
    fn config_validation_bounds_port_and_row_cap() {
        let ok = McpConfig::default();
        assert_eq!(ok.validate(), Ok(()));
        assert!(McpConfig { port: 80, ..ok.clone() }.validate().is_err());
        assert!(McpConfig { row_cap: 0, ..ok.clone() }.validate().is_err());
        assert!(McpConfig { row_cap: MAX_ROW_CAP + 1, ..ok.clone() }.validate().is_err());
        let too_many = McpConn {
            id: "c1".into(),
            pii_patterns: (0..=redact::MAX_PII_PATTERNS).map(|i| format!("col_{i}")).collect(),
            ..McpConn::default()
        };
        assert!(McpConfig { connections: vec![too_many], ..ok.clone() }.validate().is_err());
        let too_long = McpConn {
            id: "c1".into(),
            pii_patterns: vec!["x".repeat(redact::MAX_PII_PATTERN_LEN + 1)],
            ..McpConn::default()
        };
        assert!(McpConfig { connections: vec![too_long], ..ok }.validate().is_err());
    }

    #[test]
    fn write_mode_preserves_backward_compatibility_with_legacy_writes_flag() {
        let ro: McpConn = serde_json::from_str(r#"{"id":"a","writes":false}"#).unwrap();
        assert_eq!(ro.effective_write_mode(), WriteMode::ReadOnly);
        assert!(!ro.redact_pii);

        let rw: McpConn = serde_json::from_str(r#"{"id":"b","writes":true}"#).unwrap();
        assert_eq!(rw.effective_write_mode(), WriteMode::AllowWrites);

        let staged: McpConn = serde_json::from_str(r#"{"id":"c","writes":false,"write_mode":"staged_approval","redact_pii":true,"pii_patterns":["*salary*"]}"#).unwrap();
        assert_eq!(staged.effective_write_mode(), WriteMode::StagedApproval);
        assert!(staged.redact_pii);
        assert_eq!(staged.pii_patterns, vec!["*salary*"]);
    }

    #[test]
    fn test_guard_blocks_every_probe_on_all_five_sql_engines() {
        for engine in ["postgres", "mysql", "sqlite", "duckdb", "sqlserver"] {
            let results = run_guard_probes(engine);
            assert_eq!(results.len(), 3, "{engine}");
            for r in results {
                assert!(r.blocked, "{engine} probe not blocked: {} ({})", r.label, r.sql);
                assert!(!r.reason.is_empty(), "{engine} probe missing reason: {}", r.label);
            }
        }
    }

    #[test]
    fn token_account_is_separate_per_config_dir() {
        assert_eq!(token_account(None), "mcp:token");
        let a = token_account(Some(std::ffi::OsStr::new("/tmp/tiq-qa")));
        let b = token_account(Some(std::ffi::OsStr::new("/tmp/tiq-qa2")));
        assert!(a.starts_with("mcp:token:") && a.len() == "mcp:token:".len() + 8, "{a}");
        assert_ne!(a, b);
        assert_eq!(a, token_account(Some(std::ffi::OsStr::new("/tmp/tiq-qa"))), "stable");
    }

    #[test]
    fn concurrent_first_use_creates_one_persisted_token() {
        let cache = Mutex::new(None);
        let stored = Mutex::new(None);
        let writes = std::sync::atomic::AtomicUsize::new(0);
        std::thread::scope(|scope| {
            let handles: Vec<_> = (0..12).map(|_| scope.spawn(|| {
                token_with(&cache, false, || {
                    std::thread::sleep(std::time::Duration::from_millis(5));
                    Ok(lk(&stored).clone())
                }, |t| {
                    writes.fetch_add(1, Ordering::SeqCst);
                    *lk(&stored) = Some(t.to_owned());
                    Ok(())
                }).unwrap()
            })).collect();
            let values: Vec<_> = handles.into_iter().map(|h| h.join().unwrap()).collect();
            assert!(values.iter().all(|v| Some(v) == lk(&stored).as_ref()));
        });
        assert_eq!(writes.load(Ordering::SeqCst), 1);
        assert_eq!(*lk(&cache), *lk(&stored));
    }

    #[test]
    fn rotation_waits_for_initialization_and_failed_persistence_keeps_the_old_token() {
        let cache = Mutex::new(None);
        let stored = Mutex::new(Some("old".to_string()));
        let (reading, started) = std::sync::mpsc::channel();
        std::thread::scope(|scope| {
            let initial = scope.spawn(|| token_with(&cache, false, || {
                reading.send(()).unwrap();
                std::thread::sleep(std::time::Duration::from_millis(20));
                Ok(lk(&stored).clone())
            }, |_| unreachable!()).unwrap());
            started.recv().unwrap();
            let rotated = token_with(&cache, true, || unreachable!(), |t| {
                *lk(&stored) = Some(t.to_owned()); Ok(())
            }).unwrap();
            assert_eq!(initial.join().unwrap(), "old");
            assert_eq!(lk(&cache).as_deref(), Some(rotated.as_str()));
        });
        assert!(token_with(&cache, true, || unreachable!(), |_| Err("locked keychain".into())).is_err());
        assert_eq!(*lk(&cache), *lk(&stored));
    }

    #[test]
    fn privilege_warnings_include_inherited_roles_without_claiming_a_full_audit() {
        assert!(!role_warnings("mysql", &["GRANT FILE, SUPER ON *.* TO user".into()]).is_empty());
        assert!(!role_warnings("mysql", &["GRANT `reader_role`@`%` TO user".into()]).is_empty());
        assert!(role_warnings("mysql", &["GRANT SELECT, SHOW VIEW ON app.* TO user".into()]).is_empty());
        assert!(!role_warnings("postgres", &["privileged".into()]).is_empty());
        assert!(!role_warnings("sqlserver", &["unknown".into()]).is_empty());
    }

    #[test]
    fn new_tokens_are_long_and_unique() {
        let (a, b) = (new_token(), new_token());
        assert_eq!(a.len(), 64);
        assert!(a.bytes().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, b);
    }

    fn entry(conn: &str, sql: &str, error: Option<&str>) -> Activity {
        Activity {
            seq: 0,
            ts_ms: 0,
            client: "test".into(),
            tool: "run_query".into(),
            conn_id: Some(conn.into()),
            sql: Some(sql.into()),
            rows: None,
            ms: 1,
            ok: error.is_none(),
            error: error.map(Into::into),
            masked_cols: 0,
            status: None,
        }
    }

    #[test]
    fn activity_redacts_sql_and_errors() {
        let conn = "activity-redact";
        record(entry(conn, "ALTER USER bob PASSWORD 'hunter2'", Some("near PASSWORD 'hunter2'")));
        let got: Vec<Activity> = activity_since(0).into_iter().filter(|a| a.conn_id.as_deref() == Some(conn)).collect();
        assert_eq!(got.len(), 1);
        let (sql, err) = (got[0].sql.clone().unwrap(), got[0].error.clone().unwrap());
        assert!(!sql.contains("hunter2") && sql.contains("PASSWORD"), "{sql}");
        assert!(!err.contains("hunter2"), "{err}");
        assert!(got[0].seq > 0 && got[0].ts_ms > 0);
    }

    #[test]
    fn activity_keeps_at_most_4_kb_of_sql() {
        let conn = "activity-long";
        let long = format!("SELECT '{}'", "é".repeat(10_000));
        record(entry(conn, &long, None));
        let got: Vec<Activity> = activity_since(0).into_iter().filter(|a| a.conn_id.as_deref() == Some(conn)).collect();
        let sql = got[0].sql.clone().unwrap();
        assert!(sql.len() <= ACTIVITY_SQL_MAX + "…".len(), "{} bytes", sql.len());
        assert!(sql.starts_with("SELECT 'éé") && sql.ends_with('…'));
    }

    #[test]
    fn activity_is_a_bounded_ring_read_after_a_seq() {
        let mut q = VecDeque::new();
        for i in 0..8 {
            push(&mut q, entry("c", &format!("SELECT {i}"), None), 5);
        }
        assert_eq!(q.len(), 5, "capped");
        assert_eq!(q.front().unwrap().sql.as_deref(), Some("SELECT 3"), "the oldest went first");
        assert!(q.iter().collect::<Vec<_>>().windows(2).all(|w| w[0].seq < w[1].seq), "oldest first");
        let mid = q[2].seq;
        let after: Vec<String> = since(&q, mid).into_iter().map(|a| a.sql.unwrap()).collect();
        assert_eq!(after, vec!["SELECT 6", "SELECT 7"]);
        assert_eq!(since(&q, 0).len(), 5);
    }
}
