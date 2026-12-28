<p align="center">
  <img src="public/logo.svg" alt="OmniPC Logo" width="84" />
</p>

# OmniPC

Lightweight, native Windows PC Manager built with **Tauri v2 (Rust + React/TypeScript + Tailwind CSS)**.

## Features
- **System Overview**: Live CPU load, per-core activity, RAM/swap, battery/power, NVIDIA GPU telemetry, network throughput, and health score.
- **Disk Analyzer**: Parallel Rust directory scanner with interactive Treemap & Sunburst views, SMART drive health, SHA-256 Duplicate File Finder, 64 MB Drive Benchmark, and SSD TRIM.
- **Partitions & Volume Manager**: Visual disk/partition layout, online `C:` resize (`Resize-Partition` + `Get-PartitionSupportedSize`), rename, scan, Expert Mode, and UAC-elevated volume actions.
- **Process Monitor**: Searchable live process table with CPU/RAM sorting and safe End Task confirmation.
- **Startup & Services**: Toggle user startup apps and inspect Windows services.
- **Apps & Winget Updater**: Installed software list with uninstaller and one-click `winget` package updates.
- **System Toolkit**: Game Boost, DNS latency benchmark, active TCP port/connection monitor, and Markdown diagnostic report export.

## Development
```bash
npm install
npm run tauri dev
```

## Build
```bash
npm run tauri build
```
