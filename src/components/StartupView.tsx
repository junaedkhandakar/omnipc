import React, { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Play, Power, RefreshCw, RotateCw, Search, Server, Square } from "lucide-react";
import type { ServiceItem, StartupItem } from "../types/omnipc";

export const StartupView: React.FC = () => {
  const [subTab, setSubTab] = useState<"startup" | "services">("startup");
  const [startupItems, setStartupItems] = useState<StartupItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const loadData = async () => {
    setLoading(true);
    try {
      const [sItems, svcList] = await Promise.all([
        invoke<StartupItem[]>("get_startup_items"),
        invoke<ServiceItem[]>("get_windows_services"),
      ]);
      setStartupItems(sItems);
      setServices(svcList);
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleToggle = async (item: StartupItem) => {
    try {
      const msg = await invoke<string>("toggle_startup_item", {
        name: item.name,
        scope: item.scope,
        enable: !item.enabled,
      });
      setFeedback({ ok: true, msg });
      setStartupItems((prev) =>
        prev.map((p) =>
          p.name === item.name && p.scope === item.scope
            ? { ...p, enabled: !item.enabled }
            : p
        )
      );
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    }
  };

  const handleServiceAction = async (
    name: string,
    action: "start" | "stop" | "restart"
  ) => {
    try {
      const msg = await invoke<string>("control_windows_service", {
        name,
        action,
      });
      setFeedback({ ok: true, msg });
      await loadData();
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    }
  };

  const filteredStartup = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return startupItems;
    return startupItems.filter(
      (i) =>
        i.name.toLowerCase().includes(q) || i.command.toLowerCase().includes(q)
    );
  }, [startupItems, query]);

  const filteredServices = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return services;
    return services.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.display_name.toLowerCase().includes(q)
    );
  }, [services, query]);

  return (
    <div className="flex h-full flex-col space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-xl border border-white/[0.08] bg-[#11131B] p-0.5 text-xs">
          <button
            onClick={() => setSubTab("startup")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
              subTab === "startup"
                ? "bg-cyan-500/20 text-cyan-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Power className="h-3.5 w-3.5" />
            Startup Apps ({startupItems.length})
          </button>
          <button
            onClick={() => setSubTab("services")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
              subTab === "services"
                ? "bg-cyan-500/20 text-cyan-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Server className="h-3.5 w-3.5" />
            Services ({services.length})
          </button>
        </div>

        <div className="flex flex-1 min-w-[200px] max-w-md items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                subTab === "startup"
                  ? "Search startup apps..."
                  : "Search Windows services..."
              }
              className="w-full rounded-xl border border-white/[0.08] bg-[#11131B] py-1.5 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400/50 focus:outline-none"
            />
          </div>
          <button
            onClick={loadData}
            className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#11131B] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-white/[0.05]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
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

      {/* List */}
      <div className="flex-1 overflow-auto rounded-2xl border border-white/[0.06] bg-[#11131B]">
        {subTab === "startup" ? (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-white/[0.06] bg-[#0E1017] text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">App Name</th>
                <th className="px-4 py-3 font-medium">Scope</th>
                <th className="px-4 py-3 font-medium">Command</th>
                <th className="px-4 py-3 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {filteredStartup.map((item) => (
                <tr key={item.scope + item.name} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-2.5 font-medium text-zinc-200">
                    {item.name}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="rounded bg-white/[0.06] px-2 py-0.5 text-[10px] text-zinc-300">
                      {item.scope}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 max-w-[340px] truncate text-zinc-500">
                    {item.command}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      onClick={() => handleToggle(item)}
                      className={`rounded-lg px-3 py-1 text-[11px] font-semibold transition-colors ${
                        item.enabled
                          ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25 hover:bg-emerald-500/25"
                          : "bg-zinc-800 text-zinc-400 hover:bg-zinc-700"
                      }`}
                    >
                      {item.enabled ? "Enabled" : "Disabled"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-white/[0.06] bg-[#0E1017] text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Display Name</th>
                <th className="px-4 py-3 font-medium">Service</th>
                <th className="px-4 py-3 font-medium">Startup Type</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {filteredServices.map((svc) => (
                <tr key={svc.name} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-2.5 font-medium text-zinc-200 max-w-[240px] truncate">
                    {svc.display_name}
                  </td>
                  <td className="px-4 py-2.5 text-zinc-400">{svc.name}</td>
                  <td className="px-4 py-2.5 text-zinc-400">{svc.start_type}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        svc.status === "Running"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-zinc-800 text-zinc-400"
                      }`}
                    >
                      {svc.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      {svc.status !== "Running" ? (
                        <button
                          onClick={() => handleServiceAction(svc.name, "start")}
                          title="Start Service (UAC)"
                          className="rounded p-1.5 text-emerald-400 hover:bg-emerald-500/15"
                        >
                          <Play className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={() => handleServiceAction(svc.name, "restart")}
                            title="Restart Service (UAC)"
                            className="rounded p-1.5 text-zinc-300 hover:bg-white/[0.08]"
                          >
                            <RotateCw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleServiceAction(svc.name, "stop")}
                            title="Stop Service (UAC)"
                            className="rounded p-1.5 text-rose-400 hover:bg-rose-500/15"
                          >
                            <Square className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
