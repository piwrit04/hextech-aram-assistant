// 海克斯档案 · Tauri 2 宿主入口
// 采用 lib + main 结构：桌面端（Windows）与以后可能的 Android 端共用这里的 run()。

mod builder;
mod bundled;
mod dataset;
mod updater;

use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Instant;

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use updater::UpdateManager;

struct LaunchClock(Mutex<Instant>);

const DEFAULT_SHORTCUT: &str = "Ctrl+Alt+H";

/// 桌面体验相关偏好（保存在 <app_config>/desktop.json）。
#[derive(Clone)]
struct DesktopPrefs {
    close_to_tray: bool,
    shortcut: String,
}

impl Default for DesktopPrefs {
    fn default() -> Self {
        Self {
            close_to_tray: true,
            shortcut: DEFAULT_SHORTCUT.to_string(),
        }
    }
}

struct DesktopState {
    prefs: Mutex<DesktopPrefs>,
    /// 最近一次注册全局快捷键失败的原因（用于设置页提示）
    shortcut_error: Mutex<Option<String>>,
    /// 当前实际注册成功的快捷键（空串表示未注册）
    active_shortcut: Mutex<String>,
}

fn prefs_path(app: &AppHandle) -> PathBuf {
    app.path()
        .app_config_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("desktop.json")
}

fn load_prefs(app: &AppHandle) -> DesktopPrefs {
    let mut prefs = DesktopPrefs::default();
    if let Some(v) = dataset::read_json(&prefs_path(app)) {
        if let Some(b) = v.get("closeToTray").and_then(|x| x.as_bool()) {
            prefs.close_to_tray = b;
        }
        if let Some(s) = v.get("shortcut").and_then(|x| x.as_str()) {
            prefs.shortcut = s.to_string();
        }
    }
    prefs
}

fn save_prefs(app: &AppHandle, prefs: &DesktopPrefs) {
    let value = json!({
        "closeToTray": prefs.close_to_tray,
        "shortcut": prefs.shortcut,
    });
    let _ = dataset::write_json_atomic(&prefs_path(app), &value);
}

fn parse_shortcut(text: &str) -> Result<Shortcut, String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err("快捷键不能为空，请按下一个组合键（需包含 Ctrl / Alt / Shift 中的至少一个）".to_string());
    }
    Shortcut::try_from(trimmed)
        .map_err(|_| format!("快捷键格式不正确：{trimmed}（示例：Ctrl+Alt+H）"))
}

fn main_window(app: &AppHandle) -> Option<tauri::WebviewWindow> {
    app.get_webview_window("main")
}

