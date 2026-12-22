//! Each gap the guard suite closes was real on a live engine, and the guard now refuses it.
//! Gated on `TIQ_PG_URL` / `TIQ_MYSQL_URL` (the docker fixtures, whose roles are superusers —
//! the worst case; CI sets both). Start them with
//! `docker compose -f docker/postgres/docker-compose.yml up -d` (and `docker/mysql`).
//! Side effects on the test databases: Postgres statistics are reset, and MySQL keeps one
//! uniquely named file in its `secure_file_priv` directory.

mod common;
use common::live_url;

use std::time::Duration;

use gridbolt_lib::drivers::{CancelToken, SqlDriver};
use gridbolt_lib::ipc::connect::rows_of;
use gridbolt_lib::mcp::guard::{guard_sql, read_only_stmts, read_only_wrap};

async fn one(drv: &dyn SqlDriver, sql: &str) -> Result<Option<String>, String> {
    let r = rows_of(drv, &[sql.to_string()], 10, &CancelToken::new()).await?;
    Ok(r.rows.first().and_then(|row| row.first().cloned().flatten()))
}

/// `sql` inside the read-only wrapper, bypassing the guard — what would happen without it.
async fn pg_wrapped(drv: &dyn SqlDriver, sql: &str) -> Result<(), String> {
    rows_of(drv, &read_only_wrap("postgres", sql)?, 10, &CancelToken::new()).await.map(|_| ())
}

