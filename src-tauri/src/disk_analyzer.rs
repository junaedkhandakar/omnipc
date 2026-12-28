use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Instant;
use sysinfo::Disks;
use tauri::{AppHandle, Emitter};

#[cfg(target_os = "windows")]
use std::os::windows::fs::MetadataExt;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;
#[cfg(target_os = "windows")]
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;

#[derive(Debug, Serialize, Clone)]
pub struct PhysicalDriveHealth {
    pub device_id: String,
    pub friendly_name: String,
    pub media_type: String,
    pub bus_type: String,
    pub size_bytes: u64,
    pub health_status: String,
    pub operational_status: String,
    pub temperature_c: Option<i64>,
    pub wear_percent: Option<i64>,
    pub read_errors: Option<u64>,
    pub write_errors: Option<u64>,
}

#[derive(Debug, Serialize, Clone)]
pub struct LogicalVolumeSummary {
    pub mount_point: String,
    pub label: String,
    pub file_system: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub used_bytes: u64,
    pub is_removable: bool,
}

#[derive(Debug, Serialize, Clone)]
pub struct DiskTreeNode {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub file_count: u64,
    pub is_dir: bool,
    pub children: Vec<DiskTreeNode>,
}

#[derive(Debug, Serialize, Clone)]
pub struct LargeFileItem {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub extension: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct CategoryBreakdown {
    pub category: String,
    pub size_bytes: u64,
    pub file_count: u64,
    pub color: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct DiskScanResult {
    pub root_path: String,
    pub total_bytes: u64,
    pub total_files: u64,
    pub total_dirs: u64,
    pub duration_ms: u64,
    pub tree: DiskTreeNode,
    pub largest_files: Vec<LargeFileItem>,
    pub categories: Vec<CategoryBreakdown>,
}

#[derive(Debug, Serialize, Clone)]
pub struct ScanProgress {
    pub files_scanned: u64,
    pub bytes_scanned: u64,
    pub current_path: String,
}

#[tauri::command]
pub fn get_logical_volumes() -> Vec<LogicalVolumeSummary> {
    let disks = Disks::new_with_refreshed_list();
    let mut volumes: Vec<LogicalVolumeSummary> = disks
        .list()
        .iter()
        .map(|d| {
            let total = d.total_space();
            let avail = d.available_space();
            LogicalVolumeSummary {
                mount_point: d.mount_point().to_string_lossy().to_string(),
                label: d.name().to_string_lossy().to_string(),
                file_system: d.file_system().to_string_lossy().to_string(),
                total_bytes: total,
                available_bytes: avail,
                used_bytes: total.saturating_sub(avail),
                is_removable: d.is_removable(),
            }
        })
        .collect();

    volumes.sort_by(|a, b| a.mount_point.cmp(&b.mount_point));
    volumes
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct PsPhysicalDisk {
    device_id: Option<String>,
    friendly_name: Option<String>,
    media_type: Option<String>,
    bus_type: Option<String>,
    size: Option<u64>,
    health_status: Option<String>,
    operational_status: Option<String>,
    temperature: Option<i64>,
    wear: Option<i64>,
    read_errors_total: Option<u64>,
    write_errors_total: Option<u64>,
}

#[tauri::command]
pub async fn get_physical_drives_health() -> Result<Vec<PhysicalDriveHealth>, String> {
    tauri::async_runtime::spawn_blocking(move || query_physical_drives_sync())
        .await
        .map_err(|e| format!("Task join error: {}", e))?
}

fn query_physical_drives_sync() -> Result<Vec<PhysicalDriveHealth>, String> {
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$disks = Get-PhysicalDisk | ForEach-Object {
    $rel = $_ | Get-StorageReliabilityCounter
    [PSCustomObject]@{
        DeviceId = [string]$_.DeviceId
        FriendlyName = [string]$_.FriendlyName
        MediaType = [string]$_.MediaType
        BusType = [string]$_.BusType
        Size = [uint64]$_.Size
        HealthStatus = [string]$_.HealthStatus
        OperationalStatus = [string]$_.OperationalStatus
        Temperature = if ($rel -and $null -ne $rel.Temperature) { [int64]$rel.Temperature } else { $null }
        Wear = if ($rel -and $null -ne $rel.Wear) { [int64]$rel.Wear } else { $null }
        ReadErrorsTotal = if ($rel -and $null -ne $rel.ReadErrorsTotal) { [uint64]$rel.ReadErrorsTotal } else { $null }
        WriteErrorsTotal = if ($rel -and $null -ne $rel.WriteErrorsTotal) { [uint64]$rel.WriteErrorsTotal } else { $null }
    }
}
$disks | ConvertTo-Json -Compress
"#;

        let output = std::process::Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed to run PowerShell: {}", e))?;

        let raw = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if raw.is_empty() {
            return Ok(Vec::new());
        }

        let parsed: Vec<PsPhysicalDisk> = if raw.starts_with('[') {
            serde_json::from_str(&raw).map_err(|e| format!("JSON parse error: {}", e))?
        } else {
            let single: PsPhysicalDisk =
                serde_json::from_str(&raw).map_err(|e| format!("JSON parse error: {}", e))?;
            vec![single]
        };

        Ok(parsed
            .into_iter()
            .map(|d| PhysicalDriveHealth {
                device_id: d.device_id.unwrap_or_else(|| "0".to_string()),
                friendly_name: d
                    .friendly_name
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| "Physical Drive".to_string()),
                media_type: d.media_type.unwrap_or_else(|| "Unknown".to_string()),
                bus_type: d.bus_type.unwrap_or_else(|| "Unknown".to_string()),
                size_bytes: d.size.unwrap_or(0),
                health_status: d.health_status.unwrap_or_else(|| "Unknown".to_string()),
                operational_status: d
                    .operational_status
                    .unwrap_or_else(|| "OK".to_string()),
                temperature_c: d.temperature,
                wear_percent: d.wear,
                read_errors: d.read_errors_total,
                write_errors: d.write_errors_total,
            })
            .collect())
    }

