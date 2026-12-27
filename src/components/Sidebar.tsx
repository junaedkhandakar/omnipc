import React from "react";
import {
  Activity,
  Cpu,
  HardDrive,
  Package,
  PieChart,
  Power,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import type { TabId } from "../types/omnipc";

interface SidebarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  healthScore: number | null;
  hostname: string;
}

const NAV_ITEMS: {
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "overview", label: "PC Health", icon: Activity },
  { id: "analyzer", label: "Disk Analyzer", icon: PieChart },
  { id: "partitions", label: "Partitions", icon: HardDrive },
  { id: "processes", label: "Processes", icon: Cpu },
  { id: "startup", label: "Startup & Services", icon: Power },
  { id: "apps", label: "Apps & Updates", icon: Package },
  { id: "toolkit", label: "System Toolkit", icon: Wrench },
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
      ? "text-blue-300"
      : healthScore >= 55
      ? "text-amber-300"
      : "text-rose-400";

  return (
    <aside className="glass-card flex h-full w-[74px] shrink-0 flex-col items-center justify-between rounded-[24px] py-4 select-none">
      {/* Top Brand Icon */}
      <div className="flex flex-col items-center gap-4">
        <div
          title={`OmniPC • ${hostname || "Windows"}`}
          className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500/30 to-indigo-500/15 ring-1 ring-blue-400/35 shadow-[0_0_24px_rgba(59,130,246,0.3)]"
        >
          <ShieldCheck className="h-5 w-5 text-blue-300" />
        </div>

        {/* Navigation Icons */}
        <nav className="mt-2 flex flex-col items-center gap-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                title={item.label}
                className={`group relative flex h-11 w-11 items-center justify-center rounded-2xl transition-all duration-200 ${
                  isActive
                    ? "bg-gradient-to-br from-blue-500/35 to-blue-600/20 text-white ring-1 ring-blue-400/45 shadow-[0_0_20px_rgba(59,130,246,0.35)]"
                    : "text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-100"
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] transition-transform duration-200 group-hover:scale-105 ${
                    isActive ? "text-blue-200" : ""
                  }`}
                />
                {/* Tooltip */}
                <span className="pointer-events-none absolute left-14 z-50 whitespace-nowrap rounded-xl border border-white/10 bg-[#0B1120]/95 px-2.5 py-1 text-[11px] font-medium text-zinc-100 opacity-0 shadow-xl backdrop-blur-md transition-opacity group-hover:opacity-100">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Mini Health Indicator */}
      <div className="flex flex-col items-center gap-2">
        <div
          title={`System Health: ${healthScore ?? "—"}%`}
          className="flex flex-col items-center rounded-2xl bg-white/[0.04] px-2.5 py-2 ring-1 ring-white/[0.07]"
        >
          <span className={`text-xs font-bold tabular-nums ${scoreColor}`}>
            {healthScore !== null ? `${healthScore}%` : "—"}
          </span>
          <span className="text-[9px] uppercase tracking-wider text-zinc-500">
            Core
          </span>
        </div>
      </div>
    </aside>
  );
};
