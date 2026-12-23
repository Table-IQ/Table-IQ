# Gridbolt Opt-In Worker (`gridbolt-optin`)

Zero-cost, MIT-licensed Cloudflare Worker + D1 backend powering the un-gated `#updates` email opt-in form on `gridbolt.github.io/gridbolt/` (and later `gridbolt.dev`).

- **Live endpoint:** `https://gridbolt-optin.ideolyst.com/subscribe`
- **Health check:** `https://gridbolt-optin.ideolyst.com/health`
- **Privacy:** Stores only normalized email, optional allowlisted tag (`team-mcp-governance`), source, and timestamps. Rate limiting uses a SHA-256 hash of `IP:UTC_HOUR` pruned after 48 hours (no raw IPs stored).
- **CORS allowlist:** `https://gridbolt.github.io`, `https://gridbolt.dev`, `https://gridbolt-optin.ideolyst.com`.

## Apply Schema / Deploy

```sh
npx -y wrangler@4 d1 execute gridbolt-optin --remote \
  --config infra/optin-worker/wrangler.jsonc \
  --file infra/optin-worker/schema.sql

npx -y wrangler@4 deploy --config infra/optin-worker/wrangler.jsonc
```

## View & Export Subscribers

```sh
# Count
npx -y wrangler@4 d1 execute gridbolt-optin --remote \
  --config infra/optin-worker/wrangler.jsonc \
  --command "SELECT count(*) AS total FROM subscribers;"

# Export JSON (pipe to jq for CSV)
npx -y wrangler@4 d1 execute gridbolt-optin --remote \
  --config infra/optin-worker/wrangler.jsonc \
  --command "SELECT email, tags, created_at FROM subscribers ORDER BY created_at DESC;" \
  --json
```

## Moving to `optin.gridbolt.dev` Later

Once `gridbolt.dev` is on Cloudflare DNS, add `{ "pattern": "optin.gridbolt.dev", "custom_domain": true }` to `routes` in `wrangler.jsonc`, redeploy, and update GitHub repo variable `NEXT_PUBLIC_OPTIN_ENDPOINT` to `https://optin.gridbolt.dev/subscribe` before triggering `Deploy Website`.
