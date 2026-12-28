import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Search } from "lucide-react";
import "./App.css";
import { Sidebar } from "./components/Sidebar";
import { HealthDashboard } from "./components/HealthDashboard";
import { CommandPalette } from "./components/CommandPalette";
import type {
  AppSettings,
  LogicalVolumeSummary,
  SystemTelemetry,
  TabId,
  UpdateCheckResult,
} from "./types/omnipc";

const DiskAnalyzerView = lazy(() =>
  import("./components/DiskAnalyzerView").then((m) => ({
    default: m.DiskAnalyzerView,
  }))
);
const PartitionsView = lazy(() =>
  import("./components/PartitionsView").then((m) => ({
    default: m.PartitionsView,
  }))
);
const ProcessesView = lazy(() =>
  import("./components/ProcessesView").then((m) => ({
    default: m.ProcessesView,
  }))
);
const StartupView = lazy(() =>
  import("./components/StartupView").then((m) => ({
    default: m.StartupView,
  }))
);
const AppsView = lazy(() =>
  import("./components/AppsView").then((m) => ({
    default: m.AppsView,
  }))
);
const PowerToolsView = lazy(() =>
  import("./components/PowerToolsView").then((m) => ({
    default: m.PowerToolsView,
  }))
);
const ToolkitView = lazy(() =>
  import("./components/ToolkitView").then((m) => ({
    default: m.ToolkitView,
  }))
);
const SettingsView = lazy(() =>
  import("./components/SettingsView").then((m) => ({
    default: m.SettingsView,
  }))
);

const DEFAULT_SETTINGS: AppSettings = {
  launch_at_startup: false,
  minimize_to_tray: false,
  check_updates_on_launch: true,
  telemetry_interval_ms: 1500,
  accent_color: "#38BDF8",
  acrylic_enabled: true,
};

function App() {
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [memHistory, setMemHistory] = useState<number[]>([]);
  const [volumes, setVolumes] = useState<LogicalVolumeSummary[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [globalToast, setGlobalToast] = useState<string | null>(null);

  const fetchVolumes = useCallback(async () => {
    try {
      const list = await invoke<LogicalVolumeSummary[]>("get_logical_volumes");
      setVolumes(list);
    } catch {
      // ignore
    }
  }, []);

  // Load persisted settings & optional startup update check
  useEffect(() => {
    invoke<AppSettings>("get_app_settings")
      .then((loaded) => {
        setSettings(loaded);
        if (loaded.check_updates_on_launch) {
          invoke<UpdateCheckResult>("check_for_update")
            .then(setUpdateInfo)
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, []);

  // Global Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Live telemetry polling respecting user interval
  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const data = await invoke<SystemTelemetry>("get_system_telemetry");
        if (!active) return;
        setTelemetry(data);
        setCpuHistory((prev) => [...prev.slice(-29), data.cpu_usage]);
        const memPct =
          data.mem_total_bytes > 0
            ? (data.mem_used_bytes / data.mem_total_bytes) * 100
            : 0;
        setMemHistory((prev) => [...prev.slice(-29), memPct]);
      } catch {
        // ignore
      }
    };

    poll();
    fetchVolumes();
    const intervalMs = Math.max(800, settings.telemetry_interval_ms || 1500);
    const id = setInterval(poll, intervalMs);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [fetchVolumes, settings.telemetry_interval_ms]);

  const handleUpdateSettings = async (next: AppSettings) => {
    setSettings(next);
    try {
      const saved = await invoke<AppSettings>("save_app_settings", {
        settings: next,
      });
      setSettings(saved);
    } catch (e) {
      setGlobalToast(String(e));
    }
  };

  const showToast = useCallback((msg: string) => {
    setGlobalToast(msg);
    setTimeout(() => setGlobalToast(null), 4000);
  }, []);

  return (
    <div
      className="flex h-screen w-screen gap-3 overflow-hidden bg-[#06070a]/70 p-3 text-zinc-100"
      style={{ ["--omni-accent" as string]: settings.accent_color }}
    >
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        healthScore={telemetry?.health_score ?? null}
        hostname={telemetry?.hostname ?? ""}
        volumeCount={volumes.length}
        updateAvailable={Boolean(updateInfo?.update_available)}
      />

      <main className="dark-glass-panel flex-1 overflow-y-auto rounded-2xl p-6">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-white">
              {activeTab === "overview" && "Dashboard"}
              {activeTab === "analyzer" && "Disk Analyzer & SMART Health"}
              {activeTab === "partitions" && "Partitions & Volume Manager"}
              {activeTab === "processes" && "Process Monitor"}
              {activeTab === "startup" && "Startup Apps & Services"}
              {activeTab === "apps" && "Apps & Winget Updater"}
              {activeTab === "power" && "Power Tools"}
              {activeTab === "toolkit" && "System Toolkit & Diagnostics"}
              {activeTab === "settings" && "Settings & Auto-Update"}
            </h1>
            <p className="mt-0.5 text-xs text-zinc-400">
              {activeTab === "overview" &&
                "Live System Health, Processor, Memory & Storage Diagnostics"}
              {activeTab === "analyzer" &&
                "Parallel space map, Duplicate Finder, Speed Benchmark & SMART"}
              {activeTab === "partitions" &&
                "Inspect physical disk layouts and manage volumes with UAC safety"}
              {activeTab === "processes" &&
                "Monitor active Windows processes and memory consumption"}
              {activeTab === "startup" &&
                "Toggle user startup programs and control Windows services"}
              {activeTab === "apps" &&
                "Manage installed software and update outdated packages via winget"}
              {activeTab === "power" &&
                "Environment PATH, Scheduled Tasks, Wi-Fi Passwords & Hosts File"}
              {activeTab === "toolkit" &&
                "Battery wear, SFC/DISM repair, Crash Logs, Specs, Game Boost & Ports"}
              {activeTab === "settings" &&
                "Auto-updater, startup behavior, tray mode, polling rate & appearance"}
            </p>
          </div>

          <button
            onClick={() => setPaletteOpen(true)}
            className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs text-zinc-400 hover:bg-white/[0.07] hover:text-zinc-200"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Quick Command</span>
            <kbd className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[10px] text-zinc-300">
              Ctrl+K
            </kbd>
          </button>
        </header>

        {globalToast && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.06] px-4 py-2 text-xs text-zinc-200">
            <span>{globalToast}</span>
            <button
              onClick={() => setGlobalToast(null)}
              className="text-zinc-400 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        <Suspense
          fallback={
            <div className="py-12 text-center text-xs text-zinc-500">
              Loading module...
            </div>
          }
        >
          {activeTab === "overview" && (
            <HealthDashboard
              telemetry={telemetry}
              cpuHistory={cpuHistory}
              memHistory={memHistory}
              volumes={volumes}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === "analyzer" && <DiskAnalyzerView volumes={volumes} />}
          {activeTab === "partitions" && (
            <PartitionsView onVolumesChanged={fetchVolumes} />
          )}
          {activeTab === "processes" && <ProcessesView />}
          {activeTab === "startup" && <StartupView />}
          {activeTab === "apps" && <AppsView />}
          {activeTab === "power" && <PowerToolsView />}
          {activeTab === "toolkit" && <ToolkitView />}
          {activeTab === "settings" && (
            <SettingsView
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              updateInfo={updateInfo}
              onUpdateChecked={setUpdateInfo}
            />
          )}
        </Suspense>
      </main>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={setActiveTab}
        onNotify={showToast}
      />
    </div>
  );
}

export default App;
