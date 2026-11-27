"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LOG_KINDS } from "@/lib/constants";

const inputClass =
  "w-full rounded-lg border border-border bg-bg-base px-3 py-2 text-sm text-text-primary outline-none focus:border-accent";

export function LogComposer({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [kind, setKind] = useState("NOTE");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (!title.trim()) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, kind, title, body }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Không lưu được");
      setTitle("");
      setBody("");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-border bg-bg-surface p-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <select
          className={inputClass + " sm:w-44"}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          {Object.entries(LOG_KINDS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <input
          className={inputClass}
          placeholder="Ghi nhanh một dòng: quyết định, bài học, ghi chú..."
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <textarea
        rows={2}
        className={inputClass}
        placeholder="Chi tiết (không bắt buộc)"
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      <div className="flex items-center justify-end gap-3">
        {error && <span className="text-sm" style={{ color: "#D4402A" }}>{error}</span>}
        <button
          onClick={submit}
          disabled={saving || !title.trim()}
          className="cursor-pointer rounded-lg px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50"
          style={{ backgroundColor: "var(--accent)" }}
        >
          {saving ? "Đang lưu..." : "Ghi"}
        </button>
      </div>
    </div>
  );
}

export function LogDeleteButton({ logId }: { logId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      disabled={busy}
      onClick={async () => {
        if (!confirm("Xoá dòng nhật ký này?")) return;
        setBusy(true);
        await fetch(`/api/logs/${logId}`, { method: "DELETE" });
        router.refresh();
      }}
      className="cursor-pointer text-xs text-text-muted hover:text-danger"
    >
      Xoá
    </button>
  );
}
