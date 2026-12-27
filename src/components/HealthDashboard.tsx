import React, { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BatteryCharging,
  FileText,
  Flame,
  Gamepad2,
  Globe,
  HardDrive,
  PieChart,
  RotateCw,
  Wrench,
} from "lucide-react";
import type {
  LogicalVolumeSummary,
  SystemTelemetry,
  TabId,
} from "../types/omnipc";
import { clampPercent, formatBytes, formatUptime } from "../utils/format";

interface HealthDashboardProps {
  telemetry: SystemTelemetry | null;
  cpuHistory: number[];
  memHistory: number[];
  volumes: LogicalVolumeSummary[];
  onNavigate: (tab: TabId) => void;
}

const StoneSparkline: React.FC<{ data: number[] }> = ({ data }) => {
  const width = 360;
  const height = 56;
  const pts =
    data.length >= 2
      ? data
      : [15, 22, 18, 28, 24, 32, 26, 30, 22, 28, 25, 27];

  const coords = pts.map((val, idx) => {
    const x = (idx / Math.max(1, pts.length - 1)) * (width - 8) + 4;
    const y = height - (clampPercent(val) / 100) * (height - 14) - 7;
    return { x, y };
  });

  const linePoints = coords
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
  const areaPoints = `4,${height} ${linePoints} ${width - 4},${height}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-[56px] w-full overflow-visible"
      preserveAspectRatio="none"
    >
      <polygon points={areaPoints} fill="rgba(28, 29, 31, 0.06)" />
      <polyline
        fill="none"
        stroke="#202124"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={linePoints}
      />
      {coords.length > 0 && (
        <circle
          cx={coords[coords.length - 1].x}
          cy={coords[coords.length - 1].y}
          r="2.8"
          fill="#202124"
        />
      )}
    </svg>
  );
};

export const HealthDashboard: React.FC<HealthDashboardProps> = ({
  telemetry,
  cpuHistory,
  volumes,
  onNavigate,
}) => {
  const [toast, setToast] = useState<string | null>(null);

  if (!telemetry) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-[#6B6D72]">
        Collecting live system telemetry...
      </div>
    );
  }

  const memPct =
    telemetry.mem_total_bytes > 0
      ? (telemetry.mem_used_bytes / telemetry.mem_total_bytes) * 100
      : 0;

  const totalDiskBytes = volumes.reduce((s, v) => s + v.total_bytes, 0);
  const usedDiskBytes = volumes.reduce((s, v) => s + v.used_bytes, 0);
  const storagePct =
    totalDiskBytes > 0 ? (usedDiskBytes / totalDiskBytes) * 100 : 0;

  const runAction = async (fn: () => Promise<string>) => {
    try {
      const msg = await fn();
      setToast(msg);
      setTimeout(() => setToast(null), 3500);
    } catch (e) {
      setToast(String(e));
    }
  };

  return (
    <div className="space-y-4 pb-2">
      {toast && (
        <div className="stone-card flex items-center justify-between rounded-xl px-4 py-2 text-xs text-[#1C1D1F]">
          <span>{toast}</span>
          <button
            onClick={() => setToast(null)}
            className="text-[#6B6D72] hover:text-[#1C1D1F]"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Row: Hero Health Metric + Live CPU + Power */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Hero Health Card (matches "340 ↑204%" + "See Report →" aesthetic) */}
        <div className="stone-card flex flex-col justify-between rounded-2xl p-5 lg:col-span-5">
          <div>
            <div className="text-xs font-medium text-[#6B6D72]">
              Health Score
            </div>
            <div className="mt-2 flex items-baseline gap-3">
              <span className="text-5xl font-light tracking-tight tabular-nums text-[#1C1D1F]">
                {telemetry.health_score}
              </span>
              <span className="rounded-full bg-emerald-600/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                {telemetry.health_score >= 80
                  ? "↑ Optimal"
                  : telemetry.health_score >= 55
                  ? "Moderate"
                  : "Attention"}
              </span>
            </div>
            <p className="mt-2 text-xs text-[#6B6D72]">
              {telemetry.health_notes[0] || "All subsystems operating normally."}
            </p>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-black/[0.07] pt-3">
            <button
              onClick={() =>
                runAction(async () => {
                  const p = await invoke<string>("export_health_report");
                  return `Report saved: ${p}`;
                })
              }
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1C1D1F] hover:opacity-75"
            >
              <span>See Report</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>

            <button
              onClick={() => runAction(() => invoke<string>("run_game_boost"))}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#202124] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#323438]"
            >
              <Flame className="h-3.5 w-3.5" />
              Game Boost
            </button>
          </div>
        </div>

        {/* CPU Load & Pulse Card */}
        <div className="stone-card flex flex-col justify-between rounded-2xl p-5 lg:col-span-4">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs font-medium text-[#6B6D72]">
                Processor Load
              </div>
              <div className="mt-1 text-3xl font-light tabular-nums text-[#1C1D1F]">
                {telemetry.cpu_usage.toFixed(1)}%
              </div>
            </div>
            <span className="rounded-md bg-black/[0.05] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#484A4F]">
              {telemetry.cpu_cores} Threads
            </span>
          </div>

          <div className="my-2">
            <StoneSparkline data={cpuHistory} />
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#6B6D72]">
            <span className="truncate max-w-[180px]">{telemetry.cpu_brand}</span>
            <span className="tabular-nums font-medium text-[#1C1D1F]">
              {(telemetry.cpu_freq_mhz / 1000).toFixed(2)} GHz
            </span>
          </div>
        </div>

        {/* Workstation & Power Card */}
        <div className="stone-card flex flex-col justify-between rounded-2xl p-5 lg:col-span-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B6D72]">Power</span>
            <BatteryCharging className="h-4 w-4 text-[#484A4F]" />
          </div>

          <div>
            <div className="text-3xl font-light tabular-nums text-[#1C1D1F]">
              {telemetry.battery
                ? `${telemetry.battery.charge_percent}%`
                : "AC"}
            </div>
            <div className="mt-1 text-xs text-[#6B6D72]">
              {telemetry.battery
                ? telemetry.battery.status_text
                : "Desktop Power"}
            </div>
          </div>

          <div className="border-t border-black/[0.07] pt-3 text-[11px] text-[#6B6D72] space-y-1">
            <div className="flex justify-between">
              <span>OS</span>
              <span className="font-medium text-[#1C1D1F]">
                {telemetry.os_name} {telemetry.os_version}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Uptime</span>
              <span className="font-medium tabular-nums text-[#1C1D1F]">
                {formatUptime(telemetry.uptime_secs)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Middle Row: Resource Allocation + GPU & Network */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="stone-card rounded-2xl p-5 space-y-3.5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#1C1D1F]">
              Resource Utilization
            </span>
            <span className="text-[11px] text-[#6B6D72] tabular-nums">
              RAM: {formatBytes(telemetry.mem_used_bytes)} /{" "}
              {formatBytes(telemetry.mem_total_bytes)}
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-3">
              <span className="w-16 text-[#6B6D72]">Memory</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/[0.07]">
                <div
                  className="h-full rounded-full bg-[#202124]"
                  style={{ width: `${clampPercent(memPct)}%` }}
                />
              </div>
              <span className="w-10 text-right tabular-nums font-medium text-[#1C1D1F]">
                {memPct.toFixed(0)}%
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="w-16 text-[#6B6D72]">Storage</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/[0.07]">
                <div
                  className="h-full rounded-full bg-[#202124]"
                  style={{ width: `${clampPercent(storagePct)}%` }}
                />
              </div>
              <span className="w-10 text-right tabular-nums font-medium text-[#1C1D1F]">
                {storagePct.toFixed(0)}%
              </span>
            </div>

            {telemetry.gpu && (
              <div className="flex items-center gap-3">
                <span className="w-16 text-[#6B6D72]">GPU</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/[0.07]">
                  <div
                    className="h-full rounded-full bg-[#202124]"
                    style={{
                      width: `${clampPercent(telemetry.gpu.usage_percent ?? 0)}%`,
                    }}
                  />
                </div>
                <span className="w-10 text-right tabular-nums font-medium text-[#1C1D1F]">
                  {(telemetry.gpu.usage_percent ?? 0).toFixed(0)}%
                </span>
              </div>
            )}
          </div>
        </div>

        {/* GPU + Network Throughput */}
        <div className="stone-card flex flex-col justify-between rounded-2xl p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1C1D1F]">
              <Gamepad2 className="h-4 w-4 text-[#484A4F]" />
              <span className="truncate max-w-[200px]">
                {telemetry.gpu ? telemetry.gpu.name : "Network Activity"}
              </span>
            </div>
            {telemetry.gpu?.temp_c !== null &&
              telemetry.gpu?.temp_c !== undefined && (
                <span className="text-xs font-medium tabular-nums text-[#484A4F]">
                  {telemetry.gpu.temp_c.toFixed(0)}°C
                </span>
              )}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs tabular-nums">
            <div className="rounded-xl border border-black/[0.07] bg-[#E3E4E0] p-3">
              <div className="flex items-center gap-1.5 text-[#6B6D72]">
                <ArrowDown className="h-3.5 w-3.5 text-[#1C1D1F]" />
                <span>Download</span>
              </div>
              <div className="mt-1 text-sm font-semibold text-[#1C1D1F]">
                {formatBytes(telemetry.net_rx_bytes_per_sec)}/s
              </div>
            </div>
            <div className="rounded-xl border border-black/[0.07] bg-[#E3E4E0] p-3">
              <div className="flex items-center gap-1.5 text-[#6B6D72]">
                <ArrowUp className="h-3.5 w-3.5 text-[#1C1D1F]" />
                <span>Upload</span>
              </div>
              <div className="mt-1 text-sm font-semibold text-[#1C1D1F]">
                {formatBytes(telemetry.net_tx_bytes_per_sec)}/s
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Mounted Volumes + Quick Actions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="stone-card rounded-2xl p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#1C1D1F]">
              Mounted Volumes
            </span>
            <button
              onClick={() => onNavigate("partitions")}
              className="text-xs font-medium text-[#484A4F] hover:text-[#1C1D1F]"
            >
              Manage →
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {volumes.map((v) => {
              const pct =
                v.total_bytes > 0 ? (v.used_bytes / v.total_bytes) * 100 : 0;
              return (
                <div
                  key={v.mount_point}
                  className="rounded-xl border border-black/[0.07] bg-[#E3E4E0] p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1C1D1F]">
                      {v.mount_point} {v.label || "Local Disk"}
                    </span>
                    <span className="text-[11px] text-[#6B6D72]">
                      {v.file_system}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.08]">
                    <div
                      className="h-full rounded-full bg-[#202124]"
                      style={{ width: `${clampPercent(pct)}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-[#6B6D72]">
                    <span>{formatBytes(v.used_bytes)} used</span>
                    <span>{formatBytes(v.available_bytes)} free</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="stone-card rounded-2xl p-5 lg:col-span-5">
          <div className="mb-3 text-xs font-semibold text-[#1C1D1F]">
            Quick Actions
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={() => onNavigate("analyzer")}
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-black/[0.07] bg-[#E3E4E0] py-2.5 text-[11px] font-medium text-[#1C1D1F] hover:bg-[#DADBD7]"
            >
              <PieChart className="h-4 w-4 text-[#484A4F]" />
              <span>Disk Map</span>
            </button>
            <button
              onClick={() => onNavigate("partitions")}
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-black/[0.07] bg-[#E3E4E0] py-2.5 text-[11px] font-medium text-[#1C1D1F] hover:bg-[#DADBD7]"
            >
              <HardDrive className="h-4 w-4 text-[#484A4F]" />
              <span>Partitions</span>
            </button>
            <button
              onClick={() =>
                runAction(() =>
                  invoke<string>("run_quick_tweak", { tweakId: "flush_dns" })
                )
              }
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-black/[0.07] bg-[#E3E4E0] py-2.5 text-[11px] font-medium text-[#1C1D1F] hover:bg-[#DADBD7]"
            >
              <Globe className="h-4 w-4 text-[#484A4F]" />
              <span>Flush DNS</span>
            </button>
            <button
              onClick={() =>
                runAction(() =>
                  invoke<string>("run_quick_tweak", {
                    tweakId: "restart_explorer",
                  })
                )
              }
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-black/[0.07] bg-[#E3E4E0] py-2.5 text-[11px] font-medium text-[#1C1D1F] hover:bg-[#DADBD7]"
            >
              <RotateCw className="h-4 w-4 text-[#484A4F]" />
              <span>Explorer</span>
            </button>
            <button
              onClick={() => onNavigate("toolkit")}
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-black/[0.07] bg-[#E3E4E0] py-2.5 text-[11px] font-medium text-[#1C1D1F] hover:bg-[#DADBD7]"
            >
              <Wrench className="h-4 w-4 text-[#484A4F]" />
              <span>Toolkit</span>
            </button>
            <button
              onClick={() =>
                runAction(async () => {
                  const p = await invoke<string>("export_health_report");
                  return `Report saved: ${p}`;
                })
              }
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-black/[0.07] bg-[#E3E4E0] py-2.5 text-[11px] font-medium text-[#1C1D1F] hover:bg-[#DADBD7]"
            >
              <FileText className="h-4 w-4 text-[#484A4F]" />
              <span>Report</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
