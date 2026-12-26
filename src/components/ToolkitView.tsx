import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  Cpu,
  Globe,
  HardDrive,
  MonitorCog,
  RefreshCw,
  RotateCw,
  Wifi,
  Zap,
} from "lucide-react";
import type { HardwareExtras } from "../types/omnipc";

export const ToolkitView: React.FC = () => {
  const [extras, setExtras] = useState<HardwareExtras | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const loadExtras = async () => {
    setLoading(true);
    try {
      const data = await invoke<HardwareExtras>("get_hardware_extras");
      setExtras(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExtras();
  }, []);

  const runTweak = async (tweakId: string) => {
    try {
      const msg = await invoke<string>("run_quick_tweak", { tweakId });
      setFeedback({ ok: true, msg });
      if (tweakId.startsWith("power_")) {
        loadExtras();
      }
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    }
  };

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
              onClick={loadExtras}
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
          <div className="flex items-center gap-2">
            <Wifi className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-white">
              Active Network Adapters
            </h2>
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
            <div className="text-xs text-zinc-500">
              {loading ? "Scanning network adapters..." : "No active adapters"}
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <button
            onClick={() => runTweak("flush_dns")}
            className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-[#0D0F16] p-3.5 text-left hover:border-cyan-400/30 hover:bg-white/[0.03]"
          >
            <Globe className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
            <div>
              <div className="text-xs font-semibold text-zinc-100">
                Flush DNS Cache
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                Clear stale DNS entries (`ipconfig /flushdns`)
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
                Fix frozen taskbar, tray, or File Explorer shell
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
                High Performance Plan
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                Maximize CPU boost & responsiveness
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
                Balanced Power Plan
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500">
                Default adaptive power & performance
              </div>
            </div>
          </button>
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
