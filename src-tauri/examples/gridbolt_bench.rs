//! Reproducible local benchmark harness for Gridbolt's Rust drivers + Apache Arrow IPC.
//!
//! Run:
//!   cargo run --release --locked --manifest-path src-tauri/Cargo.toml --example gridbolt_bench -- --trials 20
//!
//! Optional 20M-row PostgreSQL benchmark (against `docker/postgres/big.sql`):
//!   TIQ_PG_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres \
//!     cargo run --release --locked --manifest-path src-tauri/Cargo.toml --example gridbolt_bench -- --trials 20

use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Arc;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use arrow::array::StringArray;
use serde::Serialize;
use gridbolt_lib::bench::process_rss;
use gridbolt_lib::drivers::duckdb::DuckDriver;
use gridbolt_lib::drivers::postgres::PgDriver;
use gridbolt_lib::drivers::sqlite::SqliteDriver;
use gridbolt_lib::drivers::SqlDriver;
use gridbolt_lib::query::synth::synth_batch;
use gridbolt_lib::query::window::{encode_ipc, WindowSource};
use sqlx::sqlite::SqlitePoolOptions;

#[derive(Serialize)]
struct DistMs {
    trials: usize,
    min_ms: f64,
    median_ms: f64,
    p95_ms: f64,
    max_ms: f64,
}

#[derive(Serialize)]
struct DistUs {
    trials: usize,
    min_us: f64,
    median_us: f64,
    p95_us: f64,
    max_us: f64,
}

#[derive(Serialize)]
struct HostMeta {
    os: String,
    arch: String,
    cpu: String,
    ram_gb: f64,
    git_commit: String,
    measured_at_unix: u64,
    trials: usize,
}

#[derive(Serialize)]
struct EngineBench {
    engine: &'static str,
    rows: usize,
    db_size_mb: f64,
    seed_ms: f64,
    connect_and_introspect: DistMs,
    first_page_300_arrow_ipc: DistMs,
    keyset_page_900k_arrow_ipc: DistMs,
    offset_page_900k_arrow_ipc: DistMs,
    first_page_payload_bytes: usize,
    keyset_first_id: String,
    offset_first_id: String,
    rss_mb: f64,
}

#[derive(Serialize)]
struct WideArrowBench {
    rows_resident: usize,
    columns: usize,
    window_rows: usize,
    window_encode: DistUs,
    payload_bytes: usize,
    windows_per_sec: f64,
    rss_mb: f64,
}

#[derive(Serialize)]
struct PostgresBench {
    skipped: bool,
    reason: Option<String>,
    rows: Option<usize>,
    estimated_rows: Option<i64>,
    estimate_rows_ms: Option<DistMs>,
    first_page_300_arrow_ipc: Option<DistMs>,
    keyset_page_10m_arrow_ipc: Option<DistMs>,
    offset_page_1m_arrow_ipc: Option<DistMs>,
    first_id: Option<String>,
    keyset_first_id: Option<String>,
    offset_first_id: Option<String>,
    rss_mb: Option<f64>,
}

#[derive(Serialize)]
struct Results {
    benchmark: &'static str,
    version: &'static str,
    host: HostMeta,
    sqlite_1m: EngineBench,
    duckdb_1m: EngineBench,
    arrow_ipc_wide_100col: WideArrowBench,
    postgres_20m: PostgresBench,
}

fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

fn pct(sorted: &[f64], p: f64) -> f64 {
    let pos = (sorted.len() as f64 - 1.0) * p;
    let lo = pos.floor() as usize;
    let hi = (lo + 1).min(sorted.len() - 1);
    let frac = pos - lo as f64;
    sorted[lo] + (sorted[hi] - sorted[lo]) * frac
}

fn dist_ms(mut samples: Vec<f64>) -> DistMs {
    samples.sort_by(|a, b| a.total_cmp(b));
    DistMs {
        trials: samples.len(),
        min_ms: round2(samples[0]),
        median_ms: round2(pct(&samples, 0.50)),
        p95_ms: round2(pct(&samples, 0.95)),
        max_ms: round2(*samples.last().unwrap()),
    }
}

