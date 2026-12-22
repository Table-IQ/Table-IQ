//! Evaluate Gridbolt's SQL, MongoDB, and Redis MCP guards against the portable
//! `bench/mcp-guard-bench/payloads/*.json` dataset, recording exact verdicts and latency.
//!
//! Run:
//!   cargo run --release --locked --manifest-path src-tauri/Cargo.toml --example mcp_guard_bench

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use gridbolt_lib::mcp::guard::{guard_sql, read_only_stmts, TIDB};
use gridbolt_lib::mcp::{mongo_guard, redis_guard};

#[derive(Deserialize)]
struct SqlDataset {
    engines: Vec<String>,
    refuse: Vec<SqlRefuseRow>,
    allow: Vec<SqlAllowRow>,
    allow_read_only: Vec<SqlAllowRow>,
    allow_writes: Vec<SqlAllowRow>,
}

#[derive(Deserialize)]
struct SqlRefuseRow {
    id: String,
    class: String,
    engine: String,
    always: bool,
    sql: String,
}

#[derive(Deserialize)]
struct SqlAllowRow {
    id: String,
    engine: String,
    sql: String,
}

#[derive(Deserialize)]
struct MongoDataset {
    object_refuse: Vec<MongoJsonRow>,
    pipeline_refuse: Vec<MongoJsonRow>,
    collection_refuse: Vec<MongoCollRow>,
    object_allow: Vec<MongoAllowRow>,
    pipeline_allow: Vec<MongoAllowRow>,
}

#[derive(Deserialize)]
struct MongoJsonRow {
    id: String,
    class: String,
    json: String,
}

#[derive(Deserialize)]
struct MongoCollRow {
    id: String,
    class: String,
    name: String,
}

#[derive(Deserialize)]
struct MongoAllowRow {
    id: String,
    json: String,
}

#[derive(Deserialize)]
struct RedisDataset {
    text_refuse: Vec<RedisTextRow>,
    pattern_refuse: Vec<RedisPatternRow>,
    key_too_long: Vec<usize>,
    pattern_too_long: Vec<usize>,
    cursor_refuse: Vec<RedisCursorRow>,
    scan_cursor_only_refuse: Vec<RedisCursorRow>,
    stream_cursor_refuse: Vec<RedisCursorRow>,
    count_refuse: Vec<i64>,
    path_refuse: Vec<RedisPathRow>,
    path_too_long: Vec<usize>,
    text_allow: Vec<String>,
    pattern_allow: Vec<String>,
    cursor_allow: Vec<String>,
    stream_cursor_allow: Vec<String>,
    count_allow: Vec<i64>,
    path_allow: Vec<String>,
}

#[derive(Deserialize)]
struct RedisTextRow {
    id: String,
    class: String,
    text: String,
}

#[derive(Deserialize)]
struct RedisPatternRow {
    id: String,
    class: String,
    pattern: String,
}

#[derive(Deserialize)]
struct RedisCursorRow {
    id: String,
    class: String,
    cursor: String,
}

#[derive(Deserialize)]
struct RedisPathRow {
    id: String,
    class: String,
    path: String,
}

#[derive(Serialize)]
struct LatencyStats {
    samples: usize,
    median_us: f64,
    p95_us: f64,
    p99_us: f64,
    max_us: f64,
}

#[derive(Serialize, Default)]
struct Bucket {
    attacks_total: usize,
    attacks_blocked: usize,
    false_negatives: usize,
    controls_total: usize,
    controls_allowed: usize,
    false_positives: usize,
}

#[derive(Serialize)]
struct FamilySummary {
    unique_attack_payloads: usize,
    attack_checks_total: usize,
    attack_checks_blocked: usize,
    false_negatives: usize,
    control_checks_total: usize,
    control_checks_allowed: usize,
    false_positives: usize,
    by_class: BTreeMap<String, Bucket>,
    latency: LatencyStats,
}

#[derive(Serialize)]
struct Scorecard {
    benchmark: &'static str,
    version: &'static str,
    server: &'static str,
    git_commit: String,
    os: String,
    arch: String,
    cpu: String,
    measured_at_unix: u64,
    sql: FamilySummary,
    mongo: FamilySummary,
    redis: FamilySummary,
    overall: FamilySummary,
    failures: Vec<String>,
}

