import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Cpu,
  FileText,
  Flame,
  Globe,
  HardDrive,
  MonitorCog,
  Network,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Wifi,
  Wrench,
  Zap,
} from "lucide-react";
import type {
  BatteryHealthReport,
  DnsBenchmarkItem,
  HardwareExtras,
  HardwareSpecSheet,
  SystemDiagnosticsBundle,
  SystemEventItem,
  TcpConnectionItem,
} from "../types/omnipc";

export const ToolkitView: React.FC = () => {
  const [extras, setExtras] = useState<HardwareExtras | null>(null);
  const [dnsResults, setDnsResults] = useState<DnsBenchmarkItem[]>([]);
  const [connections, setConnections] = useState<TcpConnectionItem[]>([]);
  const [connFilter, setConnFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [benchingDns, setBenchingDns] = useState(false);
  const [batteryHealth, setBatteryHealth] = useState<BatteryHealthReport | null>(
    null
  );
  const [sysDiag, setSysDiag] = useState<SystemDiagnosticsBundle | null>(null);
  const [specSheet, setSpecSheet] = useState<HardwareSpecSheet | null>(null);
  const [critEvents, setCritEvents] = useState<SystemEventItem[]>([]);
  const [repairBusy, setRepairBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const loadAll = async () => {
    setLoading(true);
    try {
      const [hw, conns, batt, diag, specs, events] = await Promise.all([
        invoke<HardwareExtras>("get_hardware_extras"),
        invoke<TcpConnectionItem[]>("get_active_connections"),
        invoke<BatteryHealthReport | null>("get_battery_health_report"),
        invoke<SystemDiagnosticsBundle>("get_driver_issues_and_updates"),
        invoke<HardwareSpecSheet>("get_hardware_spec_sheet").catch(() => null),
        invoke<SystemEventItem[]>("get_critical_events").catch(() => []),
      ]);
      setExtras(hw);
      setConnections(conns);
      setBatteryHealth(batt);
      setSysDiag(diag);
      setSpecSheet(specs);
      setCritEvents(events);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  const handleOptimizeRam = async () => {
    try {
      const msg = await invoke<string>("optimize_ram_working_sets");
      setFeedback({ ok: true, msg });
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    }
  };

  const handleRestorePoint = async () => {
    try {
      const msg = await invoke<string>("create_restore_point", {
        description: "OmniPC Snapshot",
      });
      setFeedback({ ok: true, msg });
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    }
  };

  const handleRepair = async (mode: "sfc" | "dism_check" | "dism_restore") => {
    setRepairBusy(mode);
    setFeedback(null);
    try {
      const msg = await invoke<string>("run_system_repair", { mode });
      setFeedback({ ok: true, msg });
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    } finally {
      setRepairBusy(null);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const runTweak = async (tweakId: string) => {
    try {
      const msg = await invoke<string>("run_quick_tweak", { tweakId });
      setFeedback({ ok: true, msg });
      if (tweakId.startsWith("power_")) {
        loadAll();
      }
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    }
  };

  const handleGameBoost = async () => {
    try {
      const msg = await invoke<string>("run_game_boost");
      setFeedback({ ok: true, msg });
      loadAll();
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    }
  };

  const handleExportReport = async () => {
    try {
      const path = await invoke<string>("export_health_report");
      setFeedback({ ok: true, msg: `Diagnostic report saved to ${path}` });
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    }
  };

  const handleDnsBench = async () => {
    setBenchingDns(true);
    try {
      const res = await invoke<DnsBenchmarkItem[]>("benchmark_dns");
      setDnsResults(res);
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    } finally {
      setBenchingDns(false);
    }
  };

  const filteredConns = connections.filter((c) => {
    const q = connFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      c.process_name.toLowerCase().includes(q) ||
      String(c.local_port).includes(q) ||
      c.remote_address.includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-3.5 py-2 text-xs ${
            feedback.ok
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          <span>{feedback.msg}</span>
          <button
            onClick={() => setFeedback(null)}
            className="text-zinc-400 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Hero Action Bar: Game Boost + Export Report */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#12141a] p-4">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Performance & Diagnostics
          </h2>
          <p className="text-xs text-zinc-400">
            1-click Game Boost or export a full hardware & SMART report to your
            Desktop.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleGameBoost}
            className="flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200"
          >
            <Flame className="h-3.5 w-3.5" />
            Game Boost
          </button>
          <button
            onClick={handleOptimizeRam}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0D0F16] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.06]"
          >
            <Zap className="h-3.5 w-3.5 text-zinc-300" />
            Optimize RAM
          </button>
          <button
            onClick={handleRestorePoint}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0D0F16] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.06]"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Restore Point
          </button>
          <button
            onClick={handleExportReport}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0D0F16] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.06]"
          >
            <FileText className="h-3.5 w-3.5 text-zinc-300" />
            Export Report
          </button>
        </div>
      </div>

      {/* Hardware Extras: GPU + Network */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-cyan-400" />
              <h2 className="text-sm font-semibold text-white">
                Graphics & Power Profile
              </h2>
            </div>
            <button
              onClick={loadAll}
              className="text-zinc-400 hover:text-zinc-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">GPU</span>
              <span className="font-medium text-zinc-200">
                {extras?.gpu_name || "Detecting..."}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">Reported Adapter RAM</span>
              <span className="font-medium tabular-nums text-zinc-200">
                {extras?.gpu_vram_mb ? `${extras.gpu_vram_mb} MB` : "Shared / Dynamic"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-500">Active Power Plan</span>
              <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 font-medium text-cyan-300">
                {extras?.power_plan || "Balanced"}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wifi className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-white">
                Active Network & DNS Benchmark
              </h2>
            </div>
            <button
              disabled={benchingDns}
              onClick={handleDnsBench}
              className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-cyan-300 hover:bg-white/[0.05] disabled:opacity-50"
            >
              {benchingDns ? "Pinging..." : "Test DNS"}
            </button>
          </div>

          {extras?.network_adapters.length ? (
            <div className="space-y-2">
              {extras.network_adapters.map((net) => (
                <div
                  key={net.name}
                  className="flex items-center justify-between rounded-xl border border-white/[0.05] bg-[#0D0F16] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-zinc-200">{net.name}</div>
                    <div className="text-[11px] text-zinc-500">
                      {net.link_speed}
                    </div>
                  </div>
                  <span className="font-mono text-cyan-300">{net.ip_address}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-zinc-500">No active adapters</div>
          )}

          {dnsResults.length > 0 && (
            <div className="grid grid-cols-3 gap-2 pt-1">
              {dnsResults.map((d) => (
                <div
                  key={d.ip}
                  className="rounded-lg border border-white/[0.05] bg-[#0D0F16] p-2 text-center text-[11px]"
                >
                  <div className="font-medium text-zinc-300">{d.provider}</div>
                  <div className="text-cyan-300 tabular-nums">
                    {d.latency_ms !== null ? `${d.latency_ms} ms` : "Timeout"}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick System Actions */}
      <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-semibold text-white">
            One-Click System Tweaks
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button
            onClick={() => runTweak("flush_dns")}
            className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-[#0D0F16] p-3.5 text-left hover:border-cyan-400/30 hover:bg-white/[0.03]"
          >
            <Globe className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
            <div>
              <div className="text-xs font-semibold text-zinc-100">
                Flush DNS
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                Clear DNS cache
              </div>
            </div>
          </button>

          <button
            onClick={() => runTweak("restart_explorer")}
            className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-[#0D0F16] p-3.5 text-left hover:border-cyan-400/30 hover:bg-white/[0.03]"
          >
            <RotateCw className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
            <div>
              <div className="text-xs font-semibold text-zinc-100">
                Restart Explorer
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                Reload taskbar & shell
              </div>
            </div>
          </button>

          <button
            onClick={() => runTweak("power_high")}
            className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-[#0D0F16] p-3.5 text-left hover:border-cyan-400/30 hover:bg-white/[0.03]"
          >
            <Zap className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <div className="text-xs font-semibold text-zinc-100">
                High Performance
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                Unlock & activate
              </div>
            </div>
          </button>

          <button
            onClick={() => runTweak("power_balanced")}
            className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-[#0D0F16] p-3.5 text-left hover:border-cyan-400/30 hover:bg-white/[0.03]"
          >
            <Activity className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <div className="text-xs font-semibold text-zinc-100">
                Balanced Plan
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                Adaptive battery
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Active TCP Ports & Connections */}
      <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Network className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">
              Active TCP Ports & Connections ({filteredConns.length})
            </h2>
          </div>
          <input
            type="text"
            value={connFilter}
            onChange={(e) => setConnFilter(e.target.value)}
            placeholder="Filter by process or port..."
            className="rounded-xl border border-white/[0.08] bg-[#0D0F16] px-3 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400/50 focus:outline-none"
          />
        </div>

        <div className="max-h-60 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-white/[0.06] bg-[#11131B] text-zinc-500">
              <tr>
                <th className="py-2 pr-3 font-medium">Process</th>
                <th className="py-2 px-3 font-medium">PID</th>
                <th className="py-2 px-3 font-medium">Local</th>
                <th className="py-2 px-3 font-medium">Remote</th>
                <th className="py-2 pl-3 font-medium text-right">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {filteredConns.slice(0, 60).map((c, idx) => (
                <tr key={idx} className="hover:bg-white/[0.02]">
                  <td className="py-1.5 pr-3 font-medium text-zinc-200">
                    {c.process_name}
                  </td>
                  <td className="py-1.5 px-3 tabular-nums text-zinc-400">
                    {c.pid}
                  </td>
                  <td className="py-1.5 px-3 font-mono text-[11px] text-cyan-300">
                    {c.local_address}:{c.local_port}
                  </td>
                  <td className="py-1.5 px-3 font-mono text-[11px] text-zinc-400">
                    {c.remote_address}:{c.remote_port}
                  </td>
                  <td className="py-1.5 pl-3 text-right">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        c.state === "Established"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-zinc-800 text-zinc-400"
                      }`}
                    >
                      {c.state}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Battery Wear & System Repair */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <BatteryCharging className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-white">
              Battery Health & Wear
            </h2>
          </div>
          {batteryHealth ? (
            <div className="grid grid-cols-2 gap-3 text-xs tabular-nums">
              <div className="rounded-xl border border-white/[0.06] bg-[#0D0F16] p-3">
                <div className="text-zinc-500">Wear Level</div>
                <div className="mt-1 text-lg font-semibold text-white">
                  {batteryHealth.wear_percent.toFixed(1)}%
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-[#0D0F16] p-3">
                <div className="text-zinc-500">Cycle Count</div>
                <div className="mt-1 text-lg font-semibold text-white">
                  {batteryHealth.cycle_count ?? "—"}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-[#0D0F16] p-3">
                <div className="text-zinc-500">Design Capacity</div>
                <div className="mt-1 font-medium text-zinc-200">
                  {(batteryHealth.design_capacity_mwh / 1000).toFixed(1)} Wh
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-[#0D0F16] p-3">
                <div className="text-zinc-500">Full Charge</div>
                <div className="mt-1 font-medium text-zinc-200">
                  {(batteryHealth.full_charge_capacity_mwh / 1000).toFixed(1)} Wh
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-zinc-500">
              No battery report available (Desktop AC or unavailable).
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-zinc-300" />
            <h2 className="text-sm font-semibold text-white">
              Windows Integrity & Driver Check
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              disabled={repairBusy !== null}
              onClick={() => handleRepair("dism_check")}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0D0F16] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] disabled:opacity-40"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              {repairBusy === "dism_check" ? "Running..." : "DISM CheckHealth"}
            </button>
            <button
              disabled={repairBusy !== null}
              onClick={() => handleRepair("sfc")}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0D0F16] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] disabled:opacity-40"
            >
              <Wrench className="h-3.5 w-3.5 text-zinc-300" />
              {repairBusy === "sfc" ? "Scanning..." : "SFC /scannow"}
            </button>
            <button
              disabled={repairBusy !== null}
              onClick={() => handleRepair("dism_restore")}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0D0F16] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] disabled:opacity-40"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
              {repairBusy === "dism_restore" ? "Restoring..." : "DISM RestoreHealth"}
            </button>
          </div>

          {sysDiag && (
            <div className="space-y-1.5 pt-1 text-xs">
              <div className="flex items-center justify-between text-zinc-400">
                <span>Device Driver Issues</span>
                {sysDiag.driver_issues.length === 0 ? (
                  <span className="text-emerald-400">All devices OK</span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-400">
                    <AlertTriangle className="h-3 w-3" />
                    {sysDiag.driver_issues.length} issue(s)
                  </span>
                )}
              </div>
              {sysDiag.driver_issues.slice(0, 3).map((d, i) => (
                <div
                  key={i}
                  className="truncate rounded-lg bg-[#0D0F16] px-2.5 py-1 text-[11px] text-amber-300"
                >
                  {d.name} ({d.status})
                </div>
              ))}
              {sysDiag.recent_updates.length > 0 && (
                <div className="text-[11px] text-zinc-500">
                  Latest Update: {sysDiag.recent_updates[0].hotfix_id} (
                  {sysDiag.recent_updates[0].installed_on})
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Hardware Spec Sheet & Crash/Event Log */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-zinc-300" />
            <h2 className="text-sm font-semibold text-white">
              Hardware Spec Sheet
            </h2>
          </div>
          {specSheet ? (
            <div className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500">System Model</span>
                <span className="truncate font-medium text-zinc-200">
                  {specSheet.system_model}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500">Motherboard</span>
                <span className="truncate font-medium text-zinc-200">
                  {specSheet.motherboard}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500">BIOS</span>
                <span className="font-mono text-zinc-300">
                  {specSheet.bios_version}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500">Memory Config</span>
                <span className="tabular-nums text-zinc-200">
                  {specSheet.ram_sticks}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500">OS Build</span>
                <span className="tabular-nums text-zinc-300">
                  {specSheet.os_build} ({specSheet.architecture})
                </span>
              </div>
            </div>
          ) : (
            <div className="text-xs text-zinc-500">Loading hardware specs...</div>
          )}
        </div>

        <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <h2 className="text-sm font-semibold text-white">
                Recent System Crashes & Errors ({critEvents.length})
              </h2>
            </div>
          </div>
          <div className="max-h-44 space-y-1.5 overflow-auto text-xs">
            {critEvents.length === 0 ? (
              <div className="text-zinc-500">
                No recent critical system errors found.
              </div>
            ) : (
              critEvents.slice(0, 12).map((ev, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-white/[0.05] bg-[#0D0F16] px-3 py-2"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span
                      className={
                        ev.level === "Critical"
                          ? "font-semibold text-rose-400"
                          : "font-medium text-amber-400"
                      }
                    >
                      {ev.level} • {ev.provider} (#{ev.event_id})
                    </span>
                    <span className="tabular-nums text-zinc-500">
                      {ev.time_created}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-zinc-400">
                    {ev.message}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Windows Admin Tools */}
      <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <MonitorCog className="h-4 w-4 text-cyan-400" />
          <h2 className="text-sm font-semibold text-white">
            Windows Native Utilities
          </h2>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {[
            { id: "open_diskmgmt", label: "Disk Management", icon: HardDrive },
            { id: "open_devmgmt", label: "Device Manager", icon: Cpu },
            { id: "open_resmon", label: "Resource Monitor", icon: Activity },
            { id: "open_eventvwr", label: "Event Viewer", icon: MonitorCog },
          ].map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                onClick={() => runTweak(tool.id)}
                className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0D0F16] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-cyan-400/30 hover:bg-white/[0.05]"
              >
                <Icon className="h-3.5 w-3.5 text-cyan-400" />
                {tool.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
