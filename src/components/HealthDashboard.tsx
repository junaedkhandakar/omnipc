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

const GlowingWaveChart: React.FC<{ data: number[] }> = ({ data }) => {
  const width = 420;
  const height = 74;
  const pts =
    data.length >= 2
      ? data
      : [18, 26, 22, 34, 28, 42, 31, 48, 36, 44, 30, 38];

  const coords = pts.map((val, idx) => {
    const x = (idx / Math.max(1, pts.length - 1)) * (width - 16) + 8;
    const y = height - (clampPercent(val) / 100) * (height - 20) - 10;
    return { x, y };
  });

  const linePoints = coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaPoints = `8,${height} ${linePoints} ${width - 8},${height}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-[74px] w-full overflow-visible"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id="waveArea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.0" />
        </linearGradient>
        <linearGradient id="waveLine" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#1d4ed8" />
          <stop offset="55%" stopColor="#60a5fa" />
          <stop offset="100%" stopColor="#a78bfa" />
        </linearGradient>
        <filter id="blueGlow" x="-20%" y="-40%" width="140%" height="180%">
          <feGaussianBlur stdDeviation="3.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <polygon points={areaPoints} fill="url(#waveArea)" />
      <polyline
        fill="none"
        stroke="url(#waveLine)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        filter="url(#blueGlow)"
        points={linePoints}
      />
      {coords
        .filter((_, idx) => idx % 4 === 0 || idx === coords.length - 1)
        .map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r="3"
            fill="#93c5fd"
            filter="url(#blueGlow)"
          />
        ))}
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

  const hour = now.getHours();
  const greeting =
    hour < 12 ? "Good Morning," : hour < 17 ? "Good Afternoon," : "Good Evening,";
  const timeStr = now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  const dateStr = now.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const dayStr = now.toLocaleDateString([], { weekday: "long" });

  const memPct =
    telemetry.mem_total_bytes > 0
      ? (telemetry.mem_used_bytes / telemetry.mem_total_bytes) * 100
      : 0;

  const totalDiskBytes = volumes.reduce((s, v) => s + v.total_bytes, 0);
  const usedDiskBytes = volumes.reduce((s, v) => s + v.used_bytes, 0);
  const storagePct =
    totalDiskBytes > 0 ? (usedDiskBytes / totalDiskBytes) * 100 : 0;

  const ringR = 46;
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
        <div className="glass-card flex items-center justify-between rounded-2xl px-4 py-2 text-xs text-blue-200">
          <span>{toast}</span>
          <button
            onClick={() => setToast(null)}
            className="text-zinc-400 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Row 1: Hero Greeting + Live Pulse & Workstation Card */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="glass-card flex flex-col justify-between rounded-[24px] p-5 lg:col-span-7">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-zinc-400">
                {greeting}
              </div>
              <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-white">
                {telemetry.hostname}
              </h1>
              <p className="mt-1 text-xs text-zinc-400">
                {telemetry.health_notes[0] || "All systems optimal."}
              </p>
            </div>
            <span className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1 text-xs font-medium tabular-nums text-zinc-200">
              {timeStr}
            </span>
          </div>

          <div className="mt-3">
            <GlowingWaveChart data={cpuHistory} />
          </div>
        </div>

        {/* Date / Power / Workstation Card */}
        <div className="glass-card flex flex-col justify-between rounded-[24px] p-5 lg:col-span-5">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-sm font-semibold text-white">{dateStr}</div>
              <div className="text-xs text-zinc-400">{dayStr}</div>
            </div>
            <span className="rounded-full bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-medium text-blue-300 ring-1 ring-blue-400/25">
              Up {formatUptime(telemetry.uptime_secs)}
            </span>
          </div>

          <div className="my-3 flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400/25 to-orange-500/15 ring-1 ring-amber-400/30">
              <BatteryCharging className="h-6 w-6 text-amber-300" />
            </div>
            <div>
              <div className="text-3xl font-bold tabular-nums text-white">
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

          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span className="truncate">
              {telemetry.os_name} {telemetry.os_version}
            </span>
            <span className="shrink-0 tabular-nums text-zinc-300">
              {(telemetry.cpu_freq_mhz / 1000).toFixed(2)} GHz
            </span>
          </div>
        </div>
      </div>

      {/* Row 2: System Health Ring + CPU / Game Boost Ring */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Health Score Card */}
        <div className="glass-card flex items-center justify-between rounded-[24px] p-5 lg:col-span-7">
          <div className="flex flex-col justify-between h-full space-y-4">
            <div>
              <div className="text-xs font-medium text-zinc-400">
                System Health
              </div>
              <div className="mt-2 text-4xl font-bold tabular-nums text-white">
                {telemetry.health_score}%
              </div>
              <div className="mt-1 text-xs text-blue-300">
                {telemetry.health_score >= 80
                  ? "Optimal Performance!"
                  : telemetry.health_score >= 55
                  ? "Moderate Load"
                  : "Needs Attention"}
              </div>
            </div>

            <div className="flex items-center gap-8 text-xs">
              <div>
                <div className="text-zinc-500">Memory Free</div>
                <div className="mt-0.5 text-base font-semibold tabular-nums text-white">
                  {formatBytes(telemetry.mem_available_bytes)}
                </div>
              </div>
              <div>
                <div className="text-zinc-500">Total RAM</div>
                <div className="mt-0.5 text-base font-semibold tabular-nums text-white">
                  {formatBytes(telemetry.mem_total_bytes)}
                </div>
              </div>
            </div>
          </div>

          <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
            <svg className="h-32 w-32 -rotate-90" viewBox="0 0 112 112">
              <defs>
                <linearGradient id="healthGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#38bdf8" />
                  <stop offset="50%" stopColor="#3b82f6" />
                  <stop offset="100%" stopColor="#a855f7" />
                </linearGradient>
              </defs>
              <circle
                cx="56"
                cy="56"
                r={ringR}
                fill="none"
                stroke="rgba(255,255,255,0.07)"
                strokeWidth="10"
              />
              <circle
                cx="56"
                cy="56"
                r={ringR}
                fill="none"
                stroke="url(#healthGrad)"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circ}
                strokeDashoffset={healthOffset}
                className="transition-all duration-500 drop-shadow-[0_0_10px_rgba(59,130,246,0.5)]"
              />
            </svg>
          </div>
        </div>

        {/* CPU Load & Game Boost Card */}
        <div className="glass-card flex flex-col items-center justify-between rounded-[24px] p-5 lg:col-span-5">
          <div className="flex w-full items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">
              CPU & Boost
            </span>
            <span className="truncate max-w-[170px] text-[11px] text-zinc-500">
              {telemetry.cpu_cores} Threads
            </span>
          </div>

          <div className="relative my-2 flex h-28 w-28 items-center justify-center">
            <svg className="h-28 w-28 -rotate-90" viewBox="0 0 112 112">
              <defs>
                <linearGradient id="amberGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#fbbf24" />
                  <stop offset="100%" stopColor="#f97316" />
                </linearGradient>
              </defs>
              <circle
                cx="56"
                cy="56"
                r={ringR}
                fill="none"
                stroke="rgba(255,255,255,0.07)"
                strokeWidth="9"
              />
              <circle
                cx="56"
                cy="56"
                r={ringR}
                fill="none"
                stroke="url(#amberGrad)"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={circ}
                strokeDashoffset={cpuOffset}
                className="transition-all duration-500 drop-shadow-[0_0_10px_rgba(249,115,22,0.45)]"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-bold tabular-nums text-white">
                {telemetry.cpu_usage.toFixed(0)}%
              </span>
              <span className="text-[10px] text-zinc-400">CPU Load</span>
            </div>
          </div>

          <button
            onClick={() =>
              runAction(() => invoke<string>("run_game_boost"))
            }
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600/80 to-indigo-600/80 px-5 py-1.5 text-xs font-semibold text-white ring-1 ring-blue-400/35 shadow-[0_0_18px_rgba(59,130,246,0.35)] hover:from-blue-500 hover:to-indigo-500"
          >
            <Flame className="h-3.5 w-3.5 text-amber-300" />
            Game Boost
          </button>
        </div>
      </div>

      {/* Row 3: Per-Core Vertical Pill Chart + Quick Shortcuts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Per-Core Pill Bars */}
        <div className="glass-card flex flex-col justify-between rounded-[24px] p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-300">
              Core Activity
            </span>
            <span className="text-[11px] text-zinc-500 tabular-nums">
              {telemetry.cpu_brand}
            </span>
          </div>

          <div className="flex h-28 items-end justify-between gap-2 pt-2">
            {telemetry.cpu_per_core.slice(0, 16).map((usage, idx) => {
              const hPct = Math.max(14, clampPercent(usage));
              return (
                <div
                  key={idx}
                  className="flex flex-1 flex-col items-center gap-1.5 h-full justify-end"
                  title={`Core ${idx}: ${usage.toFixed(0)}%`}
                >
                  <div className="relative flex h-full w-2.5 items-end rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="w-full rounded-full bg-gradient-to-t from-blue-600 via-blue-400 to-cyan-300 transition-all duration-300 shadow-[0_0_10px_rgba(59,130,246,0.5)]"
                      style={{ height: `${hPct}%` }}
                    />
                  </div>
                  <span className="text-[9px] tabular-nums text-zinc-500">
                    C{idx}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Quick Shortcuts Grid */}
        <div className="glass-card rounded-[24px] p-5 lg:col-span-5">
          <div className="mb-3 text-xs font-medium text-zinc-300">
            Shortcuts
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <button
              onClick={() => onNavigate("analyzer")}
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/[0.07] bg-white/[0.04] py-3 text-[11px] text-zinc-300 transition-all hover:bg-white/[0.09] hover:text-white"
            >
              <PieChart className="h-4 w-4 text-blue-300" />
              <span>Disk Map</span>
            </button>
            <button
              onClick={() => onNavigate("partitions")}
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/[0.07] bg-white/[0.04] py-3 text-[11px] text-zinc-300 transition-all hover:bg-white/[0.09] hover:text-white"
            >
              <HardDrive className="h-4 w-4 text-cyan-300" />
              <span>Partitions</span>
            </button>
            <button
              onClick={() =>
                runAction(() =>
                  invoke<string>("run_quick_tweak", { tweakId: "flush_dns" })
                )
              }
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/[0.07] bg-white/[0.04] py-3 text-[11px] text-zinc-300 transition-all hover:bg-white/[0.09] hover:text-white"
            >
              <Globe className="h-4 w-4 text-emerald-300" />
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
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/[0.07] bg-white/[0.04] py-3 text-[11px] text-zinc-300 transition-all hover:bg-white/[0.09] hover:text-white"
            >
              <RotateCw className="h-4 w-4 text-violet-300" />
              <span>Explorer</span>
            </button>
            <button
              onClick={() => onNavigate("toolkit")}
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/[0.07] bg-white/[0.04] py-3 text-[11px] text-zinc-300 transition-all hover:bg-white/[0.09] hover:text-white"
            >
              <Zap className="h-4 w-4 text-amber-300" />
              <span>Toolkit</span>
            </button>
            <button
              onClick={() =>
                runAction(async () => {
                  const p = await invoke<string>("export_health_report");
                  return `Report saved: ${p}`;
                })
              }
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/[0.07] bg-white/[0.04] py-3 text-[11px] text-zinc-300 transition-all hover:bg-white/[0.09] hover:text-white"
            >
              <FileText className="h-4 w-4 text-sky-300" />
              <span>Report</span>
            </button>
          </div>
        </div>
      </div>

      {/* Row 4: System Status Bars + GPU & Network */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="glass-card rounded-[24px] p-5 space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-300">
              System Status
            </span>
            <span className="text-[11px] text-zinc-400 tabular-nums">
              {volumes.length} Mounted Volumes
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-3">
              <span className="w-20 text-zinc-400">Storage</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-600 to-cyan-400"
                  style={{ width: `${clampPercent(storagePct)}%` }}
                />
              </div>
              <span className="w-12 text-right tabular-nums text-zinc-300">
                {storagePct.toFixed(0)}%
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="w-20 text-zinc-400">Memory</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-400"
                  style={{ width: `${clampPercent(memPct)}%` }}
                />
              </div>
              <span className="w-12 text-right tabular-nums text-zinc-300">
                {memPct.toFixed(0)}%
              </span>
            </div>

            {telemetry.gpu && (
              <div className="flex items-center gap-3">
                <span className="w-20 text-zinc-400">GPU</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300"
                    style={{
                      width: `${clampPercent(telemetry.gpu.usage_percent ?? 0)}%`,
                    }}
                  />
                </div>
                <span className="w-12 text-right tabular-nums text-zinc-300">
                  {(telemetry.gpu.usage_percent ?? 0).toFixed(0)}%
                </span>
              </div>
            )}
          </div>
        </div>

        {/* GPU + Live Network Card */}
        <div className="glass-card flex flex-col justify-between rounded-[24px] p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-300">
              <Gamepad2 className="h-4 w-4 text-blue-300" />
              <span className="truncate max-w-[200px]">
                {telemetry.gpu ? telemetry.gpu.name : "Graphics & Network"}
              </span>
            </div>
            {telemetry.gpu?.temp_c !== null && telemetry.gpu?.temp_c !== undefined && (
              <span className="text-xs tabular-nums text-amber-300">
                {telemetry.gpu.temp_c.toFixed(0)}°C
              </span>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 text-xs tabular-nums">
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
              <div className="flex items-center gap-1.5 text-zinc-400">
                <ArrowDown className="h-3.5 w-3.5 text-cyan-300" />
                <span>Download</span>
              </div>
              <div className="mt-1 text-base font-semibold text-white">
                {formatBytes(telemetry.net_rx_bytes_per_sec)}/s
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
              <div className="flex items-center gap-1.5 text-zinc-400">
                <ArrowUp className="h-3.5 w-3.5 text-violet-300" />
                <span>Upload</span>
              </div>
              <div className="mt-1 text-base font-semibold text-white">
                {formatBytes(telemetry.net_tx_bytes_per_sec)}/s
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