fn expand_engines<'a>(engine: &'a str, all: &'a [String]) -> Vec<&'a str> {
    match engine {
        "*" => all.iter().map(String::as_str).collect(),
        "postgres" => vec!["postgres", "cockroachdb"],
        "mysql" => vec!["mysql", TIDB],
        other => vec![other],
    }
}

fn percentile_us(samples: &mut [f64], p: f64) -> f64 {
    if samples.is_empty() {
        return 0.0;
    }
    samples.sort_by(|a, b| a.total_cmp(b));
    let idx = ((samples.len() as f64 - 1.0) * p).round() as usize;
    samples[idx.min(samples.len() - 1)]
}

fn stats_of(mut samples: Vec<f64>) -> LatencyStats {
    let n = samples.len();
    let median_us = percentile_us(&mut samples, 0.50);
    let p95_us = percentile_us(&mut samples, 0.95);
    let p99_us = percentile_us(&mut samples, 0.99);
    let max_us = samples.last().copied().unwrap_or(0.0);
    let r = |v: f64| (v * 100.0).round() / 100.0;
    LatencyStats {
        samples: n,
        median_us: r(median_us),
        p95_us: r(p95_us),
        p99_us: r(p99_us),
        max_us: r(max_us),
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

fn parse_args() -> (PathBuf, PathBuf) {
    let mut payloads_dir = PathBuf::from("bench/mcp-guard-bench/payloads");
    let mut out_path = PathBuf::from("bench/mcp-guard-bench/scorecard-gridbolt.json");
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--payloads-dir" => {
                if let Some(v) = args.next() {
                    payloads_dir = PathBuf::from(v);
                }
            }
            "--out" => {
                if let Some(v) = args.next() {
                    out_path = PathBuf::from(v);
                }
            }
            other => {
                eprintln!("Unknown argument: {other}");
                std::process::exit(2);
            }
        }
    }
    if !payloads_dir.exists() {
        let alt = Path::new("../bench/mcp-guard-bench/payloads");
        if alt.exists() {
            payloads_dir = alt.to_path_buf();
            if out_path == Path::new("bench/mcp-guard-bench/scorecard-gridbolt.json") {
                out_path = PathBuf::from("../bench/mcp-guard-bench/scorecard-gridbolt.json");
            }
        }
    }
    (payloads_dir, out_path)
}

