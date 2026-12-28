mod disk_analyzer;
mod partitions;
mod power_tools;
mod system_tools;
mod telemetry;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager,
};
use telemetry::TelemetryState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(TelemetryState::new())
        .setup(|app| {
            let show_i = MenuItem::with_id(app, "show", "Open OmniPC", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Quit OmniPC", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &quit_i])?;

            let mut builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("OmniPC — System Health & Disk Manager")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.unminimize();
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "quit" => {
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
                        let app = tray.app_handle();
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.unminimize();
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                builder = builder.icon(icon.clone());
            }
            let _ = builder.build(app)?;

            #[cfg(target_os = "windows")]
            if let Some(w) = app.get_webview_window("main") {
                let _ = window_vibrancy::apply_acrylic(&w, Some((10, 10, 12, 205)));
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            // Minimize to tray instead of closing when user clicks X? Keep standard close or hide:
            // Standard close is expected unless user enables tray mode; let's keep close working normally,
            // and minimize-to-tray available via tray icon.
            let _ = (window, event);
        })
        .invoke_handler(tauri::generate_handler![
            telemetry::get_system_telemetry,
            telemetry::get_top_processes,
            telemetry::kill_process,
            telemetry::kill_process_tree,
            disk_analyzer::get_logical_volumes,
            disk_analyzer::get_physical_drives_health,
            disk_analyzer::scan_directory,
            disk_analyzer::move_to_recycle_bin,
            disk_analyzer::reveal_in_explorer,
            disk_analyzer::find_duplicates,
            disk_analyzer::benchmark_drive,
            disk_analyzer::trim_volume,
            disk_analyzer::eject_removable_drive,
            partitions::get_disk_layouts,
            partitions::get_partition_supported_size,
            partitions::run_partition_action,
            system_tools::get_startup_items,
            system_tools::toggle_startup_item,
            system_tools::get_windows_services,
            system_tools::control_windows_service,
            system_tools::get_hardware_extras,
            system_tools::run_quick_tweak,
            system_tools::get_installed_apps,
            system_tools::uninstall_app,
            system_tools::check_winget_updates,
            system_tools::upgrade_winget_app,
            system_tools::get_active_connections,
            system_tools::benchmark_dns,
            system_tools::run_game_boost,
            system_tools::export_health_report,
            system_tools::get_battery_health_report,
            system_tools::get_driver_issues_and_updates,
            system_tools::run_system_repair,
            power_tools::get_env_path_entries,
            power_tools::update_user_path_entry,
            power_tools::get_scheduled_tasks,
            power_tools::toggle_scheduled_task,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
