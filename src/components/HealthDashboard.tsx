import React from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BatteryCharging,
  BatteryFull,
  Clock,
  Cpu,
  Gamepad2,
  HardDrive,
  MemoryStick,
  Monitor,
  Network,
  ShieldCheck,
  Thermometer,
} from "lucide-react";
import type { LogicalVolumeSummary, SystemTelemetry } from "../types/omnipc";
import {
  clampPercent,
  formatBytes,
  formatUptime,
  healthColor,
  healthStroke,
} from "../utils/format";

interface HealthDashboardProps {
  telemetry: SystemTelemetry | null;
  cpuHistory: number[];
  memHistory: number[];
  volumes: LogicalVolumeSummary[];
  onNavigate: (tab: "analyzer" | "partitions" | "processes") => void;
}

const Sparkline: React.FC<{ data: number[]; color: string }> = ({
  data,
  color,
}) => {
  const width = 180;
  const height = 42;
  if (data.length < 2) {
    return <div className="h-[42px] w-full rounded bg-white/[0.02]" />;
  }

  const points = data.map((val, idx) => {
    const x = (idx / Math.max(1, data.length - 1)) * width;
    const y = height - (clampPercent(val) / 100) * (height - 6) - 3;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const areaPoints = `0,${height} ${points.join(" ")} ${width},${height}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-[42px] w-full overflow-visible"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={`grad-${color}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <polygon points={areaPoints} fill={`url(#grad-${color})`} />
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points.join(" ")}
      />
    </svg>
  );
};

