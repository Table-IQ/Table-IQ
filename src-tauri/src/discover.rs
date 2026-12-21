//! Auto-detect local Docker database containers, TablePlus connections (macOS plist),
//! and DBeaver `data-sources.json` metadata (non-secret fields only).

use std::path::PathBuf;
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;

use crate::connections::ConnConfig;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct DiscoveredConnection {
    pub source: String,
    pub detail: String,
    pub config: ConnConfig,
}

fn default_port(engine: &str) -> u16 {
    match engine {
        "postgres" => 5432,
        "mysql" => 3306,
        "sqlserver" => 1433,
        "redis" => 6379,
        "mongodb" => 27017,
        "clickhouse" => 8123,
        "elasticsearch" => 9200,
        "qdrant" => 6333,
        "meilisearch" => 7700,
        "influxdb" => 8181,
        "weaviate" => 8080,
        "chroma" => 8000,
        _ => 0,
    }
}

fn map_docker_image(image: &str) -> Option<(&'static str, Option<&'static str>, &'static str)> {
    let img = image.to_ascii_lowercase();
    if img.contains("postgres") || img.contains("postgis") || img.contains("timescale") || img.contains("pgvector") {
        Some(("postgres", None, "postgres"))
    } else if img.contains("mariadb") {
        Some(("mysql", Some("mariadb"), "root"))
    } else if img.contains("mysql") {
        Some(("mysql", None, "root"))
    } else if img.contains("mssql") || img.contains("sqlserver") {
        Some(("sqlserver", None, "sa"))
    } else if img.contains("redis") || img.contains("valkey") {
        Some(("redis", None, ""))
    } else if img.contains("mongo") {
        Some(("mongodb", None, ""))
    } else if img.contains("clickhouse") {
        Some(("clickhouse", None, "default"))
    } else if img.contains("elasticsearch") || img.contains("opensearch") {
        Some(("elasticsearch", None, ""))
    } else if img.contains("qdrant") {
        Some(("qdrant", None, ""))
    } else if img.contains("meilisearch") {
        Some(("meilisearch", None, ""))
    } else {
        None
    }
}

fn extract_host_port(ports: &str) -> Option<u16> {
    for part in ports.split(',') {
        let trimmed = part.trim();
        let Some((lhs, _rhs)) = trimmed.split_once("->") else {
            continue;
        };
        let port_str = lhs.rsplit(':').next()?.trim();
        if let Ok(port) = port_str.parse::<u16>() {
            if port > 0 {
                return Some(port);
            }
        }
    }
    None
}

fn normalize_env(raw: Option<&str>) -> Option<String> {
    let s = raw?.trim().to_ascii_lowercase();
    match s.as_str() {
        "local" | "development" | "testing" | "staging" | "production" => Some(s),
        "dev" => Some("development".into()),
        "test" => Some("testing".into()),
        "stage" => Some("staging".into()),
        "prod" => Some("production".into()),
        _ => None,
    }
}

fn map_external_driver(raw: &str) -> Option<(&'static str, Option<&'static str>)> {
    let d = raw.to_ascii_lowercase();
    if d.contains("cockroach") {
        Some(("postgres", Some("cockroachdb")))
    } else if d.contains("timescale") {
        Some(("postgres", Some("timescaledb")))
    } else if d.contains("yugabyte") {
        Some(("postgres", Some("yugabytedb")))
    } else if d.contains("postgres") || d == "pg" {
        Some(("postgres", None))
    } else if d.contains("mariadb") {
        Some(("mysql", Some("mariadb")))
    } else if d.contains("tidb") {
        Some(("mysql", Some("tidb")))
    } else if d.contains("mysql") {
        Some(("mysql", None))
    } else if d.contains("sqlite") {
        Some(("sqlite", None))
    } else if d.contains("duckdb") {
        Some(("duckdb", None))
    } else if d.contains("sqlserver") || d.contains("mssql") || d.contains("microsoftsql") {
        Some(("sqlserver", None))
    } else if d.contains("mongo") {
        Some(("mongodb", None))
    } else if d.contains("redis") || d.contains("valkey") {
        Some(("redis", None))
    } else if d.contains("clickhouse") {
        Some(("clickhouse", None))
    } else if d.contains("libsql") || d.contains("turso") {
        Some(("libsql", None))
    } else if d.contains("elastic") || d.contains("opensearch") {
        Some(("elasticsearch", None))
    } else {
        None
    }
}

