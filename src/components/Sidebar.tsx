import React from "react";
import {
  Activity,
  Cpu,
  HardDrive,
  Package,
  PieChart,
  Power,
  Settings,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import type { TabId } from "../types/omnipc";

interface SidebarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  healthScore: number | null;
  hostname: string;
  volumeCount: number;
}

const RAIL_ICONS: {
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
];

const NAV_GROUPS: {
  heading: string;
  items: {
    id: TabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: (p: { healthScore: number | null; volumeCount: number }) => string | null;
  }[];
}[] = [
  {
    heading: "Monitor",
    items: [
      {
        id: "overview",
        label: "Dashboard",
        icon: Activity,
        badge: ({ healthScore }) =>
          healthScore !== null ? `${healthScore}` : null,
      },
      { id: "processes", label: "Processes", icon: Cpu },
    ],
  },
  {
    heading: "Storage",
    items: [
      { id: "analyzer", label: "Disk Analyzer", icon: PieChart },
      {
        id: "partitions",
        label: "Partitions",
        icon: HardDrive,
        badge: ({ volumeCount }) => (volumeCount > 0 ? `${volumeCount}` : null),
      },
    ],
  },
  {
    heading: "System",
    items: [
      { id: "startup", label: "Startup & Services", icon: Power },
      { id: "apps", label: "Apps & Updates", icon: Package },
      { id: "toolkit", label: "System Toolkit", icon: Wrench },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  healthScore,
  hostname,
  volumeCount,
}) => {
  return (
    <div className="flex h-full shrink-0 gap-3 select-none">
      {/* Far-left Dark Charcoal Tactile Icon Rail */}
      <div className="flex h-full w-13 flex-col items-center justify-between rounded-2xl bg-[#202124] py-3 shadow-[0_10px_24px_rgba(0,0,0,0.18)]">
        <div className="flex flex-col items-center gap-2">
          <div
            title="OmniPC"
            className="mb-1 flex h-9 w-9 items-center justify-center rounded-xl text-zinc-200"
          >
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="h-px w-6 bg-white/10" />
          {RAIL_ICONS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                title={item.label}
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all ${
                  isActive
                    ? "bg-[#34363b] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
                    : "text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
                }`}
              >
                <Icon className="h-4 w-4" />
              </button>
            );
          })}
        </div>

        <button
          onClick={() => onSelectTab("toolkit")}
          title="System Toolkit"
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all ${
            activeTab === "toolkit"
              ? "bg-[#34363b] text-white"
              : "text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
          }`}
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>

      {/* Secondary Light Architectural Navigation Column */}
      <aside className="stone-shell flex h-full w-60 flex-col justify-between rounded-2xl px-3.5 py-4">
        <div className="space-y-5 overflow-y-auto">
          {/* Profile / Workstation Header */}
          <div className="flex items-center gap-3 px-1">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#202124] text-xs font-semibold text-white">
              {(hostname || "PC").slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-[#1C1D1F]">
                {hostname || "Workstation"}
              </div>
              <div className="truncate text-[11px] text-[#6B6D72]">
                OmniPC • Local Core
              </div>
            </div>
          </div>

          {/* Grouped Navigation */}
          {NAV_GROUPS.map((group) => (
            <div key={group.heading} className="space-y-1">
              <div className="px-2 text-[11px] font-medium text-[#7A7C81]">
                {group.heading}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                const badgeText = item.badge?.({ healthScore, volumeCount });
                return (
                  <button
                    key={item.id}
                    onClick={() => onSelectTab(item.id)}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-all ${
                      isActive
                        ? "stone-active-pill text-[#1C1D1F]"
                        : "text-[#484A4F] hover:bg-black/[0.04] hover:text-[#1C1D1F]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="h-4 w-4 shrink-0 text-[#484A4F]" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {badgeText && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-black/[0.06] px-1.5 text-[10px] font-semibold tabular-nums text-[#525459]">
                        {badgeText}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Bottom Summary */}
        <div className="border-t border-black/[0.07] pt-3 px-1">
          <div className="flex items-center justify-between text-[11px] text-[#6B6D72]">
            <span>System Health</span>
            <span className="font-semibold tabular-nums text-[#1C1D1F]">
              {healthScore !== null ? `${healthScore}%` : "—"}
            </span>
          </div>
        </div>
      </aside>
    </div>
  );
};
