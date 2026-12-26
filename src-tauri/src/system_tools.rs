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
