# Packaging and Installation

Gridbolt packages native desktop installers with Tauri v2 for macOS, Linux, and Windows.

## Installing Gridbolt

### macOS (Apple Silicon)

- Download `Gridbolt_<version>_aarch64.dmg`.
- Quit any running Gridbolt instance, open the DMG, and drag **Gridbolt** into **Applications**.
- Unsigned preview builds are not notarized by Apple; approve opening via **System Settings → Privacy & Security → Open Anyway** if prompted.

### Linux (`.deb`, `.rpm`, `.AppImage`)

#### Debian / Ubuntu (`.deb`)

```sh
sudo apt install ./Gridbolt_<version>_<arch>.deb
```

Using `apt install ./…` automatically resolves runtime dependencies (`webkit2gtk`, `gtk3`, `appindicator`, `dbus`).

#### Fedora / RHEL-family (`.rpm`)

```sh
sudo dnf install ./Gridbolt-<version>-1.<arch>.rpm
```

#### AppImage (distro-agnostic)

```sh
chmod +x Gridbolt_<version>_<arch>.AppImage
./Gridbolt_<version>_<arch>.AppImage
```

On minimal distributions without FUSE 2, either install `libfuse2` / `fuse2` or run with `--appimage-extract-and-run`.

> **Keyring / Secret Service note:** Gridbolt stores database passwords, SSH secrets, AI keys, and MCP tokens in the OS keychain via the FreeDesktop Secret Service API (`org.freedesktop.secrets`). On minimal window managers without GNOME Keyring or KWallet running, install and start a Secret Service daemon (e.g. `gnome-keyring-daemon`).

### Windows (`-setup.exe`, `.msi`)

- **NSIS installer (`Gridbolt_<version>_x64-setup.exe`):** recommended for most users. Installs per-user into `%LOCALAPPDATA%\Gridbolt` (no admin prompt, supports `/S` silent install/uninstall) and checks for the Microsoft Edge WebView2 runtime (downloading the bootstrapper if missing).
- **MSI installer (`Gridbolt_<version>_x64_en-US.msi`):** intended for per-machine and managed/enterprise deployments.
- Preview builds are currently unsigned, so Windows SmartScreen may warn before running the installer.

## Building and Verifying Packages Locally with Docker

Use `scripts/docker-build-test.sh` to build and test-install Linux and Windows packages cleanly without installing cross-toolchains or Linux development headers on your host:

```sh
# Build Linux (.deb, .rpm, .AppImage) and test-install in clean
# Ubuntu 22.04, Debian 12, and Fedora 40 containers:
scripts/docker-build-test.sh linux

# Cross-build the Windows x86_64 NSIS installer via cargo-xwin and verify
# PE headers, GUI subsystem, resources, and bundled licenses:
scripts/docker-build-test.sh windows

# Run both:
scripts/docker-build-test.sh all
```

Pass `--platform linux/amd64` or `--platform linux/arm64` to target a specific Linux architecture:

```sh
scripts/docker-build-test.sh linux --platform linux/amd64
```

Artifacts and checksums are written to `dist-packages/` (gitignored):

- `dist-packages/linux/` — `.deb`, `.rpm`, `.AppImage`, `SHA256SUMS.txt`
- `dist-packages/windows/` — `*-setup.exe`, `Gridbolt.exe`, `SHA256SUMS.txt`

### What the verifiers check

- **`scripts/verify-linux-install.sh`**:
  - Installs the `.deb` on clean `ubuntu:22.04` and `debian:12` (via `apt-get install`) and the `.rpm` on clean `fedora:40` (via `dnf install`) with no preinstalled GTK/WebKit libraries.
  - Verifies zero missing shared libraries with `ldd`.
  - Validates the `.desktop` entry with `desktop-file-validate` (checking `application/sql` and `Development`).
  - Verifies hicolor icons and bundled license files (`LICENSE`, `NOTICE`, `LICENSE-EXCEPTIONS.md`).
  - Runs an 8-second headless startup smoke test under `dbus-run-session -- xvfb-run -a` (fails on early exit or Rust panic).
  - Verifies clean uninstall (`apt-get purge` / `dnf remove`).
  - Extracts and smoke-tests the `.AppImage` with `--appimage-extract`.
- **`scripts/verify-windows-installer.sh`**:
  - Checks PE/NSIS executable signature, size, and SHA-256.
  - Extracts the NSIS payload with `7z` and verifies `Gridbolt.exe` is a PE32+ AMD64 binary using the `IMAGE_SUBSYSTEM_WINDOWS_GUI` subsystem with a `.rsrc` section.
  - Verifies bundled license files (`LICENSE`, `NOTICE`, `LICENSE-EXCEPTIONS.md`) are included.

### GitHub Actions Release Pipeline

- `.github/workflows/ci.yml` runs `web`, `rust`, `http-engines`, `search-engines`, and `windows` checks on backend changes.
- `.github/workflows/developer-preview.yml` builds and verifies macOS (`aarch64` `.dmg`), Linux (`x86_64` `.deb`, `.rpm`, `.AppImage`), and Windows (`x86_64` NSIS `.exe`, WiX `.msi`) when `main` advances to a new version (or on `workflow_dispatch`, with an optional `dry_run` input).
- `.github/workflows/release.yml` runs the signed/tagged release matrix (`v*`).
- `scripts/release-notices.sh` collects license notices across `aarch64-apple-darwin`, `x86_64-unknown-linux-gnu`, and `x86_64-pc-windows-msvc` plus production npm dependencies.

> **Cross-compilation note:** The Docker Windows cross-build invokes `cargo-xwin` explicitly via `--runner cargo-xwin` rather than committing a global `.cargo/config.toml` override, so native `windows-latest` GitHub Actions builds remain unaffected.
