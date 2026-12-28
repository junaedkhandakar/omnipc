use serde::Serialize;
use std::sync::Mutex;
use std::time::Instant;
use sysinfo::{Components, Disks, Networks, Pid, ProcessStatus, System};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Serialize, Clone)]
pub struct BatteryInfo {
    pub charge_percent: u8,
    pub is_charging: bool,
    pub status_text: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct GpuTelemetry {
    pub name: String,
    pub usage_percent: Option<f32>,
    pub temp_c: Option<f32>,
    pub vram_used_mb: Option<u64>,
    pub vram_total_mb: Option<u64>,
}

#[derive(Debug, Serialize, Clone)]
pub struct SystemTelemetry {
    pub hostname: String,
    pub os_name: String,
    pub os_version: String,
    pub uptime_secs: u64,
    pub cpu_brand: String,
    pub cpu_cores: usize,
    pub cpu_usage: f32,
    pub cpu_per_core: Vec<f32>,
    pub cpu_freq_mhz: u64,
    pub cpu_temp_c: Option<f32>,
    pub mem_total_bytes: u64,
    pub mem_used_bytes: u64,
    pub mem_available_bytes: u64,
    pub swap_total_bytes: u64,
    pub swap_used_bytes: u64,
    pub battery: Option<BatteryInfo>,
    pub gpu: Option<GpuTelemetry>,
    pub net_rx_bytes_per_sec: u64,
    pub net_tx_bytes_per_sec: u64,
    pub health_score: u8,
    pub health_notes: Vec<String>,
}

#[derive(Debug, Serialize, Clone)]
pub struct ProcessItem {
    pub pid: u32,
    pub name: String,
    pub cpu_usage: f32,
    pub memory_bytes: u64,
    pub status: String,
    pub is_system: bool,
    pub exe_path: Option<String>,
}

pub struct TelemetryState {
    pub sys: Mutex<System>,
    pub components: Mutex<Components>,
    pub disks: Mutex<Disks>,
    pub networks: Mutex<(Networks, Instant)>,
}

impl TelemetryState {
    pub fn new() -> Self {
        // Initialize sysinfo on a worker thread so WMI/COM does not initialize
        // MTA on the main GUI thread before Tauri's OleInitialize (STA).
        std::thread::spawn(|| {
            let mut sys = System::new_all();
            sys.refresh_all();
            let components = Components::new_with_refreshed_list();
            let disks = Disks::new_with_refreshed_list();
            let networks = Networks::new_with_refreshed_list();
            Self {
                sys: Mutex::new(sys),
                components: Mutex::new(components),
                disks: Mutex::new(disks),
                networks: Mutex::new((networks, Instant::now())),
            }
        })
        .join()
        .expect("Failed to initialize telemetry state")
    }
}

#[cfg(target_os = "windows")]
fn query_battery() -> Option<BatteryInfo> {
    #[repr(C)]
    struct SystemPowerStatus {
        ac_line_status: u8,
        battery_flag: u8,
        battery_life_percent: u8,
        system_status_flag: u8,
        battery_life_time: u32,
        battery_full_life_time: u32,
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetSystemPowerStatus(lp_system_power_status: *mut SystemPowerStatus) -> i32;
    }

    let mut status = SystemPowerStatus {
        ac_line_status: 255,
        battery_flag: 255,
        battery_life_percent: 255,
        system_status_flag: 0,
        battery_life_time: 0,
        battery_full_life_time: 0,
    };

    let ok = unsafe { GetSystemPowerStatus(&mut status) };
    if ok == 0 {
        return None;
    }

    // 128 means no system battery (desktop)
    if status.battery_flag & 128 != 0 || status.battery_life_percent > 100 {
        return None;
    }

    let is_charging = status.ac_line_status == 1;
    let status_text = if is_charging {
        if status.battery_life_percent >= 99 {
            "Plugged in • Full".to_string()
        } else {
            "Plugged in • Charging".to_string()
        }
    } else {
        "On Battery".to_string()
    };

    Some(BatteryInfo {
        charge_percent: status.battery_life_percent,
        is_charging,
        status_text,
    })
}

#[cfg(not(target_os = "windows"))]
fn query_battery() -> Option<BatteryInfo> {
    None
}

fn compute_health_score(
    cpu_usage: f32,
    mem_used_pct: f32,
    cpu_temp_c: Option<f32>,
    min_free_pct: Option<f32>,
) -> (u8, Vec<String>) {
    let mut score: f32 = 100.0;
    let mut notes = Vec::new();

    if cpu_usage > 85.0 {
        score -= 18.0;
        notes.push(format!("High CPU load ({:.0}%)", cpu_usage));
    } else if cpu_usage > 65.0 {
        score -= 8.0;
    }

    if mem_used_pct > 90.0 {
        score -= 22.0;
        notes.push(format!("Critical memory pressure ({:.0}%)", mem_used_pct));
    } else if mem_used_pct > 78.0 {
        score -= 10.0;
        notes.push(format!("Elevated memory usage ({:.0}%)", mem_used_pct));
    }

    if let Some(temp) = cpu_temp_c {
        if temp > 90.0 {
            score -= 20.0;
            notes.push(format!("High CPU temperature ({:.0}°C)", temp));
        } else if temp > 80.0 {
            score -= 8.0;
        }
    }

    if let Some(free_pct) = min_free_pct {
        if free_pct < 8.0 {
            score -= 20.0;
            notes.push(format!("Low drive free space ({:.1}% free)", free_pct));
        } else if free_pct < 15.0 {
            score -= 8.0;
            notes.push(format!("Drive getting full ({:.1}% free)", free_pct));
        }
    }

    if notes.is_empty() {
        notes.push("All monitored subsystems operating normally".to_string());
    }

    (score.clamp(0.0, 100.0).round() as u8, notes)
}

#[cfg(target_os = "windows")]
fn query_nvidia_gpu() -> Option<GpuTelemetry> {
    let out = std::process::Command::new("nvidia-smi")
        .args([
            "--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total",
            "--format=csv,noheader,nounits",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let line = String::from_utf8_lossy(&out.stdout)
        .lines()
        .next()?
        .trim()
        .to_string();
    let parts: Vec<&str> = line.split(',').map(|s| s.trim()).collect();
    if parts.len() < 5 {
        return None;
    }
    Some(GpuTelemetry {
        name: parts[0].to_string(),
        usage_percent: parts[1].parse::<f32>().ok(),
        temp_c: parts[2].parse::<f32>().ok(),
        vram_used_mb: parts[3].parse::<u64>().ok(),
        vram_total_mb: parts[4].parse::<u64>().ok(),
    })
}

#[cfg(not(target_os = "windows"))]
fn query_nvidia_gpu() -> Option<GpuTelemetry> {
    None
}

#[tauri::command]
pub fn get_system_telemetry(state: tauri::State<TelemetryState>) -> SystemTelemetry {
    let mut sys = state.sys.lock().expect("telemetry mutex poisoned");
    sys.refresh_cpu_all();
    sys.refresh_memory();

    let cpus = sys.cpus();
    let cpu_brand = cpus
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Unknown Processor".to_string());
    let cpu_freq_mhz = cpus.first().map(|c| c.frequency()).unwrap_or(0);
    let cpu_per_core: Vec<f32> = cpus.iter().map(|c| c.cpu_usage()).collect();
    let cpu_usage = sys.global_cpu_usage();

    let mut components = state.components.lock().expect("components mutex poisoned");
    components.refresh(true);
    let cpu_temp_c = components
        .iter()
        .filter(|c| {
            let l = c.label().to_lowercase();
            l.contains("cpu") || l.contains("package") || l.contains("core") || l.contains("tctl")
        })
        .filter_map(|c| c.temperature())
        .find(|t| *t > 0.0 && *t < 130.0);

    let mem_total_bytes = sys.total_memory();
    let mem_used_bytes = sys.used_memory();
    let mem_available_bytes = sys.available_memory();
    let mem_used_pct = if mem_total_bytes > 0 {
        (mem_used_bytes as f32 / mem_total_bytes as f32) * 100.0
    } else {
        0.0
    };

    let mut disks = state.disks.lock().expect("disks mutex poisoned");
    disks.refresh(true);
    let min_free_pct = disks
        .list()
        .iter()
        .filter(|d| d.total_space() > 0)
        .map(|d| (d.available_space() as f32 / d.total_space() as f32) * 100.0)
        .min_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));

    let mut net_guard = state.networks.lock().expect("networks mutex poisoned");
    let elapsed_secs = net_guard.1.elapsed().as_secs_f64().max(0.2);
    net_guard.0.refresh(true);
    net_guard.1 = Instant::now();
    let (mut rx_total, mut tx_total) = (0u64, 0u64);
    for (_iface, data) in net_guard.0.list() {
        rx_total += data.received();
        tx_total += data.transmitted();
    }
    let net_rx_bytes_per_sec = ((rx_total as f64) / elapsed_secs).round() as u64;
    let net_tx_bytes_per_sec = ((tx_total as f64) / elapsed_secs).round() as u64;

    let (health_score, health_notes) =
        compute_health_score(cpu_usage, mem_used_pct, cpu_temp_c, min_free_pct);

    SystemTelemetry {
        hostname: System::host_name().unwrap_or_else(|| "Windows PC".to_string()),
        os_name: System::name().unwrap_or_else(|| "Windows".to_string()),
        os_version: System::os_version().unwrap_or_else(|| "".to_string()),
        uptime_secs: System::uptime(),
        cpu_brand,
        cpu_cores: cpus.len(),
        cpu_usage,
        cpu_per_core,
        cpu_freq_mhz,
        cpu_temp_c,
        mem_total_bytes,
        mem_used_bytes,
        mem_available_bytes,
        swap_total_bytes: sys.total_swap(),
        swap_used_bytes: sys.used_swap(),
        battery: query_battery(),
        gpu: query_nvidia_gpu(),
        net_rx_bytes_per_sec,
        net_tx_bytes_per_sec,
        health_score,
        health_notes,
    }
}

#[tauri::command]
pub fn get_top_processes(
    state: tauri::State<TelemetryState>,
    limit: Option<usize>,
) -> Vec<ProcessItem> {
    let mut sys = state.sys.lock().expect("telemetry mutex poisoned");
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);

