//! Backup Database (TablePlus parity): `pg_dump` / `mysqldump` run as child processes, the
//! file engines and SQL Server back themselves up with SQL.
//!
//! Every backup is a job in a module-static registry (the `applog` precedent — no managed
//! state): the UI polls `job_status` for the tool's stderr lines and the outcome, and
//! `cancel_job` kills the child. A password only ever reaches a tool through its environment
//! (`PGPASSWORD` / `MYSQL_PWD`), never argv, and is scrubbed from every captured line.

use std::collections::{HashMap, VecDeque};
use std::ffi::OsStr;
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use serde::Serialize;

use crate::drivers::SqlDriver;
use crate::lk;

/// Retained stderr lines per job; older lines fall off the front.
const LINE_CAP: usize = 500;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PgFormat {
    Plain,
    Custom,
}

impl PgFormat {
    pub fn parse(s: Option<&str>) -> Result<PgFormat, String> {
        match s {
            None | Some("custom") => Ok(PgFormat::Custom),
            Some("plain") => Ok(PgFormat::Plain),
            Some(other) => Err(format!("unknown backup format {other}")),
        }
    }
}

/// Where a tool connects: host/port are already the SSH tunnel's local forward when there is
/// one (see `endpoint`).
#[derive(Debug, Clone)]
pub struct Target {
    pub host: String,
    pub port: u16,
    pub user: String,
    pub database: String,
    pub sslmode: String,
}

/// The host/port a tool must connect to: the tunnel's local forward when the connection has
/// one — never the remote host behind the bastion — else the saved host/port.
pub fn endpoint(host: &str, port: u16, tunnel: Option<SocketAddr>) -> (String, u16) {
    match tunnel {
        Some(local) => (local.ip().to_string(), local.port()),
        None => (host.to_string(), port),
    }
}

/// `pg_dump` arguments. Takes no password by design: it travels in `PGPASSWORD`.
///
/// `-d` is a conninfo holding only `dbname`: libpq expands a `-d` value containing `=` as a
/// connection string whose keys override `-h`/`-p`, so a database named `x host=evil` would
/// otherwise send `PGPASSWORD` to `evil`.
pub fn pg_dump_args(host: &str, port: u16, user: &str, db: &str, format: PgFormat, out: &str) -> Vec<String> {
    let fmt = match format {
        PgFormat::Custom => "c",
        PgFormat::Plain => "p",
    };
    [
        "-h", host, "-p", &port.to_string(), "-U", user, "-d", &pg_dbname(db), "-F", fmt, "--no-password",
        "--verbose", "-f", out,
    ]
    .iter()
    .map(|s| s.to_string())
    .collect()
}

/// `-d` for every libpq tool: a conninfo holding only `dbname` (see `pg_dump_args`).
fn pg_dbname(db: &str) -> String {
    format!("dbname='{}'", db.replace('\\', "\\\\").replace('\'', "\\'"))
}

/// `mysqldump` / `mariadb-dump` arguments. Takes no password by design: it travels in
/// `MYSQL_PWD`. `sslmode` is the connection's (Postgres-style) mode; MariaDB's client has no
/// `--ssl-mode`, so `mariadb` switches to its `--ssl` / `--skip-ssl` flags.
pub fn mysqldump_args(
    host: &str,
    port: u16,
    user: &str,
    db: &str,
    out: &str,
    sslmode: &str,
    mariadb: bool,
) -> Vec<String> {
    // `--protocol=TCP`: with `-h localhost` the client would otherwise use the Unix socket —
    // possibly a different server than the one the app is connected to over TCP.
    // `--no-tablespaces`: since 8.0.21 the tablespace dump reads INFORMATION_SCHEMA.FILES, which
    // needs the global PROCESS privilege that managed and least-privilege users don't have.
    let mut a: Vec<String> = [
        "-h", host, "-P", &port.to_string(), "-u", user, "--protocol=TCP", "--single-transaction",
        "--no-tablespaces", "--routines", "--triggers", "--verbose", &format!("--result-file={out}"),
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    a.extend(mysql_ssl_flags(sslmode, mariadb).iter().map(|s| s.to_string()));
    a.push(db.to_string());
    a
}

/// The MySQL client flags for the connection's saved `sslmode`, read as the driver reads it
/// (`connections::mysql_ssl_mode`), so a required or verifying mode means the same to both.
fn mysql_ssl_flags(sslmode: &str, mariadb: bool) -> &'static [&'static str] {
    match (mariadb, crate::connections::mysql_ssl_mode(sslmode)) {
        (false, "DISABLED") => &["--ssl-mode=DISABLED"],
        (false, "REQUIRED") => &["--ssl-mode=REQUIRED"],
        (false, "VERIFY_CA") => &["--ssl-mode=VERIFY_CA"],
        (false, "VERIFY_IDENTITY") => &["--ssl-mode=VERIFY_IDENTITY"],
        (true, "DISABLED") => &["--skip-ssl"],
        (true, "REQUIRED") => &["--ssl"],
        (true, "VERIFY_CA" | "VERIFY_IDENTITY") => &["--ssl", "--ssl-verify-server-cert"],
        // `prefer`/`allow`: the client's own default already prefers TLS.
        _ => &[],
    }
}

/// Replace every occurrence of each non-empty secret with `********`.
pub fn scrub(line: &str, secrets: &[String]) -> String {
    secrets
        .iter()
        .filter(|s| !s.is_empty())
        .fold(line.to_string(), |l, s| l.replace(s.as_str(), "********"))
}

/// Find `name`: the override dir first, then each `PATH` entry, then the usual install
/// locations — a GUI app does not always inherit the shell's `PATH`. Only an executable
/// regular file counts.
pub fn resolve_tool(name: &str, override_dir: Option<&str>) -> Option<PathBuf> {
    let fallbacks = fallback_dirs();
    resolve_tool_in(name, override_dir, std::env::var_os("PATH").as_deref(), &fallbacks)
}

#[cfg(any(target_os = "linux", windows))]
fn versioned_sub_bins(parent: &Path, prefix: &str, bin_subdir: Option<&str>) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(parent) else {
        return Vec::new();
    };
    let mut dirs: Vec<(String, PathBuf)> = entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            if !prefix.is_empty() && !name.starts_with(prefix) {
                return None;
            }
            let p = match bin_subdir {
                Some(sub) => e.path().join(sub),
                None => e.path(),
            };
            p.is_dir().then_some((name, p))
        })
        .collect();
    // Highest version string first (numeric segments compared numerically when possible).
    dirs.sort_by(|a, b| version_key(&b.0).cmp(&version_key(&a.0)).then_with(|| b.0.cmp(&a.0)));
    dirs.into_iter().map(|(_, p)| p).collect()
}

#[cfg(any(target_os = "linux", windows))]
fn version_key(name: &str) -> Vec<u32> {
    name.split(|c: char| !c.is_ascii_digit())
        .filter_map(|part| part.parse::<u32>().ok())
        .collect()
}

#[cfg(target_os = "macos")]
fn fallback_dirs() -> Vec<PathBuf> {
    [
        "/opt/homebrew/bin",
        "/usr/local/bin",
        "/opt/homebrew/opt/libpq/bin",
        "/opt/homebrew/opt/mysql-client/bin",
        "/opt/homebrew/opt/postgresql@18/bin",
        "/opt/homebrew/opt/postgresql@17/bin",
        "/opt/homebrew/opt/postgresql@16/bin",
        "/opt/homebrew/opt/postgresql@15/bin",
        "/opt/homebrew/opt/postgresql@14/bin",
        "/Applications/Postgres.app/Contents/Versions/latest/bin",
        "/usr/local/mysql/bin",
    ]
    .iter()
    .map(PathBuf::from)
    .collect()
}

#[cfg(target_os = "linux")]
fn fallback_dirs() -> Vec<PathBuf> {
    let mut dirs = vec![PathBuf::from("/usr/bin"), PathBuf::from("/usr/local/bin")];
    dirs.extend(versioned_sub_bins(Path::new("/usr/lib/postgresql"), "", Some("bin")));
    dirs.extend(versioned_sub_bins(Path::new("/usr"), "pgsql-", Some("bin")));
    dirs
}

#[cfg(windows)]
fn fallback_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    for var in ["ProgramFiles", "ProgramFiles(x86)"] {
        let Some(root) = std::env::var_os(var).map(PathBuf::from) else {
            continue;
        };
        dirs.extend(versioned_sub_bins(&root.join("PostgreSQL"), "", Some("bin")));
        dirs.extend(versioned_sub_bins(&root.join("MySQL"), "MySQL Server ", Some("bin")));
        dirs.extend(versioned_sub_bins(&root, "MariaDB ", Some("bin")));
    }
    dirs
}

#[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
fn fallback_dirs() -> Vec<PathBuf> {
    Vec::new()
}

fn candidate_names(name: &str, windows: bool) -> Vec<String> {
    if windows && !name.to_ascii_lowercase().ends_with(".exe") {
        vec![format!("{name}.exe"), name.to_string()]
    } else {
        vec![name.to_string()]
    }
}

fn resolve_tool_in(
    name: &str,
    override_dir: Option<&str>,
    path_var: Option<&OsStr>,
    fallbacks: &[PathBuf],
) -> Option<PathBuf> {
    resolve_in(&[name], override_dir, path_var, fallbacks)
}

fn resolve_in(
    names: &[&str],
    override_dir: Option<&str>,
    path_var: Option<&OsStr>,
    fallbacks: &[PathBuf],
) -> Option<PathBuf> {
    let on_path = path_var.map(|p| std::env::split_paths(p).collect::<Vec<_>>()).unwrap_or_default();
    let candidates: Vec<String> = names
        .iter()
        .flat_map(|n| candidate_names(n, cfg!(windows)))
        .collect();
    // Absolute dirs only: an empty or relative entry (`::`, `.`, `bin`) would resolve against
    // the app's working directory. The override is checked by `check_tool_dir` already; this
    // keeps the rule even if a caller forgets.
    override_dir
        .map(PathBuf::from)
        .into_iter()
        .chain(on_path)
        .filter(|d| d.is_absolute())
        .chain(fallbacks.iter().cloned())
        .flat_map(|d| candidates.iter().map(move |n| d.join(n)))
        .find(|p| is_executable(p))
}

#[cfg(unix)]
fn is_executable(p: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(p).map(|m| m.is_file() && m.permissions().mode() & 0o111 != 0).unwrap_or(false)
}

#[cfg(not(unix))]
fn is_executable(p: &Path) -> bool {
    p.is_file()
}

/// The Settings tools folder: blank means none; anything else must be absolute.
pub fn check_tool_dir(dir: Option<&str>) -> Result<Option<&str>, String> {
    match dir.map(str::trim) {
        None | Some("") => Ok(None),
        Some(d) if Path::new(d).is_absolute() => Ok(Some(d)),
        Some(d) => Err(format!("The backup tools folder must be an absolute path (got {d:?})")),
    }
}

// ── job registry ──────────────────────────────────────────────────────────

struct Job {
    lines: VecDeque<String>,
    /// Absolute index of `lines[0]`: lines dropped off the front still count, so a poller's
    /// `after` stays meaningful past the cap.
    first: usize,
    done: Option<Result<(), String>>,
    /// Taken (→ `None`) by the first cancel.
    cancel: Option<tokio::sync::oneshot::Sender<()>>,
    /// False for the SQL-only engines: nothing to kill mid-statement.
    cancellable: bool,
}

static JOBS: OnceLock<Mutex<HashMap<String, Job>>> = OnceLock::new();

fn jobs() -> &'static Mutex<HashMap<String, Job>> {
    JOBS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// What `backup_job` returns: the lines from `after` on, where to poll from next, and — once
/// the job has finished — whether it succeeded.
#[derive(Debug, Serialize)]
pub struct JobStatus {
    pub lines: Vec<String>,
    pub next: usize,
    pub done: bool,
    pub ok: bool,
    pub error: Option<String>,
}

pub fn job_status(job_id: &str, after: usize) -> Result<JobStatus, String> {
    let jobs = lk(jobs());
    let job = jobs.get(job_id).ok_or_else(|| "unknown backup job".to_string())?;
    let skip = after.saturating_sub(job.first);
    Ok(JobStatus {
        lines: job.lines.iter().skip(skip).cloned().collect(),
        next: job.first + job.lines.len(),
        done: job.done.is_some(),
        ok: matches!(job.done, Some(Ok(()))),
        error: job.done.as_ref().and_then(|d| d.as_ref().err().cloned()),
    })
}

/// Ask a running tool job to stop: its child is killed and the job ends `Err("Cancelled")`.
/// A finished job is a no-op; a running SQL-only job cannot be cancelled.
pub fn cancel_job(job_id: &str) -> Result<(), String> {
    let mut jobs = lk(jobs());
    let job = jobs.get_mut(job_id).ok_or_else(|| "unknown backup job".to_string())?;
    if job.done.is_some() {
        return Ok(());
    }
    if !job.cancellable {
        return Err("This backup cannot be cancelled once it has started".into());
    }
    // A second click while the kill is in flight finds the sender already taken: fine.
    if let Some(tx) = job.cancel.take() {
        let _ = tx.send(());
    }
    Ok(())
}

