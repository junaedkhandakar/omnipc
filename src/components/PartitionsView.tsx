import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertTriangle,
  HardDrive,
  Lock,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Stethoscope,
  Tag,
  Trash2,
  Unlock,
  Usb,
} from "lucide-react";
import type {
  DiskLayoutInfo,
  PartitionInfo,
  PartitionSupportedSize,
} from "../types/omnipc";
import { formatBytes } from "../utils/format";

type ModalState =
  | {
      kind:
        | "change_letter"
        | "remove_letter"
        | "format"
        | "resize"
        | "delete"
        | "create_volume"
        | "rename_label"
        | "scan_volume";
      disk: DiskLayoutInfo;
      partition?: PartitionInfo;
    }
  | null;

export const PartitionsView: React.FC<{ onVolumesChanged: () => void }> = ({
  onVolumesChanged,
}) => {
  const [layouts, setLayouts] = useState<DiskLayoutInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<{
    diskNumber: number;
    partitionNumber: number;
  } | null>(null);
  const [modal, setModal] = useState<ModalState>(null);

  // Modal inputs
  const [driveLetterInput, setDriveLetterInput] = useState("E");
  const [fsInput, setFsInput] = useState("NTFS");
  const [labelInput, setLabelInput] = useState("OmniVolume");
  const [sizeGbInput, setSizeGbInput] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [expertMode, setExpertMode] = useState(false);
  const [supportedSize, setSupportedSize] =
    useState<PartitionSupportedSize | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const loadLayouts = async () => {
    setLoading(true);
    try {
      const data = await invoke<DiskLayoutInfo[]>("get_disk_layouts");
      setLayouts(data);
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLayouts();
  }, []);

  const openModal = async (next: ModalState) => {
    setConfirmText("");
    setSupportedSize(null);
    if (next?.partition) {
      setDriveLetterInput(next.partition.drive_letter || "E");
      setLabelInput(next.partition.label || "OmniVolume");
      setFsInput(next.partition.file_system || "NTFS");
      setSizeGbInput(
        (next.partition.size_bytes / (1024 * 1024 * 1024)).toFixed(1)
      );
      if (next.kind === "resize") {
        try {
          const bounds = await invoke<PartitionSupportedSize>(
            "get_partition_supported_size",
            {
              diskNumber: next.disk.disk_number,
              partitionNumber: next.partition.partition_number,
            }
          );
          setSupportedSize(bounds);
        } catch {
          // Non-fatal
        }
      }
    } else if (next?.disk) {
      setDriveLetterInput("");
      setLabelInput("New Volume");
      setFsInput("NTFS");
      setSizeGbInput(
        (next.disk.unallocated_bytes / (1024 * 1024 * 1024)).toFixed(1)
      );
    }
    setModal(next);
  };

  const executeAction = async () => {
    if (!modal) return;
    setBusy(true);
    setFeedback(null);
    try {
      const msg = await invoke<string>("run_partition_action", {
        req: {
          action: modal.kind,
          disk_number: modal.disk.disk_number,
          partition_number: modal.partition?.partition_number ?? null,
          new_drive_letter:
            modal.kind === "change_letter" || modal.kind === "create_volume"
              ? driveLetterInput
              : null,
          file_system:
            modal.kind === "format" || modal.kind === "create_volume"
              ? fsInput
              : null,
          label:
            modal.kind === "format" || modal.kind === "create_volume"
              ? labelInput
              : null,
          size_gb:
            modal.kind === "resize" || modal.kind === "create_volume"
              ? parseFloat(sizeGbInput) || null
              : null,
          expert_override: expertMode,
        },
      });
      setFeedback({ ok: true, msg });
      setModal(null);
      await loadLayouts();
      onVolumesChanged();
    } catch (e) {
      setFeedback({ ok: false, msg: String(e) });
    } finally {
      setBusy(false);
    }
  };

  const isDestructive =
    modal?.kind === "format" || modal?.kind === "delete";
  const requiredConfirm =
    modal?.kind === "delete"
      ? "DELETE"
      : modal?.partition?.drive_letter || "CONFIRM";
  const canConfirm = !isDestructive || confirmText.trim().toUpperCase() === requiredConfirm;

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#11131B] p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
            <Shield className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">
              Partition & Volume Manager
            </h2>
            <p className="text-xs text-zinc-400">
              Read-only inspection is unprivileged. Modifying volumes prompts
              Windows UAC and blocks OS/Boot/EFI partitions.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setExpertMode((v) => !v)}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
              expertMode
                ? "border-amber-400/50 bg-amber-500/15 text-amber-300"
                : "border-white/[0.08] bg-[#0D0F16] text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200"
            }`}
            title="Unlock non-OS protected partitions (e.g. Recovery) for deletion"
          >
            {expertMode ? (
              <Unlock className="h-3.5 w-3.5" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5" />
            )}
            Expert Mode: {expertMode ? "ON" : "OFF"}
          </button>

          <button
            onClick={loadLayouts}
            className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0D0F16] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-white/[0.05]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Rescan Disks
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

      {/* Disk Cards */}
      {loading && layouts.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-8 text-center text-xs text-zinc-400">
          Reading Windows Storage disk & partition tables...
        </div>
      ) : (
        <div className="space-y-4">
          {layouts.map((disk) => {
            const activePart = disk.partitions.find(
              (p) =>
                selected?.diskNumber === disk.disk_number &&
                selected?.partitionNumber === p.partition_number
            );

            return (
              <div
                key={disk.disk_number}
                className="rounded-2xl border border-white/[0.06] bg-[#11131B] p-5 space-y-4"
              >
                {/* Disk Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <HardDrive className="h-4 w-4 text-cyan-400" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-white">
                          Disk {disk.disk_number}: {disk.friendly_name}
                        </span>
                        {disk.is_boot_disk && (
                          <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300">
                            OS Boot Disk
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500 tabular-nums">
                        {disk.partition_style} • {disk.bus_type} • Total{" "}
                        {formatBytes(disk.size_bytes)} • Unallocated{" "}
                        {formatBytes(disk.unallocated_bytes)}
                      </div>
                    </div>
                  </div>

                  {disk.unallocated_bytes >= 1024 * 1024 * 1024 && (
                    <button
                      onClick={() => openModal({ kind: "create_volume", disk })}
                      className="flex items-center gap-1.5 rounded-xl bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-300 ring-1 ring-cyan-400/25 hover:bg-cyan-500/25"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Create Volume ({formatBytes(disk.unallocated_bytes)})
                    </button>
                  )}
                </div>

                {/* Proportional Visual Partition Bar */}
                <div className="flex h-16 w-full overflow-hidden rounded-xl border border-white/[0.08] bg-[#090A0F] p-1 gap-1">
                  {disk.partitions.map((part) => {
                    const pct =
                      disk.size_bytes > 0
                        ? Math.max(4, (part.size_bytes / disk.size_bytes) * 100)
                        : 10;
                    const isSel =
                      activePart?.partition_number === part.partition_number;

                    return (
                      <button
                        key={part.partition_number}
                        onClick={() =>
                          setSelected({
                            diskNumber: disk.disk_number,
                            partitionNumber: part.partition_number,
                          })
                        }
                        style={{ width: `${pct}%` }}
                        className={`flex h-full flex-col justify-between rounded-lg border px-2.5 py-1.5 text-left transition-all overflow-hidden ${
                          isSel
                            ? "border-cyan-400 bg-cyan-500/20"
                            : part.is_protected
                            ? "border-white/[0.07] bg-white/[0.04] hover:bg-white/[0.07]"
                            : "border-emerald-400/25 bg-emerald-500/10 hover:bg-emerald-500/15"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-zinc-100">
                          <span className="truncate">
                            {part.drive_letter
                              ? `${part.drive_letter}: ${part.label || "Volume"}`
                              : part.type_name}
                          </span>
                          {part.is_protected && (
                            <Lock className="h-3 w-3 shrink-0 text-zinc-400" />
                          )}
                        </div>
                        <div className="truncate text-[10px] text-zinc-400 tabular-nums">
                          {formatBytes(part.size_bytes)}
                          {part.file_system ? ` • ${part.file_system}` : ""}
                        </div>
                      </button>
                    );
                  })}

                  {disk.unallocated_bytes > 64 * 1024 * 1024 && (
                    <div
                      style={{
                        width: `${Math.max(
                          4,
                          (disk.unallocated_bytes / Math.max(1, disk.size_bytes)) *
                            100
                        )}%`,
                      }}
                      className="flex h-full flex-col justify-between rounded-lg border border-dashed border-zinc-700 bg-transparent px-2.5 py-1.5 text-left overflow-hidden"
                    >
                      <span className="truncate text-[11px] font-medium text-zinc-500">
                        Unallocated
                      </span>
                      <span className="truncate text-[10px] text-zinc-600 tabular-nums">
                        {formatBytes(disk.unallocated_bytes)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Selected Partition Inspector & Actions */}
                {activePart && (
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.06] bg-[#0D0F16] p-3.5">
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center gap-2 font-semibold text-white">
                        <span>
                          Partition {activePart.partition_number}
                          {activePart.drive_letter
                            ? ` (${activePart.drive_letter}:)`
                            : ""}
                        </span>
                        {activePart.is_protected && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                            <Lock className="h-2.5 w-2.5" />
                            {activePart.protection_reason}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400 tabular-nums">
                        Type: {activePart.type_name} • Size:{" "}
                        {formatBytes(activePart.size_bytes)}
                        {activePart.free_bytes !== null
                          ? ` • Free: ${formatBytes(activePart.free_bytes)}`
                          : ""}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        disabled={!activePart.drive_letter}
                        onClick={() =>
                          openModal({
                            kind: "rename_label",
                            disk,
                            partition: activePart,
                          })
                        }
                        className="flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <Tag className="h-3 w-3" />
                        Rename
                      </button>
                      <button
                        disabled={!activePart.drive_letter}
                        onClick={() =>
                          openModal({
                            kind: "scan_volume",
                            disk,
                            partition: activePart,
                          })
                        }
                        className="flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <Stethoscope className="h-3 w-3" />
                        Scan
                      </button>
                      {disk.bus_type.toUpperCase() === "USB" &&
                        activePart.drive_letter && (
                          <button
                            onClick={async () => {
                              try {
                                const msg = await invoke<string>(
                                  "eject_removable_drive",
                                  { driveLetter: activePart.drive_letter }
                                );
                                setFeedback({ ok: true, msg });
                                await loadLayouts();
                                onVolumesChanged();
                              } catch (e) {
                                setFeedback({ ok: false, msg: String(e) });
                              }
                            }}
                            className="flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.06]"
                          >
                            <Usb className="h-3 w-3" />
                            Eject
                          </button>
                        )}
                      <button
                        disabled={
                          activePart.is_boot ||
                          activePart.is_system ||
                          activePart.drive_letter === "C"
                        }
                        onClick={() =>
                          openModal({
                            kind: "change_letter",
                            disk,
                            partition: activePart,
                          })
                        }
                        className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        Change Letter
                      </button>
                      <button
                        disabled={
                          activePart.is_system ||
                          activePart.type_name.toLowerCase().includes("system") ||
                          activePart.type_name.toLowerCase().includes("reserved")
                        }
                        onClick={() =>
                          openModal({
                            kind: "resize",
                            disk,
                            partition: activePart,
                          })
                        }
                        className="flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-xs text-cyan-300 hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <SlidersHorizontal className="h-3 w-3" />
                        Resize
                      </button>
                      <button
                        disabled={
                          activePart.is_protected || !activePart.drive_letter
                        }
                        onClick={() =>
                          openModal({
                            kind: "format",
                            disk,
                            partition: activePart,
                          })
                        }
                        className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-300 hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        Format
                      </button>
                      <button
                        disabled={
                          activePart.is_boot ||
                          activePart.is_system ||
                          activePart.drive_letter === "C" ||
                          (activePart.is_protected && !expertMode)
                        }
                        onClick={() =>
                          openModal({
                            kind: "delete",
                            disk,
                            partition: activePart,
                          })
                        }
                        className="flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* UAC Action Modal */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#11131B] p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5">
              <AlertTriangle
                className={`h-5 w-5 ${
                  isDestructive ? "text-rose-400" : "text-cyan-400"
                }`}
              />
              <h3 className="text-base font-semibold text-white capitalize">
                {modal.kind.replace("_", " ")} • Disk {modal.disk.disk_number}
                {modal.partition?.drive_letter
                  ? ` (${modal.partition.drive_letter}:)`
                  : ""}
              </h3>
            </div>

            <div className="space-y-3 text-xs">
              {(modal.kind === "change_letter" ||
                modal.kind === "create_volume") && (
                <div>
                  <label className="mb-1 block text-zinc-400">
                    Drive Letter (A–Z{modal.kind === "create_volume" ? ", optional" : ""})
                  </label>
                  <input
                    type="text"
                    maxLength={2}
                    value={driveLetterInput}
                    onChange={(e) => setDriveLetterInput(e.target.value)}
                    placeholder="E"
                    className="w-full rounded-xl border border-white/10 bg-[#090A0F] px-3 py-2 text-zinc-100 focus:border-cyan-400/50 focus:outline-none"
                  />
                </div>
              )}

              {(modal.kind === "format" || modal.kind === "create_volume") && (
                <>
                  <div>
                    <label className="mb-1 block text-zinc-400">
                      File System
                    </label>
                    <select
                      value={fsInput}
                      onChange={(e) => setFsInput(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-[#090A0F] px-3 py-2 text-zinc-100 focus:border-cyan-400/50 focus:outline-none"
                    >
                      <option value="NTFS">NTFS</option>
                      <option value="exFAT">exFAT</option>
                      <option value="FAT32">FAT32</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-zinc-400">
                      Volume Label
                    </label>
                    <input
                      type="text"
                      value={labelInput}
                      onChange={(e) => setLabelInput(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-[#090A0F] px-3 py-2 text-zinc-100 focus:border-cyan-400/50 focus:outline-none"
                    />
                  </div>
                </>
              )}

              {modal.kind === "rename_label" && (
                <div>
                  <label className="mb-1 block text-zinc-400">
                    New Volume Label
                  </label>
                  <input
                    type="text"
                    value={labelInput}
                    onChange={(e) => setLabelInput(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#090A0F] px-3 py-2 text-zinc-100 focus:border-cyan-400/50 focus:outline-none"
                  />
                </div>
              )}

              {modal.kind === "scan_volume" && (
                <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/10 p-3 text-cyan-200 leading-relaxed">
                  Runs an online NTFS/FAT health scan (`Repair-Volume -Scan`) on{" "}
                  <strong>{modal.partition?.drive_letter}:</strong> via UAC. No
                  data will be modified.
                </div>
              )}

              {(modal.kind === "resize" || modal.kind === "create_volume") && (
                <div>
                  <div className="mb-1 flex items-center justify-between text-zinc-400">
                    <span>Target Size (GB)</span>
                    {modal.kind === "resize" && supportedSize && (
                      <span className="tabular-nums text-[11px] text-cyan-300">
                        Min:{" "}
                        {(supportedSize.min_bytes / (1024 * 1024 * 1024)).toFixed(1)}{" "}
                        GB • Max:{" "}
                        {(supportedSize.max_bytes / (1024 * 1024 * 1024)).toFixed(1)}{" "}
                        GB
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={sizeGbInput}
                    onChange={(e) => setSizeGbInput(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#090A0F] px-3 py-2 text-zinc-100 focus:border-cyan-400/50 focus:outline-none"
                  />
                </div>
              )}

              {isDestructive && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 space-y-2">
                  <p className="text-rose-200 leading-relaxed">
                    This will permanently erase all data on this{" "}
                    {modal.kind === "format" ? "volume" : "partition"}. Type{" "}
                    <strong className="text-white">{requiredConfirm}</strong> to
                    confirm:
                  </p>
                  <input
                    type="text"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder={requiredConfirm}
                    className="w-full rounded-lg border border-rose-500/40 bg-[#090A0F] px-3 py-1.5 text-zinc-100 focus:outline-none"
                  />
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                disabled={busy}
                onClick={() => setModal(null)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-white/[0.05]"
              >
                Cancel
              </button>
              <button
                disabled={busy || !canConfirm}
                onClick={executeAction}
                className={`rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 ${
                  isDestructive
                    ? "bg-rose-500 hover:bg-rose-400"
                    : "bg-cyan-500 text-zinc-950 hover:bg-cyan-400"
                }`}
              >
                {busy ? "Waiting for UAC..." : "Run with UAC"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