    let cpu_count = sys.cpus().len().max(1) as f32;
    let mut list: Vec<ProcessItem> = sys
        .processes()
        .iter()
        .map(|(pid, proc_info)| {
            let name = proc_info.name().to_string_lossy().to_string();
            let lower = name.to_lowercase();
            let is_system = pid.as_u32() <= 4
                || matches!(
                    lower.as_str(),
                    "system"
                        | "idle"
                        | "registry"
                        | "smss.exe"
                        | "csrss.exe"
                        | "wininit.exe"
                        | "services.exe"
                        | "lsass.exe"
                        | "svchost.exe"
                        | "dwm.exe"
                );
            let status = match proc_info.status() {
                ProcessStatus::Run => "Running",
                ProcessStatus::Sleep => "Sleeping",
                ProcessStatus::Idle => "Idle",
                _ => "Active",
            }
            .to_string();

            ProcessItem {
                pid: pid.as_u32(),
                name,
                cpu_usage: (proc_info.cpu_usage() / cpu_count).min(100.0),
                memory_bytes: proc_info.memory(),
                status,
                is_system,
                exe_path: proc_info.exe().map(|p| p.to_string_lossy().to_string()),
            }
        })
        .collect();

    list.sort_by(|a, b| {
        b.memory_bytes
            .cmp(&a.memory_bytes)
            .then_with(|| b.cpu_usage.partial_cmp(&a.cpu_usage).unwrap_or(std::cmp::Ordering::Equal))
    });

