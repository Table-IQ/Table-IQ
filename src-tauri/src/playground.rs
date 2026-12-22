//! 1-Click Storefront Playground SQLite database and Instant Local File Inspector
//! (`.parquet`, `.csv`, `.tsv`, `.json`, `.jsonl`, `.ndjson`, `.sqlite`, `.duckdb`).

use std::path::{Path, PathBuf};

use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
use tauri::State;

use crate::connections::ConnConfig;
use crate::ipc::connect::ConnState;

pub const PLAYGROUND_CONN_ID: &str = "playground-storefront";

/// Stable cross-platform FNV-1a 64-bit hash (unlike `DefaultHasher`, guaranteed deterministic).
fn stable_hash_hex(input: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in input.as_bytes() {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{h:016x}")
}

/// Sanitize a file stem into a safe unquoted/quoted SQL identifier (`[A-Za-z0-9_]`, non-empty).
pub(crate) fn sanitize_ident(stem: &str) -> String {
    let mut out = String::with_capacity(stem.len());
    for ch in stem.chars() {
        if ch.is_ascii_alphanumeric() || ch == '_' {
            out.push(ch.to_ascii_lowercase());
        } else if !out.ends_with('_') {
            out.push('_');
        }
    }
    let trimmed = out.trim_matches('_').to_string();
    if trimmed.is_empty() {
        "data".into()
    } else if trimmed.chars().next().is_some_and(|c| c.is_ascii_digit()) {
        format!("t_{trimmed}")
    } else {
        trimmed
    }
}

/// Escape single quotes for DuckDB string literals.
fn escape_sql_literal(s: &str) -> String {
    s.replace('\'', "''")
}

/// Create and seed `<dir>/playground/storefront.sqlite` idempotently.
/// Set `reset = true` to recreate from scratch.
pub async fn ensure_playground_sqlite(dir: &Path, reset: bool) -> Result<PathBuf, String> {
    let pg_dir = dir.join("playground");
    std::fs::create_dir_all(&pg_dir).map_err(|e| format!("Could not create playground folder: {e}"))?;
    let db_path = pg_dir.join("storefront.sqlite");
    if reset && db_path.exists() {
        std::fs::remove_file(&db_path).map_err(|e| format!("Could not reset playground DB: {e}"))?;
    }

    let opts = SqliteConnectOptions::new()
        .filename(&db_path)
        .create_if_missing(true)
        .foreign_keys(true);
    let pool = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(opts)
        .await
        .map_err(|e| format!("Could not open playground DB: {e}"))?;

    // Check if already seeded.
    let existing: Option<(i64,)> = sqlx::query_as(
        "SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = 'orders'",
    )
    .fetch_optional(&pool)
    .await
    .map_err(|e| e.to_string())?;
    if existing.map(|(n,)| n).unwrap_or(0) > 0 {
        let count: (i64,) = sqlx::query_as("SELECT count(*) FROM orders")
            .fetch_one(&pool)
            .await
            .map_err(|e| e.to_string())?;
        if count.0 > 0 {
            pool.close().await;
            return Ok(db_path);
        }
    }

    let schema_sql = r#"
        CREATE TABLE IF NOT EXISTS customers (
            id INTEGER PRIMARY KEY,
            full_name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            phone TEXT NOT NULL,
            tier TEXT NOT NULL CHECK (tier IN ('free', 'pro', 'team')),
            created_at TEXT NOT NULL,
            metadata_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS products (
            id INTEGER PRIMARY KEY,
            sku TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            price_cents INTEGER NOT NULL,
            stock INTEGER NOT NULL,
            active INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY,
            customer_id INTEGER NOT NULL REFERENCES customers(id),
            status TEXT NOT NULL,
            payment_status TEXT NOT NULL,
            total_cents INTEGER NOT NULL,
            notes TEXT,
            placed_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS order_items (
            id INTEGER PRIMARY KEY,
            order_id INTEGER NOT NULL REFERENCES orders(id),
            product_id INTEGER NOT NULL REFERENCES products(id),
            qty INTEGER NOT NULL,
            unit_price_cents INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS audit_events (
            id INTEGER PRIMARY KEY,
            actor TEXT NOT NULL,
            action TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            occurred_at TEXT NOT NULL
        );
    "#;
    sqlx::raw_sql(schema_sql)
        .execute(&pool)
        .await
        .map_err(|e| format!("Failed creating playground schema: {e}"))?;

    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;

    let first_names = [
        "Aarav", "Maya", "Liam", "Sofia", "Noah", "Priya", "Ethan", "Chloe", "Rohan", "Zoe",
        "Lucas", "Nadia", "Oliver", "Ananya", "Mateo", "Hana", "Leo", "Iris", "Kabir", "Elena",
        "Owen", "Sana", "Felix", "Tessa", "Vikram",
    ];
    let last_names = [
        "Patel", "Chen", "Brooks", "Garcia", "Kim", "Nair", "Wright", "Lopez", "Singh", "Tanaka",
    ];
    let tiers = ["free", "pro", "team"];
    for (i, first) in first_names.iter().enumerate() {
        let id = (i + 1) as i64;
        let last = last_names[i % last_names.len()];
        let full_name = format!("{first} {last}");
        let email = format!("{}.{}@example.test", first.to_ascii_lowercase(), last.to_ascii_lowercase());
        let phone = format!("+1-555-01{:02}", id);
        let tier = tiers[i % tiers.len()];
        let created_at = format!("2026-{:02}-{:02}T10:{:02}:00Z", (i % 9) + 1, (i % 25) + 1, (i * 7) % 60);
        let metadata_json = format!(
            r#"{{"region":"{}","newsletter":{},"source":"playground"}}"#,
            ["us-east", "eu-west", "ap-south"][i % 3],
            if i % 2 == 0 { "true" } else { "false" }
        );
        sqlx::query(
            "INSERT INTO customers (id, full_name, email, phone, tier, created_at, metadata_json) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(id)
        .bind(full_name)
        .bind(email)
        .bind(phone)
        .bind(tier)
        .bind(created_at)
        .bind(metadata_json)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
    }

    let products: &[(&str, &str, &str, i64, i64)] = &[
        ("GB-KEY-01", "Machined Keycap Set", "hardware", 6900, 140),
        ("GB-MAT-02", "Anodized Desk Mat", "hardware", 4500, 88),
        ("GB-CAB-03", "Braided USB-C Cable", "hardware", 2400, 310),
        ("GB-STA-04", "Aluminum Laptop Stand", "hardware", 9500, 52),
        ("GB-HUB-05", "Thunderbolt Dock Mini", "hardware", 14900, 31),
        ("GB-MUG-06", "Carbon Ceramic Mug", "lifestyle", 2900, 200),
        ("GB-TEE-07", "Arc Cyan Pocket Tee", "apparel", 3400, 95),
        ("GB-HOO-08", "Heavyweight Slate Hoodie", "apparel", 7800, 44),
        ("GB-STK-09", "Bolted G Sticker Pack", "accessories", 900, 500),
        ("GB-NBK-10", "Dot-Grid Field Notebook", "stationery", 1800, 240),
        ("GB-PEN-11", "Titanium Gel Pen", "stationery", 5200, 67),
        ("GB-CAP-12", "Minimalist Twill Cap", "apparel", 2800, 72),
        ("GB-BAG-13", "Everyday Tech Sling", "accessories", 8900, 38),
        ("GB-LAM-14", "Monitor Light Bar", "hardware", 10900, 49),
        ("GB-MIC-15", "Compact Desk Mic", "audio", 12900, 25),
        ("GB-PAD-16", "Acoustic Mouse Pad", "hardware", 3900, 115),
        ("GB-TRV-17", "Cable Organizer Roll", "accessories", 3200, 160),
        ("GB-CLN-18", "Microfiber Screen Kit", "accessories", 1400, 290),
    ];
    for (i, (sku, name, cat, price, stock)) in products.iter().enumerate() {
        let id = (i + 1) as i64;
        sqlx::query(
            "INSERT INTO products (id, sku, name, category, price_cents, stock, active) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(id)
        .bind(*sku)
        .bind(*name)
        .bind(*cat)
        .bind(*price)
        .bind(*stock)
        .bind(if i == 17 { 0_i64 } else { 1_i64 })
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
    }

    let statuses = ["pending", "processing", "shipped", "delivered", "cancelled"];
    let pay_statuses = ["paid", "paid", "paid", "unpaid", "refunded"];
    let mut item_id = 1_i64;
    for order_id in 1_i64..=60 {
        let customer_id = ((order_id - 1) % 25) + 1;
        let status = statuses[(order_id as usize) % statuses.len()];
        let pay_status = pay_statuses[(order_id as usize) % pay_statuses.len()];
        let qty_a = (order_id % 3) + 1;
        let prod_a = ((order_id * 3) % 18) + 1;
        let prod_b = ((order_id * 5 + 1) % 18) + 1;
        let price_a = products[(prod_a - 1) as usize].3;
        let price_b = products[(prod_b - 1) as usize].3;
        let total = price_a * qty_a + price_b;
        let placed_at = format!(
            "2026-{:02}-{:02}T{:02}:{:02}:00Z",
            ((order_id - 1) % 11) + 1,
            ((order_id * 2) % 27) + 1,
            (order_id * 5) % 24,
            (order_id * 11) % 60
        );
        let note = if order_id % 5 == 0 {
            Some("Leave at front desk")
        } else if order_id % 7 == 0 {
            Some("Gift receipt requested")
        } else {
            None
        };
        sqlx::query(
            "INSERT INTO orders (id, customer_id, status, payment_status, total_cents, notes, placed_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(order_id)
        .bind(customer_id)
        .bind(status)
        .bind(pay_status)
        .bind(total)
        .bind(note)
        .bind(placed_at)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

        sqlx::query(
            "INSERT INTO order_items (id, order_id, product_id, qty, unit_price_cents) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(item_id)
        .bind(order_id)
        .bind(prod_a)
        .bind(qty_a)
        .bind(price_a)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
        item_id += 1;

        sqlx::query(
            "INSERT INTO order_items (id, order_id, product_id, qty, unit_price_cents) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(item_id)
        .bind(order_id)
        .bind(prod_b)
        .bind(1_i64)
        .bind(price_b)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
        item_id += 1;
    }

    let actions = ["order.created", "payment.settled", "mcp.query_allowed", "mcp.write_blocked"];
    let actors = ["checkout", "stripe-webhook", "claude-code", "cursor"];
    for id in 1_i64..=40 {
        let action = actions[(id as usize) % actions.len()];
        let actor = actors[(id as usize) % actors.len()];
        let payload = match action {
            "mcp.write_blocked" => r#"{"tool":"run_query","reason":"read-only guard refused DELETE"}"#.to_string(),
            "mcp.query_allowed" => format!(r#"{{"tool":"run_query","rows":{},"masked_cols":2}}"#, (id % 25) + 1),
            _ => format!(r#"{{"order_id":{}}}"#, ((id - 1) % 60) + 1),
        };
        let ts = format!("2026-12-{:02}T{:02}:15:00Z", (id % 20) + 1, id % 24);
        sqlx::query(
            "INSERT INTO audit_events (id, actor, action, payload_json, occurred_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(id)
        .bind(actor)
        .bind(action)
        .bind(payload)
        .bind(ts)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
    }

    tx.commit().await.map_err(|e| e.to_string())?;
    pool.close().await;
    Ok(db_path)
}

fn playground_config(db_path: &Path) -> ConnConfig {
    ConnConfig {
        id: PLAYGROUND_CONN_ID.into(),
        name: "Storefront Playground".into(),
        color: Some("#006E8C".into()),
        engine: "sqlite".into(),
        host: String::new(),
        port: 0,
        database: db_path.to_string_lossy().into_owned(),
        username: String::new(),
        sslmode: "disable".into(),
        ssh: None,
        env: Some("local".into()),
        profile: None,
    }
}

/// Seed (or reset) the built-in Storefront Playground SQLite database, save its connection
/// metadata, and return the `ConnConfig` ready to connect immediately.
#[tauri::command(async)]
pub async fn open_playground_db(
    state: State<'_, ConnState>,
    reset: Option<bool>,
) -> Result<ConnConfig, String> {
    let dir = crate::appdir::app_dir();
    let db_path = ensure_playground_sqlite(&dir, reset.unwrap_or(false)).await?;
    let cfg = playground_config(&db_path);
    state.upsert_config(cfg.clone())?;
    Ok(cfg)
}

/// Open a local `.sqlite`/`.duckdb` database directly, or mount a `.parquet`/`.csv`/`.tsv`/`.json`
/// file as a read-only view inside a lightweight companion DuckDB file under `<dir>/inspections/`.
/// Never mutates the source data file.
pub async fn inspect_local_file_in(dir: &Path, raw_path: &str) -> Result<ConnConfig, String> {
    let path = Path::new(raw_path);
    if !path.is_file() {
        return Err(format!("File not found: {raw_path}"));
    }
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    let canonical = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
    let canonical_str = canonical.to_string_lossy().into_owned();
    let file_name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Local file")
        .to_string();
    let short_hash = &stable_hash_hex(&canonical_str)[..12];

    match ext.as_str() {
        "sqlite" | "sqlite3" | "db" => Ok(ConnConfig {
            id: format!("local-file-{short_hash}"),
            name: file_name,
            color: Some("#006E8C".into()),
            engine: "sqlite".into(),
            host: String::new(),
            port: 0,
            database: canonical_str,
            username: String::new(),
            sslmode: "disable".into(),
            ssh: None,
            env: Some("local".into()),
            profile: None,
        }),
        "duckdb" => Ok(ConnConfig {
            id: format!("local-file-{short_hash}"),
            name: file_name,
            color: Some("#006E8C".into()),
            engine: "duckdb".into(),
            host: String::new(),
            port: 0,
            database: canonical_str,
            username: String::new(),
            sslmode: "disable".into(),
            ssh: None,
            env: Some("local".into()),
            profile: None,
        }),
        "parquet" | "csv" | "tsv" | "json" | "jsonl" | "ndjson" => {
            let reader = match ext.as_str() {
                "parquet" => "read_parquet",
                "csv" | "tsv" => "read_csv_auto",
                _ => "read_json_auto",
            };
            let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("data");
            let safe_stem = sanitize_ident(stem);
            let inspect_dir = dir.join("inspections");
            std::fs::create_dir_all(&inspect_dir)
                .map_err(|e| format!("Could not create inspections folder: {e}"))?;
            let companion = inspect_dir.join(format!("{safe_stem}-{short_hash}.duckdb"));
            let companion_for_task = companion.clone();
            let escaped = escape_sql_literal(&canonical_str);
            let view_sql = format!(
                "CREATE OR REPLACE VIEW \"{safe_stem}\" AS SELECT * FROM {reader}('{escaped}')"
            );

            tokio::task::spawn_blocking(move || -> Result<(), String> {
                let conn = ::duckdb::Connection::open(&companion_for_task)
                    .map_err(|e| format!("Could not open DuckDB companion: {e}"))?;
                conn.execute_batch(&view_sql)
                    .map_err(|e| format!("Could not mount file in DuckDB: {e}"))?;
                Ok(())
            })
            .await
            .map_err(|e| format!("File inspection task failed: {e}"))??;

            Ok(ConnConfig {
                id: format!("local-file-{short_hash}"),
                name: file_name,
                color: Some("#006E8C".into()),
                engine: "duckdb".into(),
                host: String::new(),
                port: 0,
                database: companion.to_string_lossy().into_owned(),
                username: String::new(),
                sslmode: "disable".into(),
                ssh: None,
                env: Some("local".into()),
                profile: None,
            })
        }
        _ => Err("Unsupported file type. Drop a .parquet, .csv, .json, .sqlite, or .duckdb file.".into()),
    }
}

#[tauri::command(async)]
pub async fn open_local_data_file(
    state: State<'_, ConnState>,
    path: String,
) -> Result<ConnConfig, String> {
    let dir = crate::appdir::app_dir();
    let cfg = inspect_local_file_in(&dir, &path).await?;
    state.upsert_config(cfg.clone())?;
    Ok(cfg)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_ident_strips_special_chars_and_prefixes_leading_digits() {
        assert_eq!(sanitize_ident("2026 Sales Data!"), "t_2026_sales_data");
        assert_eq!(sanitize_ident("orders-export.v2"), "orders_export_v2");
        assert_eq!(sanitize_ident("___"), "data");
    }

    #[tokio::test]
    async fn playground_seeds_five_tables_with_fks_and_is_idempotent() {
        let dir = tempfile::tempdir().unwrap();
        let db = ensure_playground_sqlite(dir.path(), false).await.unwrap();
        assert!(db.is_file());

        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(SqliteConnectOptions::new().filename(&db))
            .await
            .unwrap();
        for (tbl, expected) in [
            ("customers", 25_i64),
            ("products", 18_i64),
            ("orders", 60_i64),
            ("order_items", 120_i64),
            ("audit_events", 40_i64),
        ] {
            let (n,): (i64,) = sqlx::query_as(&format!("SELECT count(*) FROM {tbl}"))
                .fetch_one(&pool)
                .await
                .unwrap();
            assert_eq!(n, expected, "unexpected row count for {tbl}");
        }
        // FK integrity check
        let fk_violations: Vec<(String, i64, String, i64)> = sqlx::query_as("PRAGMA foreign_key_check")
            .fetch_all(&pool)
            .await
            .unwrap();
        assert!(fk_violations.is_empty(), "FK violations: {fk_violations:?}");
        pool.close().await;

        // Re-running without reset is idempotent.
        let db2 = ensure_playground_sqlite(dir.path(), false).await.unwrap();
        assert_eq!(db, db2);
    }

    #[tokio::test]
    async fn inspect_local_file_mounts_csv_and_json_and_rejects_bad_inputs() {
        let dir = tempfile::tempdir().unwrap();
        let csv_path = dir.path().join("sales'2026.csv");
        std::fs::write(&csv_path, "id,city\n1,Pune\n2,Tokyo\n").unwrap();

        let cfg = inspect_local_file_in(dir.path(), &csv_path.to_string_lossy())
            .await
            .unwrap();
        assert_eq!(cfg.engine, "duckdb");
        let conn = ::duckdb::Connection::open(&cfg.database).unwrap();
        let n: i64 = conn
            .query_row("SELECT count(*) FROM sales_2026", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 2);

        let json_path = dir.path().join("events.json");
        std::fs::write(&json_path, r#"[{"id":1,"ok":true},{"id":2,"ok":false}]"#).unwrap();
        let jcfg = inspect_local_file_in(dir.path(), &json_path.to_string_lossy())
            .await
            .unwrap();
        let jconn = ::duckdb::Connection::open(&jcfg.database).unwrap();
        let jn: i64 = jconn
            .query_row("SELECT count(*) FROM events", [], |r| r.get(0))
            .unwrap();
        assert_eq!(jn, 2);

        let sqlite_path = dir.path().join("mini.sqlite");
        std::fs::write(&sqlite_path, b"").unwrap();
        let scfg = inspect_local_file_in(dir.path(), &sqlite_path.to_string_lossy())
            .await
            .unwrap();
        assert_eq!(scfg.engine, "sqlite");

        let bad_ext = dir.path().join("notes.txt");
        std::fs::write(&bad_ext, b"hi").unwrap();
        assert!(inspect_local_file_in(dir.path(), &bad_ext.to_string_lossy()).await.is_err());
        assert!(inspect_local_file_in(dir.path(), "/nonexistent/file.parquet").await.is_err());
    }
}