/// Register a new job. Finished jobs are forgotten once there are more than a few dozen, so
/// the registry stays small over a long session.
fn new_job(cancel: Option<tokio::sync::oneshot::Sender<()>>) -> String {
    let id = uuid::Uuid::new_v4().to_string();
    let mut jobs = lk(jobs());
    if jobs.len() >= 32 {
        jobs.retain(|_, j| j.done.is_none());
    }
    let cancellable = cancel.is_some();
    jobs.insert(id.clone(), Job { lines: VecDeque::new(), first: 0, done: None, cancel, cancellable });
    id
}

fn push_line(job_id: &str, line: String) {
    if let Some(j) = lk(jobs()).get_mut(job_id) {
        j.lines.push_back(line);
        if j.lines.len() > LINE_CAP {
            j.lines.pop_front();
            j.first += 1;
        }
    }
}

fn finish(job_id: &str, res: Result<(), String>) {
    if let Some(j) = lk(jobs()).get_mut(job_id) {
        j.done = Some(res);
        j.cancel = None;
    }
}

/// The env vars whose values are secrets, scrubbed from captured output.
const SECRET_ENV: &[&str] = &["PGPASSWORD", "MYSQL_PWD"];

/// Run `bin args` as a job. `env` carries the password (never argv); the values of
/// `PGPASSWORD` / `MYSQL_PWD` are scrubbed from every stderr line. `partial` (the output file)
/// is removed when the tool fails or is cancelled, so a half-written dump never looks like a
/// backup. Must be called inside a tokio runtime.
pub fn spawn_tool(
    bin: &Path,
    args: Vec<String>,
    env: Vec<(&'static str, String)>,
    stdin: Option<std::fs::File>,
    partial: Option<PathBuf>,
) -> Result<String, String> {
    use std::process::Stdio;
    let secrets: Vec<String> =
        env.iter().filter(|(k, _)| SECRET_ENV.contains(k)).map(|(_, v)| v.clone()).collect();
    let mut cmd = tokio::process::Command::new(bin);
    // A password var inherited from the app's own environment must not silently apply when
    // this connection has none stored: only what `env` passes reaches the tool.
    for key in SECRET_ENV {
        if !env.iter().any(|(k, _)| k == key) {
            cmd.env_remove(key);
        }
    }
    cmd.args(&args)
        .envs(env)
        .stdin(stdin.map(Stdio::from).unwrap_or_else(Stdio::null))
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    let mut child = cmd.spawn().map_err(|e| format!("{}: {e}", bin.display()))?;
    let stderr = child.stderr.take();
    let name = bin.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let (tx, rx) = tokio::sync::oneshot::channel();
    let id = new_job(Some(tx));
    let job = id.clone();
    tokio::spawn(async move {
        let reader = tokio::spawn(read_lines(job.clone(), stderr, secrets));
        let res = tokio::select! {
            st = child.wait() => match st {
                Ok(s) if s.success() => Ok(()),
                Ok(s) => Err(format!("{name} failed ({s})")),
                Err(e) => Err(format!("{name}: {e}")),
            },
            _ = rx => {
                let _ = child.kill().await;
                Err("Cancelled".to_string())
            }
        };
        // The last lines usually say why it failed. Bounded: a grandchild could hold the pipe.
        let _ = tokio::time::timeout(std::time::Duration::from_secs(2), reader).await;
        if res.is_err() {
            if let Some(p) = partial {
                let _ = std::fs::remove_file(p);
            }
        }
        finish(&job, res);
    });
    Ok(id)
}

/// Longest line kept, after scrubbing (so a cut can't leave half a password behind).
const LINE_MAX: usize = 2000;

/// Stream `stderr` into the job line by line — lossily, so a non-UTF-8 byte cannot stop the
/// reader and leave the child blocked on a full pipe.
async fn read_lines(job: String, stderr: Option<tokio::process::ChildStderr>, secrets: Vec<String>) {
    use tokio::io::AsyncBufReadExt;
    let Some(stderr) = stderr else { return };
    let mut r = tokio::io::BufReader::new(stderr);
    let mut buf = Vec::new();
    loop {
        buf.clear();
        match r.read_until(b'\n', &mut buf).await {
            Ok(0) | Err(_) => break,
            Ok(_) => {
                let raw = String::from_utf8_lossy(&buf);
                let mut line = scrub(raw.trim_end(), &secrets);
                if line.len() > LINE_MAX {
                    let cut = (0..=LINE_MAX).rev().find(|&i| line.is_char_boundary(i)).unwrap_or(0);
                    line.truncate(cut);
                }
                push_line(&job, line);
            }
        }
    }
}

/// Run a future as a job (the SQL-only engines). Not cancellable.
pub fn spawn_future<F>(fut: F) -> String
where
    F: std::future::Future<Output = Result<(), String>> + Send + 'static,
{
    let id = new_job(None);
    let job = id.clone();
    tokio::spawn(async move {
        let res = fut.await;
        finish(&job, res);
    });
    id
}

// ── per engine ────────────────────────────────────────────────────────────

/// SQLite: `VACUUM INTO` writes a compacted copy (the target must not exist).
pub fn sqlite_backup_sql(path: &str) -> String {
    format!("VACUUM INTO {}", lit(path))
}

/// A single-quoted SQL string literal (`'` doubled).
fn lit(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

/// DuckDB: attach an empty file and copy the whole current database into it. A stale
/// `tiq_bk` from a failed run is detached first.
pub fn duckdb_backup_sql(database: &str, path: &str) -> String {
    format!(
        "DETACH DATABASE IF EXISTS tiq_bk; ATTACH {} AS tiq_bk; COPY FROM DATABASE \"{}\" TO tiq_bk; DETACH tiq_bk;",
        lit(path),
        database.replace('"', "\"\"")
    )
}

/// SQL Server: a copy-only full backup to a path ON THE SERVER.
pub fn mssql_backup_sql(database: &str, path: &str) -> String {
    format!(
        "BACKUP DATABASE [{}] TO DISK = N{} WITH COPY_ONLY, INIT",
        database.replace(']', "]]"),
        lit(path)
    )
}

/// True when both paths name the same existing file.
pub fn same_file(a: &Path, b: &Path) -> bool {
    matches!((std::fs::canonicalize(a), std::fs::canonicalize(b)), (Ok(x), Ok(y)) if x == y)
}

/// Back up through the engine's own SQL (SQLite, DuckDB, SQL Server). For the file engines
/// `database` is the connection's file; for SQL Server it is the database to back up.
pub async fn sql_backup(drv: Arc<dyn SqlDriver>, engine: &str, database: &str, path: &str) -> Result<(), String> {
    let err = |e: crate::drivers::DriverError| e.to_string();
    match engine {
        "sqlserver" => {
            drv.run_script(&mssql_backup_sql(database, path)).await.map_err(err)?;
        }
        "sqlite" | "duckdb" => {
            if same_file(Path::new(database), Path::new(path)) {
                return Err("A database cannot be backed up onto itself — choose another file".into());
            }
            // The user confirmed replacing it; `VACUUM INTO` and `ATTACH` both need it gone
            // (ATTACH would otherwise merge into whatever database the file already holds).
            match std::fs::remove_file(path) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(format!("{path}: {e}")),
                _ => {}
            }
            let res = if engine == "sqlite" {
                drv.run_script(&sqlite_backup_sql(path)).await.map_err(err)
            } else {
                match duckdb_current_database(drv.as_ref()).await {
                    Ok(name) => drv.run_script(&duckdb_backup_sql(&name, path)).await.map_err(err),
                    Err(e) => Err(e),
                }
            };
            if let Err(e) = res {
                if engine == "duckdb" {
                    let _ = drv.run_script("DETACH DATABASE IF EXISTS tiq_bk").await;
                }
                let _ = std::fs::remove_file(path);
                return Err(e);
            }
        }
        _ => return Err(UNSUPPORTED.into()),
    }
    Ok(())
}

const UNSUPPORTED: &str = "Backup is not supported for this engine";

async fn duckdb_current_database(drv: &dyn SqlDriver) -> Result<String, String> {
    let r = drv.run_query("SELECT current_database()", 1).await.map_err(|e| e.to_string())?;
    if r.batch.num_rows() == 0 || r.batch.num_columns() == 0 {
        return Err("DuckDB reported no current database".into());
    }
    arrow::util::display::array_value_to_string(r.batch.column(0), 0).map_err(|e| e.to_string())
}

fn missing(tool: &str, pkg: &str) -> String {
    #[cfg(target_os = "macos")]
    {
        format!(
            "{tool} was not found. Install it (e.g. `brew install {pkg}`) or set its folder in \
             Settings → Backup tools."
        )
    }
    #[cfg(target_os = "linux")]
    {
        let hint = match pkg {
            "libpq" => "postgresql-client",
            "mysql-client" => "mysql-client",
            other => other,
        };
        format!(
            "{tool} was not found. Install it with your package manager (e.g. `{hint}`) or set its \
             folder in Settings → Backup tools."
        )
    }
    #[cfg(windows)]
    {
        let _ = pkg;
        format!(
            "{tool} was not found. Install the PostgreSQL or MySQL/MariaDB client tools or set \
             their bin folder in Settings → Backup tools."
        )
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
    {
        format!("{tool} was not found. Install {pkg} or set its folder in Settings → Backup tools.")
    }
}

/// Start `pg_dump` / `mysqldump` (or `mariadb-dump`) against `t` as a job.
pub async fn tool_backup(
    engine: &str,
    t: &Target,
    password: &str,
    format: PgFormat,
    out: &str,
    tool_dir: Option<&str>,
) -> Result<String, String> {
    let tool_dir = check_tool_dir(tool_dir)?;
    let partial = Some(PathBuf::from(out));
    match engine {
        "postgres" => {
            let bin = resolve_tool("pg_dump", tool_dir).ok_or_else(|| missing("pg_dump", "libpq"))?;
            let mut env = vec![("PGSSLMODE", t.sslmode.clone())];
            if !password.is_empty() {
                env.push(("PGPASSWORD", password.to_string()));
            }
            let args = pg_dump_args(&t.host, t.port, &t.user, &t.database, format, out);
            spawn_tool(&bin, args, env, None, partial)
        }
        "mysql" => {
            // The database is mysqldump's positional argument: a leading `-` would be an option.
            if t.database.is_empty() || t.database.starts_with('-') {
                return Err(format!("cannot back up a database named {:?}", t.database));
            }
            let bin = resolve_first(&["mysqldump", "mariadb-dump"], tool_dir)
                .ok_or_else(|| missing("mysqldump", "mysql-client"))?;
            // MariaDB's client (also installed as `mysqldump`) has no `--ssl-mode`.
            let mariadb = tool_version(&bin).await.is_some_and(|v| v.contains("MariaDB"));
            let env = if password.is_empty() { vec![] } else { vec![("MYSQL_PWD", password.to_string())] };
            let args = mysqldump_args(&t.host, t.port, &t.user, &t.database, out, &t.sslmode, mariadb);
            spawn_tool(&bin, args, env, None, partial)
        }
        _ => Err(UNSUPPORTED.into()),
    }
}

/// The first of `names` found, trying every name in a directory before moving to the next —
/// so an override dir holding only `mariadb-dump` still beats a `mysqldump` on `PATH`.
fn resolve_first(names: &[&str], override_dir: Option<&str>) -> Option<PathBuf> {
    let fallbacks = fallback_dirs();
    resolve_in(names, override_dir, std::env::var_os("PATH").as_deref(), &fallbacks)
}

/// First line of `bin --version` (5s budget).
async fn tool_version(bin: &Path) -> Option<String> {
    let mut cmd = tokio::process::Command::new(bin);
    cmd.arg("--version")
        .stdin(std::process::Stdio::null())
        .kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    let out = tokio::time::timeout(std::time::Duration::from_secs(5), cmd.output())
        .await
        .ok()?
        .ok()?;
    let text = String::from_utf8_lossy(if out.stdout.is_empty() { &out.stderr } else { &out.stdout }).into_owned();
    text.lines().map(str::trim).find(|l| !l.is_empty()).map(str::to_string)
}

#[derive(Debug, Serialize)]
pub struct ToolInfo {
    pub name: String,
    pub path: Option<String>,
    pub version: Option<String>,
}

/// Every client tool backup/restore can use, found or not, with its `--version` line.
pub async fn detect(override_dir: Option<&str>) -> Result<Vec<ToolInfo>, String> {
    let override_dir = check_tool_dir(override_dir)?;
    let mut out = Vec::new();
    for name in ["pg_dump", "pg_restore", "psql", "mysqldump", "mysql", "mariadb-dump", "mariadb"] {
        let path = resolve_tool(name, override_dir);
        let version = match &path {
            Some(p) => tool_version(p).await,
            None => None,
        };
        out.push(ToolInfo {
            name: name.into(),
            path: path.map(|p| p.to_string_lossy().into_owned()),
            version,
        });
    }
    Ok(out)
}

// ── Restore Database ──────────────────────────────────────────────────────

/// Restore is destructive: the name the user typed must be exactly the database it replaces.
/// Checked first, before anything is looked up, read or closed.
pub fn check_confirm(database: &str, confirm: &str) -> Result<(), String> {
    if database.is_empty() {
        return Err("no database to restore".into());
    }
    if confirm != database {
        return Err(format!("The typed name does not match {database:?} — nothing was restored"));
    }
    Ok(())
}

/// SQL Server: take the database to single-user (dropping everyone else), restore over it,
/// then reopen it. One batch; `USE master` first so this session isn't the one in the way.
/// A failed RESTORE goes back to multi-user before the error is rethrown.
pub fn mssql_restore_sql(database: &str, path: &str) -> String {
    let db = format!("[{}]", database.replace(']', "]]"));
    format!(
        "USE master; ALTER DATABASE {db} SET SINGLE_USER WITH ROLLBACK IMMEDIATE; \
         BEGIN TRY RESTORE DATABASE {db} FROM DISK = N{} WITH REPLACE; END TRY \
         BEGIN CATCH ALTER DATABASE {db} SET MULTI_USER; THROW; END CATCH; \
         ALTER DATABASE {db} SET MULTI_USER; USE {db};",
        lit(path)
    )
}

/// SQL Server: the backup's header — which database it is a backup of.
pub fn mssql_headeronly_sql(path: &str) -> String {
    format!("RESTORE HEADERONLY FROM DISK = N{}", lit(path))
}

/// Stream `path` line by line (lossily: a dump need not be UTF-8), stopping at the first
/// line `f` flags. Returns `line N: <what f said>`.
fn scan_lines(path: &Path, mut f: impl FnMut(&str) -> Option<String>) -> Result<Option<String>, String> {
    use std::io::BufRead;
    let file = std::fs::File::open(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let mut r = std::io::BufReader::new(file);
    let mut buf = Vec::new();
    for n in 1.. {
        buf.clear();
        match r.read_until(b'\n', &mut buf) {
            Ok(0) => break,
            Ok(_) => {
                if let Some(what) = f(&String::from_utf8_lossy(&buf)) {
                    return Ok(Some(format!("line {n}: {what}")));
                }
            }
            Err(e) => return Err(format!("{}: {e}", path.display())),
        }
    }
    Ok(None)
}

/// Find database-switch, include and shell meta-commands anywhere psql accepts them,
/// including after SQL or another meta-command on the same line. Stream the file, keeping
/// SQL lexical state across lines and treating COPY payloads as data. This is a check for
/// these specific client commands, not a sandbox for arbitrary SQL or psql scripts.
pub fn psql_forbidden_meta(path: &Path) -> Result<Option<String>, String> {
    let mut scans = vec![PgMetaScan::new()];
    scan_lines(path, |line| {
        let mut pending: Vec<_> = std::mem::take(&mut scans).into_iter().map(|s| (0, s)).collect();
        while let Some((at, _)) = pending.iter().enumerate().min_by_key(|(_, (offset, _))| offset) {
            let (offset, mut scan) = pending.remove(at);
            let next = match scan.advance(line, offset, &mut pending) {
                Ok(next) => next,
                Err(command) => return Some(command),
            };
            if next == line.len() {
                if !scans.contains(&scan) {
                    scans.push(scan);
                }
            } else if !pending.contains(&(next, scan.clone())) {
                pending.push((next, scan));
            }
            // A script may change standard_conforming_strings between queries. Keep both
            // quote interpretations, merging when they meet, rather than guessing that
            // setting. Bound ambiguous input without buffering the whole dump.
            if scans.len() + pending.len() > 64 {
                return Some("ambiguous SQL quoting; use explicit E'...' escape strings".into());
            }
        }
        None
    })
}

#[derive(Clone, PartialEq, Eq)]
enum PgMetaState {
    Code,
    Quote { quote: u8, escapes: bool },
    Dollar(Vec<u8>),
    Comment(usize),
}

/// Only lexical context and COPY FROM STDIN framing are needed here. No SQL is executed
/// or rewritten; command names and the three COPY keywords are the only tokens inspected.
#[derive(Clone, PartialEq, Eq)]
struct PgMetaScan {
    state: PgMetaState,
    meta: bool,
    copy_data: bool,
    copy_statement: Option<bool>,
    previous_from: bool,
    copy_stdin: bool,
    parens: usize,
}

impl PgMetaScan {
    fn new() -> Self {
        Self {
            state: PgMetaState::Code,
            meta: false,
            copy_data: false,
            copy_statement: None,
            previous_from: false,
            copy_stdin: false,
            parens: 0,
        }
    }

    fn end_statement(&mut self) {
        self.copy_data = self.copy_stdin;
        self.copy_statement = None;
        self.previous_from = false;
        self.copy_stdin = false;
        self.parens = 0;
    }

    /// Advance to a quote boundary or line end, where equivalent interpretations merge.
    /// Ordinary strings fork because their escape setting is session-dependent; explicit
    /// E-strings and meta-command arguments have fixed escaping rules.
    fn advance(&mut self, line: &str, start: usize, pending: &mut Vec<(usize, Self)>) -> Result<usize, String> {
        let b = line.as_bytes();
        if start == 0 && self.copy_data && line.trim_end_matches(['\r', '\n']) == "\\." {
            self.copy_data = false;
            return Ok(b.len());
        }
        let mut i = start;
        while i < b.len() {
            // pg_dump escapes every payload backslash. Ignore pairs, but still refuse a
            // raw forbidden command: conditional psql scripts might skip the COPY itself.
            if !self.copy_data {
                match &mut self.state {
                    PgMetaState::Quote { quote, escapes } => {
                        if (*escapes && b[i] == b'\\') || (b[i] == *quote && b.get(i + 1) == Some(quote)) {
                            i = (i + 2).min(b.len());
                        } else {
                            if b[i] == *quote {
                                self.state = PgMetaState::Code;
                                // At EOF, still run meta-command line cleanup below.
                                if i + 1 < b.len() {
                                    return Ok(i + 1);
                                }
                            }
                            i += 1;
                        }
                        continue;
                    }
                    PgMetaState::Dollar(tag) => {
                        if b[i..].starts_with(tag) {
                            i += tag.len();
                            self.state = PgMetaState::Code;
                        } else {
                            i += 1;
                        }
                        continue;
                    }
                    PgMetaState::Comment(depth) => {
                        if b[i..].starts_with(b"/*") {
                            *depth += 1;
                            i += 2;
                        } else if b[i..].starts_with(b"*/") {
                            *depth -= 1;
                            if *depth == 0 {
                                self.state = PgMetaState::Code;
                            }
                            i += 2;
                        } else {
                            i += 1;
                        }
                        continue;
                    }
                    PgMetaState::Code => {}
                }
            }
            if b[i] == b'\\' {
                if b.get(i + 1) == Some(&b'\\') {
                    self.meta = false; // psql's separator resumes SQL parsing.
                    i += 2;
                    continue;
                }
                let start = i + 1;
                let mut end = start;
                while end < b.len() && !b[end].is_ascii_whitespace() && b[end] != b'\\' {
                    end += 1;
                }
                let command = &line[start..end];
                if command.starts_with('!')
                    || matches!(command, "c" | "connect" | "i" | "ir" | "include" | "include_relative")
                {
                    return Err(if command.starts_with('!') { "\\!".into() } else { format!("\\{command}") });
                }
                if !self.copy_data {
                    self.meta = true;
                    if command == "copy" {
                        self.copy_statement = Some(true);
                        self.previous_from = false;
                        self.copy_stdin = false;
                        self.parens = 0;
                    }
                }
                i = end;
                continue;
            }
            if self.copy_data {
                i += 1;
                continue;
            }
            if i == 0 && b.starts_with(b"\xef\xbb\xbf") {
                i += 3;
                continue;
            }
            if !self.meta && b[i..].starts_with(b"--") {
                break;
            }
            if !self.meta && b[i..].starts_with(b"/*") {
                self.state = PgMetaState::Comment(1);
                i += 2;
                continue;
            }
            if matches!(b[i], b'\'' | b'"') {
                let e_string = i > 0 && matches!(b[i - 1], b'e' | b'E') && (i == 1 || !pg_meta_ident(b[i - 2]));
                self.state = PgMetaState::Quote { quote: b[i], escapes: b[i] == b'\'' && (self.meta || e_string) };
                if b[i] == b'\'' && !self.meta && !e_string {
                    let mut escaped = self.clone();
                    escaped.state = PgMetaState::Quote { quote: b'\'', escapes: true };
                    pending.push((i + 1, escaped));
                }
                i += 1;
                continue;
            }
            if !self.meta && b[i] == b'$' {
                let mut end = i + 1;
                while end < b.len()
                    && (b[end].is_ascii_alphabetic()
                        || b[end] == b'_'
                        || b[end] >= 0x80
                        || (end > i + 1 && b[end].is_ascii_digit()))
                {
                    end += 1;
                }
                if b.get(end) == Some(&b'$') {
                    self.state = PgMetaState::Dollar(b[i..=end].to_vec());
                    i = end + 1;
                    continue;
                }
            }
            if pg_meta_ident(b[i]) {
                let start = i;
                while i < b.len() && pg_meta_ident(b[i]) {
                    i += 1;
                }
                let word = &b[start..i];
                if self.meta && self.copy_statement != Some(true) {
                    continue;
                }
                let copy = *self.copy_statement.get_or_insert_with(|| !self.meta && word.eq_ignore_ascii_case(b"copy"));
                if copy && self.parens == 0 {
                    self.copy_stdin |= self.previous_from && word.eq_ignore_ascii_case(b"stdin");
                    self.previous_from = word.eq_ignore_ascii_case(b"from");
                }
                continue;
            }
            match b[i] {
                b'(' => self.parens += 1,
                b')' => self.parens = self.parens.saturating_sub(1),
                b';' if !self.meta => self.end_statement(),
                _ => {}
            }
            i += 1;
        }
        // Meta-command arguments cannot continue past a newline, even with an open quote.
        if self.meta {
            if self.copy_stdin {
                self.end_statement();
            }
            self.meta = false;
            self.state = PgMetaState::Code;
        }
        Ok(b.len())
    }
}

fn pg_meta_ident(b: u8) -> bool {
    b.is_ascii_alphanumeric() || matches!(b, b'_' | b'$') || b >= 0x80
}

/// A token of a MySQL script, as the database-switch scan sees it.
#[derive(Debug, Clone)]
enum MyTok {
    /// An unquoted word (keyword or name).
    Word(String),
    /// A `backtick`-quoted name, or a string literal.
    Quoted(String),
    Dot,
    Other,
}

/// Where the MySQL scanner is inside the script.
#[derive(Debug, Clone, Copy, PartialEq)]
enum MySt {
    Code,
    Word,
    Quoted(u8),
    QuotedEsc(u8),
    QuotedEnd(u8),
    LineComment,
    BlockComment,
    BlockCommentStar,
    Slash,
    SlashStar,
    SlashStarM,
    VersionDigits,
    Star,
    Dash,
    Dash2,
    Backslash,
}

enum Verdict {
    Pending,
    Fine,
    Refuse(String),
}

fn is_my_word(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_' || b == b'$' || b >= 0x80
}

/// A streaming, quote- and comment-aware scan of a MySQL script for anything that would reach
/// a database other than `target`. Versioned comments (`/*!40000 … */`, MariaDB's `/*M!…*/`)
/// are code, as the server treats them. A statement is checked from its start (after `;`)
/// AND from the first token of every line, so a line-based client command or a custom
/// `DELIMITER` can't slip past; that errs towards refusing.
struct MyScan<'a> {
    target: &'a str,
    st: MySt,
    versioned: bool,
    text: Vec<u8>,
    line: usize,
    /// The heads of statements (and lines) still being read, each until it is known whether
    /// it names a database.
    heads: Vec<Vec<MyTok>>,
    qualifier: Option<MyTok>,
}

impl<'a> MyScan<'a> {
    fn new(target: &'a str) -> Self {
        MyScan { target, st: MySt::Code, versioned: false, text: Vec::new(), line: 1, heads: vec![vec![]], qualifier: None }
    }

    fn refuse(&self, what: String) -> Option<String> {
        Some(format!("line {}: {what}", self.line))
    }

    /// Does the head of a statement name another database? `done`: the statement ended.
    fn verdict(&self, toks: &[MyTok], done: bool) -> Verdict {
        let wait = |what: &str| {
            if done {
                Verdict::Refuse(format!("{what} without a database name"))
            } else {
                Verdict::Pending
            }
        };
        let kw = |t: Option<&MyTok>, k: &str| matches!(t, Some(MyTok::Word(w)) if w.eq_ignore_ascii_case(k));
        let named = |t: &MyTok, what: &str| match t {
            MyTok::Word(n) | MyTok::Quoted(n) if n == self.target => Verdict::Fine,
            MyTok::Word(n) | MyTok::Quoted(n) => Verdict::Refuse(format!("{what} `{n}`")),
            MyTok::Other | MyTok::Dot => Verdict::Refuse(format!("{what} with an unreadable database name")),
        };
        let first = match toks.first() {
            None => return Verdict::Pending,
            Some(MyTok::Word(w)) => w.to_ascii_uppercase(),
            Some(_) => return Verdict::Fine,
        };
        match first.as_str() {
            "USE" => match toks.get(1) {
                None => wait("USE"),
                Some(t) => named(t, "USE"),
            },
            // mysql client commands: reconnect elsewhere, run another file, a shell.
            "CONNECT" | "SOURCE" | "SYSTEM" => Verdict::Refuse(format!("the mysql client command {first}")),
            "DROP" | "CREATE" | "ALTER" => {
                let what = match toks.get(1) {
                    None => return if done { Verdict::Fine } else { Verdict::Pending },
                    Some(MyTok::Word(w)) if w.eq_ignore_ascii_case("DATABASE") || w.eq_ignore_ascii_case("SCHEMA") => {
                        format!("{first} {}", w.to_ascii_uppercase())
                    }
                    Some(_) => return Verdict::Fine,
                };
                let mut i = 2;
                if kw(toks.get(i), "IF") {
                    i += 1;
                    if kw(toks.get(i), "NOT") {
                        i += 1;
                    }
                    match toks.get(i) {
                        None => return wait(&what),
                        Some(_) if kw(toks.get(i), "EXISTS") => i += 1,
                        Some(_) => return Verdict::Refuse(format!("{what} with an unreadable database name")),
                    }
                }
                match toks.get(i) {
                    None => wait(&what),
                    Some(t) => named(t, &what),
                }
            }
            _ => Verdict::Fine,
        }
    }

    /// Feed a token to every open head.
    fn token(&mut self, t: MyTok) -> Option<String> {
        // A restore dump has no need to name a foreign database. Be conservative about
        // aliases too: resolving arbitrary SQL aliases/routines is not a security boundary.
        if matches!(t, MyTok::Dot) {
            if let Some(MyTok::Word(name) | MyTok::Quoted(name)) = &self.qualifier {
                let decimal = matches!(&self.qualifier, Some(MyTok::Word(_)))
                    && !name.is_empty() && name.bytes().all(|b| b.is_ascii_digit());
                if name != self.target && !decimal {
                    return self.refuse(format!("qualified name outside the target database: `{name}`"));
                }
            }
        }
        self.qualifier = match &t {
            MyTok::Word(_) | MyTok::Quoted(_) => Some(t.clone()),
            _ => None,
        };
        let mut heads = std::mem::take(&mut self.heads);
        let mut refused = None;
        heads.retain_mut(|h| {
            h.push(t.clone());
            match self.verdict(h, false) {
                Verdict::Pending => true,
                Verdict::Fine => false,
                Verdict::Refuse(w) => {
                    refused.get_or_insert(w);
                    false
                }
            }
        });
        self.heads = heads;
        refused.and_then(|w| self.refuse(w))
    }

    /// A new head begins (a statement, or a line).
    fn open_head(&mut self) {
        if self.heads.last().is_none_or(|h| !h.is_empty()) {
            self.heads.push(Vec::new());
        }
    }

    /// The statement ended: whatever is still undecided is decided now.
    fn end_statement(&mut self) -> Option<String> {
        self.qualifier = None;
        for h in std::mem::take(&mut self.heads) {
            if let Verdict::Refuse(w) = self.verdict(&h, true) {
                return self.refuse(w);
            }
        }
        self.open_head();
        None
    }

    /// Keep a word's or quoted name's bytes only while some statement head could use them —
    /// never a whole INSERT's multi-megabyte string literal.
    fn keep(&mut self, b: u8) {
        // Keep bounded identifiers for qualifier checks even after the statement head.
        // Large INSERT literals are not retained once the head is decided.
        if (!self.heads.is_empty() || !matches!(self.st, MySt::Quoted(b'\'') | MySt::QuotedEsc(b'\''))) && self.text.len() < 512 {
            self.text.push(b);
        }
    }

    fn take_text(&mut self) -> String {
        String::from_utf8_lossy(&std::mem::take(&mut self.text)).into_owned()
    }

    fn byte(&mut self, b: u8) -> Option<String> {
        loop {
            match self.st {
                MySt::Code => {
                    match b {
                        b'\n' => {
                            self.line += 1;
                            self.open_head();
                        }
                        _ if is_my_word(b) => {
                            self.keep(b);
                            self.st = MySt::Word;
                        }
                        b'\'' | b'"' | b'`' => self.st = MySt::Quoted(b),
                        b'#' => self.st = MySt::LineComment,
                        b'-' => self.st = MySt::Dash,
                        b'/' => self.st = MySt::Slash,
                        b'*' if self.versioned => self.st = MySt::Star,
                        b'\\' => self.st = MySt::Backslash,
                        b';' => return self.end_statement(),
                        b'.' => return self.token(MyTok::Dot),
                        _ if b.is_ascii_whitespace() => {}
                        _ => return self.token(MyTok::Other),
                    }
                    return None;
                }
                MySt::Word => {
                    if is_my_word(b) {
                        self.keep(b);
                        return None;
                    }
                    self.st = MySt::Code;
                    let w = self.take_text();
                    if let Some(r) = self.token(MyTok::Word(w)) {
                        return Some(r);
                    }
                }
                MySt::Quoted(q) => {
                    if b == b'\n' {
                        self.line += 1;
                    }
                    if b == q {
                        self.st = MySt::QuotedEnd(q);
                    } else if b == b'\\' && q != b'`' {
                        self.st = MySt::QuotedEsc(q);
                    } else {
                        self.keep(b);
                    }
                    return None;
                }
                MySt::QuotedEsc(q) => {
                    if b == b'\n' {
                        self.line += 1;
                    }
                    self.keep(b);
                    self.st = MySt::Quoted(q);
                    return None;
                }
                MySt::QuotedEnd(q) => {
                    if b == q {
                        // A doubled quote is the quote itself.
                        self.keep(q);
                        self.st = MySt::Quoted(q);
                        return None;
                    }
                    self.st = MySt::Code;
                    let t = self.take_text();
                    if let Some(r) = self.token(MyTok::Quoted(t)) {
                        return Some(r);
                    }
                }
                MySt::LineComment => {
                    if b != b'\n' {
                        return None;
                    }
                    self.st = MySt::Code;
                }
                MySt::BlockComment => {
                    if b == b'\n' {
                        self.line += 1;
                    }
                    if b == b'*' {
                        self.st = MySt::BlockCommentStar;
                    }
                    return None;
                }
                MySt::BlockCommentStar => {
                    self.st = match b {
                        b'/' => MySt::Code,
                        b'*' => MySt::BlockCommentStar,
                        _ => {
                            if b == b'\n' {
                                self.line += 1;
                            }
                            MySt::BlockComment
                        }
                    };
                    return None;
                }
                MySt::Slash => {
                    if b == b'*' {
                        self.st = MySt::SlashStar;
                        return None;
                    }
                    self.st = MySt::Code;
                    if let Some(r) = self.token(MyTok::Other) {
                        return Some(r);
                    }
                }
                MySt::SlashStar => match b {
                    // `/*!NNNNN code */`: the server runs the code.
                    b'!' => {
                        self.versioned = true;
                        self.st = MySt::VersionDigits;
                        return None;
                    }
                    b'M' => {
                        self.st = MySt::SlashStarM;
                        return None;
                    }
                    _ => self.st = MySt::BlockComment,
                },
                MySt::SlashStarM => {
                    if b == b'!' {
                        self.versioned = true;
                        self.st = MySt::VersionDigits;
                        return None;
                    }
                    self.st = MySt::BlockComment;
                }
                MySt::VersionDigits => {
                    if b.is_ascii_digit() {
                        return None;
                    }
                    self.st = MySt::Code;
                }
                MySt::Star => {
                    self.st = MySt::Code;
                    if b == b'/' {
                        self.versioned = false;
                        return None;
                    }
                    if let Some(r) = self.token(MyTok::Other) {
                        return Some(r);
                    }
                }
                MySt::Dash => {
                    if b == b'-' {
                        self.st = MySt::Dash2;
                        return None;
                    }
                    self.st = MySt::Code;
                    if let Some(r) = self.token(MyTok::Other) {
                        return Some(r);
                    }
                }
                MySt::Dash2 => {
                    // `-- ` needs whitespace (or a control char) after it to be a comment.
                    if b.is_ascii_whitespace() || b.is_ascii_control() {
                        self.st = MySt::LineComment;
                    } else {
                        self.st = MySt::Code;
                        if let Some(r) = self.token(MyTok::Other).or_else(|| self.token(MyTok::Other)) {
                            return Some(r);
                        }
                    }
                }
                MySt::Backslash => {
                    self.st = MySt::Code;
                    return match b {
                        // The mysql client's `\u db`, `\r db`, `\. file`, `\! cmd`.
                        b'u' | b'r' | b'.' | b'!' => self.refuse(format!("the mysql client command \\{}", b as char)),
                        // `\g` / `\G` end a statement like `;`.
                        b'g' | b'G' => self.end_statement(),
                        _ => self.token(MyTok::Other),
                    };
                }
            }
        }
    }

    /// End of file: a last word or name, then the last statement.
    fn finish(&mut self) -> Option<String> {
        let last = match self.st {
            MySt::Word => Some(MyTok::Word(self.take_text())),
            MySt::QuotedEnd(_) => Some(MyTok::Quoted(self.take_text())),
            _ => None,
        };
        if let Some(r) = last.and_then(|t| self.token(t)) {
            return Some(r);
        }
        self.end_statement()
    }
}

/// The first statement in a MySQL restore file that creates, drops or switches to a database
/// other than `target` (`DROP`/`CREATE DATABASE|SCHEMA`, `USE`), or a mysql client command
/// that reconnects, runs another file or a shell. `--one-database` does not stop these:
/// `DROP DATABASE other` runs while `target` is still the default. Streams the file.
pub fn mysql_foreign_database(path: &Path, target: &str) -> Result<Option<String>, String> {
    use std::io::BufRead;
    let file = std::fs::File::open(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let mut r = std::io::BufReader::with_capacity(1 << 16, file);
    let mut scan = MyScan::new(target);
    loop {
        let buf = r.fill_buf().map_err(|e| format!("{}: {e}", path.display()))?;
        if buf.is_empty() {
            return Ok(scan.finish());
        }
        let n = buf.len();
        for &b in buf {
            if let Some(found) = scan.byte(b) {
                return Ok(Some(found));
            }
        }
        r.consume(n);
    }
}

/// What a file engine's backup must look like: the magic bytes at their offset, and the
/// journal files beside the database that belong to it.
fn file_kind(engine: &str) -> Option<(usize, &'static [u8], &'static [&'static str], &'static str)> {
    match engine {
        "sqlite" => Some((0, b"SQLite format 3\0", &["-wal", "-shm", "-journal"], "SQLite")),
        "duckdb" => Some((8, b"DUCK", &[".wal"], "DuckDB")),
        _ => None,
    }
}

/// SQLite / DuckDB: everything that can be known before the session is touched — there is a
/// file to restore into, and the backup is that engine's database (the wrong kind of file
/// would replace the database with one that cannot open).
pub fn check_file_backup(engine: &str, db_path: &str, backup: &str) -> Result<(), String> {
    if db_path.is_empty() || db_path == ":memory:" {
        return Err("An in-memory database has no file to restore into".into());
    }
    let (offset, magic, _, kind) = file_kind(engine).ok_or(RESTORE_UNSUPPORTED)?;
    if !starts_with(Path::new(backup), offset, magic)? {
        return Err(format!("{backup} is not a {kind} database — nothing was restored"));
    }
    Ok(())
}

/// True when `path` is a `pg_dump` custom-format archive (it starts with `PGDMP`); anything
/// else is treated as plain SQL for `psql`.
pub fn is_pg_custom_dump(path: &Path) -> Result<bool, String> {
    starts_with(path, 0, b"PGDMP")
}

/// Whether the file at `path` holds `magic` at byte `offset` (a short file doesn't).
fn starts_with(path: &Path, offset: usize, magic: &[u8]) -> Result<bool, String> {
    use std::io::Read;
    let mut head = Vec::with_capacity(offset + magic.len());
    std::fs::File::open(path)
        .and_then(|f| f.take((offset + magic.len()) as u64).read_to_end(&mut head))
        .map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(head.get(offset..) == Some(magic))
}

/// `pg_restore` arguments (custom-format archives). No password: it travels in `PGPASSWORD`.
pub fn pg_restore_args(host: &str, port: u16, user: &str, db: &str, file: &str) -> Vec<String> {
    [
        "--clean", "--if-exists", "--no-owner", "--no-privileges", "--no-password", "--verbose", "-h", host,
        "-p", &port.to_string(), "-U", user, "-d", &pg_dbname(db), file,
    ]
    .iter()
    .map(|s| s.to_string())
    .collect()
}

/// `psql` arguments for a plain SQL dump. No password: it travels in `PGPASSWORD`. `-X`: a
/// user's `~/.psqlrc` (`\set AUTOCOMMIT off`, `ON_ERROR_STOP off`) must not change what the
/// restore does.
pub fn psql_args(host: &str, port: u16, user: &str, db: &str, file: &str) -> Vec<String> {
    [
        "-X", "-v", "ON_ERROR_STOP=1", "--no-password", "-h", host, "-p", &port.to_string(), "-U", user, "-d",
        &pg_dbname(db), "-f", file,
    ]
    .iter()
    .map(|s| s.to_string())
    .collect()
}

/// `mysql` / `mariadb` arguments; the dump arrives on stdin. No password: `MYSQL_PWD`.
pub fn mysql_args(host: &str, port: u16, user: &str, db: &str, sslmode: &str, mariadb: bool) -> Vec<String> {
    // `--one-database`: statements run only while the named database is the default, so a
    // dump's `USE other_db` can't redirect the rest of it. It filters on the default database
    // only — a fully qualified `INSERT INTO other.t` still runs.
    let mut a: Vec<String> = ["-h", host, "-P", &port.to_string(), "-u", user, "--protocol=TCP", "--one-database"]
        .iter()
        .map(|s| s.to_string())
        .collect();
    a.extend(mysql_ssl_flags(sslmode, mariadb).iter().map(|s| s.to_string()));
    a.push(db.to_string());
    a
}

/// Start `pg_restore` / `psql` / `mysql` against `t` as a job, reading `file`.
pub async fn tool_restore(
    engine: &str,
    t: &Target,
    password: &str,
    file: &str,
    tool_dir: Option<&str>,
) -> Result<String, String> {
    let tool_dir = check_tool_dir(tool_dir)?;
    match engine {
        "postgres" => {
            let (tool, args) = if is_pg_custom_dump(Path::new(file))? {
                ("pg_restore", pg_restore_args(&t.host, t.port, &t.user, &t.database, file))
            } else {
                // Only ever the confirmed database: `\connect` would carry on elsewhere, an
                // include runs another file, `\!` a shell. pg_dump writes none of them.
                let p = PathBuf::from(file);
                // Reads the whole file: off the async workers.
                let meta = tokio::task::spawn_blocking(move || psql_forbidden_meta(&p)).await.map_err(|e| e.to_string())??;
                if let Some(found) = meta {
                    return Err(format!(
                        "{file} has unsupported psql input ({found}) — only a single-database \
                         plain dump can be restored into {:?}. Nothing was restored",
                        t.database
                    ));
                }
                ("psql", psql_args(&t.host, t.port, &t.user, &t.database, file))
            };
            let bin = resolve_tool(tool, tool_dir).ok_or_else(|| missing(tool, "libpq"))?;
            let mut env = vec![("PGSSLMODE", t.sslmode.clone())];
            if !password.is_empty() {
                env.push(("PGPASSWORD", password.to_string()));
            }
            spawn_tool(&bin, args, env, None, None)
        }
        "mysql" => {
            // The database is mysql's positional argument: a leading `-` would be an option.
            if t.database.is_empty() || t.database.starts_with('-') {
                return Err(format!("cannot restore into a database named {:?}", t.database));
            }
            // `--one-database` can't stop `DROP DATABASE other`: refuse such a file up front.
            let (p, db) = (PathBuf::from(file), t.database.clone());
            let foreign =
                tokio::task::spawn_blocking(move || mysql_foreign_database(&p, &db)).await.map_err(|e| e.to_string())??;
            if let Some(found) = foreign {
                return Err(format!(
                    "{file} reaches another database ({found}) — a multi-database dump can't be \
                     restored into {:?} alone. Nothing was restored",
                    t.database
                ));
            }
            let bin = resolve_first(&["mysql", "mariadb"], tool_dir).ok_or_else(|| missing("mysql", "mysql-client"))?;
            let mariadb = tool_version(&bin).await.is_some_and(|v| v.contains("MariaDB"));
            let stdin = std::fs::File::open(file).map_err(|e| format!("{file}: {e}"))?;
            let env = if password.is_empty() { vec![] } else { vec![("MYSQL_PWD", password.to_string())] };
            let args = mysql_args(&t.host, t.port, &t.user, &t.database, &t.sslmode, mariadb);
            spawn_tool(&bin, args, env, Some(stdin), None)
        }
        _ => Err(RESTORE_UNSUPPORTED.into()),
    }
}

const RESTORE_UNSUPPORTED: &str = "Restore is not supported for this engine";

/// SQL Server: restore `database` from `path` (a path ON THE SERVER). Only a backup OF
/// `database` is accepted: `WITH REPLACE` and no `MOVE` would restore another database's
/// backup onto that database's own files.
pub async fn sql_restore(drv: Arc<dyn SqlDriver>, database: &str, path: &str) -> Result<(), String> {
    let err = |e: crate::drivers::DriverError| e.to_string();
    let r = drv.run_query(&mssql_headeronly_sql(path), 1).await.map_err(err)?;
    let from = match r.batch.schema().index_of("DatabaseName") {
        Ok(i) if r.batch.num_rows() > 0 => {
            arrow::util::display::array_value_to_string(r.batch.column(i), 0).map_err(|e| e.to_string())?
        }
        _ => return Err(format!("{path}: SQL Server reported no database in this backup — nothing was restored")),
    };
    if from != database {
        return Err(format!(
            "{path} is a backup of {from:?}, not {database:?} — restoring it here could overwrite \
             {from:?}'s files. Nothing was restored"
        ));
    }
    drv.run_script(&mssql_restore_sql(database, path)).await.map(|_| ()).map_err(err)
}

/// Whether the session is on `database` (after a restore that may have left it on master).
pub async fn mssql_on_database(drv: &dyn SqlDriver, database: &str) -> bool {
    match drv.run_query("SELECT DB_NAME()", 1).await {
        Ok(r) if r.batch.num_rows() > 0 && r.batch.num_columns() > 0 => {
            arrow::util::display::array_value_to_string(r.batch.column(0), 0).is_ok_and(|d| d == database)
        }
        _ => false,
    }
}

/// Copy `src` into a temp file beside `target`, fsync it, remove `target`'s stale `sidecars`
/// (journal files that would replay into the new file), then rename it over `target`. A
/// failed copy removes the temp file and touches neither `target` nor its sidecars.
fn swap_in(src: &mut dyn std::io::Read, target: &Path, sidecars: &[&str]) -> std::io::Result<()> {
    let with_suffix = |suffix: &str| {
        let mut name = target.as_os_str().to_os_string();
        name.push(suffix);
        PathBuf::from(name)
    };
    let tmp = with_suffix(".tiq-restore");
    // A temp file from a crashed run: replaced, never written through (`create_new`).
    match std::fs::remove_file(&tmp) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e),
        _ => {}
    }
    let copied = (|| {
        let mut f = std::fs::OpenOptions::new().write(true).create_new(true).open(&tmp)?;
        std::io::copy(src, &mut f)?;
        f.sync_all()?;
        // Keep the database's own permissions, not the temp file's defaults.
        if let Ok(m) = std::fs::metadata(target) {
            std::fs::set_permissions(&tmp, m.permissions())?;
        }
        Ok(())
    })();
    if let Err(e) = copied {
        let _ = std::fs::remove_file(&tmp);
        return Err(e);
    }
    for suffix in sidecars {
        match std::fs::remove_file(with_suffix(suffix)) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                let _ = std::fs::remove_file(&tmp);
                return Err(e);
            }
            _ => {}
        }
    }
    std::fs::rename(&tmp, target).inspect_err(|_| {
        let _ = std::fs::remove_file(&tmp);
    })?;
    // Make the rename itself durable.
    if let Some(dir) = target.parent() {
        let _ = std::fs::File::open(dir).and_then(|d| d.sync_all());
    }
    Ok(())
}

