# Network transparency

Gridbolt is a local-first desktop database workbench and fail-closed AI-agent firewall. This document lists **every outbound and loopback network path** in the desktop application so you can verify our *"zero accounts, zero product telemetry"* promise yourself.

## WebView boundary

`src-tauri/tauri.conf.json` enforces a strict Content Security Policy:

```json
"connect-src": "ipc: http://ipc.localhost"
```

The UI WebView **cannot initiate direct internet requests**. Every network call happens in Rust (`src-tauri/src/`) only along the paths listed below.

## 1. Default-on, opt-out release check (only automatic call)

- **Endpoint:** `GET https://api.github.com/repos/gridbolt/gridbolt/releases?per_page=30`
- **Source:** `src-tauri/src/updates.rs`, `src/lib/updates.ts`
- **Headers / payload:** `Accept: application/vnd.github+json`, `User-Agent: Gridbolt-release-check`
- **What is sent:** Nothing beyond the standard HTTP request (no installation ID, no account, no OS/engine fingerprint, no database metadata).
- **Response limit:** Capped and parsed locally solely to check whether a newer release tag exists.
- **How to disable:** Toggle off automatic update checks in **Settings**, or set `localStorage["tiq:updates:auto"] = "0"`.

## 2. User-configured databases & SSH bastions

Gridbolt connects strictly to hosts and local files you explicitly add:
- Native TCP/TLS drivers: PostgreSQL, MySQL, SQL Server, MongoDB, Redis (and 26 compatible wire/cloud profiles)
- Local embedded files: SQLite, DuckDB, Parquet/CSV/JSON (no network)
- User-configured HTTP engines: ClickHouse, Turso/libSQL, Elasticsearch, OpenSearch, rqlite, Meilisearch, Qdrant, InfluxDB 3, Chroma, Weaviate
- SSH bastion tunnels when configured on a connection

## 3. User-invoked BYOK AI & local Ollama

Zero AI requests fire unless you explicitly invoke an AI action (such as **⌘I**, SQL generation, or **Fix with AI**). Source: `src-tauri/src/ai/provider.rs`.

- **Local Ollama (default offline):** `http://localhost:11434` (or `TIQ_OLLAMA_URL`)
- **Anthropic:** `https://api.anthropic.com/v1/messages`
- **OpenAI:** `https://api.openai.com/v1/chat/completions`
- **OpenRouter:** `https://openrouter.ai/api/v1/chat/completions`
- **Google Gemini:** `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`

API keys remain in your OS keychain (`dev.gridbolt.app`). Prompts send schema context (previewable before egress), never full table dumps or credentials.

## 4. Loopback MCP server (off until enabled)

- **Bind address:** `127.0.0.1:7431` only (never `0.0.0.0`)
- **Auth & DNS-rebinding protection:** Constant-time bearer token check (`401`) and browser `Origin` rejection (`403`)
- **Scope:** Exposes only connections you explicitly allowlist, behind fail-closed Rust SQL/Mongo/Redis guards and optional PII column masking (`redact.rs`). External coding agents connected over MCP follow their own model provider's data policy.

## What Gridbolt never contacts

- No sign-in, account, or authentication servers
- No Supabase, Firebase, or third-party BaaS endpoints inside the desktop binary
- No product analytics, crash-reporting SDKs, ad pixels, or telemetry beacons

## Verify it yourself

1. Check WebView CSP: `grep -A 10 '"csp"' src-tauri/tauri.conf.json`
2. Check update endpoint: `cat src-tauri/src/updates.rs`
3. Check AI endpoints: `grep -rn 'https://' src-tauri/src/ai/`
4. Monitor Gridbolt with **Little Snitch**, **Objective-See LuLu**, or **Proxyman** on first launch — with no databases configured and update checks disabled, expect zero outbound connections.
