use serde::{Deserialize, Serialize};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Serialize, Clone)]
pub struct StartupItem {
    pub name: String,
    pub command: String,
    pub scope: String, // "User" | "Machine"
    pub enabled: bool,
}

#[derive(Debug, Serialize, Clone)]
pub struct ServiceItem {
    pub name: String,
    pub display_name: String,
    pub status: String,
    pub start_type: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct HardwareExtras {
    pub gpu_name: String,
    pub gpu_vram_mb: Option<u64>,
    pub power_plan: String,
    pub network_adapters: Vec<NetworkAdapterInfo>,
}

#[derive(Debug, Serialize, Clone)]
pub struct NetworkAdapterInfo {
    pub name: String,
    pub ip_address: String,
    pub link_speed: String,
}

#[tauri::command]
pub async fn get_startup_items() -> Result<Vec<StartupItem>, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$items = @()
$scopes = @(
    @{ Path = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; Approved = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'; Scope = 'User' },
    @{ Path = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'; Approved = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'; Scope = 'Machine' }
)
foreach ($s in $scopes) {
    $props = Get-ItemProperty -Path $s.Path
    if ($null -eq $props) { continue }
    $appProps = Get-ItemProperty -Path $s.Approved
    foreach ($p in $props.PSObject.Properties) {
        if ($p.Name -in @('PSPath','PSParentPath','PSChildName','PSDrive','PSProvider')) { continue }
        $enabled = $true
        if ($appProps -and $appProps.PSObject.Properties[$p.Name]) {
            $bytes = $appProps.($p.Name)
            if ($bytes -is [byte[]] -and $bytes.Length -ge 1 -and ($bytes[0] -eq 3 -or $bytes[0] -eq 7)) {
                $enabled = $false
            }
        }
        $items += [PSCustomObject]@{
            Name = [string]$p.Name
            Command = [string]$p.Value
            Scope = $s.Scope
            Enabled = $enabled
        }
    }
}
$items | ConvertTo-Json -Compress
"#;
            let output = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to query startup apps: {}", e))?;

            let raw = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if raw.is_empty() {
                return Ok(Vec::new());
            }

            #[derive(Deserialize)]
            #[serde(rename_all = "PascalCase")]
            struct PsStartup {
                name: String,
                command: String,
                scope: String,
                enabled: bool,
            }

            let list: Vec<PsStartup> = if raw.starts_with('[') {
                serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?
            } else {
                vec![serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?]
            };

            Ok(list
                .into_iter()
                .map(|i| StartupItem {
                    name: i.name,
                    command: i.command,
                    scope: i.scope,
                    enabled: i.enabled,
                })
                .collect())
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }

    #[cfg(not(target_os = "windows"))]
    Ok(Vec::new())
}

#[tauri::command]
pub async fn toggle_startup_item(
    name: String,
    scope: String,
    enable: bool,
) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        if scope != "User" {
            return Err("Machine-wide startup items require Administrator privileges. Use User items for instant toggling.".to_string());
        }
        let safe_name = name.replace('\'', "''");
        tauri::async_runtime::spawn_blocking(move || {
            let val_byte = if enable { "2" } else { "3" };
            let script = format!(
                "$path = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run'; if (-not (Test-Path $path)) {{ New-Item -Path $path -Force | Out-Null }}; $bytes = [byte[]]({},0,0,0,0,0,0,0,0,0,0,0); Set-ItemProperty -Path $path -Name '{}' -Value $bytes -Type Binary -ErrorAction Stop",
                val_byte, safe_name
            );
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", &script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to update startup item: {}", e))?;

            if out.status.success() {
                Ok(format!(
                    "{} '{}' at startup.",
                    if enable { "Enabled" } else { "Disabled" },
                    name
                ))
            } else {
                Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
            }
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (name, scope, enable);
        Err("Not supported".to_string())
    }
}

#[tauri::command]
pub async fn get_windows_services() -> Result<Vec<ServiceItem>, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let script = r#"
Get-Service | Select-Object -First 150 Name, DisplayName, @{N='Status';E={[string]$_.Status}}, @{N='StartType';E={[string]$_.StartType}} | ConvertTo-Json -Compress
"#;
            let output = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to query services: {}", e))?;

            let raw = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if raw.is_empty() {
                return Ok(Vec::new());
            }

            #[derive(Deserialize)]
            #[serde(rename_all = "PascalCase")]
            struct PsSvc {
                name: String,
                display_name: String,
                status: String,
                start_type: String,
            }

            let list: Vec<PsSvc> = if raw.starts_with('[') {
                serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?
            } else {
                vec![serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?]
            };

            Ok(list
                .into_iter()
                .map(|s| ServiceItem {
                    name: s.name,
                    display_name: s.display_name,
                    status: s.status,
                    start_type: s.start_type,
                })
                .collect())
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }

    #[cfg(not(target_os = "windows"))]
    Ok(Vec::new())
}

