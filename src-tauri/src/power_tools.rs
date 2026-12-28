use serde::{Deserialize, Serialize};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Serialize, Clone)]
pub struct EnvPathEntry {
    pub path: String,
    pub scope: String, // "User" | "Machine"
    pub exists: bool,
}

#[derive(Debug, Serialize, Clone)]
pub struct ScheduledTaskItem {
    pub task_name: String,
    pub task_path: String,
    pub state: String,
    pub description: String,
}

pub fn sanitize_path_entry(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_matches('"').trim();
    if trimmed.is_empty() {
        return Err("Path entry cannot be empty.".to_string());
    }
    if trimmed.contains(';') || trimmed.contains('\n') || trimmed.contains('\r') {
        return Err("Path entry cannot contain semicolons or newlines.".to_string());
    }
    Ok(trimmed.to_string())
}

#[tauri::command]
pub async fn get_env_path_entries() -> Result<Vec<EnvPathEntry>, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let user_raw = std::process::Command::new("powershell")
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-Command",
                    "[Environment]::GetEnvironmentVariable('Path','User')",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
                .unwrap_or_default();

            let machine_raw = std::process::Command::new("powershell")
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-Command",
                    "[Environment]::GetEnvironmentVariable('Path','Machine')",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
                .unwrap_or_default();

            let mut entries = Vec::new();
            for p in user_raw.split(';').map(|s| s.trim()).filter(|s| !s.is_empty()) {
                entries.push(EnvPathEntry {
                    path: p.to_string(),
                    scope: "User".to_string(),
                    exists: std::path::Path::new(p).exists(),
                });
            }
            for p in machine_raw
                .split(';')
                .map(|s| s.trim())
                .filter(|s| !s.is_empty())
            {
                entries.push(EnvPathEntry {
                    path: p.to_string(),
                    scope: "Machine".to_string(),
                    exists: std::path::Path::new(p).exists(),
                });
            }
            Ok(entries)
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Ok(Vec::new())
}

#[tauri::command]
pub async fn update_user_path_entry(action: String, entry: String) -> Result<String, String> {
    let clean = sanitize_path_entry(&entry)?;
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let out = std::process::Command::new("powershell")
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-Command",
                    "[Environment]::GetEnvironmentVariable('Path','User')",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to read User PATH: {}", e))?;
            let current = String::from_utf8_lossy(&out.stdout).trim().to_string();
            let mut list: Vec<String> = current
                .split(';')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect();

            match action.as_str() {
                "add" => {
                    if list.iter().any(|x| x.eq_ignore_ascii_case(&clean)) {
                        return Err("Entry already exists in User PATH.".to_string());
                    }
                    list.push(clean.clone());
                }
                "remove" => {
                    let before = list.len();
                    list.retain(|x| !x.eq_ignore_ascii_case(&clean));
                    if list.len() == before {
                        return Err("Entry not found in User PATH.".to_string());
                    }
                }
                _ => return Err("Invalid PATH action.".to_string()),
            }

            let joined = list.join(";").replace('\'', "''");
            let set_cmd = format!(
                "[Environment]::SetEnvironmentVariable('Path', '{}', 'User')",
                joined
            );
            let set_out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", &set_cmd])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to update User PATH: {}", e))?;
            if set_out.status.success() {
                Ok(format!(
                    "{} '{}' in User PATH.",
                    if action == "add" { "Added" } else { "Removed" },
                    clean
                ))
            } else {
                Err("Failed to save User PATH.".to_string())
            }
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (action, clean);
        Err("Not supported".to_string())
    }
}

#[tauri::command]
pub async fn get_scheduled_tasks() -> Result<Vec<ScheduledTaskItem>, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\Microsoft\*' } |
    Select-Object -First 100 TaskName, TaskPath, @{N='State';E={[string]$_.State}}, @{N='Description';E={if ($_.Description) { [string]$_.Description } else { '' }}} |
    ConvertTo-Json -Compress
"#;
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to query scheduled tasks: {}", e))?;

            let raw = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if raw.is_empty() {
                return Ok(Vec::new());
            }

            #[derive(Deserialize)]
            #[serde(rename_all = "PascalCase")]
            struct PsTask {
                task_name: String,
                task_path: String,
                state: String,
                description: String,
            }

            let list: Vec<PsTask> = if raw.starts_with('[') {
                serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?
            } else {
                vec![serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?]
            };

            Ok(list
                .into_iter()
                .map(|t| ScheduledTaskItem {
                    task_name: t.task_name,
                    task_path: t.task_path,
                    state: t.state,
                    description: t.description,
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
pub async fn toggle_scheduled_task(
    task_name: String,
    task_path: String,
    enable: bool,
) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let verb = if enable {
                "Enable-ScheduledTask"
            } else {
                "Disable-ScheduledTask"
            };
            let ps_inner = format!(
                "{} -TaskName '{}' -TaskPath '{}' -ErrorAction Stop | Out-Null",
                verb,
                task_name.replace('\'', "''"),
                task_path.replace('\'', "''")
            );
            let launcher = format!(
                "$p = Start-Process powershell -ArgumentList '-NoProfile','-Command','{}' -Verb RunAs -Wait -PassThru; exit $p.ExitCode",
                ps_inner.replace('\'', "''")
            );
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", &launcher])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to update scheduled task: {}", e))?;
            if out.status.success() {
                Ok(format!(
                    "{} scheduled task '{}'.",
                    if enable { "Enabled" } else { "Disabled" },
                    task_name
                ))
            } else {
                Err("UAC cancelled or task requires system permissions.".to_string())
            }
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (task_name, task_path, enable);
        Err("Not supported".to_string())
    }
}