fn make_id(prefix: &str, key: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in key.as_bytes() {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("disc-{prefix}-{h:010x}")
}

/// Parse tab-separated output from `docker ps --format "{{.Names}}\t{{.Image}}\t{{.Ports}}"`.
pub fn parse_docker_ps_output(stdout: &str) -> Vec<DiscoveredConnection> {
    let mut out = Vec::new();
    for line in stdout.lines() {
        let mut cols = line.split('\t');
        let Some(name) = cols.next().map(str::trim).filter(|s| !s.is_empty()) else {
            continue;
        };
        let Some(image) = cols.next().map(str::trim).filter(|s| !s.is_empty()) else {
            continue;
        };
        let ports = cols.next().unwrap_or("");
        let Some((engine, profile, user)) = map_docker_image(image) else {
            continue;
        };
        let port = extract_host_port(ports).unwrap_or_else(|| default_port(engine));
        let host = match engine {
            "clickhouse" | "elasticsearch" | "qdrant" | "meilisearch" => format!("http://127.0.0.1:{port}"),
            _ => "127.0.0.1".into(),
        };
        let database = match engine {
            "redis" => "0".into(),
            _ => String::new(),
        };
        out.push(DiscoveredConnection {
            source: "Docker".into(),
            detail: format!("{image} · :{port}"),
            config: ConnConfig {
                id: make_id("docker", &format!("{name}:{engine}:{port}")),
                name: name.to_string(),
                color: None,
                engine: engine.into(),
                host,
                port,
                database,
                username: user.into(),
                sslmode: "disable".into(),
                ssh: None,
                env: Some("local".into()),
                profile: profile.map(str::to_string),
            },
        });
    }
    out
}

/// Parse JSON output converted from TablePlus `Connections.plist`.
pub fn parse_tableplus_json(json_str: &str) -> Vec<DiscoveredConnection> {
    let Ok(Value::Array(items)) = serde_json::from_str::<Value>(json_str) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for item in items {
        let driver = item.get("Driver").and_then(Value::as_str).unwrap_or("");
        let Some((engine, profile)) = map_external_driver(driver) else {
            continue;
        };
        let name = item
            .get("ConnectionName")
            .and_then(Value::as_str)
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(driver);
        let host = item
            .get("ServerAddress")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let port = item
            .get("ServerPort")
            .and_then(|v| v.as_u64().or_else(|| v.as_str()?.parse::<u64>().ok()))
            .and_then(|n| u16::try_from(n).ok())
            .filter(|p| *p > 0)
            .unwrap_or_else(|| default_port(engine));
        let database = item
            .get("DatabaseName")
            .or_else(|| item.get("DatabasePath"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let username = item
            .get("DatabaseUser")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let env = normalize_env(item.get("Enviroment").and_then(Value::as_str));
        let detail = if engine == "sqlite" || engine == "duckdb" {
            database.clone()
        } else {
            format!("{host}:{port}")
        };
        out.push(DiscoveredConnection {
            source: "TablePlus".into(),
            detail,
            config: ConnConfig {
                id: make_id("tableplus", &format!("{name}:{engine}:{host}:{port}:{database}")),
                name: name.to_string(),
                color: None,
                engine: engine.into(),
                host,
                port,
                database,
                username,
                sslmode: "prefer".into(),
                ssh: None,
                env,
                profile: profile.map(str::to_string),
            },
        });
    }
    out
}

/// Parse DBeaver `data-sources.json` (non-secret metadata only).
pub fn parse_dbeaver_json(json_str: &str) -> Result<Vec<DiscoveredConnection>, String> {
    let root: Value = serde_json::from_str(json_str).map_err(|e| format!("Invalid DBeaver JSON: {e}"))?;
    let Some(conns) = root.get("connections").and_then(Value::as_object) else {
        return Ok(Vec::new());
    };
    let mut out = Vec::new();
    for (key, entry) in conns {
        let provider = entry.get("provider").and_then(Value::as_str).unwrap_or("");
        let driver = entry.get("driver").and_then(Value::as_str).unwrap_or("");
        let Some((engine, profile)) = map_external_driver(&format!("{provider} {driver}")) else {
            continue;
        };
        let cfg = entry.get("configuration").and_then(Value::as_object);
        let name = entry
            .get("name")
            .and_then(Value::as_str)
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(key);
        let host = cfg
            .and_then(|c| c.get("host"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let port = cfg
            .and_then(|c| c.get("port"))
            .and_then(|v| v.as_u64().or_else(|| v.as_str()?.parse::<u64>().ok()))
            .and_then(|n| u16::try_from(n).ok())
            .filter(|p| *p > 0)
            .unwrap_or_else(|| default_port(engine));
        let database = cfg
            .and_then(|c| c.get("database"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let username = cfg
            .and_then(|c| c.get("user"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let detail = if engine == "sqlite" || engine == "duckdb" {
            database.clone()
        } else {
            format!("{host}:{port}")
        };
        out.push(DiscoveredConnection {
            source: "DBeaver".into(),
            detail,
            config: ConnConfig {
                id: make_id("dbeaver", &format!("{key}:{engine}:{host}:{port}:{database}")),
                name: name.to_string(),
                color: None,
                engine: engine.into(),
                host,
                port,
                database,
                username,
                sslmode: "prefer".into(),
                ssh: None,
                env: None,
                profile: profile.map(str::to_string),
            },
        });
    }
    Ok(out)
}

fn dbeaver_default_path() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        dirs::home_dir().map(|h| h.join("Library/DBeaverData/workspace6/General/.dbeaver/data-sources.json"))
    }
    #[cfg(target_os = "linux")]
    {
        dirs::home_dir().map(|h| h.join(".local/share/DBeaverData/workspace6/General/.dbeaver/data-sources.json"))
    }
    #[cfg(target_os = "windows")]
    {
        dirs::config_dir().map(|c| c.join("DBeaverData/workspace6/General/.dbeaver/data-sources.json"))
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
    {
        None
    }
}

async fn discover_docker() -> Vec<DiscoveredConnection> {
    let fut = tokio::process::Command::new("docker")
        .args(["ps", "--format", "{{.Names}}\t{{.Image}}\t{{.Ports}}"])
        .output();
    let Ok(Ok(output)) = tokio::time::timeout(Duration::from_secs(2), fut).await else {
        return Vec::new();
    };
    if !output.status.success() {
        return Vec::new();
    }
    parse_docker_ps_output(&String::from_utf8_lossy(&output.stdout))
}

#[cfg(target_os = "macos")]
async fn discover_tableplus() -> Vec<DiscoveredConnection> {
    let Some(plist) = dirs::home_dir().map(|h| {
        h.join("Library/Application Support/com.tinyapp.TablePlus/Data/Connections.plist")
    }) else {
        return Vec::new();
    };
    if !plist.is_file() {
        return Vec::new();
    }
    let fut = tokio::process::Command::new("plutil")
        .args(["-convert", "json", "-o", "-"])
        .arg(&plist)
        .output();
    let Ok(Ok(output)) = tokio::time::timeout(Duration::from_secs(2), fut).await else {
        return Vec::new();
    };
    if !output.status.success() {
        return Vec::new();
    }
    parse_tableplus_json(&String::from_utf8_lossy(&output.stdout))
}

#[cfg(not(target_os = "macos"))]
async fn discover_tableplus() -> Vec<DiscoveredConnection> {
    Vec::new()
}

/// Auto-detect running Docker DB containers plus TablePlus / DBeaver connection metadata.
/// Always fails gracefully to an empty list when Docker or external tools are absent.
#[tauri::command(async)]
pub async fn discover_local_connections() -> Vec<DiscoveredConnection> {
    let mut all = Vec::new();
    all.extend(discover_docker().await);
    all.extend(discover_tableplus().await);
    if let Some(p) = dbeaver_default_path() {
        if let Ok(text) = std::fs::read_to_string(p) {
            if let Ok(items) = parse_dbeaver_json(&text) {
                all.extend(items);
            }
        }
    }
    all
}

#[tauri::command(async)]
pub fn parse_dbeaver_connections(contents: String) -> Result<Vec<DiscoveredConnection>, String> {
    parse_dbeaver_json(&contents)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_docker_containers_and_skips_non_db_images() {
        let out = "\
pg-dev\tpostgres:16-alpine\t0.0.0.0:5433->5432/tcp, [::]:5433->5432/tcp
cache\tredis:7\t127.0.0.1:6380->6379/tcp
web\tnginx:latest\t0.0.0.0:8080->80/tcp
maria\tmariadb:11\t:::3307->3306/tcp
ch\tclickhouse/clickhouse-server:24\t0.0.0.0:8123->8123/tcp
";
        let found = parse_docker_ps_output(out);
        assert_eq!(found.len(), 4);
        assert_eq!(found[0].config.engine, "postgres");
        assert_eq!(found[0].config.port, 5433);
        assert_eq!(found[1].config.engine, "redis");
        assert_eq!(found[1].config.port, 6380);
        assert_eq!(found[2].config.profile.as_deref(), Some("mariadb"));
        assert_eq!(found[2].config.port, 3307);
        assert_eq!(found[3].config.host, "http://127.0.0.1:8123");
    }

    #[test]
    fn parses_tableplus_json_metadata() {
        let raw = r#"[
          {"ConnectionName":"Local PG","Driver":"PostgreSQL","ServerAddress":"127.0.0.1","ServerPort":"5432","DatabaseName":"app","DatabaseUser":"postgres","Enviroment":"development"},
          {"ConnectionName":"Cache","Driver":"Redis","ServerAddress":"10.0.0.2","ServerPort":6379,"Enviroment":"prod"},
          {"ConnectionName":"Skipped","Driver":"UnknownDB","ServerAddress":"x"}
        ]"#;
        let found = parse_tableplus_json(raw);
        assert_eq!(found.len(), 2);
        assert_eq!(found[0].config.engine, "postgres");
        assert_eq!(found[0].config.env.as_deref(), Some("development"));
        assert_eq!(found[1].config.engine, "redis");
        assert_eq!(found[1].config.env.as_deref(), Some("production"));
    }

    #[test]
    fn parses_dbeaver_data_sources_json() {
        let raw = r#"{
          "connections": {
            "postgres-jdbc-1": {
              "provider": "postgresql",
              "driver": "postgres-jdbc",
              "name": "Analytics PG",
              "configuration": {"host": "db.internal", "port": "5432", "database": "analytics", "user": "readonly"}
            },
            "sqlite-1": {
              "provider": "sqlite",
              "driver": "sqlite_jdbc",
              "name": "Sample SQLite",
              "configuration": {"database": "/tmp/sample.sqlite"}
            }
          }
        }"#;
        let found = parse_dbeaver_json(raw).unwrap();
        assert_eq!(found.len(), 2);
        assert!(found.iter().any(|c| c.config.name == "Analytics PG" && c.config.engine == "postgres" && c.config.port == 5432));
        assert!(found.iter().any(|c| c.config.name == "Sample SQLite" && c.config.engine == "sqlite"));
    }
}