export const HealthDashboard: React.FC<HealthDashboardProps> = ({
  telemetry,
  cpuHistory,
  memHistory,
  volumes,
  onNavigate,
}) => {
  if (!telemetry) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-zinc-400">
        Collecting live system telemetry...
      </div>
    );
  }

  const memPct =
    telemetry.mem_total_bytes > 0
      ? (telemetry.mem_used_bytes / telemetry.mem_total_bytes) * 100
      : 0;

  const ringRadius = 46;
  const circumference = 2 * Math.PI * ringRadius;
  const dashOffset =
    circumference - (clampPercent(telemetry.health_score) / 100) * circumference;

  return (
    <div className="space-y-5">
      {/* Top Row: Health Score + Live CPU + Live RAM */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Overall Health Card */}
        <div className="flex items-center gap-5 rounded-2xl border border-white/[0.06] bg-[#11131B] p-5">
          <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
            <svg className="h-28 w-28 -rotate-90" viewBox="0 0 112 112">
              <circle
                cx="56"
                cy="56"
                r={ringRadius}
                fill="none"
                stroke="rgba(255,255,255,0.06)"
                strokeWidth="9"
              />
              <circle
                cx="56"
                cy="56"
                r={ringRadius}
                fill="none"
                stroke={healthStroke(telemetry.health_score)}
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span
                className={`text-2xl font-bold tabular-nums ${healthColor(
                  telemetry.health_score
                )}`}
              >
                {telemetry.health_score}
              </span>
              <span className="text-[10px] uppercase tracking-wider text-zinc-500">
                Health
              </span>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-white">
                System Diagnostics
              </h2>
            </div>
            <ul className="space-y-1 text-xs text-zinc-400">
              {telemetry.health_notes.map((note, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400/80" />
                  <span className="leading-snug">{note}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* CPU Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/[0.06] bg-[#11131B] p-5">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-400">
                <Cpu className="h-3.5 w-3.5 text-cyan-400" />
                <span>Processor</span>
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-white">
                {telemetry.cpu_usage.toFixed(1)}%
              </div>
            </div>
            <div className="text-right text-xs text-zinc-400 tabular-nums">
              <div>{telemetry.cpu_cores} Logical Cores</div>
              <div className="text-zinc-500">
                {(telemetry.cpu_freq_mhz / 1000).toFixed(2)} GHz
                {telemetry.cpu_temp_c !== null
                  ? ` • ${telemetry.cpu_temp_c.toFixed(0)}°C`
                  : ""}
              </div>
            </div>
          </div>

          <div className="my-3">
            <Sparkline data={cpuHistory} color="#22d3ee" />
          </div>

          <div className="truncate text-[11px] text-zinc-500" title={telemetry.cpu_brand}>
            {telemetry.cpu_brand}
          </div>
        </div>

        {/* Memory Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/[0.06] bg-[#11131B] p-5">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-400">
                <MemoryStick className="h-3.5 w-3.5 text-violet-400" />
                <span>Memory (RAM)</span>
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-white">
                {memPct.toFixed(1)}%
              </div>
            </div>
            <div className="text-right text-xs text-zinc-400 tabular-nums">
              <div>
                {formatBytes(telemetry.mem_used_bytes)} /{" "}
                {formatBytes(telemetry.mem_total_bytes)}
              </div>
              <div className="text-zinc-500">
                {formatBytes(telemetry.mem_available_bytes)} free
              </div>
            </div>
          </div>

          <div className="my-3">
            <Sparkline data={memHistory} color="#a78bfa" />
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-500 tabular-nums">
            <span>
              Swap: {formatBytes(telemetry.swap_used_bytes)} /{" "}
              {formatBytes(telemetry.swap_total_bytes)}
            </span>
            <button
              onClick={() => onNavigate("processes")}
              className="text-cyan-400 hover:text-cyan-300 transition-colors"
            >
              Inspect processes →
            </button>
          </div>
        </div>
      </div>

      {/* Live GPU & Network Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex items-center justify-between rounded-2xl border border-white/[0.06] bg-[#11131B] px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Gamepad2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-zinc-500">Graphics (GPU)</div>
              <div className="truncate text-xs font-semibold text-white">
                {telemetry.gpu ? telemetry.gpu.name : "Integrated / Standard Display"}
              </div>
            </div>
          </div>
          {telemetry.gpu ? (
            <div className="flex items-center gap-4 text-right text-xs tabular-nums shrink-0">
              <div>
                <div className="font-semibold text-emerald-400">
                  {telemetry.gpu.usage_percent !== null
                    ? `${telemetry.gpu.usage_percent.toFixed(0)}%`
                    : "—"}
                </div>
                <div className="text-[10px] text-zinc-500">
                  {telemetry.gpu.temp_c !== null
                    ? `${telemetry.gpu.temp_c.toFixed(0)}°C`
                    : "Temp —"}
                </div>
              </div>
              <div>
                <div className="font-medium text-zinc-200">
                  {telemetry.gpu.vram_used_mb !== null &&
                  telemetry.gpu.vram_total_mb !== null
                    ? `${(telemetry.gpu.vram_used_mb / 1024).toFixed(1)} / ${(
                        telemetry.gpu.vram_total_mb / 1024
                      ).toFixed(1)} GB`
                    : "VRAM —"}
                </div>
                <div className="text-[10px] text-zinc-500">VRAM</div>
              </div>
            </div>
          ) : (
            <span className="text-[11px] text-zinc-500">No NVIDIA sensor</span>
          )}
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-white/[0.06] bg-[#11131B] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
              <Network className="h-4 w-4" />
            </div>
            <div>
              <div className="text-[11px] text-zinc-500">Network Throughput</div>
              <div className="text-xs font-semibold text-white">
                Live Interface I/O
              </div>
            </div>
          </div>
          <div className="flex items-center gap-5 text-xs tabular-nums">
            <div className="flex items-center gap-1.5 text-cyan-300">
              <ArrowDown className="h-3.5 w-3.5" />
              <span>{formatBytes(telemetry.net_rx_bytes_per_sec)}/s</span>
            </div>
            <div className="flex items-center gap-1.5 text-violet-300">
              <ArrowUp className="h-3.5 w-3.5" />
              <span>{formatBytes(telemetry.net_tx_bytes_per_sec)}/s</span>
            </div>
          </div>
        </div>
      </div>

      {/* Middle Row: Per-Core Utilization + System/Power Info */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Per-Core Bars */}
        <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-white">
                Per-Core Load
              </h3>
            </div>
            <span className="text-xs text-zinc-500 tabular-nums">
              {telemetry.cpu_per_core.length} threads active
            </span>
          </div>

          <div className="grid grid-cols-2 gap-x-5 gap-y-2.5 sm:grid-cols-4">
            {telemetry.cpu_per_core.map((usage, idx) => (
              <div key={idx} className="space-y-1">
                <div className="flex items-center justify-between text-[11px] tabular-nums">
                  <span className="text-zinc-500">Core {idx}</span>
                  <span className="font-medium text-zinc-300">
                    {usage.toFixed(0)}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      usage > 85
                        ? "bg-rose-400"
                        : usage > 60
                        ? "bg-amber-400"
                        : "bg-cyan-400"
                    }`}
                    style={{ width: `${clampPercent(usage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Workstation & Power Info */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/[0.06] bg-[#11131B] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Monitor className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">Workstation</h3>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">OS</span>
              <span className="font-medium text-zinc-200">
                {telemetry.os_name} {telemetry.os_version}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-zinc-500">
                <Clock className="h-3.5 w-3.5" />
                Uptime
              </span>
              <span className="font-medium tabular-nums text-zinc-200">
                {formatUptime(telemetry.uptime_secs)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-zinc-500">
                <Thermometer className="h-3.5 w-3.5" />
                CPU Sensor
              </span>
              <span className="font-medium tabular-nums text-zinc-200">
                {telemetry.cpu_temp_c !== null
                  ? `${telemetry.cpu_temp_c.toFixed(1)} °C`
                  : "N/A (Vendor locked)"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-zinc-500">
                {telemetry.battery?.is_charging ? (
                  <BatteryCharging className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <BatteryFull className="h-3.5 w-3.5 text-cyan-400" />
                )}
                Power
              </span>
              <span className="font-medium tabular-nums text-zinc-200">
                {telemetry.battery
                  ? `${telemetry.battery.charge_percent}% • ${telemetry.battery.status_text}`
                  : "AC Desktop Power"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Quick Storage Overview */}
      <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">Mounted Volumes</h3>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <button
              onClick={() => onNavigate("analyzer")}
              className="text-cyan-400 hover:text-cyan-300 transition-colors"
            >
              Open Disk Analyzer →
            </button>
            <button
              onClick={() => onNavigate("partitions")}
              className="text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              Partition Manager →
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {volumes.map((vol) => {
            const usedPct =
              vol.total_bytes > 0
                ? (vol.used_bytes / vol.total_bytes) * 100
                : 0;
            return (
              <div
                key={vol.mount_point}
                className="rounded-xl border border-white/[0.05] bg-[#0D0F16] p-3.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 text-xs font-semibold text-cyan-300">
                      {vol.mount_point}
                    </span>
                    <span className="truncate text-xs font-medium text-zinc-200">
                      {vol.label || "Local Disk"}
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-500">
                    {vol.file_system}
                  </span>
                </div>

                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className={`h-full rounded-full ${
                      usedPct > 90
                        ? "bg-rose-400"
                        : usedPct > 78
                        ? "bg-amber-400"
                        : "bg-cyan-400"
                    }`}
                    style={{ width: `${clampPercent(usedPct)}%` }}
                  />
                </div>

                <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-400 tabular-nums">
                  <span>{formatBytes(vol.used_bytes)} used</span>
                  <span>
                    {formatBytes(vol.available_bytes)} free of{" "}
                    {formatBytes(vol.total_bytes)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
