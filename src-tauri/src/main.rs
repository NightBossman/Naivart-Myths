// Ten moduł łączy okno Windows z profilem gracza.
#![windows_subsystem = "windows"]
#[cfg(windows)]
mod overlay;
mod store;

use std::sync::Mutex;
use store::{Failure, Profile, Progress, Settings, Store};
use tauri::{Manager, State, WebviewWindow};

type Session = Mutex<Result<Store, Failure>>;

fn access<T>(
    session: &Session,
    action: impl FnOnce(&mut Store) -> Result<T, Failure>,
) -> Result<T, Failure> {
    let mut guard = session.lock().map_err(|_| Failure::Read)?;
    action(guard.as_mut().map_err(|_| Failure::Read)?)
}

#[tauri::command]
fn profile(session: State<Session>) -> Result<Profile, Failure> {
    access(&session, |store| Ok(store.profile.clone()))
}

#[tauri::command]
fn found(
    session: State<Session>,
    slot: usize,
    name: String,
    previous: Option<String>,
    updated: u64,
) -> Result<Profile, Failure> {
    access(&session, |store| {
        store.found(slot, &name, previous, updated)
    })
}

#[tauri::command]
fn save_progress(
    session: State<Session>,
    slot: usize,
    progress: Progress,
) -> Result<Profile, Failure> {
    access(&session, |store| store.save_progress(slot, progress))
}

#[tauri::command]
fn configure(
    session: State<Session>,
    window: WebviewWindow,
    settings: Settings,
) -> Result<Profile, Failure> {
    access(&session, |store| {
        let last = store.profile.settings.fullscreen;
        if last != settings.fullscreen {
            window
                .set_fullscreen(settings.fullscreen)
                .map_err(|_| Failure::Display)?;
        }
        let profile = store.configure(settings).inspect_err(|_| {
            if last != settings.fullscreen {
                let _ = window.set_fullscreen(last);
            }
        })?;
        #[cfg(windows)]
        overlay::configure(&window, settings.rtss);
        Ok(profile)
    })
}

#[tauri::command]
fn quit(window: WebviewWindow) -> Result<(), Failure> {
    window.close().map_err(|_| Failure::Display)
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let window = app.get_webview_window("main").ok_or("main")?;
            window.set_title(&app.package_info().name)?;
            let path = std::env::current_exe()?.with_extension("json");
            let store = Store::open(path);
            if store.as_ref().is_ok_and(|s| s.profile.settings.fullscreen) {
                window.set_fullscreen(true)?;
            }
            #[cfg(windows)]
            {
                window.on_window_event(|event| {
                    if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
                        overlay::stop();
                    }
                });
                overlay::configure(
                    &window,
                    store.as_ref().is_ok_and(|s| s.profile.settings.rtss),
                );
            }
            app.manage(Mutex::new(store));
            window.show()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            profile,
            found,
            save_progress,
            configure,
            quit
        ])
        .run(tauri::generate_context!())
        .expect("Nie udało się uruchomić gry");
}