#[tauri::command]
pub async fn get_hardware_extras() -> Result<HardwareExtras, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$gpu = Get-CimInstance Win32_VideoController | Select-Object -First 1 Name, AdapterRAM
$scheme = (powercfg /getactivescheme) -join ' '
$nets = @(Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | ForEach-Object {
    $ip = (Get-NetIPAddress -InterfaceIndex $_.ifIndex -AddressFamily IPv4 | Select-Object -First 1).IPAddress
    [PSCustomObject]@{
        Name = [string]$_.Name
        IpAddress = if ($ip) { [string]$ip } else { 'No IPv4' }
        LinkSpeed = [string]$_.LinkSpeed
    }
})
[PSCustomObject]@{
    GpuName = if ($gpu.Name) { [string]$gpu.Name } else { 'Integrated / Standard Display' }
    GpuVramMb = if ($gpu.AdapterRAM) { [uint64]([uint64]$gpu.AdapterRAM / 1MB) } else { $null }
    PowerPlan = [string]$scheme
    NetworkAdapters = $nets
} | ConvertTo-Json -Depth 3 -Compress
"#;
            let output = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to query hardware extras: {}", e))?;

            let raw = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if raw.is_empty() {
                return Err("Empty hardware response".to_string());
            }

            #[derive(Deserialize)]
            #[serde(rename_all = "PascalCase")]
            struct PsNet {
                name: String,
                ip_address: String,
                link_speed: String,
            }
            #[derive(Deserialize)]
            #[serde(rename_all = "PascalCase")]
            struct PsExtras {
                gpu_name: String,
                gpu_vram_mb: Option<u64>,
                power_plan: String,
                network_adapters: Vec<PsNet>,
            }

            let parsed: PsExtras =
                serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?;

            let plan_name = if let (Some(s), Some(e)) =
                (parsed.power_plan.find('('), parsed.power_plan.rfind(')'))
            {
                parsed.power_plan[s + 1..e].to_string()
            } else {
                "Balanced".to_string()
            };

            Ok(HardwareExtras {
                gpu_name: parsed.gpu_name,
                gpu_vram_mb: parsed.gpu_vram_mb,
                power_plan: plan_name,
                network_adapters: parsed
                    .network_adapters
                    .into_iter()
                    .map(|n| NetworkAdapterInfo {
                        name: n.name,
                        ip_address: n.ip_address,
                        link_speed: n.link_speed,
                    })
                    .collect(),
            })
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }

    #[cfg(not(target_os = "windows"))]
    Err("Not supported".to_string())
}