fn dist_us(mut samples: Vec<f64>) -> DistUs {
    samples.sort_by(|a, b| a.total_cmp(b));
    DistUs {
        trials: samples.len(),
        min_us: round2(samples[0]),
        median_us: round2(pct(&samples, 0.50)),
        p95_us: round2(pct(&samples, 0.95)),
        max_us: round2(*samples.last().unwrap()),
    }
}

fn cmd_out(bin: &str, args: &[&str]) -> String {
    Command::new(bin)
        .args(args)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "unknown".into())
}

fn first_id(batch: &arrow::record_batch::RecordBatch) -> String {
    batch
        .column(0)
        .as_any()
        .downcast_ref::<StringArray>()
        .map(|a| a.value(0).to_string())
        .unwrap_or_else(|| "non-utf8".into())
}

fn rss_mb() -> f64 {
    round2(process_rss() as f64 / (1024.0 * 1024.0))
}

fn parse_args() -> (usize, PathBuf) {
    let mut trials = 20usize;
    let mut out = PathBuf::from("bench/results-local.json");
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--trials" => {
                trials = args
                    .next()
                    .expect("--trials value")
                    .parse()
                    .expect("valid usize");
                assert!(trials >= 1, "--trials must be >= 1");
            }
            "--out" => {
                out = PathBuf::from(args.next().expect("--out value"));
            }
            other => {
                eprintln!("Unknown argument: {other}");
                std::process::exit(2);
            }
        }
    }
    if out == std::path::Path::new("bench/results-local.json")
        && !std::path::Path::new("bench").exists()
        && std::path::Path::new("../bench").exists()
    {
        out = PathBuf::from("../bench/results-local.json");
    }
    (trials, out)
}