fn show_main_window(app: &AppHandle) {
    if let Some(win) = main_window(app) {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

fn toggle_main_window(app: &AppHandle) {
    if let Some(win) = main_window(app) {
        let visible = win.is_visible().unwrap_or(false);
        let minimized = win.is_minimized().unwrap_or(false);
        if visible && !minimized {
            let _ = win.hide();
        } else {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
    }
}

/// 注册呼出/隐藏窗口的全局快捷键；返回 Err 时调用方决定是否恢复旧快捷键。
fn register_toggle_shortcut(app: &AppHandle, shortcut: &str) -> Result<String, String> {
    let parsed = parse_shortcut(shortcut)?;
    app.global_shortcut()
        .on_shortcut(parsed, |app, _sc, event| {
            if event.state == ShortcutState::Pressed {
                toggle_main_window(app);
            }
        })
        .map_err(|e| format!("注册快捷键 {shortcut} 失败（可能已被其他程序占用）：{e}"))?;
    Ok(parsed.into_string())
}

fn unregister_shortcut(app: &AppHandle, shortcut: &str) {
    if let Ok(parsed) = parse_shortcut(shortcut) {
        let _ = app.global_shortcut().unregister(parsed);
    }
}

/// 前端首屏绘制完成后调用，返回从进程启动到界面就绪的毫秒数（仅用于性能观察）。
#[tauri::command]
fn app_ready(clock: tauri::State<'_, LaunchClock>) -> u64 {
    let elapsed = clock
        .0
        .lock()
        .map(|t| t.elapsed().as_millis() as u64)
        .unwrap_or(0);
    if cfg!(debug_assertions) {
        println!("[hextech] 前端首屏就绪: {elapsed} ms");
    }
    elapsed
}

// ---------------- 数据集读取命令 ----------------

#[tauri::command]
fn data_status(app: AppHandle) -> Value {
    let mut status = dataset::active_status_value(&app);
    let pruned = dataset::prune_stale(&app);
    if let Value::Object(ref mut map) = status {
        map.insert("prune".to_string(), pruned);
    }
    status
}

#[tauri::command]
fn data_bundle(app: AppHandle) -> Option<Value> {
    dataset::active_bundle_value(&app)
}

#[tauri::command]
fn data_file(app: AppHandle, kind: String, id: String) -> Option<Value> {
    dataset::read_dataset_file_value(&app, &kind, &id)
}

#[tauri::command]
fn data_icon(app: AppHandle, kind: String, file: String) -> Option<String> {
    dataset::icon_data_url(&app, &kind, &file)
}

// ---------------- 数据更新命令 ----------------

#[tauri::command(async)]
fn check_update(app: AppHandle, current_meta: Value) -> Result<Value, String> {
    updater::check_update(&app, &current_meta)
}

#[tauri::command]
fn start_update(app: AppHandle, current_meta: Value) -> Result<Value, String> {
    updater::start_update(app, current_meta)
}

#[tauri::command]
fn update_status(app: AppHandle) -> Value {
    updater::get_update_status(&app)
}

/// 检查应用本体更新（GitHub Releases，与数据更新相互独立）。
#[tauri::command(async)]
fn check_app_update() -> Result<Value, String> {
    updater::check_app_update()
}

// ---------------- 桌面体验命令 ----------------

#[tauri::command]
fn get_desktop_prefs(app: AppHandle, state: State<'_, DesktopState>) -> Value {
    let prefs = state.prefs.lock().map(|p| p.clone()).unwrap_or_default();
    let error = state.shortcut_error.lock().ok().and_then(|g| g.clone());
    let active = state
        .active_shortcut
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();
    json!({
        "closeToTray": prefs.close_to_tray,
        "shortcut": prefs.shortcut,
        "activeShortcut": active,
        "shortcutRegistered": !active.is_empty(),
        "shortcutError": error,
        "defaultShortcut": DEFAULT_SHORTCUT,
        "version": app.package_info().version.to_string(),
    })
}

#[tauri::command]
fn set_close_to_tray(app: AppHandle, enabled: bool, state: State<'_, DesktopState>) -> Result<Value, String> {
    {
        let mut prefs = state.prefs.lock().map_err(|_| "设置状态异常".to_string())?;
        prefs.close_to_tray = enabled;
        save_prefs(&app, &prefs);
    }
    Ok(get_desktop_prefs(app, state))
}

/// 修改呼出/隐藏窗口的全局快捷键：先注销旧的，再注册新的；新快捷键不可用时恢复旧设置。
#[tauri::command]
fn set_shortcut(app: AppHandle, shortcut: String, state: State<'_, DesktopState>) -> Result<Value, String> {
    let trimmed = shortcut.trim().to_string();
    // 先校验格式（也支持传入空串 = 停用快捷键）
    let parsed = if trimmed.is_empty() {
        None
    } else {
        Some(parse_shortcut(&trimmed)?)
    };
    let old = state.prefs.lock().map(|p| p.clone()).unwrap_or_default();
    let previous_active = state
        .active_shortcut
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();

    // 停用：只注销旧的
    if parsed.is_none() {
        unregister_shortcut(&app, &old.shortcut);
        if !previous_active.is_empty() && previous_active != old.shortcut {
            unregister_shortcut(&app, &previous_active);
        }
        {
            let mut prefs = state.prefs.lock().map_err(|_| "设置状态异常".to_string())?;
            prefs.shortcut = String::new();
            save_prefs(&app, &prefs);
        }
        if let Ok(mut cur) = state.active_shortcut.lock() {
            cur.clear();
        }
        if let Ok(mut err) = state.shortcut_error.lock() {
            *err = None;
        }
        return Ok(get_desktop_prefs(app, state));
    }

    // 更换：先注销旧的，再注册新的
    unregister_shortcut(&app, &old.shortcut);
    if !previous_active.is_empty() && previous_active != old.shortcut {
        unregister_shortcut(&app, &previous_active);
    }
    match register_toggle_shortcut(&app, &trimmed) {
        Ok(canonical) => {
            {
                let mut prefs = state.prefs.lock().map_err(|_| "设置状态异常".to_string())?;
                prefs.shortcut = trimmed.clone();
                save_prefs(&app, &prefs);
            }
            if let Ok(mut cur) = state.active_shortcut.lock() {
                *cur = canonical;
            }
            if let Ok(mut err) = state.shortcut_error.lock() {
                *err = None;
            }
            Ok(get_desktop_prefs(app, state))
        }
        Err(e) => {
            // 恢复旧快捷键
            let mut restored_note = String::from("旧快捷键也已失效，请重新设置一个快捷键。");
            let mut restored_active = String::new();
            if !old.shortcut.is_empty() {
                if let Ok(canonical) = register_toggle_shortcut(&app, &old.shortcut) {
                    restored_active = canonical;
                    restored_note = format!("已恢复为原来的 {}。", old.shortcut);
                }
            }
            let message = format!("{e}，{restored_note}");
            if let Ok(mut cur) = state.active_shortcut.lock() {
                *cur = restored_active;
            }
            if let Ok(mut err) = state.shortcut_error.lock() {
                *err = Some(message.clone());
            }
            Err(message)
        }
    }
}

/// 在系统默认浏览器打开外部链接（仅允许 http / https）。
#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("只支持打开 http / https 链接".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", trimmed])
            .spawn()
            .map_err(|e| format!("无法打开系统浏览器：{e}"))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("无法打开系统浏览器：{e}"))?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("无法打开系统浏览器：{e}"))?;
    }
    Ok(())
}