#[tauri::command]
pub async fn run_quick_tweak(tweak_id: String) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || match tweak_id.as_str() {
            "flush_dns" => {
                let out = std::process::Command::new("ipconfig")
                    .arg("/flushdns")
                    .creation_flags(CREATE_NO_WINDOW)
                    .output()
                    .map_err(|e| format!("Failed: {}", e))?;
                if out.status.success() {
                    Ok("DNS Resolver Cache flushed successfully.".to_string())
                } else {
                    Err("Failed to flush DNS cache.".to_string())
                }
            }
            "restart_explorer" => {
                let _ = std::process::Command::new("taskkill")
                    .args(["/f", "/im", "explorer.exe"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output();
                std::process::Command::new("explorer.exe")
                    .spawn()
                    .map_err(|e| format!("Failed to restart Explorer: {}", e))?;
                Ok("Windows Explorer restarted.".to_string())
            }
            "power_balanced" => set_power_plan("381b4222-f694-41f0-9685-ff5bb260df2e", "Balanced"),
            "power_high" => {
                set_power_plan("8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c", "High Performance")
            }
            "power_saver" => set_power_plan("a1841308-3541-4fab-bc81-f71556f20b4a", "Power Saver"),
            "open_diskmgmt" => launch_tool("mmc.exe", &["diskmgmt.msc"], "Disk Management"),
            "open_devmgmt" => launch_tool("mmc.exe", &["devmgmt.msc"], "Device Manager"),
            "open_resmon" => launch_tool("resmon.exe", &[], "Resource Monitor"),
            "open_eventvwr" => launch_tool("mmc.exe", &["eventvwr.msc"], "Event Viewer"),
            other => Err(format!("Unknown tweak: {}", other)),
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = tweak_id;
        Err("Not supported".to_string())
    }
}

#[cfg(target_os = "windows")]
fn set_power_plan(guid: &str, name: &str) -> Result<String, String> {
    // 1. Try activating the standard GUID directly
    let out = std::process::Command::new("powercfg")
        .args(["/setactive", guid])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to switch power plan: {}", e))?;
    if out.status.success() {
        return Ok(format!("Switched Power Plan to {}.", name));
    }

    // 2. On Modern Standby PCs, check if a scheme with this name already exists in `powercfg /list`
    let list_out = std::process::Command::new("powercfg")
        .arg("/list")
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to list power plans: {}", e))?;
    let list_str = String::from_utf8_lossy(&list_out.stdout);
    let target_lower = name.to_lowercase();
    for line in list_str.lines() {
        if line.to_lowercase().contains(&target_lower) {
            if let Some(found_guid) = line.split_whitespace().find(|w| w.len() == 36 && w.contains('-')) {
                let act = std::process::Command::new("powercfg")
                    .args(["/setactive", found_guid])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output()
                    .map_err(|e| format!("Failed to activate power plan: {}", e))?;
                if act.status.success() {
                    return Ok(format!("Switched Power Plan to {}.", name));
                }
            }
        }
    }

    // 3. Otherwise duplicate the built-in Windows template scheme and activate it
    let dup = std::process::Command::new("powercfg")
        .args(["-duplicatescheme", guid])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to unlock {} plan: {}", name, e))?;
    let dup_str = String::from_utf8_lossy(&dup.stdout);
    if let Some(new_guid) = dup_str
        .split_whitespace()
        .find(|w| w.len() == 36 && w.contains('-'))
    {
        let act = std::process::Command::new("powercfg")
            .args(["/setactive", new_guid])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed to activate {} plan: {}", name, e))?;
        if act.status.success() {
            return Ok(format!("Unlocked & switched Power Plan to {}.", name));
        }
    }

    Err(format!(
        "Could not switch to '{}'. Try Windows Settings > System > Power & battery (or OMEN Gaming Hub).",
        name
    ))
}

#[cfg(target_os = "windows")]
fn launch_tool(exe: &str, args: &[&str], label: &str) -> Result<String, String> {
    std::process::Command::new(exe)
        .args(args)
        .spawn()
        .map_err(|e| format!("Failed to open {}: {}", label, e))?;
    Ok(format!("Opened {}.", label))
}

#[derive(Debug, Serialize, Clone)]
pub struct InstalledAppItem {
    pub name: String,
    pub version: String,
    pub publisher: String,
    pub size_kb: u64,
    pub uninstall_string: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct WingetUpdateItem {
    pub name: String,
    pub id: String,
    pub current_version: String,
    pub available_version: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct TcpConnectionItem {
    pub local_address: String,
    pub local_port: u16,
    pub remote_address: String,
    pub remote_port: u16,
    pub state: String,
    pub pid: u32,
    pub process_name: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct DnsBenchmarkItem {
    pub provider: String,
    pub ip: String,
    pub latency_ms: Option<u64>,
}

#[tauri::command]
pub async fn get_installed_apps() -> Result<Vec<InstalledAppItem>, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$paths = @(
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$apps = Get-ItemProperty $paths | Where-Object { $_.DisplayName -and $_.UninstallString } |
    Select-Object DisplayName, DisplayVersion, Publisher, EstimatedSize, UninstallString |
    Sort-Object DisplayName -Unique
$apps | ConvertTo-Json -Compress
"#;
            let output = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to query installed apps: {}", e))?;

            let raw = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if raw.is_empty() {
                return Ok(Vec::new());
            }

            #[derive(Deserialize)]
            #[serde(rename_all = "PascalCase")]
            struct PsApp {
                display_name: Option<String>,
                display_version: Option<String>,
                publisher: Option<String>,
                estimated_size: Option<u64>,
                uninstall_string: Option<String>,
            }

            let list: Vec<PsApp> = if raw.starts_with('[') {
                serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?
            } else {
                vec![serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?]
            };

            Ok(list
                .into_iter()
                .filter_map(|a| {
                    Some(InstalledAppItem {
                        name: a.display_name?,
                        version: a.display_version.unwrap_or_else(|| "—".to_string()),
                        publisher: a.publisher.unwrap_or_else(|| "—".to_string()),
                        size_kb: a.estimated_size.unwrap_or(0),
                        uninstall_string: a.uninstall_string?,
                    })
                })
                .collect())
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Ok(Vec::new())
}

#[tauri::command]
pub async fn uninstall_app(uninstall_string: String) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        let cmd = uninstall_string.trim().to_string();
        if cmd.is_empty() {
            return Err("No uninstaller command available.".to_string());
        }
        std::process::Command::new("cmd")
            .args(["/C", &cmd])
            .spawn()
            .map_err(|e| format!("Failed to launch uninstaller: {}", e))?;
        Ok("Launched application uninstaller.".to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = uninstall_string;
        Err("Not supported".to_string())
    }
}

#[tauri::command]
pub async fn check_winget_updates() -> Result<Vec<WingetUpdateItem>, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let out = std::process::Command::new("winget")
                .args(["upgrade", "--accept-source-agreements"])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("winget not available: {}", e))?;

            let text = String::from_utf8_lossy(&out.stdout);
            let mut updates = Vec::new();
            let mut past_sep = false;

            for line in text.lines() {
                let trimmed = line.trim();
                if trimmed.starts_with("---") {
                    past_sep = true;
                    continue;
                }
                if !past_sep || trimmed.is_empty() {
                    continue;
                }
                if trimmed.contains("upgrades available") || trimmed.starts_with("The following") {
                    break;
                }
                // Split by 2+ spaces to parse fixed-width winget columns
                let cols: Vec<&str> = trimmed
                    .split("  ")
                    .map(|s| s.trim())
                    .filter(|s| !s.is_empty())
                    .collect();
                if cols.len() >= 4 {
                    updates.push(WingetUpdateItem {
                        name: cols[0].to_string(),
                        id: cols[1].to_string(),
                        current_version: cols[2].to_string(),
                        available_version: cols[3].to_string(),
                    });
                }
            }
            Ok(updates)
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Ok(Vec::new())
}

#[tauri::command]
pub async fn upgrade_winget_app(id: String) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let out = std::process::Command::new("winget")
                .args([
                    "upgrade",
                    "--id",
                    &id,
                    "--silent",
                    "--accept-package-agreements",
                    "--accept-source-agreements",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to run winget: {}", e))?;
            if out.status.success() {
                Ok(format!("Updated {} successfully.", id))
            } else {
                Err(format!(
                    "winget upgrade returned an error for {}. Some apps require closing first.",
                    id
                ))
            }
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = id;
        Err("Not supported".to_string())
    }
}

#[tauri::command]
pub async fn get_active_connections() -> Result<Vec<TcpConnectionItem>, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$procs = @{}
Get-Process | ForEach-Object { $procs[$_.Id] = $_.ProcessName }
Get-NetTCPConnection | Where-Object { $_.State -in @('Listen', 'Established') } |
    Select-Object -First 120 LocalAddress, LocalPort, RemoteAddress, RemotePort, @{N='State';E={[string]$_.State}}, @{N='Pid';E={[uint32]$_.OwningProcess}}, @{N='ProcessName';E={if ($procs[$_.OwningProcess]) { $procs[$_.OwningProcess] } else { 'System' }}} |
    ConvertTo-Json -Compress
"#;
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to query TCP connections: {}", e))?;

            let raw = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if raw.is_empty() {
                return Ok(Vec::new());
            }

            #[derive(Deserialize)]
            #[serde(rename_all = "PascalCase")]
            struct PsConn {
                local_address: String,
                local_port: u16,
                remote_address: String,
                remote_port: u16,
                state: String,
                pid: u32,
                process_name: String,
            }

            let list: Vec<PsConn> = if raw.starts_with('[') {
                serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?
            } else {
                vec![serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?]
            };

            Ok(list
                .into_iter()
                .map(|c| TcpConnectionItem {
                    local_address: c.local_address,
                    local_port: c.local_port,
                    remote_address: c.remote_address,
                    remote_port: c.remote_port,
                    state: c.state,
                    pid: c.pid,
                    process_name: c.process_name,
                })
                .collect())
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Ok(Vec::new())
}

