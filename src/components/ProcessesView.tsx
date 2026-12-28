import React, { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FolderOpen, RefreshCw, Search, ShieldAlert, XCircle } from "lucide-react";
import type { ProcessItem } from "../types/omnipc";
import { formatBytes } from "../utils/format";

export const ProcessesView: React.FC = () => {
  const [processes, setProcesses] = useState<ProcessItem[]>([]);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"memory" | "cpu">("memory");
  const [loading, setLoading] = useState(true);
  const [confirmKill, setConfirmKill] = useState<ProcessItem | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const loadProcesses = async () => {
    try {
      const list = await invoke<ProcessItem[]>("get_top_processes", {
        limit: 120,
      });
      setProcesses(list);
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProcesses();
    const id = setInterval(loadProcesses, 3000);
    return () => clearInterval(id);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q
      ? processes.filter(
          (p) =>
            p.name.toLowerCase().includes(q) || String(p.pid).includes(q)
        )
      : [...processes];

    base.sort((a, b) =>
      sortBy === "memory"
        ? b.memory_bytes - a.memory_bytes
        : b.cpu_usage - a.cpu_usage
    );
    return base;
  }, [processes, query, sortBy]);

  const handleKill = async (proc: ProcessItem, tree = false) => {
    try {
      const msg = await invoke<string>(
        tree ? "kill_process_tree" : "kill_process",
        { pid: proc.pid }
      );
      setFeedback({ ok: true, msg });
      setConfirmKill(null);
      loadProcesses();
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
      setConfirmKill(null);
    }
  };

  const handleReveal = async (exePath: string | null) => {
    if (!exePath) return;
    try {
      await invoke("reveal_in_explorer", { path: exePath });
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    }
  };

  return (
    <div className="flex h-full flex-col space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by process name or PID..."
            className="w-full rounded-xl border border-white/[0.08] bg-[#11131B] py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400/50 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-white/[0.08] bg-[#11131B] p-0.5 text-xs">
            <button
              onClick={() => setSortBy("memory")}
              className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                sortBy === "memory"
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Sort: RAM
            </button>
            <button
              onClick={() => setSortBy("cpu")}
              className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                sortBy === "cpu"
                  ? "bg-cyan-500/20 text-cyan-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Sort: CPU
            </button>
          </div>

          <button
            onClick={loadProcesses}
            className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#11131B] px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-white/[0.05]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-3.5 py-2 text-xs ${
            feedback.ok
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          <span>{feedback.msg}</span>
          <button
            onClick={() => setFeedback(null)}
            className="text-zinc-400 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Table */}
      <div className="flex-1 overflow-auto rounded-2xl border border-white/[0.06] bg-[#11131B]">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 z-10 border-b border-white/[0.06] bg-[#0E1017] text-zinc-400">
            <tr>
              <th className="px-4 py-3 font-medium">Process</th>
              <th className="px-4 py-3 font-medium">PID</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">CPU %</th>
              <th className="px-4 py-3 font-medium text-right">Memory</th>
              <th className="px-4 py-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04]">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                  Loading processes...
                </td>
              </tr>
            ) : (
              filtered.map((proc) => (
                <tr
                  key={proc.pid}
                  className="transition-colors hover:bg-white/[0.025]"
                >
                  <td className="px-4 py-2.5 font-medium text-zinc-200">
                    <div className="flex items-center gap-2">
                      <span className="truncate max-w-[260px]">{proc.name}</span>
                      {proc.is_system && (
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                          System
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-zinc-400">
                    {proc.pid}
                  </td>
                  <td className="px-4 py-2.5 text-zinc-400">{proc.status}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-zinc-300">
                    {proc.cpu_usage.toFixed(1)}%
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-medium text-cyan-300">
                    {formatBytes(proc.memory_bytes)}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        disabled={!proc.exe_path}
                        onClick={() => handleReveal(proc.exe_path)}
                        title={proc.exe_path || "Path unavailable"}
                        className="rounded-lg p-1 text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200 disabled:cursor-not-allowed disabled:opacity-25"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </button>
                      <button
                        disabled={proc.is_system}
                        onClick={() => setConfirmKill(proc)}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-rose-400 hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        End
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Confirm Kill Modal */}
      {confirmKill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#11131B] p-5 shadow-2xl">
            <div className="flex items-center gap-2.5 text-rose-400">
              <ShieldAlert className="h-5 w-5" />
              <h3 className="text-base font-semibold text-white">
                End Process?
              </h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
              Terminate <strong className="text-zinc-200">{confirmKill.name}</strong>{" "}
              (PID <span className="tabular-nums">{confirmKill.pid}</span>) using{" "}
              <span className="tabular-nums">
                {formatBytes(confirmKill.memory_bytes)}
              </span>
              ? Unsaved work in that app may be lost.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setConfirmKill(null)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/[0.05]"
              >
                Cancel
              </button>
              <button
                onClick={() => handleKill(confirmKill, true)}
                className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
              >
                End Tree
              </button>
              <button
                onClick={() => handleKill(confirmKill, false)}
                className="rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400"
              >
                End Process
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
