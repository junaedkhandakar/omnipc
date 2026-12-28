export type TabId =
  | "overview"
  | "analyzer"
  | "partitions"
  | "processes"
  | "startup"
  | "apps"
  | "power"
  | "toolkit"
  | "settings";

export interface GpuTelemetry {
  name: string;
  usage_percent: number | null;
  temp_c: number | null;
  vram_used_mb: number | null;
  vram_total_mb: number | null;
}

export interface SystemTelemetry {
  hostname: string;
  os_name: string;
  os_version: string;
  uptime_secs: number;
  cpu_brand: string;
  cpu_cores: number;
  cpu_usage: number;
  cpu_per_core: number[];
  cpu_freq_mhz: number;
  cpu_temp_c: number | null;
  mem_total_bytes: number;
  mem_used_bytes: number;
  mem_available_bytes: number;
  swap_total_bytes: number;
  swap_used_bytes: number;
  battery: BatteryInfo | null;
  gpu: GpuTelemetry | null;
  net_rx_bytes_per_sec: number;
  net_tx_bytes_per_sec: number;
  health_score: number;
  health_notes: string[];
}

export interface BatteryInfo {
  charge_percent: number;
  is_charging: boolean;
  status_text: string;
}

export interface ProcessItem {
  pid: number;
  name: string;
  cpu_usage: number;
  memory_bytes: number;
  status: string;
  is_system: boolean;
  exe_path: string | null;
}

export interface PhysicalDriveHealth {
  device_id: string;
  friendly_name: string;
  media_type: string;
  bus_type: string;
  size_bytes: number;
  health_status: string;
  operational_status: string;
  temperature_c: number | null;
  wear_percent: number | null;
  read_errors: number | null;
  write_errors: number | null;
}

export interface LogicalVolumeSummary {
  mount_point: string;
  label: string;
  file_system: string;
  total_bytes: number;
  available_bytes: number;
  used_bytes: number;
  is_removable: boolean;
}

export interface DiskTreeNode {
  name: string;
  path: string;
  size_bytes: number;
  file_count: number;
  is_dir: boolean;
  children: DiskTreeNode[];
}

export interface LargeFileItem {
  name: string;
  path: string;
  size_bytes: number;
  extension: string;
}

export interface CategoryBreakdown {
  category: string;
  size_bytes: number;
  file_count: number;
  color: string;
}

export interface DiskScanResult {
  root_path: string;
  total_bytes: number;
  total_files: number;
  total_dirs: number;
  duration_ms: number;
  tree: DiskTreeNode;
  largest_files: LargeFileItem[];
  categories: CategoryBreakdown[];
}

export interface ScanProgress {
  files_scanned: number;
  bytes_scanned: number;
  current_path: string;
}

export interface PartitionInfo {
  disk_number: number;
  partition_number: number;
  drive_letter: string | null;
  label: string | null;
  file_system: string | null;
  type_name: string;
  offset_bytes: number;
  size_bytes: number;
  free_bytes: number | null;
  is_boot: boolean;
  is_system: boolean;
  is_readonly: boolean;
  is_protected: boolean;
  protection_reason: string | null;
}

export interface DiskLayoutInfo {
  disk_number: number;
  friendly_name: string;
  bus_type: string;
  partition_style: string;
  size_bytes: number;
  allocated_bytes: number;
  unallocated_bytes: number;
  health_status: string;
  is_boot_disk: boolean;
  partitions: PartitionInfo[];
}

export interface PartitionSupportedSize {
  min_bytes: number;
  max_bytes: number;
}

export interface StartupItem {
  name: string;
  command: string;
  scope: string;
  enabled: boolean;
}

export interface ServiceItem {
  name: string;
  display_name: string;
  status: string;
  start_type: string;
}

export interface NetworkAdapterInfo {
  name: string;
  ip_address: string;
  link_speed: string;
}

export interface HardwareExtras {
  gpu_name: string;
  gpu_vram_mb: number | null;
  power_plan: string;
  network_adapters: NetworkAdapterInfo[];
}

export interface DuplicateGroup {
  size_bytes: number;
  wasted_bytes: number;
  hash: string;
  paths: string[];
}

export interface DiskBenchmarkResult {
  mount_point: string;
  write_mb_s: number;
  read_mb_s: number;
  test_size_mb: number;
}

export interface InstalledAppItem {
  name: string;
  version: string;
  publisher: string;
  size_kb: number;
  uninstall_string: string;
}

export interface WingetUpdateItem {
  name: string;
  id: string;
  current_version: string;
  available_version: string;
}

export interface TcpConnectionItem {
  local_address: string;
  local_port: number;
  remote_address: string;
  remote_port: number;
  state: string;
  pid: number;
  process_name: string;
}

export interface DnsBenchmarkItem {
  provider: string;
  ip: string;
  latency_ms: number | null;
}

export interface BatteryHealthReport {
  design_capacity_mwh: number;
  full_charge_capacity_mwh: number;
  wear_percent: number;
  cycle_count: number | null;
}

export interface DriverIssueItem {
  name: string;
  class_name: string;
  status: string;
}

export interface HotfixItem {
  hotfix_id: string;
  description: string;
  installed_on: string;
}

export interface SystemDiagnosticsBundle {
  driver_issues: DriverIssueItem[];
  recent_updates: HotfixItem[];
}

export interface EnvPathEntry {
  path: string;
  scope: string;
  exists: boolean;
}

export interface ScheduledTaskItem {
  task_name: string;
  task_path: string;
  state: string;
  description: string;
}

export interface AppSettings {
  launch_at_startup: boolean;
  minimize_to_tray: boolean;
  check_updates_on_launch: boolean;
  telemetry_interval_ms: number;
  accent_color: string;
  acrylic_enabled: boolean;
}

export interface UpdateCheckResult {
  current_version: string;
  latest_version: string;
  update_available: boolean;
  release_name: string;
  release_notes: string;
  download_url: string | null;
  html_url: string;
}

export interface SystemEventItem {
  time_created: string;
  level: string;
  provider: string;
  event_id: number;
  message: string;
}

export interface HardwareSpecSheet {
  motherboard: string;
  bios_version: string;
  ram_sticks: string;
  os_build: string;
  architecture: string;
  system_model: string;
}

export interface HostsEntry {
  ip: string;
  domain: string;
}
