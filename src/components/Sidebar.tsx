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
  return (
    <aside className="flex h-full w-56 shrink-0 flex-col justify-between border-r border-white/[0.06] bg-[#0d0e13] px-3 py-4 select-none">
      <div>
        {/* Brand */}
        <div className="mb-6 flex items-center gap-2.5 px-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#38BDF8]/15 text-[#38BDF8]">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold tracking-tight text-white">
                OmniPC
              </span>
              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                v0.2
              </span>
            </div>
            <p className="truncate text-[11px] text-zinc-500">
              {hostname || "Workstation"}
            </p>
          </div>
        </div>

        {/* Navigation */}
        <nav className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors ${
                  isActive
                    ? "bg-[#38BDF8]/12 text-[#38BDF8]"
                    : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? "text-[#38BDF8]" : "text-zinc-500"
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer Health Status */}
      <div className="border-t border-white/[0.06] pt-3">
        <div className="flex items-center justify-between rounded-lg bg-[#12141a] px-3 py-2.5 border border-white/[0.06]">
          <div>
            <div className="text-[11px] text-zinc-500">Health Score</div>
            <div className="text-sm font-semibold tabular-nums text-white">
              {healthScore !== null ? `${healthScore} / 100` : "—"}
            </div>
          </div>
          <span
            className={`h-2 w-2 rounded-full ${
              healthScore === null
                ? "bg-zinc-600"
                : healthScore >= 80
                ? "bg-[#38BDF8]"
                : healthScore >= 55
                ? "bg-amber-400"
                : "bg-rose-400"
            }`}
          />
        </div>
      </div>
    </aside>
  );
};
