//! Looks for a newer GitHub release and asks before installing it.
use crate::error::{AppError, AppResult};
use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::{Update, UpdaterExt};

async fn find(app: &AppHandle) -> tauri_plugin_updater::Result<Option<Update>> {
    app.updater()?.check().await
}

fn to_error(e: tauri_plugin_updater::Error) -> AppError {
    AppError::Io(std::io::Error::other(format!("Actualización: {e}")))
}

/// Background check: announces `update:available` with the new version.
pub fn check_for_update(app: &AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        match find(&app).await {
            Ok(Some(update)) => {
                let _ = app.emit("update:available", update.version);
            }
            Ok(None) => {}
            Err(error) => tracing::info!("update check failed: {error}"),
        }
    });
}

#[tauri::command]
pub async fn check_update(app: AppHandle) -> AppResult<Option<String>> {
    Ok(find(&app).await.map_err(to_error)?.map(|u| u.version))
}

/// Only runs after the user said yes. Installs and restarts.
#[tauri::command]
pub async fn install_update(app: AppHandle) -> AppResult<()> {
    if let Some(update) = find(&app).await.map_err(to_error)? {
        update
            .download_and_install(|_, _| {}, || {})
            .await
            .map_err(to_error)?;
        app.restart();
    }
    Ok(())
}
