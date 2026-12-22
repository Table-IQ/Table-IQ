# Security policy

Gridbolt is a local-first desktop database workbench and AI-agent firewall. Preventing credential disclosure, unauthorized execution, and data loss is a core engineering priority.

## Supported releases

The latest release receives security fixes on a best-effort basis. Older releases may not receive backports.

## Report a vulnerability privately

Use [GitHub private vulnerability reporting](https://github.com/gridbolt/gridbolt/security/advisories/new) whenever available. If unavailable, reach the maintainer privately via [Rudresh Narwal's GitHub profile](https://github.com/RudreshNarwal). Do not post exploits, credentials, or bypass payloads in public issues before coordination.

Include affected versions, OS/architecture, database engine/version, expected vs. observed behavior, impact, and a minimal synthetic reproduction. Redact credentials and private data. For MCP firewall bypass reports, distinguish: refusal before execution, database error, timeout/cancellation request, and confirmed committed effect.

## Security boundaries

- **MCP endpoint**: listens on `127.0.0.1` only, requires a constant-time-verified bearer token, refuses requests carrying an `Origin` header (DNS rebinding protection), and shares only explicitly selected connections.
- **Defense in depth**: always pair Gridbolt's fail-closed SQL/Mongo/Redis guard with least-privilege database roles. Read-only access can still disclose sensitive columns or run expensive queries until column redaction rules are configured.
- **External data egress**: built-in BYOK AI sends schema context to the provider you configure; external coding agents connected via MCP send tool outputs to their own LLM provider. A local MCP endpoint does not guarantee data stays on your machine.
- **MCP Activity**: stores bounded local metadata in memory, not a durable tamper-evident audit log or archived full result sets.
- See [NETWORK.md](NETWORK.md) for the complete inventory of outbound and loopback connections (including the opt-out `api.github.com` release check), and [docs/MCP-FIREWALL.md](docs/MCP-FIREWALL.md) / [docs/ENGINES.md](docs/ENGINES.md) for per-engine safeguards and limits.

## Keychain service name

Gridbolt stores credentials in the OS keychain under `dev.gridbolt.app`, with non-destructive 4-tier fallback reads from prior preview service names (`dev.gridbolt.app` → `dev.sqlward.app` → `tableiq.ideolyst.com` → `ai.rhobots.tableiq`) so existing users never lose saved credentials.