/// SQLite / DuckDB: replace the connection's file `db_path` with the backup at `backup`.
/// Closes `drv` first (the caller has already taken it out of the session map and reopens
/// afterwards, whatever happens here).
pub async fn file_restore(drv: Arc<dyn SqlDriver>, engine: &str, db_path: &str, backup: &str) -> Result<(), String> {
    // The caller checks this before touching the session too; kept here for any other caller.
    check_file_backup(engine, db_path, backup)?;
    let (_, _, sidecars, _) = file_kind(engine).ok_or(RESTORE_UNSUPPORTED)?;

    drv.close().await;
    drop(drv);
    if engine == "sqlite" {
        let (source, destination) = (backup.to_owned(), db_path.to_owned());
        return tokio::task::spawn_blocking(move || crate::drivers::sqlite::restore_file(&destination, &source))
            .await.map_err(|e| e.to_string())?;
    }
    if engine == "duckdb" {
        // The instance closes with its last driver; one still running a query holds it open.
        let mut waited = 0;
        while crate::drivers::duckdb::instance_open(db_path) {
            if waited >= 100 {
                return Err("The database is still in use — try again once running queries finish".into());
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
            waited += 1;
        }
    }

    let (from, to) = (PathBuf::from(backup), PathBuf::from(db_path));
    tokio::task::spawn_blocking(move || std::fs::File::open(&from).and_then(|mut f| swap_in(&mut f, &to, sidecars)))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("{db_path}: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    fn t(host: &str, port: u16) -> (String, u16) {
        (host.to_string(), port)
    }

    #[test]
    fn endpoint_prefers_the_tunnel_local_forward() {
        let local: SocketAddr = "127.0.0.1:61234".parse().unwrap();
        assert_eq!(endpoint("db.internal", 5432, Some(local)), t("127.0.0.1", 61234));
        assert_eq!(endpoint("db.internal", 5432, None), t("db.internal", 5432));
    }

    #[test]
    fn pg_dump_args_carry_no_password_and_use_the_given_endpoint() {
        let (h, p) = endpoint("db.internal", 5432, Some("127.0.0.1:61234".parse().unwrap()));
        let args = pg_dump_args(&h, p, "alice", "shop", PgFormat::Custom, "/tmp/shop.dump");
        assert_eq!(
            args,
            [
                "-h", "127.0.0.1", "-p", "61234", "-U", "alice", "-d", "dbname='shop'", "-F", "c",
                "--no-password", "--verbose", "-f", "/tmp/shop.dump",
            ]
        );
        let plain = pg_dump_args("h", 1, "u", "d", PgFormat::Plain, "/tmp/x.sql");
        assert!(plain.windows(2).any(|w| w == ["-F", "p"]), "{plain:?}");
        assert!(!args.iter().any(|a| a.contains("db.internal")), "must not reach past the tunnel");
        assert!(!args.iter().any(|a| a.to_lowercase().contains("password=")), "{args:?}");
    }

    /// A database name is conninfo when it contains `=`: `host=evil` in it would override
    /// `-h` and send PGPASSWORD to that host. Quoting it as `dbname='…'` keeps it a name.
    #[test]
    fn pg_dump_database_name_cannot_smuggle_conninfo() {
        let args = pg_dump_args("h", 1, "u", "x' host=evil '\\", PgFormat::Custom, "/tmp/a.dump");
        let d = &args[args.iter().position(|a| a == "-d").unwrap() + 1];
        assert_eq!(d, r"dbname='x\' host=evil \'\\'");
    }

    #[test]
    fn mysqldump_args_carry_no_password_and_map_sslmode() {
        let args = mysqldump_args("127.0.0.1", 61234, "root", "shop", "/tmp/shop.sql", "prefer", false);
        assert_eq!(
            args,
            [
                "-h", "127.0.0.1", "-P", "61234", "-u", "root", "--protocol=TCP",
                "--single-transaction", "--no-tablespaces", "--routines", "--triggers", "--verbose",
                "--result-file=/tmp/shop.sql", "shop",
            ]
        );
        assert!(!args.iter().any(|a| a.starts_with("-p") || a.starts_with("--password")));
        let ssl = |mode, maria| mysqldump_args("h", 1, "u", "d", "/o.sql", mode, maria);
        assert!(ssl("disable", false).contains(&"--ssl-mode=DISABLED".to_string()));
        assert!(ssl("require", false).contains(&"--ssl-mode=REQUIRED".to_string()));
        assert!(ssl("verify-ca", false).contains(&"--ssl-mode=VERIFY_CA".to_string()));
        assert!(ssl("verify-full", false).contains(&"--ssl-mode=VERIFY_IDENTITY".to_string()));
        assert!(ssl("disable", true).contains(&"--skip-ssl".to_string()));
        assert!(ssl("require", true).contains(&"--ssl".to_string()));
        assert!(!ssl("require", true).iter().any(|a| a.starts_with("--ssl-mode")), "MariaDB has no --ssl-mode");
        // The database is the last argument, right after the options.
        assert_eq!(ssl("disable", true).last().unwrap(), "d");
    }

    #[test]
    fn pg_format_parses_custom_by_default() {
        assert_eq!(PgFormat::parse(None), Ok(PgFormat::Custom));
        assert_eq!(PgFormat::parse(Some("custom")), Ok(PgFormat::Custom));
        assert_eq!(PgFormat::parse(Some("plain")), Ok(PgFormat::Plain));
        assert!(PgFormat::parse(Some("tar")).is_err());
    }

    #[test]
    fn scrub_masks_every_occurrence_of_each_secret() {
        let s = vec!["hunter2".to_string(), String::new()];
        assert_eq!(scrub("auth hunter2 / hunter2 failed", &s), "auth ******** / ******** failed");
        assert_eq!(scrub("nothing to hide", &s), "nothing to hide", "an empty secret masks nothing");
    }

    #[cfg(unix)]
    fn fake_tool(dir: &Path, name: &str) -> PathBuf {
        use std::os::unix::fs::PermissionsExt;
        let p = dir.join(name);
        std::fs::write(&p, "#!/bin/sh\nexit 0\n").unwrap();
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755)).unwrap();
        p
    }

    /// Only an absolute tool dir is honoured: a relative one would resolve against whatever
    /// the app's working directory happens to be.
    #[test]
    fn tool_dir_must_be_absolute() {
        assert_eq!(check_tool_dir(None), Ok(None));
        assert_eq!(check_tool_dir(Some("  ")), Ok(None), "blank = no override");
        #[cfg(windows)]
        let abs = r"C:\Program Files\PostgreSQL\16\bin";
        #[cfg(not(windows))]
        let abs = "/opt/homebrew/opt/libpq/bin";
        assert_eq!(check_tool_dir(Some(abs)), Ok(Some(abs)));
        assert!(check_tool_dir(Some("bin")).is_err());
        assert!(check_tool_dir(Some("./tools")).is_err());
    }

    #[test]
    fn candidate_names_prefers_exe_on_windows() {
        assert_eq!(candidate_names("pg_dump", true), vec!["pg_dump.exe", "pg_dump"]);
        assert_eq!(candidate_names("pg_dump.EXE", true), vec!["pg_dump.EXE"]);
        assert_eq!(candidate_names("pg_dump", false), vec!["pg_dump"]);
    }

    /// `path` relative to the current directory (`../..` up to `/`, then down).
    #[cfg(unix)]
    fn relative_to_cwd(path: &Path) -> String {
        let depth = std::env::current_dir().unwrap().components().count() - 1;
        format!("{}{}", "../".repeat(depth), path.strip_prefix("/").unwrap().display())
    }

    #[cfg(unix)]
    #[test]
    fn resolve_tool_skips_relative_and_empty_path_entries_and_a_relative_override() {
        let dir = tempfile::tempdir().unwrap();
        fake_tool(dir.path(), "pg_dump");
        let rel = relative_to_cwd(dir.path());
        assert!(Path::new(&rel).join("pg_dump").exists(), "the relative path really reaches the tool");
        let path_var = std::ffi::OsString::from(format!("{rel}::."));
        assert_eq!(resolve_tool_in("pg_dump", None, Some(&path_var), &[]), None, "relative PATH entry");
        assert_eq!(resolve_tool_in("pg_dump", Some(&rel), None, &[]), None, "relative override");
    }

    /// A PGPASSWORD / MYSQL_PWD inherited from the app's own environment must not silently
    /// authenticate a connection that has no stored password.
    #[cfg(unix)]
    #[tokio::test]
    async fn inherited_password_env_is_removed_when_none_is_passed() {
        std::env::set_var("PGPASSWORD", "inherited-pg-secret");
        std::env::set_var("MYSQL_PWD", "inherited-my-secret");
        let id = spawn_tool(
            Path::new("/bin/sh"),
            sh(r#"echo "pg=[${PGPASSWORD-unset}] my=[${MYSQL_PWD-unset}]" >&2"#),
            vec![("PGSSLMODE", "prefer".into())],
            None,
            None,
        )
        .unwrap();
        std::env::remove_var("PGPASSWORD");
        std::env::remove_var("MYSQL_PWD");
        let s = wait(&id).await;
        assert_eq!(s.lines, ["pg=[unset] my=[unset]"]);
    }

    #[cfg(unix)]
    #[test]
    fn resolve_tool_honours_override_then_path_then_fallbacks() {
        use std::os::unix::fs::PermissionsExt;
        let (ov, on_path, fb) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let path_var = std::env::join_paths([on_path.path()]).unwrap();
        let fbs = vec![fb.path().to_path_buf()];
        let find = |ov_dir: Option<&str>| resolve_tool_in("pg_dump", ov_dir, Some(&path_var), &fbs);

        assert_eq!(find(None), None, "nowhere yet");
        let in_fb = fake_tool(fb.path(), "pg_dump");
        assert_eq!(find(None), Some(in_fb), "fallback dirs are searched last");
        let in_path = fake_tool(on_path.path(), "pg_dump");
        assert_eq!(find(None), Some(in_path.clone()), "PATH beats the fallbacks");
        let in_ov = fake_tool(ov.path(), "pg_dump");
        assert_eq!(find(ov.path().to_str()), Some(in_ov), "the override dir beats PATH");
        let empty = tempfile::tempdir().unwrap();
        assert_eq!(find(empty.path().to_str()), Some(in_path.clone()), "an override without the tool falls through");

        // Not executable, or a directory: not a tool.
        std::fs::set_permissions(&in_path, std::fs::Permissions::from_mode(0o644)).unwrap();
        let only_path = |p: &OsStr| resolve_tool_in("pg_dump", None, Some(p), &[]);
        assert_eq!(only_path(&path_var), None, "a non-executable file is skipped");
        std::fs::create_dir(ov.path().join("psql")).unwrap();
        assert_eq!(resolve_tool_in("psql", ov.path().to_str(), None, &[]), None, "a directory is skipped");
    }

    /// Poll until the job finishes (5s budget).
    async fn wait(id: &str) -> JobStatus {
        for _ in 0..100 {
            let s = job_status(id, 0).unwrap();
            if s.done {
                return s;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        panic!("job {id} did not finish");
    }

    #[cfg(unix)]
    fn sh(script: &str) -> Vec<String> {
        vec!["-c".into(), script.into()]
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn spawn_tool_streams_stderr_and_scrubs_the_env_password() {
        let id = spawn_tool(
            Path::new("/bin/sh"),
            sh(r#"echo "connecting with $PGPASSWORD" >&2; echo "second line" >&2"#),
            vec![("PGPASSWORD", "s3cr3t-pw".into()), ("PGSSLMODE", "prefer".into())],
            None,
            None,
        )
        .unwrap();
        let s = wait(&id).await;
        assert!(s.ok && s.error.is_none(), "{s:?}");
        assert_eq!(s.lines, ["connecting with ********", "second line"]);
        assert_eq!(s.next, 2);
        let later = job_status(&id, 1).unwrap();
        assert_eq!(later.lines, ["second line"], "`after` skips lines already seen");
        assert!(job_status("no-such-job", 0).is_err());
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn spawn_tool_failure_reports_and_removes_the_partial_file() {
        let dir = tempfile::tempdir().unwrap();
        let out = dir.path().join("half.dump");
        std::fs::write(&out, "PGDMP-but-truncated").unwrap();
        let id = spawn_tool(Path::new("/bin/sh"), sh("echo boom >&2; exit 3"), vec![], None, Some(out.clone())).unwrap();
        let s = wait(&id).await;
        assert!(!s.ok);
        assert!(s.error.as_deref().unwrap_or("").contains('3'), "{s:?}");
        assert!(!out.exists(), "a failed backup must not leave a file that looks like one");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn cancel_kills_the_child() {
        let dir = tempfile::tempdir().unwrap();
        let out = dir.path().join("x.sql");
        std::fs::write(&out, "partial").unwrap();
        let started = std::time::Instant::now();
        let id = spawn_tool(Path::new("/bin/sh"), sh("echo started >&2; exec sleep 30"), vec![], None, Some(out.clone())).unwrap();
        tokio::time::sleep(Duration::from_millis(200)).await;
        cancel_job(&id).unwrap();
        let s = wait(&id).await;
        assert!(started.elapsed() < Duration::from_secs(10), "cancel must kill, not wait out the child");
        assert!(!s.ok);
        assert_eq!(s.error.as_deref(), Some("Cancelled"));
        assert!(!out.exists());
        assert!(cancel_job(&id).is_ok(), "cancelling a finished job is a no-op");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn retained_lines_are_capped_but_indices_stay_absolute() {
        let id = spawn_tool(
            Path::new("/bin/sh"),
            sh("i=0; while [ $i -lt 600 ]; do echo line$i >&2; i=$((i+1)); done"),
            vec![],
            None,
            None,
        )
        .unwrap();
        let s = wait(&id).await;
        assert_eq!(s.lines.len(), LINE_CAP);
        assert_eq!(s.lines[0], "line100");
        assert_eq!(s.next, 600);
        assert_eq!(job_status(&id, 599).unwrap().lines, ["line599"]);
    }

    #[test]
    fn spawn_tool_reports_a_missing_binary() {
        let rt = tokio::runtime::Runtime::new().unwrap();
        let _g = rt.enter();
        let e = spawn_tool(Path::new("/nonexistent/pg_dump"), vec![], vec![], None, None).unwrap_err();
        assert!(e.contains("/nonexistent/pg_dump"), "{e}");
    }

    #[test]
    fn sql_builders_quote_paths_and_names() {
        assert_eq!(sqlite_backup_sql("/tmp/it's.db"), "VACUUM INTO '/tmp/it''s.db'");
        assert_eq!(
            duckdb_backup_sql("my\"db", "/tmp/o'k.duckdb"),
            "DETACH DATABASE IF EXISTS tiq_bk; ATTACH '/tmp/o''k.duckdb' AS tiq_bk; \
             COPY FROM DATABASE \"my\"\"db\" TO tiq_bk; DETACH tiq_bk;"
        );
        assert_eq!(
            mssql_backup_sql("sh]op", "C:\\bk\\it's.bak"),
            "BACKUP DATABASE [sh]]op] TO DISK = N'C:\\bk\\it''s.bak' WITH COPY_ONLY, INIT"
        );
    }

    #[test]
    fn same_file_sees_through_relative_segments() {
        let dir = tempfile::tempdir().unwrap();
        let db = dir.path().join("app.db");
        std::fs::write(&db, "x").unwrap();
        std::fs::create_dir(dir.path().join("sub")).unwrap();
        assert!(same_file(&db, &dir.path().join("sub/../app.db")));
        assert!(!same_file(&db, &dir.path().join("copy.db")), "a file that doesn't exist yet is not the db");
    }

    /// Guard before any I/O: backing a SQLite file up onto itself would delete the database.
    #[tokio::test]
    async fn sql_backup_refuses_to_overwrite_the_live_database() {
        let dir = tempfile::tempdir().unwrap();
        let db = dir.path().join("live.db");
        let drv: Arc<dyn SqlDriver> =
            Arc::new(crate::drivers::sqlite::SqliteDriver::connect(db.to_str().unwrap()).await.unwrap());
        drv.run_script("CREATE TABLE t (x); INSERT INTO t VALUES (1)").await.unwrap();
        let e = sql_backup(drv, "sqlite", db.to_str().unwrap(), db.to_str().unwrap()).await.unwrap_err();
        assert!(e.contains("itself"), "{e}");
        assert!(db.exists());
        assert!(sql_backup(
            Arc::new(crate::drivers::sqlite::SqliteDriver::connect(":memory:").await.unwrap()),
            "mongodb",
            "",
            "/tmp/x.db"
        )
        .await
        .is_err());
    }

    #[tokio::test]
    async fn tool_backup_rejects_unsupported_engines_bad_names_and_missing_tools() {
        let t = |db: &str| Target {
            host: "127.0.0.1".into(),
            port: 1,
            user: "u".into(),
            database: db.into(),
            sslmode: "prefer".into(),
        };
        let run = |engine: &'static str, db: &'static str, dir: Option<&'static str>| async move {
            tool_backup(engine, &t(db), "pw", PgFormat::Custom, "/tmp/x.sql", dir).await
        };
        assert!(run("redis", "d", None).await.unwrap_err().contains("not supported"));
        // A leading `-` would be read as an option by mysqldump (the name is positional).
        assert!(run("mysql", "--result-file=/etc/x", None).await.is_err());
        assert!(run("mysql", "", None).await.is_err());
        assert!(run("postgres", "d", Some("relative/bin")).await.unwrap_err().contains("absolute"));
        if resolve_tool("pg_dump", None).is_none() {
            let e = run("postgres", "d", Some("/nonexistent")).await.unwrap_err();
            assert!(e.contains("pg_dump") && e.contains("Settings"), "{e}");
        }
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn detect_lists_every_tool_with_its_version() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("pg_dump");
        std::fs::write(&p, "#!/bin/sh\necho 'pg_dump (PostgreSQL) 99.1'\n").unwrap();
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755)).unwrap();
        assert!(detect(Some("relative/dir")).await.is_err(), "same rule as backups");
        let tools = detect(dir.path().to_str()).await.unwrap();
        let names: Vec<_> = tools.iter().map(|t| t.name.as_str()).collect();
        assert_eq!(names, ["pg_dump", "pg_restore", "psql", "mysqldump", "mysql", "mariadb-dump", "mariadb"]);
        assert_eq!(tools[0].path.as_deref(), p.to_str());
        assert_eq!(tools[0].version.as_deref(), Some("pg_dump (PostgreSQL) 99.1"));
    }

    #[tokio::test]
    async fn spawn_future_jobs_finish_and_cannot_be_cancelled_mid_run() {
        let (tx, rx) = tokio::sync::oneshot::channel::<()>();
        let id = spawn_future(async move {
            let _ = rx.await;
            Err("disk full".to_string())
        });
        assert!(cancel_job(&id).is_err(), "a running SQL backup cannot be cancelled");
        tx.send(()).unwrap();
        let s = wait(&id).await;
        assert!(!s.ok);
        assert_eq!(s.error.as_deref(), Some("disk full"));
        let ok = wait(&spawn_future(async { Ok(()) })).await;
        assert!(ok.ok && ok.error.is_none(), "{ok:?}");
    }

    // ── restore ──

    #[test]
    fn restore_confirm_must_be_the_exact_database_name() {
        assert_eq!(check_confirm("shop", "shop"), Ok(()));
        for typed in ["", "Shop", "shop ", " shop", "sho", "shop2"] {
            let e = check_confirm("shop", typed).unwrap_err();
            assert!(e.contains("shop"), "the message names the database: {e}");
        }
        assert!(check_confirm("", "").is_err(), "no database, nothing to confirm");
    }

    #[test]
    fn mssql_restore_sql_quotes_the_name_and_the_path() {
        assert_eq!(
            mssql_restore_sql("sh]op", "C:\\bk\\it's.bak"),
            "USE master; ALTER DATABASE [sh]]op] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; \
             BEGIN TRY RESTORE DATABASE [sh]]op] FROM DISK = N'C:\\bk\\it''s.bak' WITH REPLACE; END TRY \
             BEGIN CATCH ALTER DATABASE [sh]]op] SET MULTI_USER; THROW; END CATCH; \
             ALTER DATABASE [sh]]op] SET MULTI_USER; USE [sh]]op];"
        );
        assert_eq!(mssql_headeronly_sql("/b/it's.bak"), "RESTORE HEADERONLY FROM DISK = N'/b/it''s.bak'");
    }

    #[test]
    fn pg_custom_dumps_are_sniffed_by_their_pgdmp_header() {
        let dir = tempfile::tempdir().unwrap();
        let write = |name: &str, bytes: &[u8]| {
            let p = dir.path().join(name);
            std::fs::write(&p, bytes).unwrap();
            p
        };
        assert_eq!(is_pg_custom_dump(&write("a.dump", b"PGDMP\x01\x0e\x00")), Ok(true));
        assert_eq!(is_pg_custom_dump(&write("b.sql", b"--\n-- PostgreSQL database dump\n")), Ok(false));
        assert_eq!(is_pg_custom_dump(&write("c.dump", b"PGD")), Ok(false), "shorter than the magic");
        assert_eq!(is_pg_custom_dump(&write("d.sql", b"")), Ok(false));
        assert!(is_pg_custom_dump(&dir.path().join("missing.dump")).is_err());
    }

    #[test]
    fn restore_argv_carries_no_password_and_quotes_the_database() {
        assert_eq!(
            pg_restore_args("127.0.0.1", 61234, "alice", "shop", "/tmp/shop.dump"),
            [
                "--clean", "--if-exists", "--no-owner", "--no-privileges", "--no-password", "--verbose",
                "-h", "127.0.0.1", "-p", "61234", "-U", "alice", "-d", "dbname='shop'", "/tmp/shop.dump",
            ]
        );
        assert_eq!(
            psql_args("127.0.0.1", 61234, "alice", "x' host=evil", "/tmp/shop.sql"),
            [
                "-X", "-v", "ON_ERROR_STOP=1", "--no-password", "-h", "127.0.0.1", "-p", "61234", "-U",
                "alice", "-d", r"dbname='x\' host=evil'", "-f", "/tmp/shop.sql",
            ]
        );
        assert_eq!(
            mysql_args("127.0.0.1", 61234, "root", "shop", "require", false),
            [
                "-h", "127.0.0.1", "-P", "61234", "-u", "root", "--protocol=TCP", "--one-database",
                "--ssl-mode=REQUIRED", "shop",
            ]
        );
        assert_eq!(
            mysql_args("h", 1, "u", "d", "verify-full", true),
            ["-h", "h", "-P", "1", "-u", "u", "--protocol=TCP", "--one-database", "--ssl", "--ssl-verify-server-cert", "d"]
        );
    }

    /// Fake `pg_restore` / `psql` / `mysql` that report their name, argv and the first bytes
    /// of stdin on stderr — enough to see which tool the file was routed to, and how.
    #[cfg(unix)]
    fn echo_tool(dir: &Path, name: &str) {
        use std::os::unix::fs::PermissionsExt;
        let p = dir.join(name);
        std::fs::write(
            &p,
            format!(
                "#!/bin/sh\n[ \"$1\" = --version ] && {{ echo '{name} Ver 8.4.0'; exit 0; }}\n\
                 echo \"{name} $*\" >&2\necho \"pw=[$PGPASSWORD$MYSQL_PWD]\" >&2\n\
                 echo \"stdin=[$(head -c 5)]\" >&2\n"
            ),
        )
        .unwrap();
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755)).unwrap();
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn tool_restore_routes_by_engine_and_dump_format() {
        let tools = tempfile::tempdir().unwrap();
        for name in ["pg_restore", "psql", "mysql"] {
            echo_tool(tools.path(), name);
        }
        let files = tempfile::tempdir().unwrap();
        let custom = files.path().join("a.dump");
        std::fs::write(&custom, b"PGDMP-archive").unwrap();
        let plain = files.path().join("a.sql");
        std::fs::write(&plain, b"CREATE TABLE t (x int);").unwrap();
        let t = Target { host: "h".into(), port: 1, user: "u".into(), database: "shop".into(), sslmode: "prefer".into() };
        let dir = tools.path().to_str();
        let run = |engine: &'static str, file: PathBuf| {
            let t = t.clone();
            async move { wait(&tool_restore(engine, &t, "s3cr3t", file.to_str().unwrap(), dir).await.unwrap()).await }
        };

        let s = run("postgres", custom.clone()).await;
        assert!(s.ok, "{s:?}");
        assert!(s.lines[0].starts_with("pg_restore --clean"), "{:?}", s.lines);
        assert!(s.lines[0].ends_with(custom.to_str().unwrap()), "the archive is the last argument");
        assert_eq!(s.lines[1], "pw=[********]", "the password arrives in env, scrubbed from the log");

        let s = run("postgres", plain.clone()).await;
        assert!(s.lines[0].starts_with("psql -X -v ON_ERROR_STOP=1"), "{:?}", s.lines);

        // A plain file that switches database is refused before psql starts.
        let other = files.path().join("all.sql");
        std::fs::write(&other, "CREATE TABLE a (x int);\n\\connect other_db\nDROP TABLE b;\n").unwrap();
        let e = tool_restore("postgres", &t, "pw", other.to_str().unwrap(), dir).await.unwrap_err();
        assert!(e.contains("\\connect"), "{e}");

        let s = run("mysql", plain.clone()).await;
        assert!(s.lines[0].starts_with("mysql -h h -P 1 -u u --protocol=TCP"), "{:?}", s.lines);

        // A dump that reaches another database is refused before mysql starts.
        let multi = files.path().join("multi.sql");
        std::fs::write(&multi, "/*!40000 DROP DATABASE IF EXISTS `payroll`*/;\n").unwrap();
        let e = tool_restore("mysql", &t, "pw", multi.to_str().unwrap(), dir).await.unwrap_err();
        assert!(e.contains("payroll") && e.contains("Nothing was restored"), "{e}");
        assert!(s.lines[0].ends_with(" shop"), "{:?}", s.lines);
        assert_eq!(s.lines[2], "stdin=[CREAT]", "the dump is mysql's stdin");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn tool_restore_refuses_inline_psql_commands_before_starting_the_client() {
        use std::os::unix::fs::PermissionsExt;
        let tools = tempfile::tempdir().unwrap();
        let client = tools.path().join("psql");
        std::fs::write(&client, "#!/bin/sh\n: > \"$0.started\"\n").unwrap();
        std::fs::set_permissions(&client, std::fs::Permissions::from_mode(0o755)).unwrap();
        let files = tempfile::tempdir().unwrap();
        let dump = files.path().join("inline.sql");
        let t =
            Target { host: "h".into(), port: 1, user: "u".into(), database: "shop".into(), sslmode: "prefer".into() };
        for command in ["\\connect other", "\\i other.sql", "\\! printf restore_bypass"] {
            std::fs::write(&dump, format!("CREATE TABLE would_write (id int); {command}\n")).unwrap();
            let e = tool_restore("postgres", &t, "", dump.to_str().unwrap(), tools.path().to_str()).await.unwrap_err();
            assert!(e.contains("line 1:") && e.contains("Nothing was restored"), "{e}");
            assert!(!tools.path().join("psql.started").exists(), "even the earlier SQL must not run");
        }
    }

    #[tokio::test]
    async fn tool_restore_rejects_unsupported_engines_bad_names_and_tool_dirs() {
        let t = |db: &str| Target {
            host: "127.0.0.1".into(),
            port: 1,
            user: "u".into(),
            database: db.into(),
            sslmode: "prefer".into(),
        };
        let file = tempfile::NamedTempFile::new().unwrap();
        let f = file.path().to_str().unwrap().to_string();
        assert!(tool_restore("redis", &t("d"), "", &f, None).await.unwrap_err().contains("not supported"));
        assert!(tool_restore("mysql", &t("--init-command=x"), "", &f, None).await.is_err());
        assert!(tool_restore("mysql", &t(""), "", &f, None).await.is_err());
        assert!(tool_restore("postgres", &t("d"), "", &f, Some("rel/bin")).await.unwrap_err().contains("absolute"));
        if resolve_tool("pg_restore", None).is_none() && resolve_tool("psql", None).is_none() {
            let e = tool_restore("postgres", &t("d"), "", &f, Some("/nonexistent")).await.unwrap_err();
            assert!(e.contains("Settings"), "{e}");
        }
    }

    /// A reader that hands out `n` bytes of `x`, then fails — a disk error mid-copy.
    struct FailAfter(usize);
    impl std::io::Read for FailAfter {
        fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
            if self.0 == 0 {
                return Err(std::io::Error::other("simulated read error"));
            }
            let n = self.0.min(buf.len());
            buf[..n].fill(b'x');
            self.0 -= n;
            Ok(n)
        }
    }

    fn names_in(dir: &Path) -> Vec<String> {
        let mut v: Vec<String> =
            std::fs::read_dir(dir).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
        v.sort();
        v
    }

    #[test]
    fn a_failed_copy_never_touches_the_original() {
        let dir = tempfile::tempdir().unwrap();
        let db = dir.path().join("live.db");
        std::fs::write(&db, b"the original database").unwrap();
        std::fs::write(dir.path().join("live.db-wal"), b"old wal").unwrap();
        // A temp file left by a crashed run is replaced, not appended to or refused.
        std::fs::write(dir.path().join("live.db.tiq-restore"), b"stale partial copy").unwrap();
        let e = swap_in(&mut FailAfter(10_000), &db, &["-wal"]).unwrap_err();
        assert!(e.to_string().contains("simulated"), "{e}");
        assert_eq!(std::fs::read(&db).unwrap(), b"the original database", "original untouched");
        assert_eq!(names_in(dir.path()), ["live.db", "live.db-wal"], "temp removed, the WAL kept with its database");

        swap_in(&mut &b"the restored database"[..], &db, &["-wal", "-shm"]).unwrap();
        assert_eq!(std::fs::read(&db).unwrap(), b"the restored database");
        assert_eq!(names_in(dir.path()), ["live.db"], "no temp file or stale WAL left behind");
    }

    /// psql meta-commands that switch database, read another file or run a shell — never
    /// `\copy`, `\conninfo`, the PG 17.6+ `\restrict` / `\unrestrict` guard lines, or text
    /// that merely mentions `\c`.
    #[test]
    fn plain_dumps_with_dangerous_meta_commands_are_detected() {
        let dir = tempfile::tempdir().unwrap();
        let check = |body: &str| {
            let p = dir.path().join("x.sql");
            std::fs::write(&p, body).unwrap();
            psql_forbidden_meta(&p).unwrap()
        };
        for (body, cmd) in [
            ("\\connect other\n", "\\connect"),
            ("SET x;\n  \\c other\n", "\\c"),
            ("\\c\n", "\\c"),
            ("\\connect", "\\connect"),
            ("\t\\c -reuse-previous=on dbname=x\n", "\\c"),
            ("\\i /etc/other.sql\n", "\\i"),
            ("\\ir other.sql\n", "\\ir"),
            ("\\include other.sql\n", "\\include"),
            ("\\include_relative other.sql\n", "\\include_relative"),
            ("\\! rm -rf ~\n", "\\!"),
            ("\\!rm -rf ~\n", "\\!"),
        ] {
            let found = check(body).unwrap_or_else(|| panic!("{body:?} must be refused"));
            assert!(found.contains(cmd), "{body:?}: {found}");
        }
        for no in [
            "CREATE TABLE t (x int);\n",
            "\\copy t FROM 'x.csv'\n",
            "\\restrict AbC123\nCREATE TABLE t (x int);\n\\unrestrict AbC123\n",
            "SELECT '\\c other';\n",
            "COPY t (x) FROM stdin;\n\\\\connect\n\\\\! x\n\\.\n",
            "\\conninfo\n",
            "\\if :x\n\\endif\n",
        ] {
            assert_eq!(check(no), None, "{no:?}");
        }
        assert!(psql_forbidden_meta(&dir.path().join("missing.sql")).is_err());
    }

    #[test]
    fn plain_dumps_refuse_meta_commands_after_sql_on_the_same_line() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("inline.sql");
        for (sql, command) in [
            ("SELECT 1; \\! printf restore_bypass\n", "\\!"),
            ("SELECT 1; \\connect other\n", "\\connect"),
            ("SELECT 1 \\c other\n", "\\c"),
            ("/* comment */ \\i other.sql\n", "\\i"),
            ("SELECT 1; \\ir other.sql\n", "\\ir"),
            ("SELECT 1; \\include other.sql\n", "\\include"),
            ("SELECT 1; \\include_relative other.sql\n", "\\include_relative"),
            ("\\echo ok \\connect other\n", "\\connect"),
            ("\\echo 'it\\'s fine' \\i other.sql\n", "\\i"),
            ("\\echo ok \\\\ SELECT 1; \\connect other\n", "\\connect"),
            ("SELECT 'it''s fine'; \\! printf restore_bypass\n", "\\!"),
            ("SELECT E'it\\'s fine'; \\connect other\n", "\\connect"),
        ] {
            std::fs::write(&path, sql).unwrap();
            assert_eq!(psql_forbidden_meta(&path).unwrap(), Some(format!("line 1: {command}")), "{sql:?}");
        }
    }

    #[test]
    fn plain_dump_meta_scan_preserves_sql_literals_comments_and_copy_data() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("quoted.sql");
        for sql in [
            "SELECT '\\connect other', E'\\\\i other.sql', \"\\c\";\n",
            "SELECT 'multiline\n\\connect other\ntext';\n",
            "SELECT $body$multiline\n\\connect other\n$body$;\n",
            "SELECT $é$\\! quoted$é$;\n",
            "-- \\connect other\n/* outer /* \\! */ \\i */ SELECT 1;\n",
            "\\echo 'literal \\connect other'\n",
            "\\restrict AbC123\nSELECT 1;\n\\unrestrict AbC123\n",
            "COPY public.t (v) FROM stdin;\n'\n\"\n/*\n$body$\n\\\\connect other\n\\.\nSELECT 1;\n",
            "COPY public.t (v)\nFROM stdin;\n\\\\! data\n\\.\n",
            "\\restrict AbC123\nCOPY public.t (v) FROM stdin;\n'\n\\.\n\\unrestrict AbC123\n",
            "\u{feff}COPY public.t (v) FROM stdin;\n'\n\\.\nSELECT 1;\n",
            // Real pg_dump 17.11 output uses an ordinary string for this comment.
            "SET standard_conforming_strings = on;\nCOMMENT ON TABLE t IS 'quoted'' and backslash\\';\n",
        ] {
            std::fs::write(&path, sql).unwrap();
            assert_eq!(psql_forbidden_meta(&path).unwrap(), None, "{sql:?}");
        }
        for sql in [
            "SELECT 'multiline\ntext'; \\connect other\n",
            "SELECT $body$multiline\n$body$; \\connect other\n",
            "/* outer\n/* nested */ end */ \\connect other\n",
            "SELECT name$tag$ FROM t;\n\\connect other\n",
            "COPY public.t (v) FROM stdin;\n'\n\\.\nSELECT 1; \\connect other\n",
        ] {
            std::fs::write(&path, sql).unwrap();
            assert!(psql_forbidden_meta(&path).unwrap().is_some_and(|m| m.contains("\\connect")), "{sql:?}");
        }
    }

    #[test]
    fn plain_dump_meta_scan_cannot_hide_commands_by_changing_string_escaping() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("ambiguous.sql");
        // Neither an always-on nor an always-off lexer can safely scan a script that
        // changes this setting: both can be left inside a string before the command.
        let sql = "SET standard_conforming_strings = off;\nSELECT 'a\\'b';\n\
                   SET standard_conforming_strings = on;\nSELECT 'a\\'; \\connect other\n";
        std::fs::write(&path, sql).unwrap();
        assert!(psql_forbidden_meta(&path).unwrap().unwrap().contains("\\connect"));
    }

    #[test]
    fn plain_dump_meta_scan_merges_equivalent_quotes_in_large_inserts() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("insert.sql");
        let values = vec!["('quoted''value', E'escaped\\\\value')"; 2000].join(",");
        std::fs::write(&path, format!("INSERT INTO t VALUES {values};\n")).unwrap();
        assert_eq!(psql_forbidden_meta(&path).unwrap(), None);
        std::fs::write(&path, format!("INSERT INTO t VALUES {values}; \\connect other\n")).unwrap();
        assert_eq!(psql_forbidden_meta(&path).unwrap(), Some("line 1: \\connect".into()));
    }

    /// Run the MySQL scan over `body` with target `target`.
    fn my_scan(body: &str, target: &str) -> Option<String> {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("x.sql");
        std::fs::write(&p, body).unwrap();
        mysql_foreign_database(&p, target).unwrap()
    }

    /// `--one-database` filters by the default database only: `DROP DATABASE other` runs
    /// regardless. Every statement that creates, drops or switches to another database is
    /// refused before `mysql` starts.
    #[test]
    fn mysql_dumps_that_reach_another_database_are_refused() {
        for (body, what) in [
            // mysqldump --databases --add-drop-database, verbatim shapes.
            ("/*!40000 DROP DATABASE IF EXISTS `other`*/;\n", "DROP DATABASE `other`"),
            (
                "CREATE DATABASE /*!32312 IF NOT EXISTS*/ `other` /*!40100 DEFAULT CHARACTER SET utf8mb4 */;\n",
                "CREATE DATABASE `other`",
            ),
            ("USE `other`;\n", "USE `other`"),
            // Unquoted, lower case, SCHEMA, IF [NOT] EXISTS.
            ("use other;\n", "USE `other`"),
            ("drop schema other;\n", "DROP SCHEMA `other`"),
            ("Create Schema If Not Exists other;\n", "CREATE SCHEMA `other`"),
            ("drop database if exists other", "DROP DATABASE `other`"),
            // Split over lines, or after another statement on the same line.
            ("DROP\n  DATABASE\n  `other`;\n", "DROP DATABASE `other`"),
            ("INSERT INTO t VALUES (1); USE other;\n", "USE `other`"),
            // MariaDB's versioned comment.
            ("/*M!100101 USE other */;\n", "USE `other`"),
            // Names are compared exactly (the server may be case-sensitive).
            ("USE Target;\n", "USE `Target`"),
            ("USE `tar``get`;\n", "USE `tar`get`"),
            // Incomplete: can't tell which database.
            ("USE;\n", "USE"),
            ("DROP DATABASE IF EXISTS;\n", "DROP DATABASE"),
            // The mysql client's own switches, includes and shell.
            ("\\u other\n", "\\u"),
            ("SELECT 1; \\r other\n", "\\r"),
            ("connect other\n", "CONNECT"),
            ("source /tmp/other.sql\n", "SOURCE"),
            ("\\. /tmp/other.sql\n", "\\."),
            ("system rm -rf ~\n", "SYSTEM"),
            ("\\! rm -rf ~\n", "\\!"),
        ] {
            let found = my_scan(body, "target").unwrap_or_else(|| panic!("{body:?} must be refused"));
            assert!(found.contains(what), "{body:?}: {found}");
            assert!(found.starts_with("line "), "{found}");
        }
    }

    #[test]
    fn mysql_dumps_of_the_target_itself_are_allowed() {
        let stock = "-- MySQL dump 10.13  Distrib 8.4.0\n\
            /*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;\n\
            /*!40000 DROP DATABASE IF EXISTS `target`*/;\n\
            CREATE DATABASE /*!32312 IF NOT EXISTS*/ `target` /*!40100 DEFAULT CHARACTER SET utf8mb4 */;\n\
            USE `target`;\n\
            DROP TABLE IF EXISTS `t`;\n\
            CREATE TABLE `t` (\n  `use` int,\n  `source` text\n) ENGINE=InnoDB;\n\
            INSERT INTO `t` VALUES (1,'USE other; DROP DATABASE x'),(2,'it\\'s \\\\'),(3,'a''b'),(4,\"q\\\"USE other\");\n\
            -- USE other\n# DROP DATABASE other\n/* USE other; */ SELECT 2*3;\n\
            ALTER TABLE t\n  DROP COLUMN c;\n\
            DELIMITER ;;\nCREATE PROCEDURE p() BEGIN SELECT 1; END ;;\nDELIMITER ;\n\
            use target;\ncreate database if not exists target;\n";
        assert_eq!(my_scan(stock, "target"), None);
        // Large enough to cross the reader's buffer boundaries, string open across them.
        let big = format!("INSERT INTO t VALUES ('{}');\n", "x".repeat(300_000));
        assert_eq!(my_scan(&format!("{big}USE target;\n"), "target"), None);
        assert!(my_scan(&format!("{big}USE other;\n"), "target").unwrap().contains("line 2"));
        let dir = tempfile::tempdir().unwrap();
        assert!(mysql_foreign_database(&dir.path().join("missing.sql"), "t").is_err());
    }

    #[test]
    fn mysql_restore_rejects_qualified_foreign_writes_and_alter_database() {
        for sql in [
            "INSERT INTO other.items VALUES (1)",
            "UPDATE `other` /* comment */ . `items` SET x = 1",
            "DELETE FROM other.items",
            "DELETE FROM `123`.items",
            "RENAME TABLE target.items TO other.items",
            "/*!50000 ALTER DATABASE other CHARACTER SET latin1 */;",
            "ALTER SCHEMA other DEFAULT CHARACTER SET latin1;",
        ] {
            assert!(my_scan(sql, "target").is_some(), "accepted {sql}");
        }
        for sql in [
            "INSERT INTO target.items VALUES (1.25, 'other.items')",
            "ALTER DATABASE target CHARACTER SET utf8mb4;",
            "CREATE TABLE `target`.`items` (x decimal(5,2));",
        ] {
            assert_eq!(my_scan(sql, "target"), None, "{sql}");
        }
    }

    #[test]
    fn file_backups_are_checked_before_anything_closes() {
        let dir = tempfile::tempdir().unwrap();
        let sqlite = dir.path().join("a.sqlite");
        std::fs::write(&sqlite, b"SQLite format 3\0rest").unwrap();
        let duck = dir.path().join("a.duckdb");
        std::fs::write(&duck, b"\0\0\0\0\0\0\0\0DUCKrest").unwrap();
        let (s, d) = (sqlite.to_str().unwrap(), duck.to_str().unwrap());
        assert_eq!(check_file_backup("sqlite", "/x/app.db", s), Ok(()));
        assert_eq!(check_file_backup("duckdb", "/x/app.duckdb", d), Ok(()));
        assert!(check_file_backup("sqlite", "/x/app.db", d).unwrap_err().contains("not a SQLite"));
        assert!(check_file_backup("duckdb", "/x/app.duckdb", s).unwrap_err().contains("not a DuckDB"));
        assert!(check_file_backup("sqlite", ":memory:", s).unwrap_err().contains("memory"));
        assert!(check_file_backup("duckdb", "", d).is_err());
        assert!(check_file_backup("postgres", "/x", s).is_err());
    }

    #[tokio::test]
    async fn file_restore_refuses_memory_and_a_backup_of_the_wrong_kind() {
        let dir = tempfile::tempdir().unwrap();
        let db = dir.path().join("live.db");
        let drv: Arc<dyn SqlDriver> =
            Arc::new(crate::drivers::sqlite::SqliteDriver::connect(db.to_str().unwrap()).await.unwrap());
        drv.run_script("CREATE TABLE t (x); INSERT INTO t VALUES (1)").await.unwrap();
        let not_sqlite = dir.path().join("dump.sql");
        std::fs::write(&not_sqlite, b"CREATE TABLE t (x);").unwrap();
        let mem = Arc::new(crate::drivers::sqlite::SqliteDriver::connect(":memory:").await.unwrap());
        let e = file_restore(mem, "sqlite", ":memory:", not_sqlite.to_str().unwrap()).await.unwrap_err();
        assert!(e.contains("memory"), "{e}");
        let e = file_restore(drv, "sqlite", db.to_str().unwrap(), not_sqlite.to_str().unwrap()).await.unwrap_err();
        assert!(e.contains("not a SQLite database"), "{e}");
        let check = crate::drivers::sqlite::SqliteDriver::connect(db.to_str().unwrap()).await.unwrap();
        assert!(check.run_script("SELECT x FROM t").await.is_ok(), "the database is untouched");
    }
}
