import React, { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  CheckCircle2,
  Download,
  RefreshCw,
  Settings,
  Sliders,
  Sparkles,
} from "lucide-react";
import type { AppSettings, UpdateCheckResult } from "../types/omnipc";

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  updateInfo: UpdateCheckResult | null;
  onUpdateChecked: (info: UpdateCheckResult | null) => void;
}

const ACCENTS = [
  { label: "Sky", value: "#38BDF8" },
  { label: "Emerald", value: "#34D399" },
  { label: "Violet", value: "#A78BFA" },
  { label: "Monochrome", value: "#F4F4F5" },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  updateInfo,
  onUpdateChecked,
}) => {
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const handleCheckUpdate = async () => {
    setChecking(true);
    setFeedback(null);
    try {
      const res = await invoke<UpdateCheckResult>("check_for_update");
      onUpdateChecked(res);
      setFeedback({
        ok: true,
        msg: res.update_available
          ? `Update available: v${res.latest_version}`
          : `You're on the latest version (v${res.current_version}).`,
      });
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    } finally {
      setChecking(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!updateInfo?.download_url) return;
    setInstalling(true);
    setFeedback(null);
    try {
      const msg = await invoke<string>("install_update", {
        downloadUrl: updateInfo.download_url,
      });
      setFeedback({ ok: true, msg });
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
      setInstalling(false);
    }
  };

  const toggle = (key: keyof AppSettings) => {
    onUpdateSettings({ ...settings, [key]: !settings[key] });
  };

  return (
    <div className="space-y-5 max-w-4xl">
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

      {/* Auto-Updater Card */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#11131B] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Download className="h-4 w-4 text-zinc-300" />
            <div>
              <h2 className="text-sm font-semibold text-white">
                OmniPC Auto-Updater
              </h2>
              <p className="text-xs text-zinc-400">
                Checks GitHub Releases (`junaedkhandakar/omnipc`) and updates{" "}
                `omnipc.exe` in place.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              disabled={checking}
              onClick={handleCheckUpdate}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0D0F16] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`}
              />
              {checking ? "Checking..." : "Check for Updates"}
            </button>

            {updateInfo?.update_available && updateInfo.download_url && (
              <button
                disabled={installing}
                onClick={handleInstallUpdate}
                className="flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {installing
                  ? "Downloading & Restarting..."
                  : `Install v${updateInfo.latest_version}`}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#0D0F16] px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <span className="text-zinc-300">
              Installed Version:{" "}
              <strong className="text-white tabular-nums">
                v{updateInfo?.current_version || "0.4.0"}
              </strong>
            </span>
          </div>
          {updateInfo && (
            <span className="tabular-nums text-zinc-400">
              Latest on GitHub: v{updateInfo.latest_version}
            </span>
          )}
        </div>
      </div>

      {/* Behavior & System Preferences */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#11131B] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Settings className="h-4 w-4 text-zinc-300" />
          <h2 className="text-sm font-semibold text-white">
            Startup & Window Behavior
          </h2>
        </div>

        <div className="divide-y divide-white/[0.06] text-xs">
          <div className="flex items-center justify-between py-3">
            <div>
              <div className="font-medium text-zinc-200">
                Launch OmniPC at Windows Startup
              </div>
              <div className="text-zinc-500">
                Adds a lightweight user startup entry for OmniPC.
              </div>
            </div>
            <button
              onClick={() => toggle("launch_at_startup")}
              className={`rounded-full px-3.5 py-1 text-[11px] font-semibold transition-colors ${
                settings.launch_at_startup
                  ? "bg-white text-zinc-950"
                  : "bg-white/[0.08] text-zinc-400"
              }`}
            >
              {settings.launch_at_startup ? "ON" : "OFF"}
            </button>
          </div>

          <div className="flex items-center justify-between py-3">
            <div>
              <div className="font-medium text-zinc-200">
                Minimize to System Tray on Close
              </div>
              <div className="text-zinc-500">
                Clicking X hides OmniPC to the tray instead of quitting.
              </div>
            </div>
            <button
              onClick={() => toggle("minimize_to_tray")}
              className={`rounded-full px-3.5 py-1 text-[11px] font-semibold transition-colors ${
                settings.minimize_to_tray
                  ? "bg-white text-zinc-950"
                  : "bg-white/[0.08] text-zinc-400"
              }`}
            >
              {settings.minimize_to_tray ? "ON" : "OFF"}
            </button>
          </div>

          <div className="flex items-center justify-between py-3">
            <div>
              <div className="font-medium text-zinc-200">
                Check for Updates on Launch
              </div>
              <div className="text-zinc-500">
                Automatically checks GitHub Releases when OmniPC starts.
              </div>
            </div>
            <button
              onClick={() => toggle("check_updates_on_launch")}
              className={`rounded-full px-3.5 py-1 text-[11px] font-semibold transition-colors ${
                settings.check_updates_on_launch
                  ? "bg-white text-zinc-950"
                  : "bg-white/[0.08] text-zinc-400"
              }`}
            >
              {settings.check_updates_on_launch ? "ON" : "OFF"}
            </button>
          </div>
        </div>
      </div>

      {/* Telemetry & Appearance */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#11131B] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-zinc-300" />
          <h2 className="text-sm font-semibold text-white">
            Telemetry & Appearance
          </h2>
        </div>

        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-medium text-zinc-200">
                Telemetry Polling Interval
              </div>
              <div className="text-zinc-500">
                Lower intervals update charts faster; higher saves CPU/battery.
              </div>
            </div>
            <div className="flex rounded-xl border border-white/[0.08] bg-[#0D0F16] p-0.5">
              {[
                { label: "1.0s Fast", ms: 1000 },
                { label: "1.5s Balanced", ms: 1500 },
                { label: "3.0s Eco", ms: 3000 },
              ].map((opt) => (
                <button
                  key={opt.ms}
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      telemetry_interval_ms: opt.ms,
                    })
                  }
                  className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                    settings.telemetry_interval_ms === opt.ms
                      ? "bg-white/[0.12] text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-white/[0.06] pt-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-zinc-400" />
              <div>
                <div className="font-medium text-zinc-200">
                  Windows 11 Acrylic Translucency
                </div>
                <div className="text-zinc-500">
                  Enable or disable native frosted-glass blur behind the window.
                </div>
              </div>
            </div>
            <button
              onClick={() => toggle("acrylic_enabled")}
              className={`rounded-full px-3.5 py-1 text-[11px] font-semibold transition-colors ${
                settings.acrylic_enabled
                  ? "bg-white text-zinc-950"
                  : "bg-white/[0.08] text-zinc-400"
              }`}
            >
              {settings.acrylic_enabled ? "ON" : "OFF"}
            </button>
          </div>

          <div className="flex items-center justify-between border-t border-white/[0.06] pt-3">
            <div>
              <div className="font-medium text-zinc-200">Accent Color</div>
              <div className="text-zinc-500">
                Single accent used for progress bars and sparklines.
              </div>
            </div>
            <div className="flex items-center gap-2">
              {ACCENTS.map((a) => (
                <button
                  key={a.value}
                  onClick={() =>
                    onUpdateSettings({ ...settings, accent_color: a.value })
                  }
                  title={a.label}
                  className={`flex h-7 w-7 items-center justify-center rounded-full border transition-transform ${
                    settings.accent_color === a.value
                      ? "scale-110 border-white"
                      : "border-white/20 opacity-75 hover:opacity-100"
                  }`}
                >
                  <span
                    className="h-4 w-4 rounded-full"
                    style={{ backgroundColor: a.value }}
                  />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