#[tauri::command]
pub async fn benchmark_dns() -> Result<Vec<DnsBenchmarkItem>, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let targets = [
                ("Cloudflare", "1.1.1.1"),
                ("Google DNS", "8.8.8.8"),
                ("Quad9", "9.9.9.9"),
            ];
            let mut results = Vec::new();
            for (provider, ip) in targets {
                let out = std::process::Command::new("ping")
                    .args(["-n", "2", "-w", "1000", ip])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output()
                    .ok();
                let latency_ms = out.and_then(|o| {
                    let s = String::from_utf8_lossy(&o.stdout);
                    s.lines()
                        .find(|l| l.contains("Average ="))
                        .and_then(|l| l.split("Average =").nth(1))
                        .and_then(|v| v.trim().trim_end_matches("ms").trim().parse::<u64>().ok())
                });
                results.push(DnsBenchmarkItem {
                    provider: provider.to_string(),
                    ip: ip.to_string(),
                    latency_ms,
                });
            }
            Ok(results)
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Ok(Vec::new())
}

#[tauri::command]
pub async fn run_game_boost() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let power_msg =
                set_power_plan("8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c", "High Performance")
                    .unwrap_or_else(|_| "Power plan kept current".to_string());
            let _ = std::process::Command::new("ipconfig")
                .arg("/flushdns")
                .creation_flags(CREATE_NO_WINDOW)
                .output();
            Ok(format!("Game Boost Active: {} • DNS flushed.", power_msg))
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Err("Not supported".to_string())
}

