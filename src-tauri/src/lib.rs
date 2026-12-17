mod commands;
mod convert;
mod db;
mod error;
mod i18n;
mod packs;
mod reminders;
mod rename;
mod rules;
mod startup;
mod studio;
mod updater;
mod usage;
mod watcher;

use db::DbConnection;
use reminders::ReminderState;
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_global_shortcut::ShortcutState;

fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Reopening from the tray or a second launch.
fn reopen(app: &AppHandle) {
    show_window(app);
    updater::check_for_update(app);
}

fn quit(app: &AppHandle) {
    let db = app.state::<DbConnection>();
    if let Err(e) = commands::backup::daily_backup(&db.lock()) {
        tracing::error!("automatic backup failed: {e}");
    }
    app.exit(0);
}

fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let handle = app.handle().clone();
    db::init_app_root(&handle)?;
    db::init_app_data_dirs()?;
    startup::init_logging();

    if let Err(e) = convert::list_conversions() {
        tracing::warn!("conversion cleanup: {e}");
    }

    // Wallpapers live outside the app data folder, so allow them explicitly.
    let wallpapers = commands::backgrounds::backgrounds_dir();
    commands::backgrounds::adopt_old_folder(&wallpapers);
    if let Err(e) = std::fs::create_dir_all(&wallpapers) {
        tracing::warn!("wallpaper folder: {e}");
    }
    app.asset_protocol_scope()
        .allow_directory(&wallpapers, false)?;

    let conn = match db::open_and_migrate() {
        Ok(conn) => conn,
        Err(e) => {
            tracing::error!("database: {e}");
            // Say why instead of closing silently.
            // The window would call commands with no database behind the dialog.
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.hide();
            }
            rfd::MessageDialog::new()
                .set_level(rfd::MessageLevel::Error)
                .set_title("KANMI")
                .set_description(format!(
                    "No se pudo abrir tu base de datos. No se borró nada.\n\
                     Your database could not be opened. Nothing was deleted.\n\n\
                     {}\n\n{e}",
                    db::app_root_dir().display()
                ))
                .show();
            std::process::exit(1);
        }
    };
    if let Err(e) = commands::projects::purge_expired(&conn) {
        tracing::warn!("trash cleanup failed: {e}");
    }
    let shortcut = startup::shortcut_setting(&conn);
    let autostart = db::read_setting(&conn, startup::AUTOSTART_KEY).as_deref() == Some("true");
    app.manage(DbConnection(Mutex::new(conn)));
    app.manage(ReminderState::default());
    app.manage(startup::ShortcutStatus::default());

    // Neither of these may stop the app from opening.
    let _ = startup::register_shortcut(&handle, &shortcut);
    if let Err(e) = startup::apply_autostart(&handle, autostart) {
        tracing::warn!("{e}");
    }

    let show_item = MenuItem::with_id(app, "show", "Abrir KANMI", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_item, &quit_item])?;
    let tray_menu = i18n::TrayMenu {
        show: show_item,
        quit: quit_item,
    };
    tray_menu.translate(i18n::english(&app.state::<db::DbConnection>().lock()));
    app.manage(tray_menu);
    let mut tray = TrayIconBuilder::new()
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => reopen(app),
            "quit" => quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let tauri::tray::TrayIconEvent::Click {
                button: tauri::tray::MouseButton::Left,
                button_state: tauri::tray::MouseButtonState::Up,
                ..
            } = event
            {
                reopen(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;

    watcher::spawn(handle.clone());
    reminders::spawn_scheduler(handle.clone());
    updater::check_for_update(&handle);
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let result = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            reopen(app);
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    // Quick capture: bring the window forward without leaving
                    // the current screen.
                    if event.state() == ShortcutState::Pressed {
                        show_window(app);
                        let _ = app.emit("quickcapture:open", ());
                    }
                })
                .build(),
        )
        .on_window_event(|window, event| {
            // Closing hides to the tray so reminders keep working.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .setup(setup)
        .invoke_handler(tauri::generate_handler![
            commands::projects::create_project,
            commands::games::list_games,
            commands::games::save_game,
            commands::games::delete_game,
            commands::games::list_game_items,
            commands::games::save_game_item,
            commands::games::delete_game_item,
            commands::games::studio_list,
            commands::games::studio_scan,
            commands::games::last_scan,
            commands::projects::list_projects,
            commands::projects::update_project,
            commands::projects::delete_project,
            commands::projects::restore_project,
            commands::projects::purge_project,
            commands::projects::list_trash,
            commands::projects::set_project_status,
            commands::projects::mark_client_update_sent,
            commands::projects::duplicate_project,
            commands::projects::project_activity,
            commands::projects::search,
            commands::projects::set_project_tags,
            commands::references::import_project_reference,
            commands::references::add_clipboard_image_reference,
            commands::references::list_project_references,
            commands::references::delete_project_reference,
            commands::checklist::list_checklist_items,
            commands::checklist::add_checklist_item,
            commands::checklist::toggle_checklist_item,
            commands::checklist::rename_checklist_item,
            commands::checklist::reorder_checklist_items,
            commands::checklist::delete_checklist_item,
            commands::checklist::list_templates,
            commands::checklist::save_template,
            commands::checklist::delete_template,
            commands::payments::add_payment,
            commands::payments::list_payments,
            commands::payments::delete_payment,
            commands::payments::add_time_entry,
            commands::payments::list_time_entries,
            commands::data::list_clients,
            commands::data::update_client,
            commands::data::list_tags,
            commands::data::money_summary,
            commands::data::checkin_streak,
            commands::reminders::acknowledge_active_reminder,
            commands::reminders::complete_focus_session,
            commands::settings::set_setting,
            commands::settings::get_all_settings,
            commands::settings::app_info,
            commands::settings::set_autostart,
            commands::settings::set_shortcut,
            commands::settings::open_logs_folder,
            commands::settings::log_error,
            commands::analytics::analytics,
            commands::analytics::export_csv,
            commands::backup::export_backup,
            commands::backup::preview_backup,
            commands::backup::import_backup,
            commands::quick_capture::add_quick_capture,
            commands::quick_capture::list_quick_captures,
            commands::quick_capture::classify_quick_capture,
            commands::quick_capture::set_quick_capture_dismissed,
            commands::backgrounds::list_backgrounds,
            commands::backgrounds::add_background,
            commands::backgrounds::delete_background,
            commands::backgrounds::open_backgrounds_folder,
            convert::converter_targets,
            convert::convert_file,
            convert::inspect_model,
            convert::inspect_folder,
            convert::export_for_roblox,
            convert::prepare_images,
            convert::rename_files,
            convert::list_conversions,
            convert::save_conversion,
            convert::delete_conversion,
            convert::clear_conversions,
            updater::check_update,
            updater::install_update,
        ])
        .run(tauri::generate_context!());

    if let Err(e) = result {
        tracing::error!("fatal: {e}");
        eprintln!("fatal: {e}");
        std::process::exit(1);
    }
}
