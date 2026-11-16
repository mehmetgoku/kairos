use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Deserialize;
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, WindowEvent,
};
use tauri_plugin_notification::NotificationExt;

/// What the web app tells us about the running timer. The countdown in the menu bar and the
/// "session finished" notification are driven from here, not from the web view, because macOS
/// throttles web views whose window is hidden.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TimerInfo {
    id: String,
    running: bool,
    paused: bool,
    end_ms: i64,
    remaining_sec: i64,
    prefix: String,
    done_title: String,
    done_body: String,
}

#[derive(Default)]
struct Shared {
    info: Mutex<Option<TimerInfo>>,
    notified: Mutex<Option<String>>,
}

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn clock(sec: i64) -> String {
    let s = sec.max(0);
    format!("{:02}:{:02}", s / 60, s % 60)
}

fn menu_bar_title(info: &Option<TimerInfo>) -> Option<String> {
    match info {
        Some(i) if i.running => {
            let remaining = ((i.end_ms - now_ms()) as f64 / 1000.0).ceil() as i64;
            Some(format!("{} {}", i.prefix, clock(remaining)))
        }
        Some(i) if i.paused => Some(format!("\u{23F8} {}", clock(i.remaining_sec))),
        _ => None,
    }
}

#[tauri::command]
fn timer_sync(state: tauri::State<'_, Shared>, info: Option<TimerInfo>) {
    *state.info.lock().unwrap() = info;
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(Shared::default())
        .invoke_handler(tauri::generate_handler![timer_sync])
        .setup(|app| {
            let open = MenuItem::with_id(app, "show", "Open Kairos", true, None::<&str>)?;
            let toggle = MenuItem::with_id(app, "toggle", "Start / Pause timer", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Kairos", true, Some("CmdOrCtrl+Q"))?;
            let menu = Menu::with_items(app, &[&open, &toggle, &PredefinedMenuItem::separator(app)?, &quit])?;

            TrayIconBuilder::with_id("main")
                .icon(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
                .icon_as_template(true)
                .tooltip("Kairos")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main(app),
                    "toggle" => {
                        let _ = app.emit("tray-toggle", ());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;

            // Menu-bar countdown and end-of-session notification, independent of the web view.
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let mut last_title: Option<String> = None;
                loop {
                    std::thread::sleep(Duration::from_millis(500));
                    let shared = handle.state::<Shared>();
                    let info = shared.info.lock().unwrap().clone();

                    let title = menu_bar_title(&info);
                    if title != last_title {
                        if let Some(tray) = handle.tray_by_id("main") {
                            let _ = tray.set_title(title.clone());
                        }
                        last_title = title;
                    }

                    if let Some(i) = &info {
                        if i.running && now_ms() >= i.end_ms {
                            let mut notified = shared.notified.lock().unwrap();
                            if notified.as_deref() != Some(i.id.as_str()) {
                                *notified = Some(i.id.clone());
                                let _ = handle
                                    .notification()
                                    .builder()
                                    .title(&i.done_title)
                                    .body(&i.done_body)
                                    .sound("default")
                                    .show();
                            }
                        }
                    }
                }
            });
            Ok(())
        })
        // Closing the window keeps the timer alive in the menu bar; quit from the tray or Cmd+Q.
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Kairos");

    app.run(|handle, event| {
        // Clicking the Dock icon brings the hidden window back.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = event {
            show_main(handle);
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (handle, event);
    });
}
