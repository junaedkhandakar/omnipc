use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct AppSettings {
    pub launch_at_startup: bool,
    pub minimize_to_tray: bool,
    pub check_updates_on_launch: bool,
    pub telemetry_interval_ms: u64,
    pub accent_color: String,
    pub acrylic_enabled: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            launch_at_startup: false,
            minimize_to_tray: false,
            check_updates_on_launch: true,
            telemetry_interval_ms: 1500,
            accent_color: "#38BDF8".to_string(),
            acrylic_enabled: true,
        }
    }
}

pub struct SettingsState {
    pub settings: Mutex<AppSettings>,
}

impl SettingsState {
    pub fn load() -> Self {
        let path = settings_file_path();
        let loaded = std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str::<AppSettings>(&s).ok())
            .unwrap_or_default();
        Self {
            settings: Mutex::new(loaded),
        }
    }
}

fn settings_file_path() -> PathBuf {
    let base = std::env::var("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    base.join("OmniPC").join("settings.json")
}

#[cfg(target_os = "windows")]
fn sync_windows_autostart(enable: bool) -> Result<(), String> {
    let exe_path = std::env::current_exe()
        .map_err(|e| format!("Failed to locate executable: {}", e))?;
    let exe_str = exe_path.to_string_lossy().replace('\'', "''");
    let script = if enable {
        format!(
            "Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'OmniPC' -Value '\"{}\"' -ErrorAction Stop",
            exe_str
        )
    } else {
        "Remove-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'OmniPC' -ErrorAction SilentlyContinue".to_string()
    };
    let out = std::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to update startup registry: {}", e))?;
    if out.status.success() {
        Ok(())
    } else {
        Err("Failed to update Windows auto-start registry key.".to_string())
    }
}

#[tauri::command]
pub fn get_app_settings(state: tauri::State<SettingsState>) -> AppSettings {
    state.settings.lock().expect("settings mutex poisoned").clone()
}

#[tauri::command]
pub fn save_app_settings(
    app: AppHandle,
    state: tauri::State<SettingsState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    let path = settings_file_path();
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let json = serde_json::to_string_pretty(&settings)
        .map_err(|e| format!("Failed to serialize settings: {}", e))?;
    std::fs::write(&path, json).map_err(|e| format!("Failed to save settings: {}", e))?;

    #[cfg(target_os = "windows")]
    {
        let _ = sync_windows_autostart(settings.launch_at_startup);
        if let Some(w) = app.get_webview_window("main") {
            if settings.acrylic_enabled {
                let _ = window_vibrancy::apply_acrylic(&w, Some((10, 10, 12, 205)));
            } else {
                let _ = window_vibrancy::clear_acrylic(&w);
            }
        }
    }

    let mut guard = state.settings.lock().expect("settings mutex poisoned");
    *guard = settings.clone();
    Ok(settings)
}

#[derive(Debug, Serialize, Clone)]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_name: String,
    pub release_notes: String,
    pub download_url: Option<String>,
    pub html_url: String,
}

fn parse_version_tuple(v: &str) -> Vec<u64> {
    v.trim()
        .trim_start_matches('v')
        .split('.')
        .filter_map(|p| {
            let digits: String = p.chars().take_while(|c| c.is_ascii_digit()).collect();
            digits.parse::<u64>().ok()
        })
        .collect()
}

pub fn is_newer_version(current: &str, latest: &str) -> bool {
    let c = parse_version_tuple(current);
    let l = parse_version_tuple(latest);
    let max_len = c.len().max(l.len());
    for i in 0..max_len {
        let cv = *c.get(i).unwrap_or(&0);
        let lv = *l.get(i).unwrap_or(&0);
        if lv > cv {
            return true;
        }
        if lv < cv {
            return false;
        }
    }
    false
}

