// 海克斯档案 · Tauri 2 宿主入口
// 采用 lib + main 结构：桌面端（Windows）与以后可能的 Android 端共用这里的 run()。

use std::sync::Mutex;
use std::time::Instant;

struct LaunchClock(Mutex<Instant>);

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(LaunchClock(Mutex::new(Instant::now())))
        .invoke_handler(tauri::generate_handler![app_ready])
        .setup(|app| {
            #[cfg(target_os = "windows")]
            {
                use tauri::Manager;
                if let Some(window) = app.get_webview_window("main") {
                    apply_windows_rounded_corners(&window);
                }
            }
            let _ = app;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running 海克斯档案");
}