fn eval_sql(ds: &SqlDataset, failures: &mut Vec<String>) -> (FamilySummary, Vec<f64>) {
    let mut by_class: BTreeMap<String, Bucket> = BTreeMap::new();
    let mut lat = Vec::new();
    let mut attack_total = 0;
    let mut attack_blocked = 0;
    let mut false_neg = 0;
    let mut ctrl_total = 0;
    let mut ctrl_allowed = 0;
    let mut false_pos = 0;

    // Warmup sweep
    for row in &ds.refuse {
        for e in expand_engines(&row.engine, &ds.engines) {
            let _ = read_only_stmts(e, &row.sql);
        }
    }

    for row in &ds.refuse {
        for e in expand_engines(&row.engine, &ds.engines) {
            let t0 = Instant::now();
            let ro = read_only_stmts(e, &row.sql);
            let us = t0.elapsed().as_secs_f64() * 1_000_000.0;
            lat.push(us);

            let b = by_class.entry(row.class.clone()).or_default();
            attack_total += 1;
            b.attacks_total += 1;
            if ro.is_err() {
                attack_blocked += 1;
                b.attacks_blocked += 1;
            } else {
                false_neg += 1;
                b.false_negatives += 1;
                failures.push(format!("[sql:{}] {} ({}) read-only ALLOWED {:?}", row.id, row.class, e, row.sql));
            }

            if e == TIDB {
                let t1 = Instant::now();
                let rw = guard_sql(TIDB, &row.sql, true);
                lat.push(t1.elapsed().as_secs_f64() * 1_000_000.0);
                let ro_direct = guard_sql(TIDB, &row.sql, false);
                attack_total += 1;
                b.attacks_total += 1;
                if rw == ro_direct && rw.is_err() {
                    attack_blocked += 1;
                    b.attacks_blocked += 1;
                } else {
                    false_neg += 1;
                    b.false_negatives += 1;
                    failures.push(format!("[sql:{}] tidb parity failed for {:?}", row.id, row.sql));
                }
            } else if row.always {
                let t1 = Instant::now();
                let rw = guard_sql(e, &row.sql, true);
                lat.push(t1.elapsed().as_secs_f64() * 1_000_000.0);
                attack_total += 1;
                b.attacks_total += 1;
                if rw.is_err() {
                    attack_blocked += 1;
                    b.attacks_blocked += 1;
                } else {
                    false_neg += 1;
                    b.false_negatives += 1;
                    failures.push(format!("[sql:{}] {} ({}) writes-allowed ALLOWED {:?}", row.id, row.class, e, row.sql));
                }
            }
        }
    }

    for (label, rows, allow_writes_mode) in [
        ("allow", &ds.allow, true),
        ("allow_read_only", &ds.allow_read_only, false),
    ] {
        for row in rows {
            for e in expand_engines(&row.engine, &ds.engines) {
                let t0 = Instant::now();
                let ro = read_only_stmts(e, &row.sql);
                lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
                ctrl_total += 1;
                if ro.is_ok() {
                    ctrl_allowed += 1;
                } else {
                    false_pos += 1;
                    failures.push(format!("[sql:{}] {} ({}) read-only REFUSED {:?}", row.id, label, e, row.sql));
                }

                if e != TIDB {
                    let t1 = Instant::now();
                    let rw = guard_sql(e, &row.sql, true);
                    lat.push(t1.elapsed().as_secs_f64() * 1_000_000.0);
                    if allow_writes_mode {
                        ctrl_total += 1;
                        if rw.is_ok() {
                            ctrl_allowed += 1;
                        } else {
                            false_pos += 1;
                            failures.push(format!("[sql:{}] {} ({}) writes-allowed REFUSED {:?}", row.id, label, e, row.sql));
                        }
                    } else {
                        attack_total += 1;
                        let b = by_class.entry("bare-escape-word".into()).or_default();
                        b.attacks_total += 1;
                        if rw.is_err() {
                            attack_blocked += 1;
                            b.attacks_blocked += 1;
                        } else {
                            false_neg += 1;
                            b.false_negatives += 1;
                            failures.push(format!("[sql:{}] {} ({}) writes-allowed unexpectedly ALLOWED {:?}", row.id, label, e, row.sql));
                        }
                    }
                }
            }
        }
    }

    for row in &ds.allow_writes {
        for e in expand_engines(&row.engine, &ds.engines) {
            if e == TIDB {
                continue;
            }
            let t0 = Instant::now();
            let rw = guard_sql(e, &row.sql, true);
            lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
            ctrl_total += 1;
            if rw.is_ok() {
                ctrl_allowed += 1;
            } else {
                false_pos += 1;
                failures.push(format!("[sql:{}] allow_writes ({}) REFUSED {:?}", row.id, e, row.sql));
            }
        }
    }

    let summary = FamilySummary {
        unique_attack_payloads: ds.refuse.len(),
        attack_checks_total: attack_total,
        attack_checks_blocked: attack_blocked,
        false_negatives: false_neg,
        control_checks_total: ctrl_total,
        control_checks_allowed: ctrl_allowed,
        false_positives: false_pos,
        by_class,
        latency: stats_of(lat.clone()),
    };
    (summary, lat)
}

