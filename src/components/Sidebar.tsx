import React from "react";
import {
  Activity,
  Cpu,
  HardDrive,
  Package,
  PieChart,
  Power,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import type { TabId } from "../types/omnipc";

interface SidebarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  healthScore: number | null;
  hostname: string;
}

const NAV_ITEMS: { id: TabId; label: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }[] = [
  {
    id: "overview",
    label: "PC Health",
    subtitle: "CPU, RAM & Telemetry",
    icon: Activity,
  },
  {
    id: "analyzer",
    label: "Disk Analyzer",
    subtitle: "Treemap, Sunburst & SMART",
    icon: PieChart,
  },
  {
    id: "partitions",
    label: "Partitions",
    subtitle: "Volumes & UAC Manager",
    icon: HardDrive,
  },
  {
    id: "processes",
    label: "Processes",
    subtitle: "Live Tasks & Memory",
    icon: Cpu,
  },
  {
    id: "startup",
    label: "Startup & Services",
    subtitle: "Boot Apps & Services",
    icon: Power,
  },
  {
    id: "apps",
    label: "Apps & Updates",
    subtitle: "Uninstaller & Winget",
    icon: Package,
  },
  {
    id: "toolkit",
    label: "System Toolkit",
    subtitle: "Ports, DNS & Tweaks",
    icon: Wrench,
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  healthScore,
  hostname,
}) => {
  const scoreColor =
    healthScore === null
      ? "text-zinc-400"
      : healthScore >= 80
      ? "text-emerald-400"
      : healthScore >= 55
      ? "text-amber-400"
      : "text-rose-400";

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-white/[0.06] bg-[#0C0E14] px-3 py-4 select-none">
      {/* Brand Header */}
      <div className="mb-6 flex items-center gap-3 px-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-sky-500/10 ring-1 ring-cyan-400/30 shadow-[0_0_20px_rgba(34,211,238,0.15)]">
          <ShieldCheck className="h-5 w-5 text-cyan-400" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-base font-semibold tracking-tight text-white">
              OmniPC
            </span>
            <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300 ring-1 ring-cyan-400/20">
              v0.1
            </span>
          </div>
          <p className="truncate text-[11px] text-zinc-500">
            {hostname || "Windows Workstation"}
          </p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all ${
                isActive
                  ? "bg-cyan-500/12 text-white ring-1 ring-cyan-400/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                  : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 transition-colors ${
                  isActive ? "text-cyan-400" : "text-zinc-500 group-hover:text-zinc-300"
                }`}
              />
              <div className="min-w-0">
                <div className="text-sm font-medium leading-tight">{item.label}</div>
                <div className="truncate text-[11px] text-zinc-500">{item.subtitle}</div>
              </div>
            </button>
          );
        })}
      </nav>

      {/* Bottom Status & Omni Suite Badge */}
      <div className="mt-4 space-y-2 border-t border-white/[0.06] pt-3">
        <div className="flex items-center justify-between rounded-xl bg-[#11131B] px-3 py-2.5 ring-1 ring-white/[0.05]">
          <div>
            <div className="text-[11px] text-zinc-500">System Health</div>
            <div className={`text-sm font-semibold tabular-nums ${scoreColor}`}>
              {healthScore !== null ? `${healthScore} / 100` : "Measuring..."}
            </div>
          </div>
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              healthScore === null
                ? "bg-zinc-600"
                : healthScore >= 80
                ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                : healthScore >= 55
                ? "bg-amber-400 shadow-[0_0_8px_#fbbf24]"
                : "bg-rose-400 shadow-[0_0_8px_#fb7185]"
            }`}
          />
        </div>

        <div className="flex items-center gap-2 px-2 py-1 text-[11px] text-zinc-500">
          <Sparkles className="h-3.5 w-3.5 text-cyan-400/70" />
          <span>Omni Suite • Lightweight Core</span>
        </div>
      </div>
    </aside>
  );
};