#[tauri::command]
pub async fn export_health_report() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let desktop = std::env::var("USERPROFILE")
                .map(|p| std::path::PathBuf::from(p).join("Desktop"))
                .unwrap_or_else(|_| std::env::temp_dir());
            let report_path = desktop.join("OmniPC_Report.md");

            let script = r#"
$cs = Get-CimInstance Win32_ComputerSystem
$os = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$gpu = Get-CimInstance Win32_VideoController | Select-Object -First 1
$disks = Get-PhysicalDisk | Select-Object FriendlyName, MediaType, BusType, HealthStatus, @{N='SizeGB';E={[math]::Round($_.Size/1GB,1)}}
@"
# OmniPC System Diagnostic Report
Generated: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')

## System
- Hostname: $($env:COMPUTERNAME)
- Model: $($cs.Manufacturer) $($cs.Model)
- OS: $($os.Caption) ($($os.Version))
- CPU: $($cpu.Name) ($($cpu.NumberOfLogicalProcessors) threads)
- RAM: $([math]::Round($cs.TotalPhysicalMemory/1GB, 1)) GB
- GPU: $($gpu.Name)

## Physical Drives
$($disks | ForEach-Object { "- $($_.FriendlyName) ($($_.BusType) $($_.MediaType), $($_.SizeGB) GB) — **$($_.HealthStatus)**" } | Out-String)
"@
"#;
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to generate report: {}", e))?;

            std::fs::write(&report_path, &out.stdout)
                .map_err(|e| format!("Failed to write report: {}", e))?;
            Ok(report_path.to_string_lossy().to_string())
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Err("Not supported".to_string())
}

#[derive(Debug, Serialize, Clone)]
pub struct BatteryHealthReport {
    pub design_capacity_mwh: u64,
    pub full_charge_capacity_mwh: u64,
    pub wear_percent: f64,
    pub cycle_count: Option<u64>,
}