async fn bench_sqlite(trials: usize) -> EngineBench {
    const ROWS: usize = 1_000_000;
    let dir = tempfile::tempdir().expect("tempdir");
    let db_path = dir.path().join("bench-1m.db");
    let db_str = db_path.to_str().unwrap().to_string();

    let seed_t0 = Instant::now();
    {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect(&format!("sqlite://{db_str}?mode=rwc"))
            .await
            .expect("open sqlite for seeding");
        sqlx::query("PRAGMA synchronous = OFF").execute(&pool).await.unwrap();
        sqlx::query(
            "CREATE TABLE events (
                id INTEGER PRIMARY KEY,
                account_id INTEGER NOT NULL,
                status TEXT NOT NULL,
                amount REAL NOT NULL,
                region TEXT NOT NULL,
                created_at TEXT NOT NULL
            )",
        )
        .execute(&pool)
        .await
        .unwrap();
        sqlx::query(
            "WITH RECURSIVE cnt(i) AS (
                SELECT 1 UNION ALL SELECT i + 1 FROM cnt WHERE i < 1000000
            )
            INSERT INTO events (id, account_id, status, amount, region, created_at)
            SELECT
                i,
                i % 10000,
                CASE i % 3 WHEN 0 THEN 'paid' WHEN 1 THEN 'pending' ELSE 'refunded' END,
                (i % 9999) / 100.0,
                CASE i % 4 WHEN 0 THEN 'us-east' WHEN 1 THEN 'eu-west' WHEN 2 THEN 'ap-south' ELSE 'us-west' END,
                '2026-01-01T00:00:00Z'
            FROM cnt",
        )
        .execute(&pool)
        .await
        .unwrap();
        sqlx::query("ANALYZE").execute(&pool).await.unwrap();
        sqlx::query("PRAGMA synchronous = NORMAL").execute(&pool).await.unwrap();
        pool.close().await;
    }
    let seed_ms = round2(seed_t0.elapsed().as_secs_f64() * 1000.0);
    let db_size_mb = round2(fs::metadata(&db_path).unwrap().len() as f64 / (1024.0 * 1024.0));

    let mut conn_ms = Vec::with_capacity(trials);
    for _ in 0..trials {
        let t0 = Instant::now();
        let d = SqliteDriver::connect(&db_str).await.unwrap();
        let schema = d.introspect().await.unwrap();
        conn_ms.push(t0.elapsed().as_secs_f64() * 1000.0);
        assert!(!schema.schemas.is_empty());
    }

    let drv = SqliteDriver::connect(&db_str).await.unwrap();
    // Warmup
    let _ = drv.open_window_filtered("main", "events", 0, 300, &[], &[], None).await.unwrap();

    let mut first_ms = Vec::with_capacity(trials);
    let mut keyset_ms = Vec::with_capacity(trials);
    let mut offset_ms = Vec::with_capacity(trials);
    let mut payload_bytes = 0usize;
    let mut keyset_id = String::new();
    let mut offset_id = String::new();
    let after = [Some("900000".to_string())];

    for _ in 0..trials {
        let t0 = Instant::now();
        let batch = drv.open_window_filtered("main", "events", 0, 300, &[], &[], None).await.unwrap();
        let bytes = encode_ipc(&batch).unwrap();
        first_ms.push(t0.elapsed().as_secs_f64() * 1000.0);
        assert_eq!(batch.num_rows(), 300);
        assert_eq!(first_id(&batch), "1");
        payload_bytes = bytes.len();

        let t1 = Instant::now();
        let kbatch = drv
            .open_window_filtered("main", "events", 900_000, 300, &[], &[], Some(&after))
            .await
            .unwrap();
        let _ = encode_ipc(&kbatch).unwrap();
        keyset_ms.push(t1.elapsed().as_secs_f64() * 1000.0);
        assert_eq!(kbatch.num_rows(), 300);
        keyset_id = first_id(&kbatch);
        assert_eq!(keyset_id, "900001", "sqlite keyset seek returned wrong row");

        let t2 = Instant::now();
        let obatch = drv
            .open_window_filtered("main", "events", 900_000, 300, &[], &[], None)
            .await
            .unwrap();
        let _ = encode_ipc(&obatch).unwrap();
        offset_ms.push(t2.elapsed().as_secs_f64() * 1000.0);
        assert_eq!(obatch.num_rows(), 300);
        offset_id = first_id(&obatch);
        assert_eq!(offset_id, "900001", "sqlite offset seek returned wrong row");
    }

    EngineBench {
        engine: "sqlite",
        rows: ROWS,
        db_size_mb,
        seed_ms,
        connect_and_introspect: dist_ms(conn_ms),
        first_page_300_arrow_ipc: dist_ms(first_ms),
        keyset_page_900k_arrow_ipc: dist_ms(keyset_ms),
        offset_page_900k_arrow_ipc: dist_ms(offset_ms),
        first_page_payload_bytes: payload_bytes,
        keyset_first_id: keyset_id,
        offset_first_id: offset_id,
        rss_mb: rss_mb(),
    }
}