    #[cfg(not(target_os = "windows"))]
    {
        Ok(Vec::new())
    }
}

struct RawScanOutput {
    node: DiskTreeNode,
    dir_count: u64,
    large_files: Vec<LargeFileItem>,
    categories: HashMap<&'static str, (u64, u64)>,
}

fn categorize_extension(ext: &str) -> (&'static str, &'static str) {
    match ext {
        "mp4" | "mkv" | "avi" | "mov" | "wmv" | "flv" | "webm" | "m4v" => {
            ("Video", "#22d3ee")
        }
        "zip" | "rar" | "7z" | "tar" | "gz" | "xz" | "iso" | "cab" => {
            ("Archives & ISOs", "#a78bfa")
        }
        "exe" | "msi" | "dll" | "pak" | "vpk" | "bin" | "appx" | "msix" => {
            ("Apps & Games", "#34d399")
        }
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "svg" | "psd" | "raw" | "heic" => {
            ("Images", "#fbbf24")
        }
        "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "txt" | "md" => {
            ("Documents", "#60a5fa")
        }
        "rs" | "ts" | "tsx" | "js" | "py" | "json" | "sqlite" | "db" | "parquet" | "csv" => {
            ("Code & Data", "#f472b6")
        }
        _ => ("System & Other", "#71717a"),
    }
}

