import React, { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertCircle,
  CalendarClock,
  Copy,
  Eye,
  FileCode2,
  FolderCode,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Wifi,
} from "lucide-react";
import type {
  EnvPathEntry,
  HostsEntry,
  ScheduledTaskItem,
} from "../types/omnipc";

export const PowerToolsView: React.FC = () => {
  const [subTab, setSubTab] = useState<"path" | "tasks" | "wifi" | "hosts">(
    "path"
  );
  const [pathEntries, setPathEntries] = useState<EnvPathEntry[]>([]);
  const [tasks, setTasks] = useState<ScheduledTaskItem[]>([]);
  const [wifiProfiles, setWifiProfiles] = useState<string[]>([]);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, string>>({});
  const [hostsEntries, setHostsEntries] = useState<HostsEntry[]>([]);

  const [newPathInput, setNewPathInput] = useState("");
  const [hostsIpInput, setHostsIpInput] = useState("127.0.0.1");
  const [hostsDomainInput, setHostsDomainInput] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const loadAll = async () => {
    setLoading(true);
    try {
      const [envList, taskList, wifiList, hostsList] = await Promise.all([
        invoke<EnvPathEntry[]>("get_env_path_entries"),
        invoke<ScheduledTaskItem[]>("get_scheduled_tasks"),
        invoke<string[]>("get_wifi_profiles"),
        invoke<HostsEntry[]>("get_hosts_entries"),
      ]);
      setPathEntries(envList);
      setTasks(taskList);
      setWifiProfiles(wifiList);
      setHostsEntries(hostsList);
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handlePathAction = async (action: "add" | "remove", entry: string) => {
    try {
      const msg = await invoke<string>("update_user_path_entry", {
        action,
        entry,
      });
      setFeedback({ ok: true, msg });
      if (action === "add") setNewPathInput("");
      await loadAll();
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    }
  };

  const handleToggleTask = async (task: ScheduledTaskItem) => {
    const enable = task.state.toLowerCase() === "disabled";
    try {
      const msg = await invoke<string>("toggle_scheduled_task", {
        taskName: task.task_name,
        taskPath: task.task_path,
        enable,
      });
      setFeedback({ ok: true, msg });
      await loadAll();
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    }
  };

  const handleRevealWifi = async (ssid: string) => {
    try {
      const pwd = await invoke<string>("get_wifi_password", {
        profileName: ssid,
      });
      setRevealedKeys((prev) => ({ ...prev, [ssid]: pwd }));
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    }
  };

  const handleHostsAction = async (
    action: "add" | "remove",
    ip: string,
    domain: string
  ) => {
    try {
      const msg = await invoke<string>("save_hosts_entry", {
        action,
        ip,
        domain,
      });
      setFeedback({ ok: true, msg });
      if (action === "add") setHostsDomainInput("");
      await loadAll();
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    }
  };

  const filteredPaths = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pathEntries;
    return pathEntries.filter(
      (p) =>
        p.path.toLowerCase().includes(q) || p.scope.toLowerCase().includes(q)
    );
  }, [pathEntries, query]);

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tasks;
    return tasks.filter(
      (t) =>
        t.task_name.toLowerCase().includes(q) ||
        t.task_path.toLowerCase().includes(q)
    );
  }, [tasks, query]);

  const filteredWifi = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return wifiProfiles;
    return wifiProfiles.filter((s) => s.toLowerCase().includes(q));
  }, [wifiProfiles, query]);

  return (
    <div className="flex h-full flex-col space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap rounded-xl border border-white/[0.08] bg-[#11131B] p-0.5 text-xs">
          <button
            onClick={() => setSubTab("path")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
              subTab === "path"
                ? "bg-white/[0.1] text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <FolderCode className="h-3.5 w-3.5" />
            PATH ({pathEntries.length})
          </button>
          <button
            onClick={() => setSubTab("tasks")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
              subTab === "tasks"
                ? "bg-white/[0.1] text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5" />
            Tasks ({tasks.length})
          </button>
          <button
            onClick={() => setSubTab("wifi")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
              subTab === "wifi"
                ? "bg-white/[0.1] text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Wifi className="h-3.5 w-3.5" />
            Wi-Fi ({wifiProfiles.length})
          </button>
          <button
            onClick={() => setSubTab("hosts")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
              subTab === "hosts"
                ? "bg-white/[0.1] text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            Hosts ({hostsEntries.length})
          </button>
        </div>

        <div className="flex flex-1 min-w-[200px] max-w-md items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter items..."
              className="w-full rounded-xl border border-white/[0.08] bg-[#11131B] py-1.5 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
            />
          </div>
          <button
            onClick={loadAll}
            className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#11131B] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-white/[0.05]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {subTab === "path" && (
        <div className="flex items-center gap-2 rounded-2xl border border-white/[0.07] bg-[#11131B] p-3">
          <input
            type="text"
            value={newPathInput}
            onChange={(e) => setNewPathInput(e.target.value)}
            placeholder="Add folder to User PATH (e.g. C:\Tools\bin)..."
            className="flex-1 rounded-xl border border-white/[0.08] bg-[#0D0F16] px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
          />
          <button
            onClick={() => handlePathAction("add", newPathInput)}
            className="flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200"
          >
            <Plus className="h-3.5 w-3.5" />
            Add to User PATH
          </button>
        </div>
      )}

      {subTab === "hosts" && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.07] bg-[#11131B] p-3">
          <input
            type="text"
            value={hostsIpInput}
            onChange={(e) => setHostsIpInput(e.target.value)}
            placeholder="127.0.0.1"
            className="w-36 rounded-xl border border-white/[0.08] bg-[#0D0F16] px-3 py-1.5 font-mono text-xs text-zinc-100 focus:outline-none"
          />
          <input
            type="text"
            value={hostsDomainInput}
            onChange={(e) => setHostsDomainInput(e.target.value)}
            placeholder="domain.local or ads.example.com"
            className="flex-1 min-w-[200px] rounded-xl border border-white/[0.08] bg-[#0D0F16] px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            onClick={() =>
              handleHostsAction("add", hostsIpInput, hostsDomainInput)
            }
            className="flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Entry (UAC)
          </button>
        </div>
      )}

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
        {subTab === "path" && (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-white/[0.06] bg-[#0E1017] text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Directory</th>
                <th className="px-4 py-3 font-medium">Scope</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {filteredPaths.map((p, idx) => (
                <tr key={p.scope + p.path + idx} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-200 max-w-[420px] truncate">
                    {p.path}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="rounded bg-white/[0.07] px-2 py-0.5 text-[10px] text-zinc-300">
                      {p.scope}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    {p.exists ? (
                      <span className="text-[11px] text-emerald-400">Valid</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-amber-400">
                        <AlertCircle className="h-3 w-3" />
                        Missing
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {p.scope === "User" && (
                      <button
                        onClick={() => handlePathAction("remove", p.path)}
                        className="rounded p-1.5 text-rose-400 hover:bg-rose-500/15"
                        title="Remove from User PATH"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {subTab === "tasks" && (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-white/[0.06] bg-[#0E1017] text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Task Name</th>
                <th className="px-4 py-3 font-medium">Path</th>
                <th className="px-4 py-3 font-medium">State</th>
                <th className="px-4 py-3 font-medium text-right">Toggle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {filteredTasks.map((t, idx) => {
                const isDisabled = t.state.toLowerCase() === "disabled";
                return (
                  <tr key={t.task_path + t.task_name + idx} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-2.5 font-medium text-zinc-200 max-w-[240px] truncate">
                      {t.task_name}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-400 max-w-[220px] truncate">
                      {t.task_path}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          isDisabled
                            ? "bg-white/[0.06] text-zinc-400"
                            : "bg-emerald-500/15 text-emerald-400"
                        }`}
                      >
                        {t.state}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => handleToggleTask(t)}
                        className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/[0.06]"
                      >
                        {isDisabled ? "Enable" : "Disable"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {subTab === "wifi" && (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-white/[0.06] bg-[#0E1017] text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Saved Wi-Fi Network (SSID)</th>
                <th className="px-4 py-3 font-medium">Password</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {filteredWifi.map((ssid) => {
                const key = revealedKeys[ssid];
                return (
                  <tr key={ssid} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-2.5 font-medium text-zinc-200">
                      {ssid}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-300">
                      {key ? key : "••••••••••••"}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        {!key ? (
                          <button
                            onClick={() => handleRevealWifi(ssid)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-white/[0.06]"
                          >
                            <Eye className="h-3 w-3" />
                            Reveal
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(key);
                              setFeedback({
                                ok: true,
                                msg: `Copied password for '${ssid}'`,
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-white/[0.06]"
                          >
                            <Copy className="h-3 w-3" />
                            Copy
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {subTab === "hosts" && (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-white/[0.06] bg-[#0E1017] text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">IP Address</th>
                <th className="px-4 py-3 font-medium">Domain</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {hostsEntries.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-zinc-500">
                    No active custom entries in C:\Windows\System32\drivers\etc\hosts.
                  </td>
                </tr>
              ) : (
                hostsEntries.map((h, idx) => (
                  <tr key={h.ip + h.domain + idx} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-300">
                      {h.ip}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-zinc-200">
                      {h.domain}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => handleHostsAction("remove", h.ip, h.domain)}
                        className="rounded p-1.5 text-rose-400 hover:bg-rose-500/15"
                        title="Remove entry (UAC)"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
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
