mod disk_analyzer;
mod partitions;
mod power_tools;
mod settings;
mod system_tools;
mod telemetry;

use settings::SettingsState;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, WindowEvent,
};
use telemetry::TelemetryState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(TelemetryState::new())
        .manage(SettingsState::load())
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
                let acrylic_on = app
                    .state::<SettingsState>()
                    .settings
                    .lock()
                    .map(|s| s.acrylic_enabled)
                    .unwrap_or(true);
                if acrylic_on {
                    let _ = window_vibrancy::apply_acrylic(&w, Some((10, 10, 12, 205)));
                }
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let hide_to_tray = window
                    .state::<SettingsState>()
                    .settings
                    .lock()
                    .map(|s| s.minimize_to_tray)
                    .unwrap_or(false);
                if hide_to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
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
            system_tools::get_critical_events,
            system_tools::optimize_ram_working_sets,
            system_tools::get_hardware_spec_sheet,
            system_tools::create_restore_point,
            power_tools::get_env_path_entries,
            power_tools::update_user_path_entry,
            power_tools::get_scheduled_tasks,
            power_tools::toggle_scheduled_task,
            power_tools::get_wifi_profiles,
            power_tools::get_wifi_password,
            power_tools::get_hosts_entries,
            power_tools::save_hosts_entry,
            settings::get_app_settings,
            settings::save_app_settings,
            settings::check_for_update,
            settings::install_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