fn is_reparse_point(meta: &fs::Metadata) -> bool {
    #[cfg(target_os = "windows")]
    {
        (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0
    }
    #[cfg(not(target_os = "windows"))]
    {
        meta.file_type().is_symlink()
    }
}

fn scan_dir_recursive(
    path: &Path,
    depth: usize,
    app: &AppHandle,
    files_counter: &Arc<AtomicU64>,
    bytes_counter: &Arc<AtomicU64>,
) -> RawScanOutput {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| path.to_string_lossy().to_string());

    let mut total_size: u64 = 0;
    let mut total_files: u64 = 0;
    let mut dir_count: u64 = 1;
    let mut child_nodes: Vec<DiskTreeNode> = Vec::new();
    let mut large_files: Vec<LargeFileItem> = Vec::new();
    let mut categories: HashMap<&'static str, (u64, u64)> = HashMap::new();

    let entries = match fs::read_dir(path) {
        Ok(rd) => rd,
        Err(_) => {
            return RawScanOutput {
                node: DiskTreeNode {
                    name,
                    path: path.to_string_lossy().to_string(),
                    size_bytes: 0,
                    file_count: 0,
                    is_dir: true,
                    children: Vec::new(),
                },
                dir_count: 1,
                large_files,
                categories,
            };
        }
    };

    let mut subdirs: Vec<PathBuf> = Vec::new();

    for entry in entries.flatten() {
        let entry_path = entry.path();
        let meta = match fs::symlink_metadata(&entry_path) {
            Ok(m) => m,
            Err(_) => continue,
        };

        if is_reparse_point(&meta) {
            continue;
        }

        if meta.is_dir() {
            subdirs.push(entry_path);
        } else if meta.is_file() {
            let size = meta.len();
            total_size += size;
            total_files += 1;

            let f_count = files_counter.fetch_add(1, Ordering::Relaxed) + 1;
            let b_count = bytes_counter.fetch_add(size, Ordering::Relaxed) + size;
            if f_count % 400 == 0 {
                let _ = app.emit(
                    "scan-progress",
                    ScanProgress {
                        files_scanned: f_count,
                        bytes_scanned: b_count,
                        current_path: entry_path.to_string_lossy().to_string(),
                    },
                );
            }

            let ext = entry_path
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            let (cat, _) = categorize_extension(&ext);
            let cat_entry = categories.entry(cat).or_insert((0, 0));
            cat_entry.0 += size;
            cat_entry.1 += 1;

            let file_name = entry_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();

            if size >= 10 * 1024 * 1024 || depth <= 2 {
                large_files.push(LargeFileItem {
                    name: file_name.clone(),
                    path: entry_path.to_string_lossy().to_string(),
                    size_bytes: size,
                    extension: ext,
                });
            }

            if depth < 5 && size > 0 {
                child_nodes.push(DiskTreeNode {
                    name: file_name,
                    path: entry_path.to_string_lossy().to_string(),
                    size_bytes: size,
                    file_count: 1,
                    is_dir: false,
                    children: Vec::new(),
                });
            }
        }
    }

    // Parallelize top levels with rayon
    let sub_results: Vec<RawScanOutput> = if depth < 2 && subdirs.len() > 1 {
        subdirs
            .par_iter()
            .map(|sub| scan_dir_recursive(sub, depth + 1, app, files_counter, bytes_counter))
            .collect()
    } else {
        subdirs
            .iter()
            .map(|sub| scan_dir_recursive(sub, depth + 1, app, files_counter, bytes_counter))
            .collect()
    };

    for sub in sub_results {
        total_size += sub.node.size_bytes;
        total_files += sub.node.file_count;
        dir_count += sub.dir_count;
        if depth < 5 && sub.node.size_bytes > 0 {
            child_nodes.push(sub.node);
        }
        large_files.extend(sub.large_files);
        for (cat, (sz, cnt)) in sub.categories {
            let e = categories.entry(cat).or_insert((0, 0));
            e.0 += sz;
            e.1 += cnt;
        }
    }

    // Keep largest files bounded during recursion to save memory
    if large_files.len() > 120 {
        large_files.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
        large_files.truncate(60);
    }

    // Prune tree children to top 28 + "Other items" for crisp, fast UI rendering
    child_nodes.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    if child_nodes.len() > 28 {
        let kept = child_nodes.drain(..28).collect::<Vec<_>>();
        let other_size: u64 = child_nodes.iter().map(|c| c.size_bytes).sum();
        let other_files: u64 = child_nodes.iter().map(|c| c.file_count).sum();
        child_nodes = kept;
        if other_size > 0 {
            child_nodes.push(DiskTreeNode {
                name: "Other items".to_string(),
                path: path.to_string_lossy().to_string(),
                size_bytes: other_size,
                file_count: other_files,
                is_dir: false,
                children: Vec::new(),
            });
        }
    }

    RawScanOutput {
        node: DiskTreeNode {
            name,
            path: path.to_string_lossy().to_string(),
            size_bytes: total_size,
            file_count: total_files,
            is_dir: true,
            children: child_nodes,
        },
        dir_count,
        large_files,
        categories,
    }
}

#[tauri::command]
pub async fn scan_directory(app: AppHandle, path: String) -> Result<DiskScanResult, String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("Path does not exist: {}", path));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let start = Instant::now();
        let files_counter = Arc::new(AtomicU64::new(0));
        let bytes_counter = Arc::new(AtomicU64::new(0));

        let mut raw = scan_dir_recursive(&target, 0, &app, &files_counter, &bytes_counter);
        raw.large_files
            .sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
        raw.large_files.truncate(50);

        let color_map: HashMap<&'static str, &'static str> = [
            ("Video", "#22d3ee"),
            ("Archives & ISOs", "#a78bfa"),
            ("Apps & Games", "#34d399"),
            ("Images", "#fbbf24"),
            ("Documents", "#60a5fa"),
            ("Code & Data", "#f472b6"),
            ("System & Other", "#71717a"),
        ]
        .into_iter()
        .collect();

        let mut categories: Vec<CategoryBreakdown> = raw
            .categories
            .into_iter()
            .map(|(cat, (size_bytes, file_count))| CategoryBreakdown {
                category: cat.to_string(),
                size_bytes,
                file_count,
                color: color_map.get(cat).copied().unwrap_or("#71717a").to_string(),
            })
            .collect();
        categories.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));

        Ok(DiskScanResult {
            root_path: path,
            total_bytes: raw.node.size_bytes,
            total_files: raw.node.file_count,
            total_dirs: raw.dir_count,
            duration_ms: start.elapsed().as_millis() as u64,
            tree: raw.node,
            largest_files: raw.large_files,
            categories,
        })
    })
    .await
    .map_err(|e| format!("Scan task failed: {}", e))?
}