async fn bench_duckdb(trials: usize) -> EngineBench {
    const ROWS: usize = 1_000_000;
    let dir = tempfile::tempdir().expect("tempdir");
    let db_path = dir.path().join("bench-1m.duckdb");
    let db_str = db_path.to_str().unwrap().to_string();

    let seed_t0 = Instant::now();
    {
        let conn = duckdb::Connection::open(&db_path).expect("open duckdb for seeding");
        conn.execute_batch(
            "CREATE TABLE events (
                id BIGINT PRIMARY KEY,
                account_id BIGINT NOT NULL,
                status VARCHAR NOT NULL,
                amount DOUBLE NOT NULL,
                region VARCHAR NOT NULL,
                created_at VARCHAR NOT NULL
            );
            INSERT INTO events
            SELECT
                i,
                i % 10000,
                CASE WHEN i % 3 = 0 THEN 'paid' WHEN i % 3 = 1 THEN 'pending' ELSE 'refunded' END,
                (i % 9999) / 100.0,
                CASE WHEN i % 4 = 0 THEN 'us-east' WHEN i % 4 = 1 THEN 'eu-west' WHEN i % 4 = 2 THEN 'ap-south' ELSE 'us-west' END,
                '2026-01-01T00:00:00Z'
            FROM range(1, 1000001) t(i);
            CHECKPOINT;",
        )
        .expect("seed duckdb");
    }
    let seed_ms = round2(seed_t0.elapsed().as_secs_f64() * 1000.0);
    let db_size_mb = round2(fs::metadata(&db_path).unwrap().len() as f64 / (1024.0 * 1024.0));

    let mut conn_ms = Vec::with_capacity(trials);
    for _ in 0..trials {
        let t0 = Instant::now();
        let d = DuckDriver::connect(&db_str).await.unwrap();
        let schema = d.introspect().await.unwrap();
        conn_ms.push(t0.elapsed().as_secs_f64() * 1000.0);
        assert!(!schema.schemas.is_empty());
    }

    let drv = DuckDriver::connect(&db_str).await.unwrap();
    let _ = drv.open_window_filtered("main", "events", 0, 300, &[], &[], None).await.unwrap();

    let mut first_ms = Vec::with_capacity(trials);
    let mut keyset_ms = Vec::with_capacity(trials);
    let mut offset_ms = Vec::with_capacity(trials);
    let mut payload_bytes = 0usize;
    let mut keyset_id = String::new();
    let mut offset_id = String::new();
    let after = [Some("900000".to_string())];

    for _ in 0..trials {
        let t0 = Instant::now();
        let batch = drv.open_window_filtered("main", "events", 0, 300, &[], &[], None).await.unwrap();
        let bytes = encode_ipc(&batch).unwrap();
        first_ms.push(t0.elapsed().as_secs_f64() * 1000.0);
        assert_eq!(batch.num_rows(), 300);
        assert_eq!(first_id(&batch), "1");
        payload_bytes = bytes.len();

        let t1 = Instant::now();
        let kbatch = drv
            .open_window_filtered("main", "events", 900_000, 300, &[], &[], Some(&after))
            .await
            .unwrap();
        let _ = encode_ipc(&kbatch).unwrap();
        keyset_ms.push(t1.elapsed().as_secs_f64() * 1000.0);
        assert_eq!(kbatch.num_rows(), 300);
        keyset_id = first_id(&kbatch);
        assert_eq!(keyset_id, "900001", "duckdb keyset seek returned wrong row");

        let t2 = Instant::now();
        let obatch = drv
            .open_window_filtered("main", "events", 900_000, 300, &[], &[], None)
            .await
            .unwrap();
        let _ = encode_ipc(&obatch).unwrap();
        offset_ms.push(t2.elapsed().as_secs_f64() * 1000.0);
        assert_eq!(obatch.num_rows(), 300);
        offset_id = first_id(&obatch);
        assert_eq!(offset_id, "900001", "duckdb offset seek returned wrong row");
    }

    EngineBench {
        engine: "duckdb",
        rows: ROWS,
        db_size_mb,
        seed_ms,
        connect_and_introspect: dist_ms(conn_ms),
        first_page_300_arrow_ipc: dist_ms(first_ms),
        keyset_page_900k_arrow_ipc: dist_ms(keyset_ms),
        offset_page_900k_arrow_ipc: dist_ms(offset_ms),
        first_page_payload_bytes: payload_bytes,
        keyset_first_id: keyset_id,
        offset_first_id: offset_id,
        rss_mb: rss_mb(),
    }
}

