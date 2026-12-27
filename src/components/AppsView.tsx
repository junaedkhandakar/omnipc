import React, { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowUpCircle,
  Package,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import type { InstalledAppItem, WingetUpdateItem } from "../types/omnipc";
import { formatBytes } from "../utils/format";

export const AppsView: React.FC = () => {
  const [subTab, setSubTab] = useState<"installed" | "updates">("installed");
  const [apps, setApps] = useState<InstalledAppItem[]>([]);
  const [updates, setUpdates] = useState<WingetUpdateItem[]>([]);
  const [query, setQuery] = useState("");
  const [loadingApps, setLoadingApps] = useState(true);
  const [loadingUpdates, setLoadingUpdates] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const loadApps = async () => {
    setLoadingApps(true);
    try {
      const list = await invoke<InstalledAppItem[]>("get_installed_apps");
      setApps(list);
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    } finally {
      setLoadingApps(false);
    }
  };

  const checkUpdates = async () => {
    setLoadingUpdates(true);
    setFeedback(null);
    try {
      const list = await invoke<WingetUpdateItem[]>("check_winget_updates");
      setUpdates(list);
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    } finally {
      setLoadingUpdates(false);
    }
  };

  useEffect(() => {
    loadApps();
  }, []);

  const handleUninstall = async (app: InstalledAppItem) => {
    try {
      const msg = await invoke<string>("uninstall_app", {
        uninstallString: app.uninstall_string,
      });
      setFeedback({ ok: true, msg });
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    }
  };

  const handleWingetUpgrade = async (id: string) => {
    setUpdatingId(id);
    try {
      const msg = await invoke<string>("upgrade_winget_app", { id });
      setFeedback({ ok: true, msg });
      setUpdates((prev) => prev.filter((u) => u.id !== id));
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    } finally {
      setUpdatingId(null);
    }
  };

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.publisher.toLowerCase().includes(q)
    );
  }, [apps, query]);

  return (
    <div className="flex h-full flex-col space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-xl border border-white/[0.08] bg-[#11131B] p-0.5 text-xs">
          <button
            onClick={() => setSubTab("installed")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
              subTab === "installed"
                ? "bg-cyan-500/20 text-cyan-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            Installed ({apps.length})
          </button>
          <button
            onClick={() => {
              setSubTab("updates");
              if (updates.length === 0 && !loadingUpdates) {
                checkUpdates();
              }
            }}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
              subTab === "updates"
                ? "bg-cyan-500/20 text-cyan-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <ArrowUpCircle className="h-3.5 w-3.5" />
            Winget Updates {updates.length > 0 ? `(${updates.length})` : ""}
          </button>
        </div>

        <div className="flex flex-1 min-w-[200px] max-w-md items-center gap-2">
          {subTab === "installed" && (
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search installed apps..."
                className="w-full rounded-xl border border-white/[0.08] bg-[#11131B] py-1.5 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400/50 focus:outline-none"
              />
            </div>
          )}
          <button
            onClick={subTab === "installed" ? loadApps : checkUpdates}
            className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#11131B] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-white/[0.05]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                loadingApps || loadingUpdates ? "animate-spin" : ""
              }`}
            />
            {subTab === "installed" ? "Refresh" : "Check Updates"}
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

      <div className="flex-1 overflow-auto rounded-2xl border border-white/[0.06] bg-[#11131B]">
        {subTab === "installed" ? (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-white/[0.06] bg-[#0E1017] text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Application</th>
                <th className="px-4 py-3 font-medium">Publisher</th>
                <th className="px-4 py-3 font-medium">Version</th>
                <th className="px-4 py-3 font-medium text-right">Size</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {loadingApps ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-zinc-500">
                    Reading Windows Registry...
                  </td>
                </tr>
              ) : (
                filteredApps.map((app, idx) => (
                  <tr key={app.name + idx} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-2.5 font-medium text-zinc-200 max-w-[240px] truncate">
                      {app.name}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-400 max-w-[180px] truncate">
                      {app.publisher}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-zinc-400">
                      {app.version}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-zinc-300">
                      {app.size_kb > 0 ? formatBytes(app.size_kb * 1024) : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => handleUninstall(app)}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium text-rose-400 hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-3 w-3" />
                        Uninstall
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-white/[0.06] bg-[#0E1017] text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">App</th>
                <th className="px-4 py-3 font-medium">Package ID</th>
                <th className="px-4 py-3 font-medium">Installed</th>
                <th className="px-4 py-3 font-medium">Available</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {loadingUpdates ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-zinc-500">
                    Checking winget for outdated packages...
                  </td>
                </tr>
              ) : updates.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-zinc-500">
                    All winget-tracked apps are up to date (or click Check Updates).
                  </td>
                </tr>
              ) : (
                updates.map((u) => (
                  <tr key={u.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-2.5 font-medium text-zinc-200">
                      {u.name}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-400">
                      {u.id}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-zinc-400">
                      {u.current_version}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums font-medium text-emerald-300">
                      {u.available_version}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        disabled={updatingId === u.id}
                        onClick={() => handleWingetUpgrade(u.id)}
                        className="rounded-lg bg-cyan-500/15 px-3 py-1 text-[11px] font-semibold text-cyan-300 ring-1 ring-cyan-400/25 hover:bg-cyan-500/25 disabled:opacity-40"
                      >
                        {updatingId === u.id ? "Updating..." : "Update"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
