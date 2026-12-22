//! The app's config directory (saved connections, query library, AI config, plugins).
//! `GRIDBOLT_CONFIG_DIR` (or legacy `SQLWARD_CONFIG_DIR` / `TIQ_CONFIG_DIR`) overrides it so
//! QA runs (e.g. the IPC bridge) never touch real user data.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

const APP_DIR_NAME: &str = "dev.gridbolt.app";
// Checked newest-first when migrating forward non-destructively.
const LEGACY_APP_DIR_NAMES: [&str; 2] = ["dev.sqlward.app", "ai.rhobots.tableiq"];
const MIGRATION_SENTINEL: &str = ".migrated-from-legacy";
const LEGACY_MIGRATION_SENTINEL: &str = ".migrated-from-tableiq";
const LEGACY_CONFIG_FILES: &[&str] = &[
    "connections.json",
    "ai.json",
    "query_library.json",
    "mcp.json",
    "known_hosts",
    "onboarded.json",
];

pub fn config_dir_override() -> Option<std::ffi::OsString> {
    std::env::var_os("GRIDBOLT_CONFIG_DIR")
        .or_else(|| std::env::var_os("SQLWARD_CONFIG_DIR"))
        .or_else(|| std::env::var_os("TIQ_CONFIG_DIR"))
}

pub fn app_dir() -> PathBuf {
    if let Some(dir) = config_dir_override() {
        return PathBuf::from(dir);
    }
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    let target = base.join(APP_DIR_NAME);
    #[cfg(not(test))]
    {
        static MIGRATE_ONCE: std::sync::Once = std::sync::Once::new();
        MIGRATE_ONCE.call_once(|| {
            if let Err(e) = migrate_from_legacy_dirs(&base, &target) {
                eprintln!("[gridbolt] legacy config migration failed: {e}");
            }
        });
    }
    target
}

/// One-time non-destructive copy from the newest existing legacy config dir (`dev.sqlward.app`
/// or `ai.rhobots.tableiq`) to `<config>/dev.gridbolt.app`.
/// Must never call `applog::log` because `applog::init()` calls `app_dir()`.
#[cfg_attr(test, allow(dead_code))]
fn migrate_from_legacy_dirs(base: &Path, target: &Path) -> std::io::Result<bool> {
    for name in LEGACY_APP_DIR_NAMES {
        let legacy = base.join(name);
        if legacy.is_dir() {
            return migrate_legacy_dir(&legacy, target);
        }
    }
    Ok(false)
}

fn migrate_legacy_dir(legacy: &Path, target: &Path) -> std::io::Result<bool> {
    if !legacy.is_dir() {
        return Ok(false);
    }
    let sentinel = target.join(MIGRATION_SENTINEL);
    if sentinel.exists() || target.join(LEGACY_MIGRATION_SENTINEL).exists() {
        return Ok(false);
    }
    if target.join("connections.json").exists() {
        fs::create_dir_all(target)?;
        write_atomic(&sentinel, b"skipped: existing config\n")?;
        return Ok(false);
    }
    fs::create_dir_all(target)?;
    for name in LEGACY_CONFIG_FILES {
        copy_regular_file_if_missing(&legacy.join(name), &target.join(name))?;
    }
    let legacy_plugins = legacy.join("plugins");
    if is_real_dir(&legacy_plugins) {
        copy_dir_files_no_clobber(&legacy_plugins, &target.join("plugins"))?;
    }
    write_atomic(&sentinel, b"migrated\n")?;
    Ok(true)
}

fn is_real_dir(path: &Path) -> bool {
    fs::symlink_metadata(path).map(|m| m.is_dir()).unwrap_or(false)
}

fn copy_regular_file_if_missing(src: &Path, dst: &Path) -> std::io::Result<()> {
    let meta = match fs::symlink_metadata(src) {
        Ok(m) => m,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(e),
    };
    if !meta.is_file() || dst.exists() {
        return Ok(());
    }
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::copy(src, dst)?;
    Ok(())
}

fn copy_dir_files_no_clobber(src_dir: &Path, dst_dir: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst_dir)?;
    for entry in fs::read_dir(src_dir)? {
        let entry = entry?;
        let src = entry.path();
        let meta = fs::symlink_metadata(&src)?;
        let dst = dst_dir.join(entry.file_name());
        if meta.is_dir() {
            copy_dir_files_no_clobber(&src, &dst)?;
        } else if meta.is_file() && !dst.exists() {
            fs::copy(&src, &dst)?;
        }
    }
    Ok(())
}

