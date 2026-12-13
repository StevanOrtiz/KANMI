use std::sync::atomic::{AtomicBool, Ordering};
use tauri::AppHandle;
use tauri_plugin_updater::UpdaterExt;

static CHECKING: AtomicBool = AtomicBool::new(false);

/// Installs the latest GitHub release if it is newer than this build, then restarts.
/// Failures (offline, no release yet) are logged and ignored.
pub fn check_for_update(app: &AppHandle) {
    if cfg!(debug_assertions) || CHECKING.swap(true, Ordering::SeqCst) {
        return;
    }

    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = install_latest(&app).await {
            eprintln!("Update check failed: {error}");
        }
        CHECKING.store(false, Ordering::SeqCst);
    });
}

async fn install_latest(app: &AppHandle) -> tauri_plugin_updater::Result<()> {
    if let Some(update) = app.updater()?.check().await? {
        update.download_and_install(|_, _| {}, || {}).await?;
        app.restart();
    }
    Ok(())
}
