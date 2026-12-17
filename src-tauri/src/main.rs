// No console window on Windows, in debug builds too.
#![windows_subsystem = "windows"]

fn main() {
    tauri_app_lib::run()
}
