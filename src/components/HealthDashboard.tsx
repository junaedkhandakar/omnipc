import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowDown,
  ArrowUp,
  BatteryCharging,
  FileText,
  Flame,
  Gamepad2,
  Globe,
  HardDrive,
  PieChart,
  RotateCw,
  Zap,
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

const FlatPulseChart: React.FC<{ data: number[] }> = ({ data }) => {
  const width = 420;
  const height = 68;
  const pts =
    data.length >= 2
      ? data
      : [15, 22, 18, 28, 24, 32, 26, 30, 22, 28, 25, 27];

  const coords = pts.map((val, idx) => {
    const x = (idx / Math.max(1, pts.length - 1)) * (width - 8) + 4;
    const y = height - (clampPercent(val) / 100) * (height - 16) - 8;
    return { x, y };
  });

  const linePoints = coords
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
  const areaPoints = `4,${height} ${linePoints} ${width - 4},${height}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-[68px] w-full overflow-visible"
      preserveAspectRatio="none"
    >
      <polygon points={areaPoints} fill="rgba(56, 189, 248, 0.08)" />
      <polyline
        fill="none"
        stroke="#38BDF8"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={linePoints}
      />
      {coords.length > 0 && (
        <circle
          cx={coords[coords.length - 1].x}
          cy={coords[coords.length - 1].y}
          r="3"
          fill="#38BDF8"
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
  const [now, setNow] = useState(() => new Date());
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);

  if (!telemetry) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-zinc-400">
        Collecting live system telemetry...
      </div>
    );
  }

  const timeStr = now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  const dateStr = now.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const memPct =
    telemetry.mem_total_bytes > 0
      ? (telemetry.mem_used_bytes / telemetry.mem_total_bytes) * 100
      : 0;

  const totalDiskBytes = volumes.reduce((s, v) => s + v.total_bytes, 0);
  const usedDiskBytes = volumes.reduce((s, v) => s + v.used_bytes, 0);
  const storagePct =
    totalDiskBytes > 0 ? (usedDiskBytes / totalDiskBytes) * 100 : 0;

  const ringR = 44;
  const circ = 2 * Math.PI * ringR;
  const healthOffset =
    circ - (clampPercent(telemetry.health_score) / 100) * circ;
  const cpuOffset = circ - (clampPercent(telemetry.cpu_usage) / 100) * circ;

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
        <div className="omni-surface flex items-center justify-between rounded-xl px-4 py-2 text-xs text-[#38BDF8]">
          <span>{toast}</span>
          <button
            onClick={() => setToast(null)}
            className="text-zinc-400 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Row 1: Workstation Summary + Power */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="omni-surface flex flex-col justify-between rounded-2xl p-5 lg:col-span-7">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-zinc-400">
                {telemetry.os_name} {telemetry.os_version} • Up{" "}
                {formatUptime(telemetry.uptime_secs)}
              </div>
              <h2 className="mt-0.5 text-xl font-semibold tracking-tight text-white">
                {telemetry.hostname}
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                {telemetry.health_notes[0] || "All systems operating normally."}
              </p>
            </div>
            <span className="rounded-lg border border-white/[0.07] bg-[#171a22] px-2.5 py-1 text-xs font-medium tabular-nums text-zinc-300">
              {timeStr}
            </span>
          </div>

          <div className="mt-3">
            <FlatPulseChart data={cpuHistory} />
          </div>
        </div>

        {/* Power & Clock Card */}
        <div className="omni-surface flex flex-col justify-between rounded-2xl p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">
              Power & Clock
            </span>
            <span className="text-xs text-zinc-500">{dateStr}</span>
          </div>

          <div className="my-3 flex items-center gap-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#38BDF8]/12 text-[#38BDF8]">
              <BatteryCharging className="h-5 w-5" />
            </div>
            <div>
              <div className="text-3xl font-semibold tabular-nums text-white">
                {telemetry.battery
                  ? `${telemetry.battery.charge_percent}%`
                  : "AC"}
              </div>
              <div className="text-xs text-zinc-400">
                {telemetry.battery
                  ? telemetry.battery.status_text
                  : "Desktop Power"}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs text-zinc-400">
            <span className="truncate max-w-[200px]">{telemetry.cpu_brand}</span>
            <span className="shrink-0 tabular-nums text-zinc-200">
              {(telemetry.cpu_freq_mhz / 1000).toFixed(2)} GHz
            </span>
          </div>
        </div>
      </div>

      {/* Row 2: System Health Ring + CPU & Game Boost */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="omni-surface flex items-center justify-between rounded-2xl p-5 lg:col-span-7">
          <div className="flex flex-col justify-between h-full space-y-4">
            <div>
              <div className="text-xs font-medium text-zinc-400">
                System Health
              </div>
              <div className="mt-1.5 text-3xl font-semibold tabular-nums text-white">
                {telemetry.health_score}%
              </div>
              <div className="mt-1 text-xs text-[#38BDF8]">
                {telemetry.health_score >= 80
                  ? "Optimal"
                  : telemetry.health_score >= 55
                  ? "Moderate Load"
                  : "Needs Attention"}
              </div>
            </div>

            <div className="flex items-center gap-8 text-xs">
              <div>
                <div className="text-zinc-500">Memory Free</div>
                <div className="mt-0.5 text-sm font-semibold tabular-nums text-white">
                  {formatBytes(telemetry.mem_available_bytes)}
                </div>
              </div>
              <div>
                <div className="text-zinc-500">Total RAM</div>
                <div className="mt-0.5 text-sm font-semibold tabular-nums text-white">
                  {formatBytes(telemetry.mem_total_bytes)}
                </div>
              </div>
            </div>
          </div>

          <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
            <svg className="h-28 w-28 -rotate-90" viewBox="0 0 112 112">
              <circle
                cx="56"
                cy="56"
                r={ringR}
                fill="none"
                stroke="#1e222d"
                strokeWidth="9"
              />
              <circle
                cx="56"
                cy="56"
                r={ringR}
                fill="none"
                stroke="#38BDF8"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={circ}
                strokeDashoffset={healthOffset}
                className="transition-all duration-500"
              />
            </svg>
          </div>
        </div>

        <div className="omni-surface flex flex-col items-center justify-between rounded-2xl p-5 lg:col-span-5">
          <div className="flex w-full items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">
              CPU Utilization
            </span>
            <span className="text-[11px] text-zinc-500 tabular-nums">
              {telemetry.cpu_cores} Threads
            </span>
          </div>

          <div className="relative my-2 flex h-24 w-24 items-center justify-center">
            <svg className="h-24 w-24 -rotate-90" viewBox="0 0 112 112">
              <circle
                cx="56"
                cy="56"
                r={ringR}
                fill="none"
                stroke="#1e222d"
                strokeWidth="9"
              />
              <circle
                cx="56"
                cy="56"
                r={ringR}
                fill="none"
                stroke="#38BDF8"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={circ}
                strokeDashoffset={cpuOffset}
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-lg font-semibold tabular-nums text-white">
                {telemetry.cpu_usage.toFixed(0)}%
              </span>
            </div>
          </div>

          <button
            onClick={() => runAction(() => invoke<string>("run_game_boost"))}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#38BDF8] py-2 text-xs font-semibold text-[#0a0b0e] transition-colors hover:bg-[#5ccbfa]"
          >
            <Flame className="h-3.5 w-3.5" />
            Game Boost
          </button>
        </div>
      </div>

      {/* Row 3: Per-Core Bars + Quick Shortcuts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="omni-surface flex flex-col justify-between rounded-2xl p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-300">
              Core Activity
            </span>
            <span className="text-[11px] text-zinc-500 tabular-nums">
              {telemetry.cpu_temp_c !== null
                ? `${telemetry.cpu_temp_c.toFixed(0)}°C`
                : "Per-thread load"}
            </span>
          </div>

          <div className="flex h-24 items-end justify-between gap-2 pt-2">
            {telemetry.cpu_per_core.slice(0, 16).map((usage, idx) => {
              const hPct = Math.max(12, clampPercent(usage));
              return (
                <div
                  key={idx}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                  title={`Core ${idx}: ${usage.toFixed(0)}%`}
                >
                  <div className="flex h-full w-2 items-end overflow-hidden rounded-full bg-[#1e222d]">
                    <div
                      className="w-full rounded-full bg-[#38BDF8] transition-all duration-300"
                      style={{ height: `${hPct}%` }}
                    />
                  </div>
                  <span className="text-[9px] tabular-nums text-zinc-500">
                    {idx}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="omni-surface rounded-2xl p-5 lg:col-span-5">
          <div className="mb-3 text-xs font-medium text-zinc-300">
            Quick Actions
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={() => onNavigate("analyzer")}
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#171a22] py-2.5 text-[11px] text-zinc-300 transition-colors hover:border-[#38BDF8]/40 hover:text-white"
            >
              <PieChart className="h-4 w-4 text-[#38BDF8]" />
              <span>Disk Map</span>
            </button>
            <button
              onClick={() => onNavigate("partitions")}
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#171a22] py-2.5 text-[11px] text-zinc-300 transition-colors hover:border-[#38BDF8]/40 hover:text-white"
            >
              <HardDrive className="h-4 w-4 text-[#38BDF8]" />
              <span>Partitions</span>
            </button>
            <button
              onClick={() =>
                runAction(() =>
                  invoke<string>("run_quick_tweak", { tweakId: "flush_dns" })
                )
              }
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#171a22] py-2.5 text-[11px] text-zinc-300 transition-colors hover:border-[#38BDF8]/40 hover:text-white"
            >
              <Globe className="h-4 w-4 text-[#38BDF8]" />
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
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#171a22] py-2.5 text-[11px] text-zinc-300 transition-colors hover:border-[#38BDF8]/40 hover:text-white"
            >
              <RotateCw className="h-4 w-4 text-[#38BDF8]" />
              <span>Explorer</span>
            </button>
            <button
              onClick={() => onNavigate("toolkit")}
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#171a22] py-2.5 text-[11px] text-zinc-300 transition-colors hover:border-[#38BDF8]/40 hover:text-white"
            >
              <Zap className="h-4 w-4 text-[#38BDF8]" />
              <span>Toolkit</span>
            </button>
            <button
              onClick={() =>
                runAction(async () => {
                  const p = await invoke<string>("export_health_report");
                  return `Report saved: ${p}`;
                })
              }
              className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#171a22] py-2.5 text-[11px] text-zinc-300 transition-colors hover:border-[#38BDF8]/40 hover:text-white"
            >
              <FileText className="h-4 w-4 text-[#38BDF8]" />
              <span>Report</span>
            </button>
          </div>
        </div>
      </div>

      {/* Row 4: System Status Bars + GPU & Network */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="omni-surface rounded-2xl p-5 space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-300">
              Resource Allocation
            </span>
            <span className="text-[11px] text-zinc-500 tabular-nums">
              {volumes.length} Volumes
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center gap-3">
              <span className="w-16 text-zinc-400">Storage</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#1e222d]">
                <div
                  className="h-full rounded-full bg-[#38BDF8]"
                  style={{ width: `${clampPercent(storagePct)}%` }}
                />
              </div>
              <span className="w-10 text-right tabular-nums text-zinc-300">
                {storagePct.toFixed(0)}%
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="w-16 text-zinc-400">Memory</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#1e222d]">
                <div
                  className="h-full rounded-full bg-[#38BDF8]"
                  style={{ width: `${clampPercent(memPct)}%` }}
                />
              </div>
              <span className="w-10 text-right tabular-nums text-zinc-300">
                {memPct.toFixed(0)}%
              </span>
            </div>

            {telemetry.gpu && (
              <div className="flex items-center gap-3">
                <span className="w-16 text-zinc-400">GPU</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#1e222d]">
                  <div
                    className="h-full rounded-full bg-[#38BDF8]"
                    style={{
                      width: `${clampPercent(telemetry.gpu.usage_percent ?? 0)}%`,
                    }}
                  />
                </div>
                <span className="w-10 text-right tabular-nums text-zinc-300">
                  {(telemetry.gpu.usage_percent ?? 0).toFixed(0)}%
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="omni-surface flex flex-col justify-between rounded-2xl p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-300">
              <Gamepad2 className="h-4 w-4 text-[#38BDF8]" />
              <span className="truncate max-w-[200px]">
                {telemetry.gpu ? telemetry.gpu.name : "Network I/O"}
              </span>
            </div>
            {telemetry.gpu?.temp_c !== null &&
              telemetry.gpu?.temp_c !== undefined && (
                <span className="text-xs tabular-nums text-zinc-300">
                  {telemetry.gpu.temp_c.toFixed(0)}°C
                </span>
              )}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs tabular-nums">
            <div className="rounded-xl border border-white/[0.06] bg-[#171a22] p-3">
              <div className="flex items-center gap-1.5 text-zinc-400">
                <ArrowDown className="h-3.5 w-3.5 text-[#38BDF8]" />
                <span>Down</span>
              </div>
              <div className="mt-1 text-sm font-semibold text-white">
                {formatBytes(telemetry.net_rx_bytes_per_sec)}/s
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-[#171a22] p-3">
              <div className="flex items-center gap-1.5 text-zinc-400">
                <ArrowUp className="h-3.5 w-3.5 text-[#38BDF8]" />
                <span>Up</span>
              </div>
              <div className="mt-1 text-sm font-semibold text-white">
                {formatBytes(telemetry.net_tx_bytes_per_sec)}/s
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