/// Write `bytes` to `path` atomically: a temp file in the same directory, `sync_all`, then a
/// rename over the target. A crash or a full disk mid-write leaves the previous file intact
/// instead of a truncated one — which for `connections.json` is the user's whole setup.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let dir = path.parent().unwrap_or_else(|| Path::new("."));
    std::fs::create_dir_all(dir)?;
    let tmp = dir.join(format!(
        ".{}.{}.tmp",
        path.file_name().and_then(|s| s.to_str()).unwrap_or("write"),
        std::process::id()
    ));
    let mut f = std::fs::File::create(&tmp)?;
    f.write_all(bytes)?;
    f.sync_all()?;
    drop(f);
    std::fs::rename(&tmp, path)
}

/// Move a file that failed to parse aside as `<name>.corrupt-<unix_ts>`. The alternative —
/// loading empty and saving over it — silently destroys a config the user could have fixed
/// by hand. Returns the path it was moved to.
pub fn quarantine(path: &Path) -> std::io::Result<PathBuf> {
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let base = path.file_name().unwrap_or_default().to_os_string();
    // The stamp only has second granularity, so two quarantines can land on the same name.
    // Renaming over the first would destroy exactly what this function exists to keep.
    for n in 0..1000 {
        let mut name = base.clone();
        name.push(if n == 0 {
            format!(".corrupt-{ts}")
        } else {
            format!(".corrupt-{ts}-{n}")
        });
        let dest = path.with_file_name(name);
        if !dest.exists() {
            std::fs::rename(path, &dest)?;
            return Ok(dest);
        }
    }
    Err(std::io::Error::new(
        std::io::ErrorKind::AlreadyExists,
        format!("{} already has 1000 quarantined copies this second", path.display()),
    ))
}

