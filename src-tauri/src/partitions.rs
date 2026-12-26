use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Serialize, Clone)]
pub struct PartitionInfo {
    pub disk_number: u32,
    pub partition_number: u32,
    pub drive_letter: Option<String>,
    pub label: Option<String>,
    pub file_system: Option<String>,
    pub type_name: String,
    pub offset_bytes: u64,
    pub size_bytes: u64,
    pub free_bytes: Option<u64>,
    pub is_boot: bool,
    pub is_system: bool,
    pub is_readonly: bool,
    pub is_protected: bool,
    pub protection_reason: Option<String>,
}

#[derive(Debug, Serialize, Clone)]
pub struct DiskLayoutInfo {
    pub disk_number: u32,
    pub friendly_name: String,
    pub bus_type: String,
    pub partition_style: String,
    pub size_bytes: u64,
    pub allocated_bytes: u64,
    pub unallocated_bytes: u64,
    pub health_status: String,
    pub is_boot_disk: bool,
    pub partitions: Vec<PartitionInfo>,
}

#[derive(Debug, Serialize, Clone)]
pub struct PartitionSupportedSize {
    pub min_bytes: u64,
    pub max_bytes: u64,
}

#[derive(Debug, Deserialize)]
pub struct PartitionActionRequest {
    pub action: String, // "change_letter" | "remove_letter" | "format" | "resize" | "delete" | "create_volume" | "rename_label" | "scan_volume"
    pub disk_number: u32,
    pub partition_number: Option<u32>,
    pub new_drive_letter: Option<String>,
    pub file_system: Option<String>,
    pub label: Option<String>,
    pub size_gb: Option<f64>,
    pub expert_override: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct PsDisk {
    number: u32,
    friendly_name: Option<String>,
    bus_type: Option<String>,
    partition_style: Option<String>,
    size: Option<u64>,
    health_status: Option<String>,
    is_boot: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct PsPartition {
    disk_number: u32,
    partition_number: u32,
    drive_letter: Option<String>,
    #[serde(rename = "Type")]
    type_name: Option<String>,
    offset: Option<u64>,
    size: Option<u64>,
    is_boot: Option<bool>,
    is_system: Option<bool>,
    is_readonly: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct PsVolume {
    drive_letter: Option<String>,
    file_system_label: Option<String>,
    file_system: Option<String>,
    size_remaining: Option<u64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct PsLayoutBundle {
    disks: Vec<PsDisk>,
    partitions: Vec<PsPartition>,
    volumes: Vec<PsVolume>,
}

fn check_protection(
    drive_letter: Option<&str>,
    type_name: &str,
    is_boot: bool,
    is_system: bool,
) -> (bool, Option<String>) {
    if is_boot {
        return (true, Some("Boot partition is protected".to_string()));
    }
    if is_system {
        return (true, Some("System partition is protected".to_string()));
    }
    if let Some("C") = drive_letter {
        return (true, Some("Windows OS drive (C:) is protected".to_string()));
    }
    let lower = type_name.to_lowercase();
    if lower.contains("system") || lower.contains("reserved") || lower.contains("recovery") {
        return (
            true,
            Some(format!("{} partition is protected", type_name)),
        );
    }
    (false, None)
}

#[tauri::command]
pub async fn get_disk_layouts() -> Result<Vec<DiskLayoutInfo>, String> {
    tauri::async_runtime::spawn_blocking(query_disk_layouts_sync)
        .await
        .map_err(|e| format!("Task join error: {}", e))?
}

fn query_disk_layouts_sync() -> Result<Vec<DiskLayoutInfo>, String> {
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$disks = @(Get-Disk | Select-Object Number, FriendlyName, @{N='BusType';E={[string]$_.BusType}}, @{N='PartitionStyle';E={[string]$_.PartitionStyle}}, Size, @{N='HealthStatus';E={[string]$_.HealthStatus}}, IsBoot)
$parts = @(Get-Partition | Select-Object DiskNumber, PartitionNumber, @{N='DriveLetter';E={if ($_.DriveLetter -and $_.DriveLetter -ne [char]0) { [string]$_.DriveLetter } else { $null }}}, @{N='Type';E={[string]$_.Type}}, Offset, Size, IsBoot, IsSystem, IsReadOnly)
$vols = @(Get-Volume | Where-Object { $_.DriveLetter } | Select-Object @{N='DriveLetter';E={[string]$_.DriveLetter}}, FileSystemLabel, FileSystem, SizeRemaining)
[PSCustomObject]@{ Disks = $disks; Partitions = $parts; Volumes = $vols } | ConvertTo-Json -Depth 4 -Compress
"#;

        let output = std::process::Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed to query disks: {}", e))?;

        let raw = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if raw.is_empty() {
            return Ok(Vec::new());
        }

        let bundle: PsLayoutBundle =
            serde_json::from_str(&raw).map_err(|e| format!("Disk layout JSON error: {}", e))?;

        let mut vol_map: HashMap<String, PsVolume> = HashMap::new();
        for v in bundle.volumes {
            if let Some(dl) = v.drive_letter.clone() {
                vol_map.insert(dl.to_uppercase(), v);
            }
        }

        let mut layouts: Vec<DiskLayoutInfo> = bundle
            .disks
            .into_iter()
            .map(|d| {
                let mut parts: Vec<PartitionInfo> = bundle
                    .partitions
                    .iter()
                    .filter(|p| p.disk_number == d.number)
                    .map(|p| {
                        let dl = p
                            .drive_letter
                            .as_ref()
                            .map(|s| s.trim().to_uppercase())
                            .filter(|s| !s.is_empty());
                        let vol = dl.as_ref().and_then(|letter| vol_map.get(letter));
                        let type_name = p
                            .type_name
                            .clone()
                            .unwrap_or_else(|| "Basic".to_string());
                        let is_boot = p.is_boot.unwrap_or(false);
                        let is_system = p.is_system.unwrap_or(false);
                        let (is_protected, protection_reason) =
                            check_protection(dl.as_deref(), &type_name, is_boot, is_system);

                        PartitionInfo {
                            disk_number: p.disk_number,
                            partition_number: p.partition_number,
                            drive_letter: dl,
                            label: vol.and_then(|v| v.file_system_label.clone()),
                            file_system: vol.and_then(|v| v.file_system.clone()),
                            type_name,
                            offset_bytes: p.offset.unwrap_or(0),
                            size_bytes: p.size.unwrap_or(0),
                            free_bytes: vol.and_then(|v| v.size_remaining),
                            is_boot,
                            is_system,
                            is_readonly: p.is_readonly.unwrap_or(false),
                            is_protected,
                            protection_reason,
                        }
                    })
                    .collect();

                parts.sort_by_key(|p| p.offset_bytes);
                let allocated: u64 = parts.iter().map(|p| p.size_bytes).sum();
                let total = d.size.unwrap_or(0);

                DiskLayoutInfo {
                    disk_number: d.number,
                    friendly_name: d
                        .friendly_name
                        .unwrap_or_else(|| format!("Disk {}", d.number)),
                    bus_type: d.bus_type.unwrap_or_else(|| "Unknown".to_string()),
                    partition_style: d.partition_style.unwrap_or_else(|| "GPT".to_string()),
                    size_bytes: total,
                    allocated_bytes: allocated,
                    unallocated_bytes: total.saturating_sub(allocated),
                    health_status: d.health_status.unwrap_or_else(|| "Unknown".to_string()),
                    is_boot_disk: d.is_boot.unwrap_or(false),
                    partitions: parts,
                }
            })
            .collect();

        layouts.sort_by_key(|l| l.disk_number);
        Ok(layouts)
    }

    #[cfg(not(target_os = "windows"))]
    {
        Ok(Vec::new())
    }
}

fn validate_drive_letter(letter: &str) -> Result<char, String> {
    let trimmed = letter.trim().trim_end_matches(':').to_uppercase();
    let ch = trimmed
        .chars()
        .next()
        .ok_or_else(|| "Drive letter is required.".to_string())?;
    if trimmed.len() != 1 || !ch.is_ascii_uppercase() {
        return Err(format!("Invalid drive letter: {}", letter));
    }
    Ok(ch)
}

fn sanitize_label(raw: &str) -> String {
    raw.chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == ' ' || *c == '-' || *c == '_')
        .take(32)
        .collect::<String>()
        .trim()
        .to_string()
}

fn build_elevated_script(
    req: &PartitionActionRequest,
    target_part: Option<&PartitionInfo>,
) -> Result<String, String> {
    match req.action.as_str() {
        "change_letter" => {
            let pnum = req
                .partition_number
                .ok_or_else(|| "Partition number is required.".to_string())?;
            let letter = validate_drive_letter(
                req.new_drive_letter
                    .as_deref()
                    .ok_or_else(|| "New drive letter is required.".to_string())?,
            )?;
            if let Some(p) = target_part {
                if p.is_boot || p.is_system {
                    return Err("Cannot change drive letter of Boot/System partition.".to_string());
                }
            }
            Ok(format!(
                "Set-Partition -DiskNumber {} -PartitionNumber {} -NewDriveLetter {} -ErrorAction Stop",
                req.disk_number, pnum, letter
            ))
        }
        "remove_letter" => {
            let p = target_part.ok_or_else(|| "Partition not found.".to_string())?;
            if p.is_protected {
                return Err(p
                    .protection_reason
                    .clone()
                    .unwrap_or_else(|| "Partition is protected.".to_string()));
            }
            let letter = p
                .drive_letter
                .as_deref()
                .ok_or_else(|| "Partition has no assigned drive letter.".to_string())?;
            Ok(format!(
                "Remove-PartitionAccessPath -DiskNumber {} -PartitionNumber {} -AccessPath '{}:\\' -ErrorAction Stop",
                req.disk_number, p.partition_number, letter
            ))
        }
        "format" => {
            let p = target_part.ok_or_else(|| "Partition not found.".to_string())?;
            if p.is_protected {
                return Err(p
                    .protection_reason
                    .clone()
                    .unwrap_or_else(|| "Partition is protected.".to_string()));
            }
            let letter = p
                .drive_letter
                .as_deref()
                .ok_or_else(|| "Assign a drive letter before formatting.".to_string())?;
            let fs = match req.file_system.as_deref().unwrap_or("NTFS") {
                "NTFS" => "NTFS",
                "exFAT" => "exFAT",
                "FAT32" => "FAT32",
                other => return Err(format!("Unsupported filesystem: {}", other)),
            };
            let label = sanitize_label(req.label.as_deref().unwrap_or("OmniVolume"));
            Ok(format!(
                "Format-Volume -DriveLetter {} -FileSystem {} -NewFileSystemLabel '{}' -Confirm:$false -ErrorAction Stop",
                letter, fs, label
            ))
        }
        "resize" => {
            let p = target_part.ok_or_else(|| "Partition not found.".to_string())?;
            let gb = req
                .size_gb
                .ok_or_else(|| "Target size in GB is required.".to_string())?;
            if !gb.is_finite() || gb < 1.0 {
                return Err("Target size must be at least 1 GB.".to_string());
            }
            let bytes = (gb * 1024.0 * 1024.0 * 1024.0) as u64;
            Ok(format!(
                "Resize-Partition -DiskNumber {} -PartitionNumber {} -Size {} -ErrorAction Stop",
                req.disk_number, p.partition_number, bytes
            ))
        }
        "delete" => {
            let p = target_part.ok_or_else(|| "Partition not found.".to_string())?;
            let is_os_or_efi =
                p.is_boot || p.is_system || p.drive_letter.as_deref() == Some("C");
            if is_os_or_efi {
                return Err("Cannot delete active OS (C:), Boot, or EFI System partition.".to_string());
            }
            if p.is_protected && req.expert_override != Some(true) {
                return Err(p
                    .protection_reason
                    .clone()
                    .unwrap_or_else(|| "Partition is protected. Enable Expert Mode to override.".to_string()));
            }
            Ok(format!(
                "Remove-Partition -DiskNumber {} -PartitionNumber {} -Confirm:$false -ErrorAction Stop",
                req.disk_number, p.partition_number
            ))
        }
        "rename_label" => {
            let p = target_part.ok_or_else(|| "Partition not found.".to_string())?;
            let letter = p
                .drive_letter
                .as_deref()
                .ok_or_else(|| "Partition has no assigned drive letter.".to_string())?;
            let label = sanitize_label(req.label.as_deref().unwrap_or(""));
            Ok(format!(
                "Set-Volume -DriveLetter {} -NewFileSystemLabel '{}' -ErrorAction Stop",
                letter, label
            ))
        }
        "scan_volume" => {
            let p = target_part.ok_or_else(|| "Partition not found.".to_string())?;
            let letter = p
                .drive_letter
                .as_deref()
                .ok_or_else(|| "Partition has no assigned drive letter.".to_string())?;
            Ok(format!(
                "Repair-Volume -DriveLetter {} -Scan -ErrorAction Stop | Out-Null",
                letter
            ))
        }
        "create_volume" => {
            let fs = match req.file_system.as_deref().unwrap_or("NTFS") {
                "NTFS" => "NTFS",
                "exFAT" => "exFAT",
                "FAT32" => "FAT32",
                other => return Err(format!("Unsupported filesystem: {}", other)),
            };
            let label = sanitize_label(req.label.as_deref().unwrap_or("New Volume"));
            let size_clause = match req.size_gb {
                Some(gb) if gb.is_finite() && gb >= 1.0 => {
                    format!("-Size {}", (gb * 1024.0 * 1024.0 * 1024.0) as u64)
                }
                _ => "-UseMaximumSize".to_string(),
            };
            let letter_clause = match req.new_drive_letter.as_deref() {
                Some(l) if !l.trim().is_empty() => {
                    format!("-DriveLetter {}", validate_drive_letter(l)?)
                }
                _ => "-AssignDriveLetter".to_string(),
            };
            Ok(format!(
                "New-Partition -DiskNumber {} {} {} -ErrorAction Stop | Format-Volume -FileSystem {} -NewFileSystemLabel '{}' -Confirm:$false -ErrorAction Stop",
                req.disk_number, size_clause, letter_clause, fs, label
            ))
        }
        other => Err(format!("Unknown partition action: {}", other)),
    }
}

#[tauri::command]
pub async fn run_partition_action(req: PartitionActionRequest) -> Result<String, String> {
    let layouts = get_disk_layouts().await?;
    let disk = layouts
        .iter()
        .find(|d| d.disk_number == req.disk_number)
        .ok_or_else(|| format!("Disk {} not found.", req.disk_number))?;

    let target_part = req.partition_number.and_then(|pnum| {
        disk.partitions
            .iter()
            .find(|p| p.partition_number == pnum)
    });

    let inner_ps = build_elevated_script(&req, target_part)?;

    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            // Write a temp .ps1 script and run it elevated via UAC (Start-Process -Verb RunAs -Wait)
            let temp_path = std::env::temp_dir().join(format!(
                "omnipc_disk_action_{}.ps1",
                std::process::id()
            ));
            let err_path = std::env::temp_dir().join(format!(
                "omnipc_disk_action_{}.err",
                std::process::id()
            ));

            let wrapped = format!(
                "try {{\n{}\n}} catch {{\n  $_.Exception.Message | Out-File -FilePath '{}' -Encoding UTF8\n  exit 1\n}}\n",
                inner_ps,
                err_path.to_string_lossy().replace('\'', "''")
            );

            std::fs::write(&temp_path, wrapped)
                .map_err(|e| format!("Failed to stage elevated script: {}", e))?;

            let launcher = format!(
                "$p = Start-Process powershell -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','{}' -Verb RunAs -Wait -PassThru; exit $p.ExitCode",
                temp_path.to_string_lossy().replace('\'', "''")
            );

            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", &launcher])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("UAC elevation cancelled or failed: {}", e))?;

            let _ = std::fs::remove_file(&temp_path);
            let err_msg = std::fs::read_to_string(&err_path).ok();
            let _ = std::fs::remove_file(&err_path);

            if out.status.success() {
                Ok("Partition operation completed successfully.".to_string())
            } else {
                let detail = err_msg
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| "Operation cancelled or failed under UAC.".to_string());
                Err(detail)
            }
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = inner_ps;
        Err("Partition management is only supported on Windows.".to_string())
    }
}

