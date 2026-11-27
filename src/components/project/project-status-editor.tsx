"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { PROJECT_CATEGORIES, PROJECT_PHASES, PROJECT_HEALTH } from "@/lib/constants";

export interface ProjectStatusValues {
  category: string | null;
  phase: string | null;
  health: string | null;
  summary: string | null;
  currentState: string | null;
  nextStep: string | null;
  waitingOn: string | null;
  needsOwner: boolean;
  localPath: string | null;
  repoUrl: string | null;
  liveUrl: string | null;
  localPort: number | null;
  stack: string | null;
  kbPath: string | null;
}

const inputClass =
  "w-full rounded-lg border border-border bg-bg-base px-3 py-2 text-sm text-text-primary outline-none focus:border-accent";
const labelClass = "mb-1 block text-xs font-medium text-text-secondary";

export default function ProjectStatusEditor({
  projectId,
  initial,
}: {
  projectId: string;
  initial: ProjectStatusValues;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [v, setV] = useState({
    ...initial,
    localPort: initial.localPort === null ? "" : String(initial.localPort),
  });

  const set = (key: string, value: string | boolean) => setV((prev) => ({ ...prev, [key]: value }));

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(v),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Không lưu được");
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const text = (key: keyof ProjectStatusValues, label: string, rows?: number) => (
    <div>
      <label className={labelClass}>{label}</label>
      {rows ? (
        <textarea
          rows={rows}
          className={inputClass}
          value={(v[key] as string) || ""}
          onChange={(e) => set(key, e.target.value)}
        />
      ) : (
        <input
          className={inputClass}
          value={(v[key] as string) || ""}
          onChange={(e) => set(key, e.target.value)}
        />
      )}
    </div>
  );

  const select = (key: keyof ProjectStatusValues, label: string, options: Record<string, string>) => (
    <div>
      <label className={labelClass}>{label}</label>
      <select
        className={inputClass}
        value={(v[key] as string) || ""}
        onChange={(e) => set(key, e.target.value)}
      >
        <option value="">— chưa chọn —</option>
        {Object.entries(options).map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="cursor-pointer rounded-lg border border-border bg-bg-surface px-3 py-1.5 text-sm text-text-secondary hover:bg-bg-elevated"
      >
        Sửa tiến độ
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Tiến độ dự án"
        maxWidth="max-w-2xl"
        footer={
          <div className="flex items-center justify-end gap-2">
            {error && <span className="mr-auto text-sm" style={{ color: "#D4402A" }}>{error}</span>}
            <button
              onClick={() => setOpen(false)}
              className="cursor-pointer rounded-lg px-3 py-1.5 text-sm text-text-secondary hover:bg-bg-elevated"
            >
              Huỷ
            </button>
            <button
              onClick={save}
              disabled={saving}
              className="cursor-pointer rounded-lg px-4 py-1.5 text-sm font-medium text-white disabled:opacity-60"
              style={{ backgroundColor: "var(--accent)" }}
            >
              {saving ? "Đang lưu..." : "Lưu"}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {select("category", "Nhóm", PROJECT_CATEGORIES)}
            {select("phase", "Giai đoạn", PROJECT_PHASES)}
            {select("health", "Tình trạng", PROJECT_HEALTH)}
          </div>
          {text("summary", "Dự án này là gì", 2)}
          {text("currentState", "Hiện trạng", 3)}
          {text("nextStep", "Việc tiếp theo", 2)}
          {text("waitingOn", "Đang chờ ai / cái gì")}
          <label className="flex items-center gap-2 text-sm text-text-primary">
            <input
              type="checkbox"
              checked={v.needsOwner}
              onChange={(e) => set("needsOwner", e.target.checked)}
            />
            Đang chờ anh quyết (hiện ở đầu trang Toàn cảnh)
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {text("liveUrl", "Link bản live")}
            {text("repoUrl", "Repo")}
            {text("localPath", "Thư mục trên máy")}
            <div>
              <label className={labelClass}>Cổng local</label>
              <input
                className={inputClass}
                inputMode="numeric"
                value={v.localPort}
                onChange={(e) => set("localPort", e.target.value.replace(/\D/g, ""))}
              />
            </div>
            {text("stack", "Công nghệ")}
            {text("kbPath", "File tri thức cửa vào")}
          </div>
        </div>
      </Modal>
    </>
  );
}