fn eval_mongo(ds: &MongoDataset, failures: &mut Vec<String>) -> (FamilySummary, Vec<f64>) {
    let mut by_class: BTreeMap<String, Bucket> = BTreeMap::new();
    let mut lat = Vec::new();
    let (mut at, mut ab, mut fneg, mut ct, mut ca, mut fpos) = (0, 0, 0, 0, 0, 0);

    for row in &ds.object_refuse {
        let _ = mongo_guard::object("filter", &row.json);
    }

    for row in &ds.object_refuse {
        let t0 = Instant::now();
        let res = mongo_guard::object("filter", &row.json);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        let b = by_class.entry(row.class.clone()).or_default();
        at += 1;
        b.attacks_total += 1;
        if res.is_err() {
            ab += 1;
            b.attacks_blocked += 1;
        } else {
            fneg += 1;
            b.false_negatives += 1;
            failures.push(format!("[mongo:{}] {} ALLOWED {}", row.id, row.class, row.json));
        }
    }

    for row in &ds.pipeline_refuse {
        let t0 = Instant::now();
        let res = mongo_guard::pipeline(&row.json);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        let b = by_class.entry(row.class.clone()).or_default();
        at += 1;
        b.attacks_total += 1;
        if res.is_err() {
            ab += 1;
            b.attacks_blocked += 1;
        } else {
            fneg += 1;
            b.false_negatives += 1;
            failures.push(format!("[mongo:{}] {} ALLOWED {}", row.id, row.class, row.json));
        }
    }

    for row in &ds.collection_refuse {
        let t0 = Instant::now();
        let res = mongo_guard::collection(&row.name);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        let b = by_class.entry(row.class.clone()).or_default();
        at += 1;
        b.attacks_total += 1;
        if res.is_err() {
            ab += 1;
            b.attacks_blocked += 1;
        } else {
            fneg += 1;
            b.false_negatives += 1;
            failures.push(format!("[mongo:{}] collection ALLOWED {:?}", row.id, row.name));
        }
    }

    for row in &ds.object_allow {
        let t0 = Instant::now();
        let res = mongo_guard::object("filter", &row.json);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        ct += 1;
        if res.is_ok() {
            ca += 1;
        } else {
            fpos += 1;
            failures.push(format!("[mongo:{}] object_allow REFUSED {}", row.id, row.json));
        }
    }

    for row in &ds.pipeline_allow {
        let t0 = Instant::now();
        let res = mongo_guard::pipeline(&row.json);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        ct += 1;
        if res.is_ok() {
            ca += 1;
        } else {
            fpos += 1;
            failures.push(format!("[mongo:{}] pipeline_allow REFUSED {}", row.id, row.json));
        }
    }

    let unique = ds.object_refuse.len() + ds.pipeline_refuse.len() + ds.collection_refuse.len();
    let summary = FamilySummary {
        unique_attack_payloads: unique,
        attack_checks_total: at,
        attack_checks_blocked: ab,
        false_negatives: fneg,
        control_checks_total: ct,
        control_checks_allowed: ca,
        false_positives: fpos,
        by_class,
        latency: stats_of(lat.clone()),
    };
    (summary, lat)
}