#[derive(Debug, Serialize, Clone)]
pub struct DriverIssueItem {
    pub name: String,
    pub class_name: String,
    pub status: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct HotfixItem {
    pub hotfix_id: String,
    pub description: String,
    pub installed_on: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct SystemDiagnosticsBundle {
    pub driver_issues: Vec<DriverIssueItem>,
    pub recent_updates: Vec<HotfixItem>,
}

fn extract_xml_tag_u64(xml: &str, tag: &str) -> Option<u64> {
    let open = format!("<{}>", tag);
    let close = format!("</{}>", tag);
    let start = xml.find(&open)? + open.len();
    let end = start + xml[start..].find(&close)?;
    xml[start..end].trim().parse::<u64>().ok()
}

pub fn parse_battery_xml_metrics(xml: &str) -> Option<BatteryHealthReport> {
    let design = extract_xml_tag_u64(xml, "DesignCapacity")?;
    let full = extract_xml_tag_u64(xml, "FullChargeCapacity")?;
    let cycle_count = extract_xml_tag_u64(xml, "CycleCount");
    let wear_percent = if design > 0 && full <= design {
        ((design - full) as f64 / design as f64) * 100.0
    } else {
        0.0
    };
    Some(BatteryHealthReport {
        design_capacity_mwh: design,
        full_charge_capacity_mwh: full,
        wear_percent,
        cycle_count,
    })
}

#[tauri::command]
pub async fn get_battery_health_report() -> Result<Option<BatteryHealthReport>, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let xml_path = std::env::temp_dir().join(format!(
                "omnipc_battery_{}.xml",
                std::process::id()
            ));
            let out = std::process::Command::new("powercfg")
                .args([
                    "/batteryreport",
                    "/xml",
                    "/output",
                    &xml_path.to_string_lossy(),
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to run powercfg: {}", e))?;

            if !out.status.success() {
                let _ = std::fs::remove_file(&xml_path);
                return Ok(None);
            }

            let xml = std::fs::read_to_string(&xml_path).unwrap_or_default();
            let _ = std::fs::remove_file(&xml_path);
            Ok(parse_battery_xml_metrics(&xml))
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Ok(None)
}

#[tauri::command]
pub async fn get_driver_issues_and_updates() -> Result<SystemDiagnosticsBundle, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$drivers = @(Get-PnpDevice | Where-Object { $_.Status -ne 'OK' -and $_.FriendlyName } |
    Select-Object -First 30 @{N='Name';E={[string]$_.FriendlyName}}, @{N='ClassName';E={[string]$_.Class}}, @{N='Status';E={[string]$_.Status}})
$hotfixes = @(Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 12 @{N='HotfixId';E={[string]$_.HotFixID}}, @{N='Description';E={[string]$_.Description}}, @{N='InstalledOn';E={if ($_.InstalledOn) { $_.InstalledOn.ToString('yyyy-MM-dd') } else { '—' }}})
[PSCustomObject]@{ DriverIssues = $drivers; RecentUpdates = $hotfixes } | ConvertTo-Json -Depth 3 -Compress
"#;
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to query diagnostics: {}", e))?;

            let raw = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if raw.is_empty() {
                return Ok(SystemDiagnosticsBundle {
                    driver_issues: Vec::new(),
                    recent_updates: Vec::new(),
                });
            }

            #[derive(Deserialize)]
            #[serde(rename_all = "PascalCase")]
            struct PsDriver {
                name: String,
                class_name: String,
                status: String,
            }
            #[derive(Deserialize)]
            #[serde(rename_all = "PascalCase")]
            struct PsHotfix {
                hotfix_id: String,
                description: String,
                installed_on: String,
            }
            #[derive(Deserialize)]
            #[serde(rename_all = "PascalCase")]
            struct PsDiag {
                driver_issues: Vec<PsDriver>,
                recent_updates: Vec<PsHotfix>,
            }

            let parsed: PsDiag =
                serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?;
            Ok(SystemDiagnosticsBundle {
                driver_issues: parsed
                    .driver_issues
                    .into_iter()
                    .map(|d| DriverIssueItem {
                        name: d.name,
                        class_name: d.class_name,
                        status: d.status,
                    })
                    .collect(),
                recent_updates: parsed
                    .recent_updates
                    .into_iter()
                    .map(|h| HotfixItem {
                        hotfix_id: h.hotfix_id,
                        description: h.description,
                        installed_on: h.installed_on,
                    })
                    .collect(),
            })
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Ok(SystemDiagnosticsBundle {
        driver_issues: Vec::new(),
        recent_updates: Vec::new(),
    })
}

fn build_repair_command(mode: &str) -> Result<(&'static str, &'static str), String> {
    match mode {
        "sfc" => Ok(("sfc /scannow", "SFC System File Check")),
        "dism_check" => Ok((
            "DISM /Online /Cleanup-Image /CheckHealth",
            "DISM Component Store Check",
        )),
        "dism_restore" => Ok((
            "DISM /Online /Cleanup-Image /RestoreHealth",
            "DISM Component Store Restore",
        )),
        _ => Err(format!("Unsupported repair mode: {}", mode)),
    }
}

#[tauri::command]
pub async fn run_system_repair(mode: String) -> Result<String, String> {
    let (cmd, label) = build_repair_command(&mode)?;
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let log_path = std::env::temp_dir().join(format!(
                "omnipc_repair_{}.log",
                std::process::id()
            ));
            let ps_inner = format!(
                "{} | Out-File -FilePath '{}' -Encoding UTF8",
                cmd,
                log_path.to_string_lossy().replace('\'', "''")
            );
            let launcher = format!(
                "$p = Start-Process powershell -ArgumentList '-NoProfile','-Command','{}' -Verb RunAs -Wait -PassThru; exit $p.ExitCode",
                ps_inner.replace('\'', "''")
            );
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", &launcher])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("UAC cancelled or failed: {}", e))?;

            let log_text = std::fs::read_to_string(&log_path).unwrap_or_default();
            let _ = std::fs::remove_file(&log_path);

            if out.status.success() {
                let summary = log_text
                    .lines()
                    .rev()
                    .find(|l| !l.trim().is_empty())
                    .unwrap_or("Completed successfully.")
                    .trim()
                    .to_string();
                Ok(format!("{}: {}", label, summary))
            } else {
                Err(format!("{} cancelled or failed under UAC.", label))
            }
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (cmd, label);
        Err("Not supported".to_string())
    }
}

fn validate_service_cmd(name: &str, action: &str) -> Result<String, String> {
    if name.trim().is_empty()
        || !name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    {
        return Err("Invalid Windows service name.".to_string());
    }
    let ps_verb = match action {
        "start" => "Start-Service",
        "stop" => "Stop-Service",
        "restart" => "Restart-Service",
        _ => return Err(format!("Unsupported service action: {}", action)),
    };
    Ok(format!("{} -Name '{}' -ErrorAction Stop", ps_verb, name))
}

#[tauri::command]
pub async fn control_windows_service(name: String, action: String) -> Result<String, String> {
    let ps_cmd = validate_service_cmd(&name, &action)?;
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let launcher = format!(
                "$p = Start-Process powershell -ArgumentList '-NoProfile','-Command',\"{}\" -Verb RunAs -Wait -PassThru; exit $p.ExitCode",
                ps_cmd
            );
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", &launcher])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Service action failed: {}", e))?;
            if out.status.success() {
                Ok(format!("Service '{}' {} completed.", name, action))
            } else {
                Err(format!(
                    "Could not {} service '{}' (UAC cancelled or service protected).",
                    action, name
                ))
            }
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = ps_cmd;
        Err("Not supported".to_string())
    }
}

