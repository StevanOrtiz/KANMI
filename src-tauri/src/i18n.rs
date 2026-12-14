//! The few texts Windows shows outside the web view: tray menu and notifications.
use crate::db::read_setting;
use rusqlite::Connection;
use tauri::menu::MenuItem;
use tauri::Wry;

pub struct TrayMenu {
    pub show: MenuItem<Wry>,
    pub quit: MenuItem<Wry>,
}

impl TrayMenu {
    pub fn translate(&self, english: bool) {
        let _ = self.show.set_text(pick(
            english,
            "Abrir Commission Suite",
            "Open Commission Suite",
        ));
        let _ = self.quit.set_text(pick(english, "Salir", "Quit"));
    }
}

pub fn is_english(locale: &str) -> bool {
    locale.starts_with("en")
}

pub fn english(conn: &Connection) -> bool {
    read_setting(conn, "general.locale").is_some_and(|l| is_english(&l))
}

pub fn pick<'a>(english: bool, es: &'a str, en: &'a str) -> &'a str {
    if english {
        en
    } else {
        es
    }
}
