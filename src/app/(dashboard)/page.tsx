import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PROJECT_CATEGORIES, PROJECT_CATEGORY_ORDER, QUIET_AFTER_DAYS } from "@/lib/constants";
import { formatDate } from "@/lib/utils";
import {
  PhaseBadge,
  HealthBadge,
  LogKindBadge,
  isQuiet,
  sinceLabel,
} from "@/components/project/status-badges";

// Toàn cảnh Lab — một màn để nắm mọi dự án: cái nào đang chạy, đang chờ ai,
// kẹt ở đâu, lâu chưa đụng, và việc gì đang chờ Lộc quyết.

export const dynamic = "force-dynamic";

export default async function LabOverviewPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const [projects, recentLogs, ownerTasks] = await Promise.all([
    prisma.project.findMany({
      where: { userId: session.userId, status: "ACTIVE" },
      orderBy: [{ lastActivityAt: { sort: "desc", nulls: "last" } }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        icon: true,
        category: true,
        phase: true,
        health: true,
        summary: true,
        currentState: true,
        nextStep: true,
        waitingOn: true,
        needsOwner: true,
        liveUrl: true,
        lastActivityAt: true,
        statusUpdatedAt: true,
        tasks: { where: { status: { not: "DONE" } }, select: { id: true } },
      },
    }),
    prisma.projectLog.findMany({
      where: { project: { userId: session.userId } },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 12,
      select: {
        id: true,
        kind: true,
        date: true,
        title: true,
        project: { select: { id: true, name: true, icon: true } },
      },
    }),
    prisma.task.findMany({
      where: {
        needsOwner: true,
        status: { not: "DONE" },
        project: { userId: session.userId, status: "ACTIVE" },
      },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        title: true,
        priority: true,
        projectId: true,
      },
    }),
  ]);

  const open = projects.filter((p) => p.phase !== "DONE" && p.phase !== "RETIRED");
  const closed = projects.filter((p) => p.phase === "DONE" || p.phase === "RETIRED");

  const counts = {
    open: open.length,
    onTrack: open.filter((p) => p.health === "ON_TRACK").length,
    stable: open.filter((p) => p.health === "STABLE").length,
    waiting: open.filter((p) => p.health === "WAITING").length,
    blocked: open.filter((p) => p.health === "BLOCKED").length,
    quiet: open.filter((p) => isQuiet(p.phase, p.lastActivityAt, p.health)).length,
    unknown: open.filter((p) => !p.health || p.health === "UNKNOWN").length,
  };

  // Gom theo dự án: một dòng cho mỗi dự án đang chờ anh, kèm các việc cụ thể.
  const ownerGroups = open
    .map((p) => {
      const tasks = ownerTasks.filter((t) => t.projectId === p.id);
      return {
        id: p.id,
        name: p.name,
        icon: p.icon,
        waitingOn: p.waitingOn,
        lastActivityAt: p.lastActivityAt,
        flagged: p.needsOwner,
        tasks,
        urgent: tasks.some((t) => t.priority === "URGENT"),
        high: tasks.some((t) => t.priority === "HIGH"),
      };
    })
    .filter((g) => g.flagged || g.tasks.length > 0)
    .sort(
      (a, b) =>
        Number(b.urgent) - Number(a.urgent) ||
        Number(b.high) - Number(a.high) ||
        (b.lastActivityAt?.getTime() ?? 0) - (a.lastActivityAt?.getTime() ?? 0)
    );
  const lastUpdate = projects
    .map((p) => p.statusUpdatedAt)
    .filter((d): d is Date => !!d)
    .sort((a, b) => b.getTime() - a.getTime())[0];

  const groups = [
    ...PROJECT_CATEGORY_ORDER.map((key) => ({
      key: key as string,
      label: PROJECT_CATEGORIES[key],
      items: open.filter((p) => p.category === key),
    })),
    { key: "NONE", label: "Chưa phân nhóm", items: open.filter((p) => !p.category) },
  ].filter((g) => g.items.length > 0);

  const tiles = [
    { label: "Dự án đang mở", value: counts.open, color: "var(--text-primary)" },
    { label: "Đang tiến triển", value: counts.onTrack, color: "#0F7B5C" },
    { label: "Chạy ổn định", value: counts.stable, color: "#2383E2" },
    { label: "Đang chờ", value: counts.waiting, color: "#D97706" },
    { label: "Kẹt", value: counts.blocked, color: "#D4402A" },
    { label: `Trên ${QUIET_AFTER_DAYS} ngày chưa đụng`, value: counts.quiet, color: "#6B7280" },
  ];

  return (
    <div className="mx-auto max-w-[1600px] space-y-8 p-6">
      {/* Đầu trang */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">Toàn cảnh Lab</h1>
          <p className="mt-1 text-sm text-text-muted">
            {lastUpdate
              ? `Tiến độ cập nhật gần nhất: ${sinceLabel(lastUpdate)} (${formatDate(lastUpdate)})`
              : "Chưa có dự án nào được ghi tiến độ"}
            {counts.unknown > 0 && ` · ${counts.unknown} dự án chưa rà`}
          </p>
        </div>
        <Link
          href="/board"
          className="rounded-lg border border-border bg-bg-surface px-3 py-1.5 text-sm text-text-secondary hover:bg-bg-elevated"
        >
          Mở bảng việc →
        </Link>
      </div>

      {/* Số tổng */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl border border-border bg-bg-surface p-4">
            <p className="text-xs text-text-muted">{t.label}</p>
            <p className="mt-1 text-3xl font-bold" style={{ color: t.color }}>
              {t.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Chờ Lộc quyết */}
        <section className="rounded-xl border border-border bg-bg-surface p-5 xl:col-span-2">
          <h2 className="mb-1 text-base font-semibold text-text-primary">
            Đang chờ anh quyết · {ownerGroups.length} dự án
          </h2>
          <p className="mb-4 text-xs text-text-muted">
            Những chỗ công việc dừng lại cho tới khi anh trả lời hoặc làm một bước.
          </p>
          {ownerGroups.length === 0 ? (
            <p className="text-sm text-text-muted">Không có gì đang chờ anh.</p>
          ) : (
            <div className="divide-y divide-border">
              {ownerGroups.map((g) => (
                <Link
                  key={g.id}
                  href={`/projects/${g.id}`}
                  className="flex items-start gap-3 py-3 hover:bg-bg-elevated"
                >
                  <span className="text-lg leading-6">{g.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                      {g.name}
                      {g.urgent && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                          style={{ color: "#D4402A", backgroundColor: "#D4402A1A" }}
                        >
                          Gấp
                        </span>
                      )}
                    </span>
                    {g.tasks.length > 0 ? (
                      <span className="mt-0.5 block space-y-0.5">
                        {g.tasks.map((t) => (
                          <span key={t.id} className="block text-sm text-text-secondary">
                            • {t.title}
                          </span>
                        ))}
                      </span>
                    ) : (
                      <span className="block text-sm text-text-secondary">
                        {g.waitingOn || "Chưa ghi đang chờ gì"}
                      </span>
                    )}
                  </span>
                  <span className="whitespace-nowrap text-xs text-text-muted">
                    {sinceLabel(g.lastActivityAt)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Vừa diễn ra */}
        <section className="rounded-xl border border-border bg-bg-surface p-5">
          <h2 className="mb-4 text-base font-semibold text-text-primary">Vừa diễn ra</h2>
          {recentLogs.length === 0 ? (
            <p className="text-sm text-text-muted">Chưa có nhật ký.</p>
          ) : (
            <div className="space-y-3">
              {recentLogs.map((l) => (
                <Link
                  key={l.id}
                  href={`/projects/${l.project.id}/log`}
                  className="block rounded-lg px-2 py-1 hover:bg-bg-elevated"
                >
                  <span className="flex items-center gap-2 text-xs text-text-muted">
                    <span>{formatDate(l.date)}</span>
                    <LogKindBadge kind={l.kind} />
                  </span>
                  <span className="mt-0.5 block text-sm text-text-primary">{l.title}</span>
                  <span className="block text-xs text-text-muted">
                    {l.project.icon} {l.project.name}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Bảng dự án theo nhóm */}
      {groups.map((g) => (
        <section key={g.key}>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-text-muted">
            {g.label} · {g.items.length}
          </h2>
          <div className="overflow-x-auto rounded-xl border border-border bg-bg-surface">
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-text-muted">
                  <th className="w-[22%] px-4 py-2 font-medium">Dự án</th>
                  <th className="w-[10%] px-3 py-2 font-medium">Giai đoạn</th>
                  <th className="w-[11%] px-3 py-2 font-medium">Tình trạng</th>
                  <th className="w-[26%] px-3 py-2 font-medium">Hiện trạng</th>
                  <th className="w-[21%] px-3 py-2 font-medium">Việc tiếp theo</th>
                  <th className="w-[10%] px-3 py-2 font-medium">Hoạt động cuối</th>
                </tr>
              </thead>
              <tbody>
                {g.items.map((p) => {
                  const quiet = isQuiet(p.phase, p.lastActivityAt, p.health);
                  return (
                    <tr key={p.id} className="border-b border-border align-top last:border-0 hover:bg-bg-elevated">
                      <td className="px-4 py-3">
                        <Link href={`/projects/${p.id}`} className="font-semibold text-text-primary hover:text-accent">
                          <span className="mr-1.5">{p.icon}</span>
                          {p.name}
                        </Link>
                        {p.summary && <p className="mt-0.5 text-xs text-text-muted">{p.summary}</p>}
                        <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-text-muted">
                          {p.tasks.length > 0 && <span>{p.tasks.length} việc mở</span>}
                          {p.liveUrl && (
                            <a href={p.liveUrl} target="_blank" rel="noreferrer">
                              Bản live ↗
                            </a>
                          )}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <PhaseBadge phase={p.phase} />
                      </td>
                      <td className="px-3 py-3">
                        <HealthBadge health={p.health} />
                        {p.needsOwner && (
                          <span className="mt-1 block text-xs font-semibold" style={{ color: "#D4402A" }}>
                            Chờ anh
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-text-secondary">{p.currentState || "—"}</td>
                      <td className="px-3 py-3 text-text-secondary">
                        {p.nextStep || "—"}
                        {p.waitingOn && (
                          <span className="mt-1 block text-xs text-text-muted">Chờ: {p.waitingOn}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-text-muted">
                        {p.lastActivityAt ? formatDate(p.lastActivityAt) : "—"}
                        <span className="block" style={quiet ? { color: "#D97706" } : undefined}>
                          {sinceLabel(p.lastActivityAt)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {/* Đã xong / đã ngưng */}
      {closed.length > 0 && (
        <details className="rounded-xl border border-border bg-bg-surface p-5">
          <summary className="cursor-pointer text-sm font-semibold text-text-secondary">
            Đã xong hoặc đã ngưng · {closed.length}
          </summary>
          <div className="mt-3 divide-y divide-border">
            {closed.map((p) => (
              <Link
                key={p.id}
                href={`/projects/${p.id}`}
                className="flex items-start gap-3 py-2 text-sm hover:bg-bg-elevated"
              >
                <span>{p.icon}</span>
                <span className="w-56 shrink-0 font-medium text-text-primary">{p.name}</span>
                <PhaseBadge phase={p.phase} />
                <span className="flex-1 text-text-muted">{p.currentState || p.summary || ""}</span>
                <span className="whitespace-nowrap text-xs text-text-muted">
                  {p.lastActivityAt ? formatDate(p.lastActivityAt) : ""}
                </span>
              </Link>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