#[derive(Debug, Serialize, Clone)]
pub struct HostsEntry {
    pub ip: String,
    pub domain: String,
}

pub fn parse_wifi_profile_names(output: &str) -> Vec<String> {
    output
        .lines()
        .filter_map(|line| {
            let trimmed = line.trim();
            if trimmed.starts_with("All User Profile") {
                trimmed
                    .split_once(':')
                    .map(|(_, val)| val.trim().to_string())
                    .filter(|s| !s.is_empty())
            } else {
                None
            }
        })
        .collect()
}

pub fn validate_hosts_pair(ip: &str, domain: &str) -> Result<(String, String), String> {
    let clean_ip = ip.trim().to_string();
    let clean_dom = domain.trim().to_lowercase();
    if clean_ip.parse::<std::net::IpAddr>().is_err() {
        return Err(format!("Invalid IP address: {}", clean_ip));
    }
    if clean_dom.is_empty()
        || !clean_dom
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
    {
        return Err(format!("Invalid domain name: {}", clean_dom));
    }
    Ok((clean_ip, clean_dom))
}

#[tauri::command]
pub async fn get_wifi_profiles() -> Result<Vec<String>, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let out = std::process::Command::new("netsh")
                .args(["wlan", "show", "profiles"])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to list Wi-Fi profiles: {}", e))?;
            let text = String::from_utf8_lossy(&out.stdout);
            Ok(parse_wifi_profile_names(&text))
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Ok(Vec::new())
}

#[tauri::command]
pub async fn get_wifi_password(profile_name: String) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let out = std::process::Command::new("netsh")
                .args(["wlan", "show", "profile", &format!("name={}", profile_name), "key=clear"])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to inspect profile: {}", e))?;
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines() {
                let t = line.trim();
                if t.starts_with("Key Content") {
                    if let Some((_, val)) = t.split_once(':') {
                        return Ok(val.trim().to_string());
                    }
                }
            }
            Ok("(Open network or no saved key)".to_string())
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = profile_name;
        Err("Not supported".to_string())
    }
}

#[tauri::command]
pub async fn get_hosts_entries() -> Result<Vec<HostsEntry>, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let content = std::fs::read_to_string(r"C:\Windows\System32\drivers\etc\hosts")
                .map_err(|e| format!("Cannot read hosts file: {}", e))?;
            let mut entries = Vec::new();
            for line in content.lines() {
                let trimmed = line.trim();
                if trimmed.is_empty() || trimmed.starts_with('#') {
                    continue;
                }
                let mut parts = trimmed.split_whitespace();
                if let (Some(ip), Some(domain)) = (parts.next(), parts.next()) {
                    if !domain.starts_with('#') {
                        entries.push(HostsEntry {
                            ip: ip.to_string(),
                            domain: domain.to_string(),
                        });
                    }
                }
            }
            Ok(entries)
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Ok(Vec::new())
}

#[tauri::command]
pub async fn save_hosts_entry(
    action: String,
    ip: String,
    domain: String,
) -> Result<String, String> {
    let (clean_ip, clean_dom) = validate_hosts_pair(&ip, &domain)?;
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let hosts_path = r"C:\Windows\System32\drivers\etc\hosts";
            let ps_inner = match action.as_str() {
                "add" => format!(
                    "Add-Content -Path '{}' -Value \"`r`n{} {}\" -ErrorAction Stop",
                    hosts_path, clean_ip, clean_dom
                ),
                "remove" => format!(
                    "$lines = Get-Content '{}' | Where-Object {{ $_ -notmatch '^\\s*{}\\s+{}(\\s|$)' }}; Set-Content -Path '{}' -Value $lines -ErrorAction Stop",
                    hosts_path,
                    clean_ip.replace('.', "\\."),
                    clean_dom.replace('.', "\\."),
                    hosts_path
                ),
                _ => return Err("Unsupported hosts action.".to_string()),
            };

            let launcher = format!(
                "$p = Start-Process powershell -ArgumentList '-NoProfile','-Command','{}' -Verb RunAs -Wait -PassThru; exit $p.ExitCode",
                ps_inner.replace('\'', "''")
            );
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", &launcher])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("UAC cancelled or failed: {}", e))?;
            if out.status.success() {
                Ok(format!(
                    "{} hosts entry '{} -> {}'.",
                    if action == "add" { "Added" } else { "Removed" },
                    clean_dom,
                    clean_ip
                ))
            } else {
                Err("UAC cancelled or failed while updating hosts file.".to_string())
            }
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (action, clean_ip, clean_dom);
        Err("Not supported".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::{parse_wifi_profile_names, sanitize_path_entry, validate_hosts_pair};

    #[test]
    fn validates_path_entries() {
        assert_eq!(
            sanitize_path_entry("  \"C:\\Tools\\bin\" ").unwrap(),
            "C:\\Tools\\bin"
        );
        assert!(sanitize_path_entry("").is_err());
        assert!(sanitize_path_entry("C:\\a;C:\\b").is_err());
    }

    #[test]
    fn parses_wifi_and_validates_hosts() {
        let sample = "Profiles on interface Wi-Fi:\n    All User Profile     : HomeWiFi_5G\n    All User Profile     : OfficeNet\n";
        assert_eq!(
            parse_wifi_profile_names(sample),
            vec!["HomeWiFi_5G".to_string(), "OfficeNet".to_string()]
        );
        assert!(validate_hosts_pair("127.0.0.1", "dev.local").is_ok());
        assert!(validate_hosts_pair("not-an-ip", "dev.local").is_err());
        assert!(validate_hosts_pair("127.0.0.1", "bad domain!").is_err());
    }
}