#[tauri::command]
pub fn move_to_recycle_bin(path: String) -> Result<String, String> {
    let target = Path::new(&path);
    if !target.exists() {
        return Err("File no longer exists.".to_string());
    }
    trash::delete(target).map_err(|e| format!("Could not move to Recycle Bin: {}", e))?;
    Ok(format!("Moved {} to Recycle Bin", path))
}

#[tauri::command]
pub fn reveal_in_explorer(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .args(["/select,", &path])
            .spawn()
            .map_err(|e| format!("Failed to open Explorer: {}", e))?;
    }
    Ok(())
}

#[derive(Debug, Serialize, Clone)]
pub struct DuplicateGroup {
    pub size_bytes: u64,
    pub wasted_bytes: u64,
    pub hash: String,
    pub paths: Vec<String>,
}

#[derive(Debug, Serialize, Clone)]
pub struct DiskBenchmarkResult {
    pub mount_point: String,
    pub write_mb_s: f64,
    pub read_mb_s: f64,
    pub test_size_mb: u64,
}

fn collect_files_for_dups(dir: &Path, min_bytes: u64, out: &mut Vec<(u64, PathBuf)>) {
    let entries = match fs::read_dir(dir) {
        Ok(rd) => rd,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        let p = entry.path();
        let meta = match fs::symlink_metadata(&p) {
            Ok(m) => m,
            Err(_) => continue,
        };
        if is_reparse_point(&meta) {
            continue;
        }
        if meta.is_dir() {
            collect_files_for_dups(&p, min_bytes, out);
        } else if meta.is_file() && meta.len() >= min_bytes {
            out.push((meta.len(), p));
        }
    }
}

fn hash_file_sha256(path: &Path, partial_only: bool) -> Option<String> {
    use sha2::{Digest, Sha256};
    use std::io::Read;

    let mut file = fs::File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    if partial_only {
        let n = file.read(&mut buf[..4096]).ok()?;
        hasher.update(&buf[..n]);
    } else {
        loop {
            let n = file.read(&mut buf).ok()?;
            if n == 0 {
                break;
            }
            hasher.update(&buf[..n]);
        }
    }
    let digest = hasher.finalize();
    Some(digest.iter().map(|b| format!("{:02x}", b)).collect())
}

#[tauri::command]
pub async fn find_duplicates(
    path: String,
    min_size_mb: Option<u64>,
) -> Result<Vec<DuplicateGroup>, String> {
    let root = PathBuf::from(&path);
    if !root.exists() {
        return Err(format!("Path does not exist: {}", path));
    }
    let min_bytes = min_size_mb.unwrap_or(1).max(1) * 1024 * 1024;

    tauri::async_runtime::spawn_blocking(move || {
        let mut files = Vec::new();
        collect_files_for_dups(&root, min_bytes, &mut files);

        let mut by_size: HashMap<u64, Vec<PathBuf>> = HashMap::new();
        for (sz, p) in files {
            by_size.entry(sz).or_default().push(p);
        }

        let candidates: Vec<(u64, Vec<PathBuf>)> = by_size
            .into_iter()
            .filter(|(_, list)| list.len() >= 2)
            .collect();

        // Stage 1: partial 4KB hash in parallel
        let partial_matches: Vec<(u64, Vec<PathBuf>)> = candidates
            .into_par_iter()
            .flat_map(|(sz, list)| {
                let mut map: HashMap<String, Vec<PathBuf>> = HashMap::new();
                for p in list {
                    if let Some(h) = hash_file_sha256(&p, true) {
                        map.entry(h).or_default().push(p);
                    }
                }
                map.into_values()
                    .filter(|v| v.len() >= 2)
                    .map(|v| (sz, v))
                    .collect::<Vec<_>>()
            })
            .collect();

        // Stage 2: full SHA-256 hash in parallel
        let mut groups: Vec<DuplicateGroup> = partial_matches
            .into_par_iter()
            .flat_map(|(sz, list)| {
                let mut map: HashMap<String, Vec<String>> = HashMap::new();
                for p in list {
                    if let Some(h) = hash_file_sha256(&p, false) {
                        map.entry(h)
                            .or_default()
                            .push(p.to_string_lossy().to_string());
                    }
                }
                map.into_iter()
                    .filter(|(_, v)| v.len() >= 2)
                    .map(|(h, paths)| DuplicateGroup {
                        size_bytes: sz,
                        wasted_bytes: sz * ((paths.len() - 1) as u64),
                        hash: h[..12].to_string(),
                        paths,
                    })
                    .collect::<Vec<_>>()
            })
            .collect();

        groups.sort_by(|a, b| b.wasted_bytes.cmp(&a.wasted_bytes));
        groups.truncate(40);
        Ok(groups)
    })
    .await
    .map_err(|e| format!("Duplicate scan failed: {}", e))?
}