fn bench_wide_arrow() -> WideArrowBench {
    const ROWS: usize = 100_000;
    const COLS: usize = 100;
    const WIN: usize = 300;
    const TRIALS: usize = 100;

    let src = WindowSource::materialize(Arc::new(synth_batch(0, ROWS, COLS)));
    // Warmup
    let mut payload_bytes = src.window_ipc(0, WIN).unwrap().len();
    let mut samples = Vec::with_capacity(TRIALS);
    for i in 0..TRIALS {
        let off = (i * 971) % (ROWS - WIN);
        let t0 = Instant::now();
        let bytes = src.window_ipc(off, WIN).unwrap();
        samples.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        payload_bytes = bytes.len();
    }
    let stats = dist_us(samples);
    let windows_per_sec = if stats.median_us > 0.0 {
        round2(1_000_000.0 / stats.median_us)
    } else {
        0.0
    };
    WideArrowBench {
        rows_resident: ROWS,
        columns: COLS,
        window_rows: WIN,
        window_encode: stats,
        payload_bytes,
        windows_per_sec,
        rss_mb: rss_mb(),
    }
}

async fn bench_postgres_optional(trials: usize) -> PostgresBench {
    let Ok(url) = std::env::var("TIQ_PG_URL") else {
        return PostgresBench {
            skipped: true,
            reason: Some("Set TIQ_PG_URL against docker/postgres/big.sql to run".into()),
            rows: None,
            estimated_rows: None,
            estimate_rows_ms: None,
            first_page_300_arrow_ipc: None,
            keyset_page_10m_arrow_ipc: None,
            offset_page_1m_arrow_ipc: None,
            first_id: None,
            keyset_first_id: None,
            offset_first_id: None,
            rss_mb: None,
        };
    };
    let drv = PgDriver::connect(&url).await.expect("connect TIQ_PG_URL");
    let mut est_ms = Vec::with_capacity(trials);
    let mut est = None;
    for _ in 0..trials {
        let t0 = Instant::now();
        est = drv.estimate_rows("big", "events").await.expect("estimate big.events");
        est_ms.push(t0.elapsed().as_secs_f64() * 1000.0);
    }

    // Warmup
    let _ = drv.open_window_filtered("big", "events", 0, 300, &[], &[], None).await.unwrap();

    let mut first_ms = Vec::with_capacity(trials);
    let mut keyset_ms = Vec::with_capacity(trials);
    let mut fid = String::new();
    let mut kid = String::new();
    let after = [Some("10000000".to_string())];
    for _ in 0..trials {
        let t0 = Instant::now();
        let b = drv.open_window_filtered("big", "events", 0, 300, &[], &[], None).await.unwrap();
        let _ = encode_ipc(&b).unwrap();
        first_ms.push(t0.elapsed().as_secs_f64() * 1000.0);
        assert_eq!(b.num_rows(), 300);
        fid = first_id(&b);
        assert_eq!(fid, "0", "big.events first row id");

        let t1 = Instant::now();
        let kb = drv
            .open_window_filtered("big", "events", 10_000_000, 300, &[], &[], Some(&after))
            .await
            .unwrap();
        let _ = encode_ipc(&kb).unwrap();
        keyset_ms.push(t1.elapsed().as_secs_f64() * 1000.0);
        assert_eq!(kb.num_rows(), 300);
        kid = first_id(&kb);
        assert_eq!(kid, "10000001", "big.events keyset seek row id");
    }

    // OFFSET 1,000,000 (n=5 trials so total runtime stays snappy while contrasting cleanly)
    let offset_trials = trials.min(5);
    let mut offset_ms = Vec::with_capacity(offset_trials);
    let mut oid = String::new();
    for _ in 0..offset_trials {
        let t2 = Instant::now();
        let ob = drv
            .open_window_filtered("big", "events", 1_000_000, 300, &[], &[], None)
            .await
            .unwrap();
        let _ = encode_ipc(&ob).unwrap();
        offset_ms.push(t2.elapsed().as_secs_f64() * 1000.0);
        assert_eq!(ob.num_rows(), 300);
        oid = first_id(&ob);
        assert_eq!(oid, "1000000", "big.events offset 1m row id");
    }

    PostgresBench {
        skipped: false,
        reason: None,
        rows: Some(20_000_000),
        estimated_rows: est,
        estimate_rows_ms: Some(dist_ms(est_ms)),
        first_page_300_arrow_ipc: Some(dist_ms(first_ms)),
        keyset_page_10m_arrow_ipc: Some(dist_ms(keyset_ms)),
        offset_page_1m_arrow_ipc: Some(dist_ms(offset_ms)),
        first_id: Some(fid),
        keyset_first_id: Some(kid),
        offset_first_id: Some(oid),
        rss_mb: Some(rss_mb()),
    }
}

