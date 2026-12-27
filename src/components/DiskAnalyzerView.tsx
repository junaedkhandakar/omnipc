import React, { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  ChevronRight,
  Copy,
  FolderOpen,
  Gauge,
  HardDrive,
  LayoutGrid,
  PieChart as PieChartIcon,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  DiskBenchmarkResult,
  DiskScanResult,
  DiskTreeNode,
  DuplicateGroup,
  LogicalVolumeSummary,
  PhysicalDriveHealth,
  ScanProgress,
} from "../types/omnipc";
import { clampPercent, formatBytes } from "../utils/format";

interface DiskAnalyzerViewProps {
  volumes: LogicalVolumeSummary[];
}

const PALETTE = [
  "#22d3ee",
  "#38bdf8",
  "#818cf8",
  "#a78bfa",
  "#34d399",
  "#fbbf24",
  "#f472b6",
  "#fb7185",
];

interface RectItem {
  node: DiskTreeNode;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
}

function layoutTreemap(
  children: DiskTreeNode[],
  width: number,
  height: number
): RectItem[] {
  const valid = children.filter((c) => c.size_bytes > 0).slice(0, 20);
  const total = valid.reduce((acc, c) => acc + c.size_bytes, 0);
  if (total <= 0 || valid.length === 0) return [];

  const items: RectItem[] = [];
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;
  let remaining = total;

  // Clean slice-and-dice / strip layout alternating orientation for balanced rects
  valid.forEach((node, idx) => {
    const ratio = node.size_bytes / remaining;
    const horizontal = w >= h;
    if (horizontal) {
      const sliceW = idx === valid.length - 1 ? w : Math.max(2, w * ratio);
      items.push({
        node,
        x,
        y,
        w: sliceW,
        h,
        color: PALETTE[idx % PALETTE.length],
      });
      x += sliceW;
      w = Math.max(0, w - sliceW);
    } else {
      const sliceH = idx === valid.length - 1 ? h : Math.max(2, h * ratio);
      items.push({
        node,
        x,
        y,
        w,
        h: sliceH,
        color: PALETTE[idx % PALETTE.length],
      });
      y += sliceH;
      h = Math.max(0, h - sliceH);
    }
    remaining = Math.max(1, remaining - node.size_bytes);
  });

  return items;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arcPath(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startAngle: number,
  endAngle: number
) {
  const clampedEnd = Math.min(endAngle, startAngle + 359.95);
  const startOuter = polarToCartesian(cx, cy, rOuter, clampedEnd);
  const endOuter = polarToCartesian(cx, cy, rOuter, startAngle);
  const startInner = polarToCartesian(cx, cy, rInner, clampedEnd);
  const endInner = polarToCartesian(cx, cy, rInner, startAngle);
  const largeArc = clampedEnd - startAngle <= 180 ? "0" : "1";

  return [
    "M",
    startOuter.x.toFixed(2),
    startOuter.y.toFixed(2),
    "A",
    rOuter,
    rOuter,
    0,
    largeArc,
    0,
    endOuter.x.toFixed(2),
    endOuter.y.toFixed(2),
    "L",
    endInner.x.toFixed(2),
    endInner.y.toFixed(2),
    "A",
    rInner,
    rInner,
    0,
    largeArc,
    1,
    startInner.x.toFixed(2),
    startInner.y.toFixed(2),
    "Z",
  ].join(" ");
}

export const DiskAnalyzerView: React.FC<DiskAnalyzerViewProps> = ({
  volumes,
}) => {
  const [physicalDrives, setPhysicalDrives] = useState<PhysicalDriveHealth[]>([]);
  const [loadingSmart, setLoadingSmart] = useState(true);

  const [targetPath, setTargetPath] = useState<string>(
    volumes[0]?.mount_point || "C:\\"
  );
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [scanResult, setScanResult] = useState<DiskScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"treemap" | "sunburst">("treemap");
  const [analyzerTab, setAnalyzerTab] = useState<
    "spacemap" | "duplicates" | "benchmark"
  >("spacemap");
  const [duplicates, setDuplicates] = useState<DuplicateGroup[]>([]);
  const [scanningDups, setScanningDups] = useState(false);
  const [benchResult, setBenchResult] = useState<DiskBenchmarkResult | null>(null);
  const [benching, setBenching] = useState(false);
  const [trimMsg, setTrimMsg] = useState<string | null>(null);
  const [drillStack, setDrillStack] = useState<DiskTreeNode[]>([]);
  const [hoveredNode, setHoveredNode] = useState<DiskTreeNode | null>(null);

  const handleFindDuplicates = async () => {
    setScanningDups(true);
    setError(null);
    try {
      const res = await invoke<DuplicateGroup[]>("find_duplicates", {
        path: targetPath.trim(),
        minSizeMb: 1,
      });
      setDuplicates(res);
    } catch (e) {
      setError(String(e));
    } finally {
      setScanningDups(false);
    }
  };

  const handleBenchmark = async (mount: string) => {
    setBenching(true);
    setError(null);
    try {
      const res = await invoke<DiskBenchmarkResult>("benchmark_drive", {
        mountPoint: mount,
      });
      setBenchResult(res);
    } catch (e) {
      setError(String(e));
    } finally {
      setBenching(false);
    }
  };

  const handleTrim = async (mount: string) => {
    setTrimMsg(null);
    setError(null);
    try {
      const msg = await invoke<string>("trim_volume", { driveLetter: mount });
      setTrimMsg(msg);
    } catch (e) {
      setError(String(e));
    }
  };

  useEffect(() => {
    if (!targetPath && volumes.length > 0) {
      setTargetPath(volumes[0].mount_point);
    }
  }, [volumes, targetPath]);

  const loadSmart = async () => {
    setLoadingSmart(true);
    try {
      const drives = await invoke<PhysicalDriveHealth[]>(
        "get_physical_drives_health"
      );
      setPhysicalDrives(drives);
    } catch {
      // Non-fatal
    } finally {
      setLoadingSmart(false);
    }
  };

  useEffect(() => {
    loadSmart();
    const unlistenPromise = listen<ScanProgress>("scan-progress", (event) => {
      setProgress(event.payload);
    });
    return () => {
      unlistenPromise.then((unlisten) => unlisten());
    };
  }, []);

  const handleScan = async (pathOverride?: string) => {
    const pathToScan = (pathOverride ?? targetPath).trim();
    if (!pathToScan) return;
    setTargetPath(pathToScan);
    setScanning(true);
    setError(null);
    setProgress({ files_scanned: 0, bytes_scanned: 0, current_path: pathToScan });
    try {
      const res = await invoke<DiskScanResult>("scan_directory", {
        path: pathToScan,
      });
      setScanResult(res);
      setDrillStack([res.tree]);
      setHoveredNode(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setScanning(false);
    }
  };

  const currentNode = drillStack[drillStack.length - 1] ?? scanResult?.tree ?? null;

  const treemapRects = useMemo(() => {
    if (!currentNode) return [];
    return layoutTreemap(currentNode.children, 760, 320);
  }, [currentNode]);

  const sunburstSegments = useMemo(() => {
    if (!currentNode || currentNode.size_bytes <= 0) return [];
    const segs: {
      node: DiskTreeNode;
      d: string;
      color: string;
      pct: number;
    }[] = [];
    let angle = 0;
    const items = currentNode.children.filter((c) => c.size_bytes > 0).slice(0, 14);
    const total = items.reduce((s, c) => s + c.size_bytes, 0) || 1;
    items.forEach((child, idx) => {
      const sweep = (child.size_bytes / total) * 360;
      if (sweep >= 1.2) {
        segs.push({
          node: child,
          d: arcPath(160, 160, 58, 138, angle, angle + sweep - 0.8),
          color: PALETTE[idx % PALETTE.length],
          pct: (child.size_bytes / total) * 100,
        });
      }
      angle += sweep;
    });
    return segs;
  }, [currentNode]);

  const handleTrashFile = async (filePath: string) => {
    try {
      await invoke("move_to_recycle_bin", { path: filePath });
      if (scanResult) {
        setScanResult({
          ...scanResult,
          largest_files: scanResult.largest_files.filter(
            (f) => f.path !== filePath
          ),
        });
      }
    } catch (e) {
      setError(String(e));
    }
  };

  const handleReveal = async (filePath: string) => {
    try {
      await invoke("reveal_in_explorer", { path: filePath });
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="space-y-5">
      {/* Physical Drives & SMART Health */}
      <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-white">
              Physical Drives & SMART Health
            </h2>
          </div>
          <button
            onClick={loadSmart}
            className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-2.5 py-1 text-[11px] text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
          >
            <RefreshCw className={`h-3 w-3 ${loadingSmart ? "animate-spin" : ""}`} />
            Refresh SMART
          </button>
        </div>

        {physicalDrives.length === 0 ? (
          <div className="text-xs text-zinc-500">
            {loadingSmart
              ? "Querying Windows Storage reliability counters..."
              : "No physical SMART counters exposed."}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {physicalDrives.map((drv) => {
              const healthy = drv.health_status.toLowerCase() === "healthy";
              return (
                <div
                  key={drv.device_id}
                  className="rounded-xl border border-white/[0.05] bg-[#0D0F16] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-zinc-100">
                        {drv.friendly_name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-500">
                        Disk {drv.device_id} • {drv.bus_type} {drv.media_type} •{" "}
                        {formatBytes(drv.size_bytes)}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        healthy
                          ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25"
                          : "bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/25"
                      }`}
                    >
                      {drv.health_status}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-zinc-400 tabular-nums">
                    <span>
                      Temp:{" "}
                      <strong className="text-zinc-200">
                        {drv.temperature_c !== null ? `${drv.temperature_c}°C` : "—"}
                      </strong>
                    </span>
                    <span>
                      Wear:{" "}
                      <strong className="text-zinc-200">
                        {drv.wear_percent !== null ? `${drv.wear_percent}%` : "—"}
                      </strong>
                    </span>
                    <span>
                      R/W Errors:{" "}
                      <strong className="text-zinc-200">
                        {(drv.read_errors ?? 0) + (drv.write_errors ?? 0)}
                      </strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sub-mode switcher + Scan Controls */}
      <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-xl border border-white/[0.08] bg-[#0D0F16] p-0.5 text-xs">
            <button
              onClick={() => setAnalyzerTab("spacemap")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
                analyzerTab === "spacemap"
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <PieChartIcon className="h-3.5 w-3.5" />
              Space Map
            </button>
            <button
              onClick={() => setAnalyzerTab("duplicates")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
                analyzerTab === "duplicates"
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Copy className="h-3.5 w-3.5" />
              Duplicate Finder
            </button>
            <button
              onClick={() => setAnalyzerTab("benchmark")}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
                analyzerTab === "benchmark"
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Gauge className="h-3.5 w-3.5" />
              Benchmark & TRIM
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex flex-wrap gap-1.5">
            {volumes.map((v) => (
              <button
                key={v.mount_point}
                disabled={scanning || scanningDups}
                onClick={() => {
                  setTargetPath(v.mount_point);
                  if (analyzerTab === "spacemap") handleScan(v.mount_point);
                }}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all ${
                  targetPath === v.mount_point
                    ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-200"
                    : "border-white/[0.08] bg-[#0D0F16] text-zinc-300 hover:bg-white/[0.05]"
                } disabled:opacity-50`}
              >
                <HardDrive className="h-3.5 w-3.5 text-cyan-400" />
                {v.mount_point}
              </button>
            ))}
          </div>

          {analyzerTab !== "benchmark" && (
            <div className="flex flex-1 min-w-[220px] items-center gap-2">
              <input
                type="text"
                value={targetPath}
                onChange={(e) => setTargetPath(e.target.value)}
                placeholder="C:\Users\..."
                className="flex-1 rounded-xl border border-white/[0.08] bg-[#0D0F16] px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400/50 focus:outline-none"
              />
              {analyzerTab === "spacemap" ? (
                <button
                  disabled={scanning}
                  onClick={() => handleScan()}
                  className="flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-cyan-400 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  {scanning ? "Scanning..." : "Analyze"}
                </button>
              ) : (
                <button
                  disabled={scanningDups}
                  onClick={handleFindDuplicates}
                  className="flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-cyan-400 disabled:opacity-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {scanningDups ? "Hashing..." : "Find Duplicates (≥1 MB)"}
                </button>
              )}
            </div>
          )}
        </div>

        {scanning && progress && (
          <div className="mt-3 rounded-xl border border-cyan-500/20 bg-cyan-500/5 px-3.5 py-2 text-xs">
            <div className="flex items-center justify-between text-cyan-300 tabular-nums">
              <span>
                Scanned {progress.files_scanned.toLocaleString()} files (
                {formatBytes(progress.bytes_scanned)})
              </span>
              <span className="animate-pulse">Parallel scan active</span>
            </div>
            <div className="mt-1 truncate text-[11px] text-zinc-500">
              {progress.current_path}
            </div>
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}
      </div>

      {/* Visualization + Breakdown OR Duplicates OR Benchmark */}
      {analyzerTab === "duplicates" ? (
        <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">
              Exact SHA-256 Duplicate Groups ({duplicates.length})
            </h3>
            <span className="text-xs text-cyan-300 tabular-nums">
              Reclaimable:{" "}
              {formatBytes(duplicates.reduce((s, g) => s + g.wasted_bytes, 0))}
            </span>
          </div>
          {duplicates.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              {scanningDups
                ? "Scanning & hashing files in parallel..."
                : "Select a folder/drive above and click Find Duplicates."}
            </div>
          ) : (
            <div className="space-y-3 max-h-[420px] overflow-auto">
              {duplicates.map((grp) => (
                <div
                  key={grp.hash + grp.size_bytes}
                  className="rounded-xl border border-white/[0.06] bg-[#0D0F16] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-zinc-400">
                      SHA-256: {grp.hash}… • {formatBytes(grp.size_bytes)} each
                    </span>
                    <span className="font-semibold text-amber-300 tabular-nums">
                      {grp.paths.length} copies ({formatBytes(grp.wasted_bytes)}{" "}
                      wasted)
                    </span>
                  </div>
                  <div className="space-y-1">
                    {grp.paths.map((p, i) => (
                      <div
                        key={p}
                        className="flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="truncate text-zinc-300">{p}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => handleReveal(p)}
                            className="rounded p-1 text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200"
                            title="Reveal in Explorer"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                          </button>
                          {i > 0 && (
                            <button
                              onClick={async () => {
                                await handleTrashFile(p);
                                setDuplicates((prev) =>
                                  prev
                                    .map((g) =>
                                      g.hash === grp.hash
                                        ? {
                                            ...g,
                                            paths: g.paths.filter((x) => x !== p),
                                          }
                                        : g
                                    )
                                    .filter((g) => g.paths.length >= 2)
                                );
                              }}
                              className="rounded p-1 text-rose-400 hover:bg-rose-500/15"
                              title="Move duplicate to Recycle Bin"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : analyzerTab === "benchmark" ? (
        <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Drive Speed Benchmark & SSD TRIM ({targetPath})
              </h3>
              <p className="text-xs text-zinc-500">
                Runs a 64 MB sequential read/write test or triggers Windows SSD
                ReTrim optimization.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                disabled={benching}
                onClick={() => handleBenchmark(targetPath)}
                className="flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-cyan-400 disabled:opacity-50"
              >
                <Gauge className="h-3.5 w-3.5" />
                {benching ? "Benchmarking..." : "Run 64 MB Benchmark"}
              </button>
              <button
                onClick={() => handleTrim(targetPath)}
                className="flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Optimize / TRIM SSD
              </button>
            </div>
          </div>

          {trimMsg && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
              {trimMsg}
            </div>
          )}

          {benchResult && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-white/[0.06] bg-[#0D0F16] p-4">
                <div className="text-xs text-zinc-500">Sequential Read</div>
                <div className="mt-1 text-2xl font-bold tabular-nums text-cyan-300">
                  {benchResult.read_mb_s.toFixed(0)} MB/s
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-[#0D0F16] p-4">
                <div className="text-xs text-zinc-500">Sequential Write</div>
                <div className="mt-1 text-2xl font-bold tabular-nums text-violet-300">
                  {benchResult.write_mb_s.toFixed(0)} MB/s
                </div>
              </div>
            </div>
          )}
        </div>
      ) : scanResult && currentNode ? (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Treemap / Sunburst Panel */}
            <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-4 lg:col-span-2">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                {/* Breadcrumbs */}
                <div className="flex flex-wrap items-center gap-1 text-xs">
                  {drillStack.map((node, idx) => (
                    <React.Fragment key={node.path + idx}>
                      {idx > 0 && (
                        <ChevronRight className="h-3.5 w-3.5 text-zinc-600" />
                      )}
                      <button
                        onClick={() => setDrillStack(drillStack.slice(0, idx + 1))}
                        className={`rounded-md px-1.5 py-0.5 transition-colors ${
                          idx === drillStack.length - 1
                            ? "bg-cyan-500/15 font-semibold text-cyan-300"
                            : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200"
                        }`}
                      >
                        {node.name}
                      </button>
                    </React.Fragment>
                  ))}
                </div>

                {/* View Mode Toggle */}
                <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0D0F16] p-0.5 text-xs">
                  <button
                    onClick={() => setViewMode("treemap")}
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                      viewMode === "treemap"
                        ? "bg-cyan-500/20 text-cyan-300"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    Treemap
                  </button>
                  <button
                    onClick={() => setViewMode("sunburst")}
                    className={`flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                      viewMode === "sunburst"
                        ? "bg-cyan-500/20 text-cyan-300"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <PieChartIcon className="h-3.5 w-3.5" />
                    Sunburst
                  </button>
                </div>
              </div>

              {viewMode === "treemap" ? (
                <div className="overflow-hidden rounded-xl border border-white/[0.05] bg-[#090A0F]">
                  <svg viewBox="0 0 760 320" className="h-[300px] w-full">
                    {treemapRects.map((r, idx) => (
                      <g
                        key={r.node.path + idx}
                        onMouseEnter={() => setHoveredNode(r.node)}
                        onMouseLeave={() => setHoveredNode(null)}
                        onClick={() => {
                          if (r.node.is_dir && r.node.children.length > 0) {
                            setDrillStack([...drillStack, r.node]);
                          }
                        }}
                        className={
                          r.node.is_dir && r.node.children.length > 0
                            ? "cursor-pointer"
                            : "cursor-default"
                        }
                      >
                        <rect
                          x={r.x + 1.5}
                          y={r.y + 1.5}
                          width={Math.max(0, r.w - 3)}
                          height={Math.max(0, r.h - 3)}
                          rx={5}
                          fill={r.color}
                          fillOpacity={0.22}
                          stroke={r.color}
                          strokeOpacity={0.65}
                          strokeWidth={1}
                        />
                        {r.w > 64 && r.h > 34 && (
                          <>
                            <text
                              x={r.x + 8}
                              y={r.y + 19}
                              fill="#1c1d1f"
                              fontSize="11"
                              fontWeight="600"
                            >
                              {r.node.name.length > Math.floor(r.w / 7.5)
                                ? r.node.name.slice(
                                    0,
                                    Math.max(4, Math.floor(r.w / 7.5) - 1)
                                  ) + "…"
                                : r.node.name}
                            </text>
                            <text
                              x={r.x + 8}
                              y={r.y + 34}
                              fill="#525459"
                              fontSize="10"
                            >
                              {formatBytes(r.node.size_bytes)}
                            </text>
                          </>
                        )}
                      </g>
                    ))}
                  </svg>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-white/[0.05] bg-[#090A0F] p-4 sm:flex-row">
                  <svg viewBox="0 0 320 320" className="h-[280px] w-[280px] shrink-0">
                    {sunburstSegments.map((seg, idx) => (
                      <path
                        key={seg.node.path + idx}
                        d={seg.d}
                        fill={seg.color}
                        fillOpacity={0.82}
                        stroke="#dfe0dc"
                        strokeWidth="1.5"
                        className="cursor-pointer transition-opacity hover:opacity-100"
                        onMouseEnter={() => setHoveredNode(seg.node)}
                        onMouseLeave={() => setHoveredNode(null)}
                        onClick={() => {
                          if (seg.node.is_dir && seg.node.children.length > 0) {
                            setDrillStack([...drillStack, seg.node]);
                          }
                        }}
                      />
                    ))}
                    <text
                      x="160"
                      y="156"
                      textAnchor="middle"
                      fill="#1c1d1f"
                      fontSize="13"
                      fontWeight="700"
                    >
                      {formatBytes(currentNode.size_bytes)}
                    </text>
                    <text
                      x="160"
                      y="174"
                      textAnchor="middle"
                      fill="#6b6d72"
                      fontSize="10"
                    >
                      {currentNode.file_count.toLocaleString()} files
                    </text>
                  </svg>

                  <div className="flex-1 space-y-1.5 text-xs">
                    {sunburstSegments.slice(0, 8).map((seg, idx) => (
                      <div
                        key={seg.node.path + idx}
                        className="flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-sm"
                            style={{ backgroundColor: seg.color }}
                          />
                          <span className="truncate text-zinc-300">
                            {seg.node.name}
                          </span>
                        </div>
                        <span className="shrink-0 tabular-nums text-zinc-400">
                          {formatBytes(seg.node.size_bytes)} ({seg.pct.toFixed(1)}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Hover / Summary Bar */}
              <div className="mt-2.5 flex items-center justify-between text-xs text-zinc-400 tabular-nums">
                <span className="truncate">
                  {hoveredNode
                    ? `${hoveredNode.name} — ${formatBytes(
                        hoveredNode.size_bytes
                      )} (${hoveredNode.file_count.toLocaleString()} files)`
                    : `Click any folder block to drill down • ${scanResult.total_files.toLocaleString()} files scanned in ${(
                        scanResult.duration_ms / 1000
                      ).toFixed(2)}s`}
                </span>
                <span className="shrink-0 font-medium text-cyan-300">
                  {formatBytes(currentNode.size_bytes)}
                </span>
              </div>
            </div>

            {/* Category Breakdown */}
            <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-4 space-y-3">
              <h3 className="text-sm font-semibold text-white">
                Storage by Type
              </h3>
              <div className="space-y-3">
                {scanResult.categories.map((cat) => {
                  const pct =
                    scanResult.total_bytes > 0
                      ? (cat.size_bytes / scanResult.total_bytes) * 100
                      : 0;
                  return (
                    <div key={cat.category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-300">{cat.category}</span>
                        <span className="tabular-nums text-zinc-400">
                          {formatBytes(cat.size_bytes)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${clampPercent(pct)}%`,
                            backgroundColor: cat.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Largest Files Table */}
          <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-4">
            <h3 className="mb-3 text-sm font-semibold text-white">
              Largest Files ({scanResult.largest_files.length})
            </h3>
            <div className="max-h-72 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#11131B] text-zinc-500 border-b border-white/[0.06]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">File</th>
                    <th className="py-2 px-3 font-medium">Path</th>
                    <th className="py-2 px-3 font-medium text-right">Size</th>
                    <th className="py-2 pl-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {scanResult.largest_files.map((file) => (
                    <tr key={file.path} className="hover:bg-white/[0.02]">
                      <td className="py-2 pr-3 font-medium text-zinc-200 max-w-[180px] truncate">
                        {file.name}
                      </td>
                      <td className="py-2 px-3 text-zinc-500 max-w-[320px] truncate">
                        {file.path}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums font-medium text-cyan-300">
                        {formatBytes(file.size_bytes)}
                      </td>
                      <td className="py-2 pl-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => handleReveal(file.path)}
                            title="Reveal in Explorer"
                            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleTrashFile(file.path)}
                            title="Move to Recycle Bin"
                            className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.08] bg-[#11131B]/60 py-14 text-center">
          <PieChartIcon className="h-10 w-10 text-cyan-400/60" />
          <h3 className="mt-3 text-sm font-semibold text-zinc-200">
            Select a Drive or Folder to Analyze
          </h3>
          <p className="mt-1 max-w-md text-xs text-zinc-500">
            OmniPC scans directories in parallel using Rust, mapping space usage
            into an interactive Treemap & Sunburst without touching system
            junctions.
          </p>
        </div>
      )}
    </div>
  );
};
