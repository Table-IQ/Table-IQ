//! Standalone read-only Gridbolt MCP Streamable HTTP server for live comparative benchmarking.
//!
//! Uses a temporary config directory (`GRIDBOLT_CONFIG_DIR` / `TIQ_CONFIG_DIR`), never touches
//! the user's real app config or OS keychain, and shares one live PostgreSQL connection read-only.
//!
//! Usage:
//!   cargo run --release --locked --manifest-path src-tauri/Cargo.toml --example mcp_live_server -- \
//!     --pg-url postgres://bench_app:bench_app@127.0.0.1:55439/bench --port 17431 --token bench-token

use std::io::Write;
use std::sync::Arc;

use gridbolt_lib::connections::{ConnConfig, ConnStore};
use gridbolt_lib::drivers::postgres::PgDriver;
use gridbolt_lib::ipc::connect::ConnState;
use gridbolt_lib::mcp::{serve, Host, McpConfig, McpConn, WriteMode};
use tokio_util::sync::CancellationToken;

fn arg_val(args: &[String], flag: &str) -> Option<String> {
    args.windows(2).find(|w| w[0] == flag).map(|w| w[1].clone())
}

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let pg_url = arg_val(&args, "--pg-url")
        .or_else(|| std::env::var("TIQ_PG_URL").ok())
        .expect("pass --pg-url <dsn> or set TIQ_PG_URL");
    let port: u16 = arg_val(&args, "--port")
        .and_then(|s| s.parse().ok())
        .unwrap_or(17431);
    let token = arg_val(&args, "--token").unwrap_or_else(|| "bench-token".into());

    // Keep tempdir alive for the duration of the process so saved connections stay readable.
    let dir = tempfile::tempdir().expect("create temp config dir");
    std::env::set_var("GRIDBOLT_CONFIG_DIR", dir.path());
    std::env::set_var("TIQ_CONFIG_DIR", dir.path());

    let mut store = ConnStore::default();
    store.upsert(ConnConfig {
        env: None,
        profile: None,
        id: "pg".into(),
        name: "pg".into(),
        color: None,
        engine: "postgres".into(),
        host: String::new(),
        port: 0,
        database: "bench".into(),
        username: String::new(),
        sslmode: "disable".into(),
        ssh: None,
    });
    store.save().expect("save temp connection store");

    let pg = PgDriver::connect(&pg_url).await.expect("connect postgres");
    let state = ConnState::new();
    state.adopt_session("pg", Arc::new(pg));

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port))
        .await
        .expect("bind loopback MCP port");
    let addr = listener.local_addr().unwrap();

    let cfg = McpConfig {
        enabled: true,
        connections: vec![McpConn {
            id: "pg".into(),
            writes: false,
            write_mode: Some(WriteMode::ReadOnly),
            rev: gridbolt_lib::profiles::agent_rev(),
            ..McpConn::default()
        }],
        ..McpConfig::default()
    };

    let host: Arc<dyn Host> = Arc::new(state);
    let stop = CancellationToken::new();
    let tok_fn = Arc::new(move || Some(token.clone()));
    let server = tokio::spawn(serve(listener, host, cfg, tok_fn, stop.clone()));

    println!("READY http://{addr}/mcp");
    std::io::stdout().flush().ok();

    let _ = tokio::signal::ctrl_c().await;
    stop.cancel();
    let _ = server.await;
}
