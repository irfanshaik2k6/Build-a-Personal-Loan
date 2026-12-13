"use client";

import { useState } from "react";

export function RestoreBackup() {
  const [status, setStatus] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function restore(file: File) {
    setBusy(true);
    setStatus(null);
    try {
      const text = await file.text();
      JSON.parse(text);
      const response = await fetch("/api/admin/restore?confirm=RESTORE", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: text,
        redirect: "follow",
      });
      if (response.ok) {
        setStatus({ kind: "ok", text: "Backup restored. Reloading…" });
        setTimeout(() => {
          window.location.href = "/admin/reports?ok=Backup%20restored.";
        }, 600);
      } else {
        const data = await response.json().catch(() => ({}));
        setStatus({ kind: "err", text: data.error ?? "Restore failed." });
      }
    } catch {
      setStatus({ kind: "err", text: "That file is not valid JSON." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-navy-500">
        Restore replaces all current records with the file contents. Download a fresh backup first.
      </p>
      <input
        type="file"
        accept="application/json,.json"
        className="input"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          if (!window.confirm("Restore this backup? All current records will be replaced.")) return;
          void restore(file);
        }}
      />
      {status ? (
        <p
          className={
            status.kind === "ok"
              ? "rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800"
              : "rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
          }
        >
          {status.text}
        </p>
      ) : null}
    </div>
  );
}
