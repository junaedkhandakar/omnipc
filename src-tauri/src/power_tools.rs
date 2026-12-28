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

#[cfg(test)]
mod tests {
    use super::sanitize_path_entry;

    #[test]
    fn validates_path_entries() {
        assert_eq!(
            sanitize_path_entry("  \"C:\\Tools\\bin\" ").unwrap(),
            "C:\\Tools\\bin"
        );
        assert!(sanitize_path_entry("").is_err());
        assert!(sanitize_path_entry("C:\\a;C:\\b").is_err());
    }
}