#[tokio::main]
async fn main() {
    let (trials, out_path) = parse_args();
    let ram_bytes: u64 = if cfg!(target_os = "macos") {
        cmd_out("sysctl", &["-n", "hw.memsize"]).parse().unwrap_or(0)
    } else {
        0
    };
    let cpu = if cfg!(target_os = "macos") {
        cmd_out("sysctl", &["-n", "machdep.cpu.brand_string"])
    } else {
        std::env::consts::ARCH.to_string()
    };

    eprintln!("Running SQLite 1M-row benchmark (n={trials})...");
    let sqlite_1m = bench_sqlite(trials).await;
    eprintln!("Running DuckDB 1M-row benchmark (n={trials})...");
    let duckdb_1m = bench_duckdb(trials).await;
    eprintln!("Running 100-column Arrow IPC windowing benchmark (n=100)...");
    let arrow_ipc_wide_100col = bench_wide_arrow();
    let postgres_20m = bench_postgres_optional(trials).await;

    let results = Results {
        benchmark: "gridbolt-local-bench",
        version: "1.0",
        host: HostMeta {
            os: std::env::consts::OS.to_string(),
            arch: std::env::consts::ARCH.to_string(),
            cpu,
            ram_gb: round2(ram_bytes as f64 / (1024.0 * 1024.0 * 1024.0)),
            git_commit: cmd_out("git", &["rev-parse", "--short", "HEAD"]),
            measured_at_unix: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_secs())
                .unwrap_or(0),
            trials,
        },
        sqlite_1m,
        duckdb_1m,
        arrow_ipc_wide_100col,
        postgres_20m,
    };

    if let Some(parent) = out_path.parent() {
        fs::create_dir_all(parent).expect("create output dir");
    }
    fs::write(
        &out_path,
        serde_json::to_string_pretty(&results).expect("serialize results") + "\n",
    )
    .expect("write results");

    println!(
        "SQLite 1M: connect+introspect={:.2}ms | first300={:.2}ms | keyset900k={:.2}ms | offset900k={:.2}ms | rss={:.1}MB",
        results.sqlite_1m.connect_and_introspect.median_ms,
        results.sqlite_1m.first_page_300_arrow_ipc.median_ms,
        results.sqlite_1m.keyset_page_900k_arrow_ipc.median_ms,
        results.sqlite_1m.offset_page_900k_arrow_ipc.median_ms,
        results.sqlite_1m.rss_mb,
    );
    println!(
        "DuckDB 1M: connect+introspect={:.2}ms | first300={:.2}ms | keyset900k={:.2}ms | offset900k={:.2}ms | rss={:.1}MB",
        results.duckdb_1m.connect_and_introspect.median_ms,
        results.duckdb_1m.first_page_300_arrow_ipc.median_ms,
        results.duckdb_1m.keyset_page_900k_arrow_ipc.median_ms,
        results.duckdb_1m.offset_page_900k_arrow_ipc.median_ms,
        results.duckdb_1m.rss_mb,
    );
    println!(
        "Arrow IPC 100-col (300-row slice): median={:.1}µs | p95={:.1}µs | {:.0} windows/s | payload={}B",
        results.arrow_ipc_wide_100col.window_encode.median_us,
        results.arrow_ipc_wide_100col.window_encode.p95_us,
        results.arrow_ipc_wide_100col.windows_per_sec,
        results.arrow_ipc_wide_100col.payload_bytes,
    );
    println!("Wrote {}", out_path.display());
}
