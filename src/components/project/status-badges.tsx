import {
  PROJECT_PHASES,
  PROJECT_PHASE_COLORS,
  PROJECT_HEALTH,
  PROJECT_HEALTH_COLORS,
  LOG_KINDS,
  LOG_KIND_COLORS,
  QUIET_AFTER_DAYS,
} from "@/lib/constants";

// Không có hook — dùng được ở cả server lẫn client component.

function Pill({ label, color }: { label: string; color: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium"
      style={{ color, backgroundColor: color + "1A" }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}

export function PhaseBadge({ phase }: { phase: string | null }) {
  if (!phase) return <span className="text-xs text-text-muted">—</span>;
  return <Pill label={PROJECT_PHASES[phase] || phase} color={PROJECT_PHASE_COLORS[phase] || "#6B7280"} />;
}

export function HealthBadge({ health }: { health: string | null }) {
  const key = health || "UNKNOWN";
  return <Pill label={PROJECT_HEALTH[key] || key} color={PROJECT_HEALTH_COLORS[key] || "#9CA3AF"} />;
}

export function LogKindBadge({ kind }: { kind: string }) {
  return <Pill label={LOG_KINDS[kind] || kind} color={LOG_KIND_COLORS[kind] || "#6B7280"} />;
}

export function daysSince(date: Date | string | null): number | null {
  if (!date) return null;
  return Math.floor((Date.now() - new Date(date).getTime()) / 86400000);
}

/** Dự án đang mở (chưa xong / chưa ngưng / chưa tạm dừng) mà quá lâu không có hoạt động. */
export function isQuiet(
  phase: string | null,
  lastActivityAt: Date | string | null,
  health?: string | null
): boolean {
  if (phase === "DONE" || phase === "RETIRED" || phase === "PAUSED") return false;
  if (health === "STABLE") return false; // đang chạy ổn, không đụng là bình thường
  const d = daysSince(lastActivityAt);
  return d !== null && d > QUIET_AFTER_DAYS;
}

export function sinceLabel(date: Date | string | null): string {
  const d = daysSince(date);
  if (d === null) return "chưa rõ";
  if (d <= 0) return "hôm nay";
  if (d === 1) return "hôm qua";
  if (d < 30) return `${d} ngày trước`;
  if (d < 365) return `${Math.floor(d / 30)} tháng trước`;
  return `${Math.floor(d / 365)} năm trước`;
}
