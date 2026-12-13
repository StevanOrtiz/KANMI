mod commands;
mod db;
mod reminders;
mod updater;

use db::DbConnection;
use reminders::ReminderState;
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// Brings the main window to front and tells the frontend it just did —
/// the boot splash (animation + audio) listens for "app:shown" and replays
/// every time, so re-opening the app (from tray, shortcut, or a second
/// launch attempt) always shows/sounds it again, not just on first boot.
fn show_and_announce(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    let _ = app.emit("app:shown", ());
    updater::check_for_update(app);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_and_announce(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    // Ctrl+Shift+Space: pop the quick-capture input without
                    // making the user leave whatever they're doing — bring
                    // the window forward and let the frontend show the
                    // floating input, wherever they currently are in the app.
                    // Deliberately does NOT go through show_and_announce: the
                    // window is almost always already visible when this
                    // fires, and replaying the boot splash on every quick
                    // capture would defeat "sin salir de lo que estás
                    // haciendo" — that reopen animation is for actually
                    // reopening the app, not this.
                    if event.state() == ShortcutState::Pressed {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                        let _ = app.emit("quickcapture:open", ());
                    }
                })
                .build(),
        )
        .on_window_event(|window, event| {
            // Closing the window hides it instead of quitting — the app
            // keeps living in the tray so the hourly reminder keeps firing.
            // Only the tray's "Salir" actually exits the process.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .setup(|app| {
            db::init_app_root(app.handle())?;
            db::init_app_data_dirs(app.handle())?;
            let conn = db::open_and_migrate()?;
            app.manage(DbConnection(Mutex::new(conn)));
            app.manage(ReminderState::default());

            use tauri_plugin_autostart::ManagerExt;
            let _ = app.autolaunch().enable();

            let capture_shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Space);
            app.global_shortcut().register(capture_shortcut)?;

            let show_item = MenuItem::with_id(app, "show", "Abrir Commission Suite", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&show_item, &quit_item])?;

            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_and_announce(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let tauri::tray::TrayIconEvent::Click {
                        button: tauri::tray::MouseButton::Left,
                        button_state: tauri::tray::MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_and_announce(tray.app_handle());
                    }
                })
                .build(app)?;

            reminders::spawn_scheduler(app.handle().clone());
            updater::check_for_update(app.handle());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::projects::create_project,
            commands::projects::get_project,
            commands::projects::list_projects,
            commands::projects::update_project,
            commands::projects::delete_project,
            commands::projects::set_project_status,
            commands::projects::mark_client_update_sent,
            commands::references::import_project_reference,
            commands::references::add_clipboard_image_reference,
            commands::references::list_project_references,
            commands::references::delete_project_reference,
            commands::history::list_project_status_history,
            commands::checklist::list_checklist_items,
            commands::checklist::add_checklist_item,
            commands::checklist::toggle_checklist_item,
            commands::checklist::delete_checklist_item,
            commands::reminders::log_reminder_triggered,
            commands::reminders::acknowledge_reminder,
            commands::reminders::acknowledge_active_reminder,
            commands::reminders::complete_focus_session,
            commands::reminders::list_reminders_log,
            commands::analytics::revenue_by_month,
            commands::analytics::project_distribution,
            commands::analytics::delivery_time_stats,
            commands::analytics::revenue_by_client,
            commands::settings::get_setting,
            commands::settings::set_setting,
            commands::settings::get_all_settings,
            commands::backup::export_backup,
            commands::backup::import_backup,
            commands::quick_capture::add_quick_capture,
            commands::quick_capture::list_quick_captures,
            commands::quick_capture::classify_quick_capture,
            commands::quick_capture::dismiss_quick_capture,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