#[tauri::command]
pub async fn get_partition_supported_size(
    disk_number: u32,
    partition_number: u32,
) -> Result<PartitionSupportedSize, String> {
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let script = format!(
                "$s = Get-PartitionSupportedSize -DiskNumber {} -PartitionNumber {} -ErrorAction Stop; [PSCustomObject]@{{ MinBytes = [uint64]$s.SizeMin; MaxBytes = [uint64]$s.SizeMax }} | ConvertTo-Json -Compress",
                disk_number, partition_number
            );
            let output = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", &script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to query supported size: {}", e))?;

            let raw = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if raw.is_empty() {
                return Err("Could not determine supported resize bounds.".to_string());
            }

            #[derive(Deserialize)]
            #[serde(rename_all = "PascalCase")]
            struct PsSize {
                min_bytes: u64,
                max_bytes: u64,
            }

            let parsed: PsSize =
                serde_json::from_str(&raw).map_err(|e| format!("Parse error: {}", e))?;
            Ok(PartitionSupportedSize {
                min_bytes: parsed.min_bytes,
                max_bytes: parsed.max_bytes,
            })
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (disk_number, partition_number);
        Err("Not supported on this OS".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::{build_elevated_script, check_protection, PartitionActionRequest, PartitionInfo};

    #[test]
    fn protects_boot_and_c_drive() {
        let (p1, _) = check_protection(Some("C"), "Basic", false, false);
        assert!(p1);
        let (p2, _) = check_protection(Some("D"), "Basic", true, false);
        assert!(p2);
        let (p3, _) = check_protection(Some("D"), "Basic", false, false);
        assert!(!p3);
    }

    #[test]
    fn refuses_format_on_protected_partition() {
        let part = PartitionInfo {
            disk_number: 0,
            partition_number: 2,
            drive_letter: Some("C".to_string()),
            label: Some("Windows".to_string()),
            file_system: Some("NTFS".to_string()),
            type_name: "Basic".to_string(),
            offset_bytes: 0,
            size_bytes: 100_000_000_000,
            free_bytes: Some(50_000_000_000),
            is_boot: true,
            is_system: false,
            is_readonly: false,
            is_protected: true,
            protection_reason: Some("Boot partition is protected".to_string()),
        };

        let req = PartitionActionRequest {
            action: "format".to_string(),
            disk_number: 0,
            partition_number: Some(2),
            new_drive_letter: None,
            file_system: Some("NTFS".to_string()),
            label: Some("Test".to_string()),
            size_gb: None,
            expert_override: None,
        };

        assert!(build_elevated_script(&req, Some(&part)).is_err());
    }
}
