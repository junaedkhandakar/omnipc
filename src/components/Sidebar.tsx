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
  Terminal,
  Wrench,
} from "lucide-react";
import type { TabId } from "../types/omnipc";

interface SidebarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  healthScore: number | null;
  hostname: string;
  volumeCount: number;
  updateAvailable: boolean;
}

const NAV_GROUPS: {
  heading: string;
  items: {
    id: TabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: (p: {
      healthScore: number | null;
      volumeCount: number;
      updateAvailable: boolean;
    }) => string | null;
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
      { id: "power", label: "Power Tools", icon: Terminal },
      { id: "toolkit", label: "System Toolkit", icon: Wrench },
      {
        id: "settings",
        label: "Settings",
        icon: Settings,
        badge: ({ updateAvailable }) => (updateAvailable ? "New" : null),
      },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  healthScore,
  hostname,
  volumeCount,
  updateAvailable,
}) => {
  return (
    <aside className="dark-glass-panel flex h-full w-56 shrink-0 flex-col justify-between rounded-2xl px-3 py-4 select-none">
      <div className="space-y-5 overflow-y-auto">
        {/* Clean Brand Header */}
        <div className="flex items-center gap-2.5 px-1.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white ring-1 ring-white/15">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold tracking-tight text-white">
                OmniPC
              </span>
              <span className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                v0.4
              </span>
            </div>
            <div className="truncate text-[11px] text-zinc-500">
              {hostname || "Workstation"}
            </div>
          </div>
        </div>

        {/* Grouped Navigation */}
        {NAV_GROUPS.map((group) => (
          <div key={group.heading} className="space-y-0.5">
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              {group.heading}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const badgeText = item.badge?.({
                healthScore,
                volumeCount,
                updateAvailable,
              });
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-colors ${
                    isActive
                      ? "bg-white/[0.1] text-white ring-1 ring-white/[0.12]"
                      : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? "text-white" : "text-zinc-500"
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {badgeText && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white/[0.08] px-1.5 text-[10px] font-semibold tabular-nums text-zinc-300">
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
      <div className="border-t border-white/[0.07] px-1.5 pt-3">
        <div className="flex items-center justify-between text-[11px] text-zinc-500">
          <span>System Health</span>
          <span className="font-semibold tabular-nums text-zinc-200">
            {healthScore !== null ? `${healthScore}%` : "—"}
          </span>
        </div>
      </div>
    </aside>
  );
};
