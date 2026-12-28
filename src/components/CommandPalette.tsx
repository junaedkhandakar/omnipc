import React, { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Activity,
  Cpu,
  Download,
  FileText,
  Flame,
  Globe,
  HardDrive,
  Package,
  PieChart,
  Power,
  RotateCw,
  Search,
  Settings,
  ShieldCheck,
  Terminal,
  Wrench,
  Zap,
} from "lucide-react";
import type { TabId } from "../types/omnipc";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: TabId) => void;
  onNotify: (msg: string) => void;
}

interface PaletteItem {
  id: string;
  label: string;
  group: "Navigate" | "Actions";
  icon: React.ComponentType<{ className?: string }>;
  run: () => void | Promise<void>;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onNavigate,
  onNotify,
}) => {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);

  const items: PaletteItem[] = useMemo(
    () => [
      { id: "nav-overview", label: "Go to Dashboard", group: "Navigate", icon: Activity, run: () => onNavigate("overview") },
      { id: "nav-analyzer", label: "Go to Disk Analyzer & Duplicates", group: "Navigate", icon: PieChart, run: () => onNavigate("analyzer") },
      { id: "nav-partitions", label: "Go to Partitions & Volumes", group: "Navigate", icon: HardDrive, run: () => onNavigate("partitions") },
      { id: "nav-processes", label: "Go to Process Monitor", group: "Navigate", icon: Cpu, run: () => onNavigate("processes") },
      { id: "nav-startup", label: "Go to Startup & Services", group: "Navigate", icon: Power, run: () => onNavigate("startup") },
      { id: "nav-apps", label: "Go to Apps & Winget Updates", group: "Navigate", icon: Package, run: () => onNavigate("apps") },
      { id: "nav-power", label: "Go to Power Tools (PATH, Wi-Fi, Hosts, Tasks)", group: "Navigate", icon: Terminal, run: () => onNavigate("power") },
      { id: "nav-toolkit", label: "Go to System Toolkit & Crash Logs", group: "Navigate", icon: Wrench, run: () => onNavigate("toolkit") },
      { id: "nav-settings", label: "Go to Settings & Auto-Update", group: "Navigate", icon: Settings, run: () => onNavigate("settings") },
      {
        id: "act-boost",
        label: "Run Game Boost (High Performance + DNS Flush)",
        group: "Actions",
        icon: Flame,
        run: async () => onNotify(await invoke<string>("run_game_boost")),
      },
      {
        id: "act-ram",
        label: "Optimize RAM (Trim User Working Sets)",
        group: "Actions",
        icon: Zap,
        run: async () => onNotify(await invoke<string>("optimize_ram_working_sets")),
      },
      {
        id: "act-dns",
        label: "Flush DNS Cache",
        group: "Actions",
        icon: Globe,
        run: async () =>
          onNotify(await invoke<string>("run_quick_tweak", { tweakId: "flush_dns" })),
      },
      {
        id: "act-explorer",
        label: "Restart Windows Explorer",
        group: "Actions",
        icon: RotateCw,
        run: async () =>
          onNotify(
            await invoke<string>("run_quick_tweak", { tweakId: "restart_explorer" })
          ),
      },
      {
        id: "act-restore",
        label: "Create Windows System Restore Point (UAC)",
        group: "Actions",
        icon: ShieldCheck,
        run: async () => onNotify(await invoke<string>("create_restore_point", {})),
      },
      {
        id: "act-report",
        label: "Export Diagnostic Report to Desktop",
        group: "Actions",
        icon: FileText,
        run: async () => {
          const p = await invoke<string>("export_health_report");
          onNotify(`Diagnostic report saved to ${p}`);
        },
      },
      {
        id: "act-update",
        label: "Check for OmniPC Updates",
        group: "Actions",
        icon: Download,
        run: () => onNavigate("settings"),
      },
    ],
    [onNavigate, onNotify]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((i) => Math.max(0, i - 1));
      } else if (e.key === "Enter" && filtered[activeIdx]) {
        e.preventDefault();
        const item = filtered[activeIdx];
        onClose();
        setQuery("");
        Promise.resolve(item.run()).catch((err) => onNotify(String(err)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, filtered, activeIdx, onClose, onNotify]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 pt-20 px-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-white/12 bg-[#121215]/95 shadow-2xl"
      >
        <div className="flex items-center gap-2.5 border-b border-white/[0.08] px-4 py-3">
          <Search className="h-4 w-4 text-zinc-400" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or jump to a view..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-zinc-500 focus:outline-none"
          />
          <kbd className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] text-zinc-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">
              No matching commands.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === activeIdx;
              return (
                <button
                  key={item.id}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    onClose();
                    setQuery("");
                    Promise.resolve(item.run()).catch((err) =>
                      onNotify(String(err))
                    );
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                    active
                      ? "bg-white/[0.1] text-white"
                      : "text-zinc-300 hover:bg-white/[0.05]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-3.5 w-3.5 text-zinc-400" />
                    <span>{item.label}</span>
                  </span>
                  <span className="text-[10px] text-zinc-500">{item.group}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
