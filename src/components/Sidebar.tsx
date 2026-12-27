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
  volumeCount: number;
}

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
    <aside className="stone-shell flex h-full w-60 shrink-0 flex-col justify-between rounded-2xl px-3.5 py-4 select-none">
      <div className="space-y-5 overflow-y-auto">
        {/* Clean Single Header */}
        <div className="flex items-center gap-3 px-1.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#202124] text-white shadow-sm">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold tracking-tight text-[#1C1D1F]">
                OmniPC
              </span>
              <span className="rounded bg-black/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-[#525459]">
                v0.2
              </span>
            </div>
            <div className="truncate text-[11px] text-[#6B6D72]">
              {hostname || "Workstation"}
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
                      : "text-[#484A4F] hover:bg-black/[0.045] hover:text-[#1C1D1F]"
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? "text-[#1C1D1F]" : "text-[#6B6D72]"
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {badgeText && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-black/[0.06] px-1.5 text-[10px] font-semibold tabular-nums text-[#484A4F]">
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
      <div className="border-t border-black/[0.07] pt-3 px-1.5">
        <div className="flex items-center justify-between text-[11px] text-[#6B6D72]">
          <span>System Health</span>
          <span className="font-semibold tabular-nums text-[#1C1D1F]">
            {healthScore !== null ? `${healthScore}%` : "—"}
          </span>
        </div>
      </div>
    </aside>
  );
};