#[tauri::command]
pub async fn check_for_update() -> Result<UpdateCheckResult, String> {
    let current_version = env!("CARGO_PKG_VERSION").to_string();
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let script = r#"
$headers = @{ 'User-Agent' = 'OmniPC-Updater' }
$rel = Invoke-RestMethod -Uri 'https://api.github.com/repos/junaedkhandakar/omnipc/releases/latest' -Headers $headers -TimeoutSec 12
$exe = $rel.assets | Where-Object { $_.name -like '*.exe' } | Select-Object -First 1
[PSCustomObject]@{
    TagName = [string]$rel.tag_name
    Name = [string]$rel.name
    Body = [string]$rel.body
    HtmlUrl = [string]$rel.html_url
    DownloadUrl = if ($exe) { [string]$exe.browser_download_url } else { $null }
} | ConvertTo-Json -Compress
"#;
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Update check failed: {}", e))?;

            if !out.status.success() {
                let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
                return Err(if err.is_empty() {
                    "Could not reach GitHub Releases API.".to_string()
                } else {
                    err
                });
            }

            let raw = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if raw.is_empty() {
                return Err("Empty response from GitHub Releases.".to_string());
            }

            #[derive(Deserialize)]
            #[serde(rename_all = "PascalCase")]
            struct GhRel {
                tag_name: String,
                name: String,
                body: String,
                html_url: String,
                download_url: Option<String>,
            }

            let parsed: GhRel =
                serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?;
            let latest_clean = parsed.tag_name.trim_start_matches('v').to_string();
            let update_available = is_newer_version(&current_version, &latest_clean);

            Ok(UpdateCheckResult {
                current_version,
                latest_version: latest_clean,
                update_available,
                release_name: parsed.name,
                release_notes: parsed.body,
                download_url: parsed.download_url,
                html_url: parsed.html_url,
            })
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Err("Not supported".to_string())
}

#[tauri::command]
pub async fn install_update(app: AppHandle, download_url: String) -> Result<String, String> {
    if !download_url.starts_with("https://github.com/junaedkhandakar/omnipc/") {
        return Err("Refusing to download update from untrusted URL.".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        let current_exe = std::env::current_exe()
            .map_err(|e| format!("Cannot resolve current executable path: {}", e))?;
        let pid = std::process::id();

        let temp_exe = std::env::temp_dir().join("omnipc_update.exe");
        let temp_exe_str = temp_exe.to_string_lossy().replace('\'', "''");
        let url_escaped = download_url.replace('\'', "''");

        tauri::async_runtime::spawn_blocking(move || {
            let dl_script = format!(
                "Invoke-WebRequest -Uri '{}' -OutFile '{}' -UseBasicParsing -TimeoutSec 120",
                url_escaped, temp_exe_str
            );
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", &dl_script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Download failed: {}", e))?;

            if !out.status.success() {
                return Err("Failed to download new omnipc.exe from GitHub.".to_string());
            }

            let meta = std::fs::metadata(&temp_exe)
                .map_err(|_| "Downloaded update file missing.".to_string())?;
            if meta.len() < 1_000_000 {
                let _ = std::fs::remove_file(&temp_exe);
                return Err("Downloaded file looks invalid (too small).".to_string());
            }

            // Spawn detached updater script to wait for exit, swap exe, and relaunch
            let swap_script = std::env::temp_dir().join("omnipc_swap.ps1");
            let current_str = current_exe.to_string_lossy().replace('\'', "''");
            let body = format!(
                "Wait-Process -Id {} -ErrorAction SilentlyContinue\nStart-Sleep -Milliseconds 700\nMove-Item -Force -Path '{}' -Destination '{}'\nStart-Process -FilePath '{}'\nRemove-Item -Force -Path $MyInvocation.MyCommand.Path -ErrorAction SilentlyContinue\n",
                pid, temp_exe_str, current_str, current_str
            );
            std::fs::write(&swap_script, body)
                .map_err(|e| format!("Failed to stage updater script: {}", e))?;

            std::process::Command::new("powershell")
                .args([
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    &swap_script.to_string_lossy(),
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| format!("Failed to launch updater swapper: {}", e))?;

            Ok::<(), String>(())
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))??;

        app.exit(0);
        Ok("Updating and restarting OmniPC...".to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, download_url);
        Err("Not supported".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::{is_newer_version, AppSettings};

    #[test]
    fn compares_semver_versions() {
        assert!(is_newer_version("0.2.0", "0.2.5"));
        assert!(is_newer_version("0.2.5", "0.4.0"));
        assert!(is_newer_version("0.4.0", "1.0.0"));
        assert!(!is_newer_version("0.4.0", "0.4.0"));
        assert!(!is_newer_version("0.4.0", "0.2.9"));
    }

    #[test]
    fn serializes_default_settings() {
        let s = AppSettings::default();
        let json = serde_json::to_string(&s).unwrap();
        let back: AppSettings = serde_json::from_str(&json).unwrap();
        assert_eq!(back.telemetry_interval_ms, 1500);
        assert!(back.acrylic_enabled);
    }
}