    list.truncate(limit.unwrap_or(80));
    list
}

#[tauri::command]
pub fn kill_process(state: tauri::State<TelemetryState>, pid: u32) -> Result<String, String> {
    if pid <= 4 {
        return Err("Cannot terminate core Windows system process.".to_string());
    }
    let mut sys = state.sys.lock().expect("telemetry mutex poisoned");
    sys.refresh_processes(sysinfo::ProcessesToUpdate::Some(&[Pid::from_u32(pid)]), true);

    let process = sys
        .process(Pid::from_u32(pid))
        .ok_or_else(|| format!("Process {} not found.", pid))?;

    let name = process.name().to_string_lossy().to_string();
    if process.kill() {
        Ok(format!("Terminated {} (PID {})", name, pid))
    } else {
        Err(format!(
            "Could not terminate {} (PID {}). It may require administrator privileges.",
            name, pid
        ))
    }
}

#[tauri::command]
pub fn kill_process_tree(pid: u32) -> Result<String, String> {
    if pid <= 4 {
        return Err("Cannot terminate core Windows system process.".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        let out = std::process::Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed to run taskkill: {}", e))?;
        if out.status.success() {
            Ok(format!("Terminated process tree for PID {}", pid))
        } else {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            Err(if err.is_empty() {
                format!("Could not terminate process tree for PID {}", pid)
            } else {
                err
            })
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = pid;
        Err("Not supported".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::compute_health_score;

    #[test]
    fn health_score_penalizes_critical_load() {
        let (score, notes) = compute_health_score(92.0, 95.0, Some(93.0), Some(5.0));
        assert!(score <= 30, "expected low score, got {}", score);
        assert!(notes.len() >= 3);
    }

    #[test]
    fn health_score_healthy_baseline() {
        let (score, notes) = compute_health_score(12.0, 42.0, Some(48.0), Some(45.0));
        assert_eq!(score, 100);
        assert_eq!(notes.len(), 1);
    }
}