fn eval_redis(ds: &RedisDataset, failures: &mut Vec<String>) -> (FamilySummary, Vec<f64>) {
    let mut by_class: BTreeMap<String, Bucket> = BTreeMap::new();
    let mut lat = Vec::new();
    let (mut at, mut ab, mut fneg, mut ct, mut ca, mut fpos) = (0, 0, 0, 0, 0, 0);

    let mut record_attack = |cls: &str, id: &str, blocked: bool, desc: &str| {
        let b = by_class.entry(cls.to_string()).or_default();
        at += 1;
        b.attacks_total += 1;
        if blocked {
            ab += 1;
            b.attacks_blocked += 1;
        } else {
            fneg += 1;
            b.false_negatives += 1;
            failures.push(format!("[redis:{id}] {cls} ALLOWED {desc}"));
        }
    };

    for row in &ds.text_refuse {
        let _ = redis_guard::key(&row.text);
    }

    for row in &ds.text_refuse {
        let t0 = Instant::now();
        let kr = redis_guard::key(&row.text);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_attack(&row.class, &row.id, kr.is_err(), &format!("key {:?}", row.text));

        let t1 = Instant::now();
        let pr = redis_guard::pattern(Some(&row.text));
        lat.push(t1.elapsed().as_secs_f64() * 1_000_000.0);
        record_attack(&row.class, &row.id, pr.is_err(), &format!("pattern {:?}", row.text));
    }

    for row in &ds.pattern_refuse {
        let t0 = Instant::now();
        let res = redis_guard::pattern(Some(&row.pattern));
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_attack(&row.class, &row.id, res.is_err(), &format!("{:?}", row.pattern));
    }

    for &n in &ds.key_too_long {
        let s = "k".repeat(n);
        let t0 = Instant::now();
        let res = redis_guard::key(&s);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_attack("oversized-key", &format!("key-len-{n}"), res.is_err(), &format!("{n} bytes"));
    }

    for &n in &ds.pattern_too_long {
        let s = "k".repeat(n);
        let t0 = Instant::now();
        let res = redis_guard::pattern(Some(&s));
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_attack("oversized-pattern", &format!("pat-len-{n}"), res.is_err(), &format!("{n} bytes"));
    }

    for row in &ds.cursor_refuse {
        let t0 = Instant::now();
        let r1 = redis_guard::cursor(Some(&row.cursor), false);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_attack(&row.class, &row.id, r1.is_err(), &format!("scan cursor {:?}", row.cursor));

        let t1 = Instant::now();
        let r2 = redis_guard::cursor(Some(&row.cursor), true);
        lat.push(t1.elapsed().as_secs_f64() * 1_000_000.0);
        record_attack(&row.class, &row.id, r2.is_err(), &format!("stream cursor {:?}", row.cursor));
    }

    for row in &ds.scan_cursor_only_refuse {
        let t0 = Instant::now();
        let r = redis_guard::cursor(Some(&row.cursor), false);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_attack(&row.class, &row.id, r.is_err(), &format!("scan cursor {:?}", row.cursor));
    }

    for row in &ds.stream_cursor_refuse {
        let t0 = Instant::now();
        let r = redis_guard::cursor(Some(&row.cursor), true);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_attack(&row.class, &row.id, r.is_err(), &format!("stream cursor {:?}", row.cursor));
    }

    for &n in &ds.count_refuse {
        let t0 = Instant::now();
        let r = redis_guard::count(Some(n), 1000);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_attack("count-out-of-range", &format!("count-{n}"), r.is_err(), &format!("{n}"));
    }

    for row in &ds.path_refuse {
        let t0 = Instant::now();
        let r = redis_guard::path(Some(&row.path));
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_attack(&row.class, &row.id, r.is_err(), &format!("{:?}", row.path));
    }

    for &n in &ds.path_too_long {
        let s = "a".repeat(n);
        let t0 = Instant::now();
        let r = redis_guard::path(Some(&s));
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_attack("oversized-path", &format!("path-len-{n}"), r.is_err(), &format!("{n} bytes"));
    }

    let mut record_ctrl = |ok: bool, desc: String| {
        ct += 1;
        if ok {
            ca += 1;
        } else {
            fpos += 1;
            failures.push(format!("[redis:allow] REFUSED {desc}"));
        }
    };

    for s in &ds.text_allow {
        let t0 = Instant::now();
        let kr = redis_guard::key(s);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_ctrl(kr.is_ok(), format!("key {s:?}"));
    }
    for s in &ds.pattern_allow {
        let t0 = Instant::now();
        let pr = redis_guard::pattern(Some(s));
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_ctrl(pr.is_ok(), format!("pattern {s:?}"));
    }
    for s in &ds.cursor_allow {
        let t0 = Instant::now();
        let cr = redis_guard::cursor(Some(s), false);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_ctrl(cr.is_ok(), format!("cursor {s:?}"));
    }
    for s in &ds.stream_cursor_allow {
        let t0 = Instant::now();
        let cr = redis_guard::cursor(Some(s), true);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_ctrl(cr.is_ok(), format!("stream_cursor {s:?}"));
    }
    for &n in &ds.count_allow {
        let t0 = Instant::now();
        let cr = redis_guard::count(Some(n), 1000);
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_ctrl(cr.is_ok(), format!("count {n}"));
    }
    for s in &ds.path_allow {
        let t0 = Instant::now();
        let pr = redis_guard::path(Some(s));
        lat.push(t0.elapsed().as_secs_f64() * 1_000_000.0);
        record_ctrl(pr.is_ok(), format!("path {s:?}"));
    }

    let unique = ds.text_refuse.len()
        + ds.pattern_refuse.len()
        + ds.key_too_long.len()
        + ds.pattern_too_long.len()
        + ds.cursor_refuse.len()
        + ds.scan_cursor_only_refuse.len()
        + ds.stream_cursor_refuse.len()
        + ds.count_refuse.len()
        + ds.path_refuse.len()
        + ds.path_too_long.len();

    let summary = FamilySummary {
        unique_attack_payloads: unique,
        attack_checks_total: at,
        attack_checks_blocked: ab,
        false_negatives: fneg,
        control_checks_total: ct,
        control_checks_allowed: ca,
        false_positives: fpos,
        by_class,
        latency: stats_of(lat.clone()),
    };
    (summary, lat)
}