/// Quarantine a config file that failed to parse and log both facts. The caller carries on
/// with defaults; the user's data is still on disk under its new name.
pub fn quarantine_corrupt(path: &Path, err: &str) {
    let outcome = match quarantine(path) {
        Ok(dest) => format!("moved to {}", dest.display()),
        Err(e) => format!("and could not be moved aside: {e}"),
    };
    crate::applog::log(
        "error",
        &format!("{} did not parse ({err}); {outcome} — starting empty", path.display()),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn write_atomic_replaces_the_file_and_leaves_no_temp_behind() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("connections.json");
        write_atomic(&p, b"first").unwrap();
        write_atomic(&p, b"second").unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "second");
        let left: Vec<_> = std::fs::read_dir(dir.path())
            .unwrap()
            .flatten()
            .map(|e| e.file_name().to_string_lossy().to_string())
            .collect();
        assert_eq!(left, vec!["connections.json".to_string()], "temp file was not cleaned up");
    }

    #[test]
    fn write_atomic_creates_missing_directories() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("nested").join("ai.json");
        write_atomic(&p, b"{}").unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "{}");
    }

    /// The stamp has second granularity, so two quarantines in the same second collide. An
    /// unconditional rename would destroy the first copy — the very thing quarantine exists
    /// to prevent.
    #[test]
    fn quarantine_never_overwrites_an_earlier_copy() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("connections.json");
        std::fs::write(&p, b"first").unwrap();
        let first = quarantine(&p).unwrap();
        std::fs::write(&p, b"second").unwrap();
        let second = quarantine(&p).unwrap();
        assert_ne!(first, second, "the second quarantine reused the first name");
        assert_eq!(std::fs::read_to_string(&first).unwrap(), "first");
        assert_eq!(std::fs::read_to_string(&second).unwrap(), "second");
    }

    #[test]
    fn quarantine_moves_the_file_aside_with_a_timestamp() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("connections.json");
        std::fs::write(&p, b"not json").unwrap();
        let moved = quarantine(&p).unwrap();
        assert!(!p.exists(), "the corrupt file must not stay in place");
        assert_eq!(std::fs::read_to_string(&moved).unwrap(), "not json");
        let name = moved.file_name().unwrap().to_string_lossy().to_string();
        assert!(name.starts_with("connections.json.corrupt-"), "unexpected name {name}");
        assert!(
            name.trim_start_matches("connections.json.corrupt-").parse::<u64>().unwrap() > 1_700_000_000,
            "expected a unix timestamp suffix, got {name}"
        );
    }

    #[test]
    fn migrate_legacy_dir_copies_configs_and_plugins_into_empty_target() {
        let root = tempfile::tempdir().unwrap();
        let legacy = root.path().join("ai.rhobots.tableiq");
        let target = root.path().join(APP_DIR_NAME);
        std::fs::create_dir_all(legacy.join("plugins").join("nested")).unwrap();
        std::fs::create_dir_all(&target).unwrap(); // e.g. empty WebView2/Tauri dir
        for name in LEGACY_CONFIG_FILES {
            std::fs::write(legacy.join(name), format!("data:{name}")).unwrap();
        }
        std::fs::write(legacy.join("plugins").join("nested").join("demo.wasm"), b"wasm").unwrap();

        assert!(migrate_legacy_dir(&legacy, &target).unwrap());
        for name in LEGACY_CONFIG_FILES {
            assert_eq!(std::fs::read_to_string(target.join(name)).unwrap(), format!("data:{name}"));
            assert!(legacy.join(name).exists(), "legacy file must remain for rollback");
        }
        assert_eq!(std::fs::read(target.join("plugins/nested/demo.wasm")).unwrap(), b"wasm");
        assert!(target.join(MIGRATION_SENTINEL).exists());
    }

    #[test]
    fn migrate_from_legacy_dirs_prefers_sqlward_over_tableiq() {
        let root = tempfile::tempdir().unwrap();
        let sqlward = root.path().join("dev.sqlward.app");
        let tableiq = root.path().join("ai.rhobots.tableiq");
        let target = root.path().join(APP_DIR_NAME);
        std::fs::create_dir_all(&sqlward).unwrap();
        std::fs::create_dir_all(&tableiq).unwrap();
        std::fs::write(sqlward.join("connections.json"), b"sqlward").unwrap();
        std::fs::write(tableiq.join("connections.json"), b"tableiq").unwrap();

        assert!(migrate_from_legacy_dirs(root.path(), &target).unwrap());
        assert_eq!(std::fs::read_to_string(target.join("connections.json")).unwrap(), "sqlward");
        assert!(sqlward.join("connections.json").exists(), "sqlward dir must remain for rollback");
        assert!(tableiq.join("connections.json").exists(), "tableiq dir must remain for rollback");
    }

    #[test]
    fn migrate_legacy_dir_never_overwrites_existing_connections() {
        let root = tempfile::tempdir().unwrap();
        let legacy = root.path().join("dev.sqlward.app");
        let target = root.path().join(APP_DIR_NAME);
        std::fs::create_dir_all(&legacy).unwrap();
        std::fs::create_dir_all(&target).unwrap();
        std::fs::write(legacy.join("connections.json"), b"old").unwrap();
        std::fs::write(target.join("connections.json"), b"new").unwrap();

        assert!(!migrate_legacy_dir(&legacy, &target).unwrap());
        assert_eq!(std::fs::read_to_string(target.join("connections.json")).unwrap(), "new");
        assert!(target.join(MIGRATION_SENTINEL).exists());
    }

    #[test]
    fn migrate_legacy_dir_is_idempotent_after_sentinel() {
        let root = tempfile::tempdir().unwrap();
        let legacy = root.path().join("dev.sqlward.app");
        let target = root.path().join(APP_DIR_NAME);
        std::fs::create_dir_all(&legacy).unwrap();
        std::fs::write(legacy.join("connections.json"), b"old").unwrap();
        std::fs::write(legacy.join("ai.json"), b"old-ai").unwrap();

        assert!(migrate_legacy_dir(&legacy, &target).unwrap());
        std::fs::remove_file(target.join("ai.json")).unwrap();
        assert!(!migrate_legacy_dir(&legacy, &target).unwrap());
        assert!(!target.join("ai.json").exists(), "sentinel must prevent resurrecting deleted files");
    }

    #[cfg(unix)]
    #[test]
    fn migrate_legacy_dir_skips_symlinks() {
        let root = tempfile::tempdir().unwrap();
        let legacy = root.path().join("dev.sqlward.app");
        let target = root.path().join(APP_DIR_NAME);
        let outside = root.path().join("outside.txt");
        std::fs::create_dir_all(legacy.join("plugins")).unwrap();
        std::fs::write(&outside, b"secret").unwrap();
        std::os::unix::fs::symlink(&outside, legacy.join("connections.json")).unwrap();
        std::os::unix::fs::symlink(&outside, legacy.join("plugins").join("bad.wasm")).unwrap();

        assert!(migrate_legacy_dir(&legacy, &target).unwrap());
        assert!(!target.join("connections.json").exists());
        assert!(!target.join("plugins").join("bad.wasm").exists());
    }
}