/// 把窗口从托盘/后台唤回前台。
#[tauri::command]
fn show_window(app: AppHandle) {
    show_main_window(&app);
}

/// Windows 11：让无边框窗口保留系统圆角（对齐设计规范里的窗口 16px 圆角）。
#[cfg(target_os = "windows")]
fn apply_windows_rounded_corners(window: &tauri::WebviewWindow) {
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE,
    };

    const DWMWCP_ROUND: i32 = 2;

    if let Ok(hwnd) = window.hwnd() {
        let hwnd = hwnd.0 as HWND;
        let preference: i32 = DWMWCP_ROUND;
        unsafe {
            DwmSetWindowAttribute(
                hwnd,
                DWMWA_WINDOW_CORNER_PREFERENCE as u32,
                &preference as *const _ as *const core::ffi::c_void,
                std::mem::size_of::<i32>() as u32,
            );
        }
    }
}

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let show_item = MenuItem::with_id(app, "tray-show", "显示主窗口", true, None::<&str>)?;
    let check_item = MenuItem::with_id(app, "tray-check-update", "检查数据更新", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "tray-quit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_item, &check_item, &separator, &quit_item])?;

    let mut builder = TrayIconBuilder::with_id("hextech-tray")
        .tooltip("海克斯档案")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "tray-show" => show_main_window(app),
            "tray-check-update" => {
                show_main_window(app);
                let _ = app.emit("tray-check-update", ());
            }
            "tray-quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // 单实例必须最先注册：重复打开时聚焦已有窗口
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(LaunchClock(Mutex::new(Instant::now())))
        .manage(UpdateManager {
            running: std::sync::atomic::AtomicBool::new(false),
            progress: Mutex::new(None),
        })
        .invoke_handler(tauri::generate_handler![
            app_ready,
            data_status,
            data_bundle,
            data_file,
            data_icon,
            check_update,
            start_update,
            update_status,
            check_app_update,
            get_desktop_prefs,
            set_close_to_tray,
            set_shortcut,
            show_window,
            open_external
        ])
        .setup(|app| {
            let handle = app.handle().clone();

            // 读取桌面偏好并登记状态
            let prefs = load_prefs(&handle);
            app.manage(DesktopState {
                prefs: Mutex::new(prefs.clone()),
                shortcut_error: Mutex::new(None),
                active_shortcut: Mutex::new(String::new()),
            });

            // 托盘
            build_tray(app)?;

            // 全局快捷键（默认 Ctrl+Alt+H 呼出/隐藏）
            let (active, error) = if prefs.shortcut.is_empty() {
                (String::new(), None)
            } else {
                match register_toggle_shortcut(&handle, &prefs.shortcut) {
                    Ok(canonical) => (canonical, None),
                    Err(e) => (String::new(), Some(e)),
                }
            };
            let state = handle.state::<DesktopState>();
            if let Ok(mut cur) = state.active_shortcut.lock() {
                *cur = active;
            }
            if let Ok(mut err) = state.shortcut_error.lock() {
                *err = error;
            }

            // 主窗口：圆角 + 关闭时最小化到托盘
            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                apply_windows_rounded_corners(&window);

                let win = window.clone();
                window.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        let app = win.app_handle();
                        let close_to_tray = app
                            .try_state::<DesktopState>()
                            .and_then(|s| s.prefs.lock().ok().map(|p| p.close_to_tray))
                            .unwrap_or(false);
                        if close_to_tray {
                            api.prevent_close();
                            let _ = win.hide();
                        }
                    }
                });
            }

            let _ = app;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running 海克斯档案");
}
