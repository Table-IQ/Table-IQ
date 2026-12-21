# Contributing to Gridbolt

Thanks for helping make **Gridbolt** the fastest, safest open-source database workbench and AI-agent firewall. Focused bug fixes, UX polish, MCP guard tests, database profile verification, and documentation improvements are welcome.

## Opening an issue

Search existing issues first and include your Gridbolt version, OS/architecture, database engine/version, expected behavior, actual behavior, and a minimal synthetic reproduction. Never attach credentials, bearer tokens, private rows, or credential-bearing connection URLs. For security vulnerabilities, follow [SECURITY.md](SECURITY.md).

## Development

Prerequisites and local database fixtures are documented in [README.md](README.md#development). The frontend is React/TypeScript (Vite) and the desktop backend is Rust/Tauri v2.

```sh
pnpm install --frozen-lockfile
pnpm tauri dev
```

`pnpm dev` alone runs mocked frontend IPC and does not verify live database drivers. Marketing site instructions live in [website/README.md](website/README.md).

## Pull requests

Open pull requests against **`main`** from a focused branch (for example `fix/sql-file-opening`, `feat/mcp-staged-writes`, or `docs/benchmarks`). External contributors should fork [`gridbolt/gridbolt`](https://github.com/gridbolt/gridbolt) and open a PR into `gridbolt/gridbolt:main`.

Checks to run before opening a PR:

```sh
pnpm exec tsc --noEmit
pnpm test
pnpm build
```

For Rust backend changes (from `src-tauri/`):

```sh
cargo test --locked --lib
cargo clippy --locked --all-targets -- -D warnings
```

For MCP guard changes, also run the adversarial suite:

```sh
cargo test --test guard_suite --test mongo_guard --test redis_guard
```

Never relax a guard check to make a test pass — investigate and document every edge case.

## License

Gridbolt is licensed under the **[MIT License](LICENSE)** — **no CLA required**. By submitting a pull request, you agree that your contribution will be licensed under the same MIT License. Retain required third-party notices listed in [LICENSE-EXCEPTIONS.md](LICENSE-EXCEPTIONS.md).

Please follow [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