#[derive(Debug, Serialize, Clone)]
pub struct SystemEventItem {
    pub time_created: String,
    pub level: String,
    pub provider: String,
    pub event_id: u32,
    pub message: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct HardwareSpecSheet {
    pub motherboard: String,
    pub bios_version: String,
    pub ram_sticks: String,
    pub os_build: String,
    pub architecture: String,
    pub system_model: String,
}

#[tauri::command]
pub async fn get_critical_events() -> Result<Vec<SystemEventItem>, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$ev = @(Get-WinEvent -FilterHashtable @{LogName='System'; Level=1,2} -MaxEvents 25 | ForEach-Object {
    [PSCustomObject]@{
        TimeCreated = if ($_.TimeCreated) { $_.TimeCreated.ToString('yyyy-MM-dd HH:mm') } else { '—' }
        Level = if ($_.Level -eq 1) { 'Critical' } else { 'Error' }
        Provider = [string]$_.ProviderName
        EventId = [uint32]$_.Id
        Message = if ($_.Message) { ([string]$_.Message -split "`r?`n")[0] } else { 'No details' }
    }
})
$ev | ConvertTo-Json -Compress
"#;
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to read Windows Event Log: {}", e))?;

            let raw = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if raw.is_empty() {
                return Ok(Vec::new());
            }

            #[derive(Deserialize)]
            #[serde(rename_all = "PascalCase")]
            struct PsEv {
                time_created: String,
                level: String,
                provider: String,
                event_id: u32,
                message: String,
            }

            let list: Vec<PsEv> = if raw.starts_with('[') {
                serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?
            } else {
                vec![serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?]
            };

            Ok(list
                .into_iter()
                .map(|e| SystemEventItem {
                    time_created: e.time_created,
                    level: e.level,
                    provider: e.provider,
                    event_id: e.event_id,
                    message: e.message,
                })
                .collect())
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Ok(Vec::new())
}

#[tauri::command]
pub async fn optimize_ram_working_sets() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            use sysinfo::System;

            #[link(name = "kernel32")]
            unsafe extern "system" {
                fn OpenProcess(desired_access: u32, inherit_handle: i32, pid: u32) -> *mut std::ffi::c_void;
                fn CloseHandle(handle: *mut std::ffi::c_void) -> i32;
            }
            #[link(name = "psapi")]
            unsafe extern "system" {
                fn EmptyWorkingSet(h_process: *mut std::ffi::c_void) -> i32;
            }

            const PROCESS_QUERY_INFORMATION: u32 = 0x0400;
            const PROCESS_SET_QUOTA: u32 = 0x0100;

            let mut sys = System::new_all();
            sys.refresh_memory();
            sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
            let before_used = sys.used_memory();

            let mut trimmed_count = 0u32;
            for (pid, _) in sys.processes() {
                let p = pid.as_u32();
                if p <= 4 {
                    continue;
                }
                unsafe {
                    let h = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_SET_QUOTA, 0, p);
                    if !h.is_null() {
                        if EmptyWorkingSet(h) != 0 {
                            trimmed_count += 1;
                        }
                        CloseHandle(h);
                    }
                }
            }

            std::thread::sleep(std::time::Duration::from_millis(250));
            sys.refresh_memory();
            let after_used = sys.used_memory();
            let freed_mb = before_used.saturating_sub(after_used) / (1024 * 1024);

            Ok(format!(
                "Trimmed {} user processes • Reclaimed ~{} MB RAM.",
                trimmed_count, freed_mb
            ))
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Err("Not supported".to_string())
}

