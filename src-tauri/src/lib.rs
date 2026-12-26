mod disk_analyzer;
mod partitions;
mod telemetry;

use telemetry::TelemetryState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(TelemetryState::new())
        .invoke_handler(tauri::generate_handler![
            telemetry::get_system_telemetry,
            telemetry::get_top_processes,
            telemetry::kill_process,
            disk_analyzer::get_logical_volumes,
            disk_analyzer::get_physical_drives_health,
            disk_analyzer::scan_directory,
            disk_analyzer::move_to_recycle_bin,
            disk_analyzer::reveal_in_explorer,
            partitions::get_disk_layouts,
            partitions::run_partition_action,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