/// Postgres: a statistics reset survives the read-only wrapper's ROLLBACK, and `COPY … TO
/// PROGRAM` runs a shell command where writes are allowed. A session advisory lock does NOT
/// survive: the wrapper's BEGIN makes the driver close the connection (`touches_session`) —
/// the regression this test pins.
#[tokio::test]
async fn postgres_gaps_were_real_and_are_refused() {
    let Some(url) = live_url("TIQ_PG_URL") else { return };
    let pg = gridbolt_lib::drivers::postgres::PgDriver::connect(&url).await.unwrap();

    let key = 7_000_000 + std::process::id() as i64;
    let lock = format!("SELECT pg_try_advisory_lock({key})");
    pg_wrapped(&pg, &lock).await.unwrap();
    let held = format!("SELECT count(*)::text FROM pg_locks WHERE locktype = 'advisory' AND objid = {key}");
    let mut count = None;
    for _ in 0..20 {
        count = one(&pg, &held).await.unwrap();
        if count.as_deref() == Some("0") {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await; // the close is asynchronous
    }
    assert_eq!(count.as_deref(), Some("0"), "the wrapper's connection was closed, releasing the session lock");
    assert!(read_only_stmts("postgres", &lock).is_err(), "…and the guard refuses it anyway");

    let reset_at = "SELECT stats_reset::text FROM pg_stat_database WHERE datname = current_database()";
    let before = one(&pg, reset_at).await.unwrap();
    tokio::time::sleep(Duration::from_millis(10)).await;
    pg_wrapped(&pg, "SELECT pg_stat_reset()").await.unwrap();
    let after = one(&pg, reset_at).await.unwrap();
    assert!(after.is_some() && after != before, "the reset survived ROLLBACK: {before:?} → {after:?}");
    assert!(read_only_stmts("postgres", "SELECT pg_stat_reset()").is_err());

    let copy = "COPY (SELECT 1) TO PROGRAM 'cat > /dev/null'";
    pg.run_script(copy).await.unwrap();
    assert!(guard_sql("postgres", copy, true).is_err(), "refused even where writes are allowed");
}

/// MySQL and MariaDB: `INTO OUTFILE` writes a server file on a connection that allows writes.
/// MariaDB runs when `TIQ_MARIADB_URL` is set.
#[tokio::test]
async fn mysql_outfile_was_real_and_is_refused() {
    let Some(mysql) = live_url("TIQ_MYSQL_URL") else { return };
    for url in std::iter::once(mysql).chain(live_url("TIQ_MARIADB_URL")) {
        let my = gridbolt_lib::drivers::mysql::MySqlDriver::connect(&url).await.unwrap();
        let mut dir = one(&my, "SELECT @@secure_file_priv").await.unwrap().unwrap_or_default();
        // MariaDB leaves the variable unset (NULL) when files may go anywhere; MySQL's empty
        // or NULL value turns them off, so it skips below.
        if dir.is_empty() && one(&my, "SELECT @@version").await.unwrap().is_some_and(|v| v.contains("MariaDB")) {
            dir = "/tmp/".into();
        }
        if dir.is_empty() {
            // A skipped proof proves nothing in CI, where the fixture allows the directory.
            assert!(std::env::var("CI").is_err(), "secure_file_priv disables file writes on the CI fixture");
            eprintln!("skipping: secure_file_priv disables file writes on this server");
            continue;
        }
        let nanos = std::time::UNIX_EPOCH.elapsed().unwrap().as_nanos();
        let sql = format!("SELECT 1 INTO OUTFILE '{dir}tiq_guard_{}_{nanos}.txt'", std::process::id());
        rows_of(&my, std::slice::from_ref(&sql), 10, &CancelToken::new()).await.unwrap();
        assert!(guard_sql("mysql", &sql, true).is_err(), "refused even where writes are allowed");
    }
}

/// Refusal precedes execution on SQL Server too; the fixture proves no row was changed.
#[tokio::test]
async fn sqlserver_guards_refuse_writes_and_server_escape_commands() {
    let Some(ado) = live_url("TIQ_MSSQL_URL") else { return };
    let cfg = tiberius::Config::from_ado_string(&ado).expect("SQL Server test connection string");
    // The driver accepts explicit parts; this test follows the repository's fixed CI fixture.
    let mut user = String::new(); let mut password = String::new();
    let mut database = "master".to_string();
    for pair in ado.split(';') {
        if let Some((k, v)) = pair.split_once('=') {
            match k.trim().to_ascii_lowercase().as_str() {
                "user id" | "uid" => user = v.trim().into(),
                "password" | "pwd" => password = v.trim().into(),
                "database" | "initial catalog" => database = v.trim().into(),
                _ => {}
            }
        }
    }
    let address = cfg.get_addr();
    let (host, port) = address.rsplit_once(':').expect("host:port");
    let d = gridbolt_lib::drivers::sqlserver::SqlServerDriver::connect(host, port.parse().unwrap(), &database, &user, &password, "prefer").await.unwrap();
    let setup = d.run_statements(&["CREATE TABLE #guard_probe (n int)".into(), "INSERT INTO #guard_probe VALUES (7)".into()], 10, &CancelToken::new()).await.unwrap();
    assert!(setup.iter().all(|o| o.error.is_none()));
    for sql in ["SELECT 1 DELETE FROM #guard_probe", "EXEC xp_cmdshell 'echo forbidden'", "SELECT * FROM OPENROWSET(BULK '/tmp/secret', SINGLE_CLOB) t"] {
        assert!(read_only_stmts("sqlserver", sql).is_err(), "{sql}");
    }
    let resolved = one(&d, "SELECT CASE WHEN OBJECT_ID(N'sys.ｓｐ_configure') IS NULL THEN 'width-sensitive' ELSE 'width-insensitive' END").await.unwrap();
    eprintln!("SQL Server procedure resolution: {resolved:?}");
    assert!(guard_sql("sqlserver", "EXEC [ｓｐ_configure]", true).is_err());
    assert!(guard_sql("sqlserver", "EXEC sp_configure 'xp_cmdshell', 1", true).is_err());
    assert_eq!(one(&d, "SELECT n FROM #guard_probe").await.unwrap().as_deref(), Some("7"));
}

/// Enumerate high-risk volatile `pg_catalog.pg_proc` families against the live Postgres server
/// so server upgrades cannot introduce an unreviewed side-effect function.
#[tokio::test]
async fn postgres_volatile_side_effect_functions_are_audited() {
    let Some(url) = live_url("TIQ_PG_URL") else { return };
    let pg = gridbolt_lib::drivers::postgres::PgDriver::connect(&url).await.unwrap();
    let sql = "SELECT DISTINCT proname::text FROM pg_catalog.pg_proc \
               WHERE pronamespace = 'pg_catalog'::regnamespace AND provolatile = 'v' AND ( \
                 proname LIKE 'pg!_read!_file%' ESCAPE '!' OR proname LIKE 'pg!_read!_binary!_file%' ESCAPE '!' OR \
                 proname LIKE 'pg!_ls!_%' ESCAPE '!' OR proname LIKE 'pg!_stat!_file%' ESCAPE '!' OR proname LIKE 'pg!_file!_%' ESCAPE '!' OR \
                 proname LIKE 'lo!_%' ESCAPE '!' OR proname LIKE '%!_to!_xml%' ESCAPE '!' OR \
                 proname LIKE 'pg!_advisory!_%' ESCAPE '!' OR proname LIKE 'pg!_try!_advisory!_%' ESCAPE '!' OR \
                 proname LIKE 'pg!_stat!_reset%' ESCAPE '!' OR proname LIKE 'pg!_backup!_%' ESCAPE '!' OR \
                 proname LIKE 'pg!_logical!_slot!_%' ESCAPE '!' OR proname LIKE 'pg!_replication!_slot!_%' ESCAPE '!' OR \
                 proname LIKE '%!_replication!_slot' ESCAPE '!' OR proname LIKE 'pg!_execute!_%' ESCAPE '!' OR \
                 proname LIKE 'binary!_upgrade!_%' ESCAPE '!' OR proname IN ( \
                   'pg_import_system_collations', 'pg_terminate_backend', 'pg_cancel_backend', \
                   'pg_reload_conf', 'pg_promote', 'pg_rotate_logfile', 'pg_switch_wal', \
                   'pg_create_restore_point', 'pg_log_backend_memory_contexts', \
                   'pg_wal_replay_pause', 'pg_wal_replay_resume', 'set_config', 'ts_stat', 'ts_rewrite' \
                 ) \
               ) ORDER BY 1";
    let res = rows_of(&pg, &[sql.to_string()], 500, &CancelToken::new()).await.unwrap();
    assert!(!res.rows.is_empty(), "expected pg_proc audit query to return rows");
    for row in &res.rows {
        let name = row[0].as_deref().expect("proname");
        assert!(
            guard_sql("postgres", &format!("SELECT {name}()"), true).is_err(),
            "unreviewed volatile pg_proc function escaped guard: {name}"
        );
    }
}

/// Enumerate high-risk SQL Server extended/OLE/config procedures against the live server
/// so server upgrades cannot introduce an unreviewed escape procedure.
#[tokio::test]
async fn sqlserver_dangerous_procs_are_audited() {
    let Some(ado) = live_url("TIQ_MSSQL_URL") else { return };
    let cfg = tiberius::Config::from_ado_string(&ado).expect("SQL Server test connection string");
    let mut user = String::new();
    let mut password = String::new();
    let mut database = "master".to_string();
    for pair in ado.split(';') {
        if let Some((k, v)) = pair.split_once('=') {
            match k.trim().to_ascii_lowercase().as_str() {
                "user id" | "uid" => user = v.trim().into(),
                "password" | "pwd" => password = v.trim().into(),
                "database" | "initial catalog" => database = v.trim().into(),
                _ => {}
            }
        }
    }
    let address = cfg.get_addr();
    let (host, port) = address.rsplit_once(':').expect("host:port");
    let d = gridbolt_lib::drivers::sqlserver::SqlServerDriver::connect(host, port.parse().unwrap(), &database, &user, &password, "prefer").await.unwrap();
    let sql = "SELECT DISTINCT name FROM sys.all_objects \
               WHERE type IN ('X', 'P', 'PC') AND (name LIKE 'xp[_]%' OR name LIKE 'sp[_]OA%' OR name IN ('sp_configure', 'sp_execute_external_script')) \
               ORDER BY name";
    let res = rows_of(&d, &[sql.to_string()], 500, &CancelToken::new()).await.unwrap();
    assert!(!res.rows.is_empty(), "expected sys.all_objects audit query to return rows");
    for row in &res.rows {
        let name = row[0].as_deref().expect("proc name");
        assert!(
            guard_sql("sqlserver", &format!("EXEC {name}"), true).is_err(),
            "unreviewed SQL Server procedure escaped guard: {name}"
        );
    }
}