#[tauri::command]
pub async fn benchmark_drive(mount_point: String) -> Result<DiskBenchmarkResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use std::io::{Read, Write};

        let test_mb: u64 = 64;
        let chunk = vec![0xA5u8; 1024 * 1024]; // 1 MB buffer
        let temp_file = PathBuf::from(&mount_point).join(".omnipc_bench.tmp");

        let write_start = Instant::now();
        {
            let mut f = fs::File::create(&temp_file)
                .map_err(|e| format!("Cannot write benchmark file on {}: {}", mount_point, e))?;
            for _ in 0..test_mb {
                f.write_all(&chunk)
                    .map_err(|e| format!("Write error: {}", e))?;
            }
            let _ = f.sync_all();
        }
        let write_secs = write_start.elapsed().as_secs_f64().max(0.001);

        let read_start = Instant::now();
        {
            let mut f = fs::File::open(&temp_file)
                .map_err(|e| format!("Read open error: {}", e))?;
            let mut rbuf = vec![0u8; 1024 * 1024];
            while f.read(&mut rbuf).unwrap_or(0) > 0 {}
        }
        let read_secs = read_start.elapsed().as_secs_f64().max(0.001);

        let _ = fs::remove_file(&temp_file);

        Ok(DiskBenchmarkResult {
            mount_point,
            write_mb_s: (test_mb as f64) / write_secs,
            read_mb_s: (test_mb as f64) / read_secs,
            test_size_mb: test_mb,
        })
    })
    .await
    .map_err(|e| format!("Benchmark failed: {}", e))?
}

#[tauri::command]
pub async fn trim_volume(drive_letter: String) -> Result<String, String> {
    let letter = drive_letter
        .trim()
        .trim_end_matches('\\')
        .trim_end_matches(':')
        .to_uppercase();
    if letter.len() != 1 || !letter.chars().next().unwrap_or(' ').is_ascii_uppercase() {
        return Err("Invalid drive letter.".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let ps = format!(
                "$p = Start-Process powershell -ArgumentList '-NoProfile','-Command','Optimize-Volume -DriveLetter {} -ReTrim -ErrorAction Stop' -Verb RunAs -Wait -PassThru; exit $p.ExitCode",
                letter
            );
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", &ps])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("TRIM failed: {}", e))?;
            if out.status.success() {
                Ok(format!("SSD TRIM / Optimize completed on {}:", letter))
            } else {
                Err("TRIM cancelled or not supported on this drive type.".to_string())
            }
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Err("Not supported".to_string())
}

#[tauri::command]
pub async fn eject_removable_drive(drive_letter: String) -> Result<String, String> {
    let letter = drive_letter
        .trim()
        .trim_end_matches('\\')
        .trim_end_matches(':')
        .to_uppercase();
    if letter.len() != 1 || !letter.chars().next().unwrap_or(' ').is_ascii_uppercase() {
        return Err("Invalid drive letter.".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            let ps = format!(
                "$vol = New-Object -ComObject Shell.Application; $item = $vol.NameSpace(17).ParseName('{}:'); if ($null -eq $item) {{ throw 'Drive not found' }}; $item.InvokeVerb('Eject')",
                letter
            );
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-NonInteractive", "-Command", &ps])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed to eject {}: {}", letter, e))?;
            if out.status.success() {
                Ok(format!("Safely ejected {}:", letter))
            } else {
                Err(format!(
                    "Could not eject {}:. Close any open files on the drive.",
                    letter
                ))
            }
        })
        .await
        .map_err(|e| format!("Task join error: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    Err("Not supported".to_string())
}

#[cfg(test)]
mod tests {
    use super::categorize_extension;

    #[test]
    fn categorizes_common_extensions() {
        assert_eq!(categorize_extension("mp4").0, "Video");
        assert_eq!(categorize_extension("zip").0, "Archives & ISOs");
        assert_eq!(categorize_extension("exe").0, "Apps & Games");
        assert_eq!(categorize_extension("unknown_ext").0, "System & Other");
    }
}
