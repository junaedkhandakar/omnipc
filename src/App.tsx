import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./App.css";
import { Sidebar } from "./components/Sidebar";
import { HealthDashboard } from "./components/HealthDashboard";
import type {
  LogicalVolumeSummary,
  SystemTelemetry,
  TabId,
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

function App() {
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [memHistory, setMemHistory] = useState<number[]>([]);
  const [volumes, setVolumes] = useState<LogicalVolumeSummary[]>([]);

  const fetchVolumes = useCallback(async () => {
    try {
      const list = await invoke<LogicalVolumeSummary[]>("get_logical_volumes");
      setVolumes(list);
    } catch {
      // ignore
    }
  }, []);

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
    const id = setInterval(poll, 1500);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [fetchVolumes]);

  return (
    <div className="flex h-screen w-screen gap-3 overflow-hidden bg-[#06070a]/70 p-3 text-zinc-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        healthScore={telemetry?.health_score ?? null}
        hostname={telemetry?.hostname ?? ""}
        volumeCount={volumes.length}
      />

      <main className="dark-glass-panel flex-1 overflow-y-auto rounded-2xl p-6">
        <header className="mb-5 flex items-center justify-between border-b border-white/[0.07] pb-4">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-white">
              {activeTab === "overview" && "Dashboard"}
              {activeTab === "analyzer" && "Disk Analyzer & SMART Health"}
              {activeTab === "partitions" && "Partitions & Volume Manager"}
              {activeTab === "processes" && "Process Monitor"}
              {activeTab === "startup" && "Startup Apps & Services"}
              {activeTab === "apps" && "Apps & Winget Updater"}
              {activeTab === "power" && "Power Tools"}
              {activeTab === "toolkit" && "System Toolkit & Network"}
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
                "Toggle user startup programs and inspect Windows background services"}
              {activeTab === "apps" &&
                "Manage installed software and update outdated packages via winget"}
              {activeTab === "power" &&
                "Manage Environment PATH directories and non-Microsoft Scheduled Tasks"}
              {activeTab === "toolkit" &&
                "Battery wear, SFC/DISM repair, Game Boost, DNS & TCP port monitor"}
            </p>
          </div>
        </header>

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
        </Suspense>
      </main>
    </div>
  );
}

export default App;