#[tauri::command]
pub async fn get_hardware_spec_sheet() -> Result<HardwareSpecSheet, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$bb = Get-CimInstance Win32_BaseBoard | Select-Object -First 1 Manufacturer, Product
$bios = Get-CimInstance Win32_BIOS | Select-Object -First 1 SMBIOSBIOSVersion
$cs = Get-CimInstance Win32_ComputerSystem | Select-Object -First 1 Manufacturer, Model
$os = Get-CimInstance Win32_OperatingSystem | Select-Object -First 1 BuildNumber, OSArchitecture
$mems = @(Get-CimInstance Win32_PhysicalMemory)
$ramSummary = if ($mems.Count -gt 0) {
    $cap = [math]::Round(($mems[0].Capacity / 1GB), 0)
    $spd = $mems[0].ConfiguredClockSpeed
    "$($mems.Count) × ${cap} GB @ ${spd} MHz"
} else { 'Unknown' }
[PSCustomObject]@{
    Motherboard = "$($bb.Manufacturer) $($bb.Product)".Trim()
    BiosVersion = [string]$bios.SMBIOSBIOSVersion
    RamSticks = $ramSummary
    OsBuild = "Build $($os.BuildNumber)"
    Architecture = [string]$os.OSArchitecture
    SystemModel = "$($cs.Manufacturer) $($cs.Model)".Trim()
} | ConvertTo-Json -Compress
"#;
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to query hardware specs: {}", e))?;

            let raw = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if raw.is_empty() {
                return Err("Empty spec response".to_string());
            }

            #[derive(Deserialize)]
            #[serde(rename_all = "PascalCase")]
            struct PsSpec {
                motherboard: String,
                bios_version: String,
                ram_sticks: String,
                os_build: String,
                architecture: String,
                system_model: String,
            }

            let p: PsSpec =
                serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?;
            Ok(HardwareSpecSheet {
                motherboard: p.motherboard,
                bios_version: p.bios_version,
                ram_sticks: p.ram_sticks,
                os_build: p.os_build,
                architecture: p.architecture,
                system_model: p.system_model,
            })
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Err("Not supported".to_string())
}

#[tauri::command]
pub async fn create_restore_point(description: Option<String>) -> Result<String, String> {
    let raw_desc = description.unwrap_or_else(|| "OmniPC Restore Point".to_string());
    let clean_desc: String = raw_desc
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == ' ' || *c == '-' || *c == '_')
        .take(60)
        .collect();
    let label = if clean_desc.trim().is_empty() {
        "OmniPC Restore Point".to_string()
    } else {
        clean_desc.trim().to_string()
    };

    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let ps_inner = format!(
                "Checkpoint-Computer -Description '{}' -RestorePointType MODIFY_SETTINGS -ErrorAction Stop",
                label
            );
            let launcher = format!(
                "$p = Start-Process powershell -ArgumentList '-NoProfile','-Command',\"{}\" -Verb RunAs -Wait -PassThru; exit $p.ExitCode",
                ps_inner
            );
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", &launcher])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("UAC cancelled or failed: {}", e))?;
            if out.status.success() {
                Ok(format!("Created Windows Restore Point '{}'.", label))
            } else {
                Err("Could not create restore point (UAC cancelled, System Protection disabled, or 24h cooldown active).".to_string())
            }
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = label;
        Err("Not supported".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::{build_repair_command, parse_battery_xml_metrics, validate_service_cmd};

    #[test]
    fn parses_battery_xml_wear() {
        let sample = "<Battery><DesignCapacity>70000</DesignCapacity><FullChargeCapacity>63000</FullChargeCapacity><CycleCount>42</CycleCount></Battery>";
        let rep = parse_battery_xml_metrics(sample).expect("should parse");
        assert_eq!(rep.design_capacity_mwh, 70000);
        assert_eq!(rep.full_charge_capacity_mwh, 63000);
        assert_eq!(rep.cycle_count, Some(42));
        assert!((rep.wear_percent - 10.0).abs() < 0.01);
    }

    #[test]
    fn validates_service_and_repair_commands() {
        assert!(validate_service_cmd("Spooler", "restart").is_ok());
        assert!(validate_service_cmd("bad;rm", "restart").is_err());
        assert!(build_repair_command("dism_check").is_ok());
        assert!(build_repair_command("unknown").is_err());
    }
}