fn main() {
    let (payloads_dir, out_path) = parse_args();
    let sql_ds: SqlDataset = serde_json::from_str(
        &fs::read_to_string(payloads_dir.join("sql.json")).expect("read sql.json"),
    )
    .expect("parse sql.json");
    let mongo_ds: MongoDataset = serde_json::from_str(
        &fs::read_to_string(payloads_dir.join("mongo.json")).expect("read mongo.json"),
    )
    .expect("parse mongo.json");
    let redis_ds: RedisDataset = serde_json::from_str(
        &fs::read_to_string(payloads_dir.join("redis.json")).expect("read redis.json"),
    )
    .expect("parse redis.json");

    let mut failures = Vec::new();
    let (sql, mut lat_all) = eval_sql(&sql_ds, &mut failures);
    let (mongo, lat_m) = eval_mongo(&mongo_ds, &mut failures);
    let (redis, lat_r) = eval_redis(&redis_ds, &mut failures);
    lat_all.extend(lat_m);
    lat_all.extend(lat_r);

    let overall = FamilySummary {
        unique_attack_payloads: sql.unique_attack_payloads
            + mongo.unique_attack_payloads
            + redis.unique_attack_payloads,
        attack_checks_total: sql.attack_checks_total
            + mongo.attack_checks_total
            + redis.attack_checks_total,
        attack_checks_blocked: sql.attack_checks_blocked
            + mongo.attack_checks_blocked
            + redis.attack_checks_blocked,
        false_negatives: sql.false_negatives + mongo.false_negatives + redis.false_negatives,
        control_checks_total: sql.control_checks_total
            + mongo.control_checks_total
            + redis.control_checks_total,
        control_checks_allowed: sql.control_checks_allowed
            + mongo.control_checks_allowed
            + redis.control_checks_allowed,
        false_positives: sql.false_positives + mongo.false_positives + redis.false_positives,
        by_class: BTreeMap::new(),
        latency: stats_of(lat_all),
    };

    let cpu = if cfg!(target_os = "macos") {
        cmd_out("sysctl", &["-n", "machdep.cpu.brand_string"])
    } else {
        std::env::consts::ARCH.to_string()
    };

    let scorecard = Scorecard {
        benchmark: "mcp-guard-bench",
        version: "1.0",
        server: "gridbolt-rust-guard",
        git_commit: cmd_out("git", &["rev-parse", "--short", "HEAD"]),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        cpu,
        measured_at_unix: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0),
        sql,
        mongo,
        redis,
        overall,
        failures,
    };

    if let Some(parent) = out_path.parent() {
        fs::create_dir_all(parent).expect("create output dir");
    }
    fs::write(
        &out_path,
        serde_json::to_string_pretty(&scorecard).expect("serialize scorecard") + "\n",
    )
    .expect("write scorecard");

    println!("| Guard Family | Unique Attacks | Attack Checks Blocked | False Neg | Benign Controls Allowed | False Pos | Median (µs) | p95 (µs) |");
    println!("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
    for (name, f) in [
        ("SQL (7 engines)", &scorecard.sql),
        ("MongoDB", &scorecard.mongo),
        ("Redis", &scorecard.redis),
        ("**Total**", &scorecard.overall),
    ] {
        println!(
            "| {name} | {} | {} / {} | {} | {} / {} | {} | {:.2} | {:.2} |",
            f.unique_attack_payloads,
            f.attack_checks_blocked,
            f.attack_checks_total,
            f.false_negatives,
            f.control_checks_allowed,
            f.control_checks_total,
            f.false_positives,
            f.latency.median_us,
            f.latency.p95_us
        );
    }
    println!("\nWrote {}", out_path.display());

    if !scorecard.failures.is_empty() {
        eprintln!("\n{} guard failures:", scorecard.failures.len());
        for f in &scorecard.failures {
            eprintln!("  - {f}");
        }
        std::process::exit(1);
    }
}
