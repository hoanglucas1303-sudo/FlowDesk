import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import {
  UI,
  TASK_STATUS_LABELS,
  TASK_STATUS_COLORS,
  TASK_PRIORITY_LABELS,
  TASK_PRIORITY_COLORS,
} from "@/lib/constants";

import { formatDate } from "@/lib/utils";
import {
  PhaseBadge,
  HealthBadge,
  LogKindBadge,
  isQuiet,
  sinceLabel,
} from "@/components/project/status-badges";
import ProjectStatusEditor from "@/components/project/project-status-editor";

interface ProjectOverviewProps {
  params: Promise<{ projectId: string }>;
}

export default async function ProjectOverview({
  params,
}: ProjectOverviewProps) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { projectId } = await params;

  // Fetch project with all data for stats
  const [project, tasks, pinnedPages, recentTasks, recentLogs] = await Promise.all([
    prisma.project.findFirst({
      where: { id: projectId, userId: session.userId },
    }),
    prisma.task.findMany({
      where: { projectId },
      select: { status: true, dueDate: true },
    }),
    prisma.page.findMany({
      where: { projectId, isPinned: true },
      orderBy: { updatedAt: "desc" },
      select: { id: true, title: true, icon: true },
    }),
    prisma.task.findMany({
      where: { projectId },
      orderBy: { updatedAt: "desc" },
      take: 8,
      include: {
        labels: true,
      },
    }),
    prisma.projectLog.findMany({
      where: { projectId },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 5,
    }),
  ]);

  if (!project) redirect("/");

  // Calculate stats
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === "DONE").length;
  const inProgressTasks = tasks.filter(
    (t) => t.status === "IN_PROGRESS"
  ).length;
  const overdueTasks = tasks.filter(
    (t) =>
      t.dueDate && new Date(t.dueDate) < new Date() && t.status !== "DONE"
  ).length;

  const stats = [
    {
      label: UI.totalTasks,
      value: totalTasks,
      color: "#3B82F6",
      bg: "bg-blue-50 dark:bg-blue-950",
    },
    {
      label: UI.completedTasks,
      value: completedTasks,
      color: "#10B981",
      bg: "bg-emerald-50 dark:bg-emerald-950",
    },
    {
      label: "Đang làm",
      value: inProgressTasks,
      color: "#F59E0B",
      bg: "bg-amber-50 dark:bg-amber-950",
    },
    {
      label: UI.overdueTasks,
      value: overdueTasks,
      color: "#EF4444",
      bg: "bg-red-50 dark:bg-red-950",
    },
  ];

  const quiet = isQuiet(project.phase, project.lastActivityAt, project.health);
  const facts: { label: string; value: string; href?: string }[] = [];
  if (project.liveUrl) facts.push({ label: "Bản live", value: project.liveUrl, href: project.liveUrl });
  if (project.repoUrl) facts.push({ label: "Repo", value: project.repoUrl, href: project.repoUrl });
  if (project.localPath) facts.push({ label: "Thư mục", value: project.localPath });
  if (project.localPort) facts.push({ label: "Cổng local", value: String(project.localPort) });
  if (project.stack) facts.push({ label: "Công nghệ", value: project.stack });
  if (project.kbPath) facts.push({ label: "File tri thức", value: project.kbPath });

  return (
    <div className="p-6 max-w-[1600px] mx-auto space-y-8">
      {/* Tiến độ */}
      <section className="rounded-xl border border-border bg-bg-surface p-5">
        <div className="flex flex-wrap items-center gap-2">
          <PhaseBadge phase={project.phase} />
          <HealthBadge health={project.health} />
          {project.needsOwner && (
            <span className="text-xs font-semibold" style={{ color: "#D4402A" }}>
              Đang chờ anh quyết
            </span>
          )}
          <span className="text-xs text-text-muted" style={quiet ? { color: "#D97706" } : undefined}>
            Hoạt động cuối: {sinceLabel(project.lastActivityAt)}
          </span>
          <span className="ml-auto flex items-center gap-3">
            {project.statusUpdatedAt && (
              <span className="text-xs text-text-muted">
                {project.statusUpdatedBy || "Ai đó"} cập nhật {formatDate(project.statusUpdatedAt)}
              </span>
            )}
            <ProjectStatusEditor
              projectId={projectId}
              initial={{
                category: project.category,
                phase: project.phase,
                health: project.health,
                summary: project.summary,
                currentState: project.currentState,
                nextStep: project.nextStep,
                waitingOn: project.waitingOn,
                needsOwner: project.needsOwner,
                localPath: project.localPath,
                repoUrl: project.repoUrl,
                liveUrl: project.liveUrl,
                localPort: project.localPort,
                stack: project.stack,
                kbPath: project.kbPath,
              }}
            />
          </span>
        </div>

        {project.summary && <p className="mt-3 text-sm text-text-secondary">{project.summary}</p>}

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            { label: "Hiện trạng", value: project.currentState },
            { label: "Việc tiếp theo", value: project.nextStep },
            { label: "Đang chờ", value: project.waitingOn },
          ].map((b) => (
            <div key={b.label}>
              <p className="text-xs font-medium uppercase tracking-wider text-text-muted">{b.label}</p>
              <p className="mt-1 whitespace-pre-line text-sm text-text-primary">{b.value || "—"}</p>
            </div>
          ))}
        </div>

        {facts.length > 0 && (
          <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-1 border-t border-border pt-3 text-xs md:grid-cols-2">
            {facts.map((f) => (
              <div key={f.label} className="flex gap-2">
                <dt className="w-24 shrink-0 text-text-muted">{f.label}</dt>
                <dd className="min-w-0 break-all text-text-secondary">
                  {f.href ? (
                    <a href={f.href} target="_blank" rel="noreferrer">
                      {f.value}
                    </a>
                  ) : (
                    f.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {/* Nhật ký gần đây */}
      <section className="rounded-xl border border-border bg-bg-surface p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-text-primary">Nhật ký gần đây</h2>
          <Link href={`/projects/${projectId}/log`} className="text-sm">
            Xem tất cả →
          </Link>
        </div>
        {recentLogs.length === 0 ? (
          <p className="text-sm text-text-muted">Chưa có nhật ký.</p>
        ) : (
          <div className="divide-y divide-border">
            {recentLogs.map((l) => (
              <div key={l.id} className="py-2.5">
                <div className="flex items-center gap-2 text-xs text-text-muted">
                  <span>{formatDate(l.date)}</span>
                  <LogKindBadge kind={l.kind} />
                </div>
                <p className="mt-0.5 text-sm font-medium text-text-primary">{l.title}</p>
                {l.body && (
                  <p className="mt-0.5 line-clamp-3 whitespace-pre-line text-sm text-text-secondary">
                    {l.body}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Stats cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className={`${stat.bg} rounded-xl p-4 border border-neutral-200 dark:border-neutral-800`}
          >
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              {stat.label}
            </p>
            <p
              className="text-3xl font-bold mt-1"
              style={{ color: stat.color }}
            >
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Pinned pages */}
        <div className="bg-bg-surface border border-border rounded-xl p-5">
          <h2 className="text-base font-semibold text-text-primary mb-4 flex items-center gap-2">
            📌 {UI.pinnedPages}
          </h2>
          {pinnedPages.length === 0 ? (
            <p className="text-sm text-text-muted">{UI.empty}</p>
          ) : (
            <div className="space-y-2">
              {pinnedPages.map((page) => (
                <Link
                  key={page.id}
                  href={`/projects/${projectId}/docs/${page.id}`}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-bg-elevated transition-colors"
                >
                  <span>{page.icon}</span>
                  <span className="text-sm text-text-secondary">
                    {page.title}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Recent tasks */}
        <div className="bg-bg-surface border border-border rounded-xl p-5">
          <h2 className="text-base font-semibold text-text-primary mb-4 flex items-center gap-2">
            ⚡ Công việc gần đây
          </h2>
          {recentTasks.length === 0 ? (
            <p className="text-sm text-text-muted">{UI.empty}</p>
          ) : (
            <div className="space-y-2">
              {recentTasks.map((task) => (
                <div
                  key={task.id}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-bg-elevated transition-colors"
                >
                  {/* Status dot */}
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{
                      backgroundColor:
                        TASK_STATUS_COLORS[task.status] || "#6B7280",
                    }}
                    title={TASK_STATUS_LABELS[task.status]}
                  />
                  <span className="text-sm text-text-secondary flex-1 truncate">
                    {task.title}
                  </span>
                  <span
                    className="text-xs px-2 py-0.5 rounded-full font-medium"
                    style={{
                      color: TASK_PRIORITY_COLORS[task.priority],
                      backgroundColor:
                        TASK_PRIORITY_COLORS[task.priority] + "18",
                    }}
                  >
                    {TASK_PRIORITY_LABELS[task.priority]}
                  </span>
                  {task.labels.map((label) => (
                    <span
                      key={label.id}
                      className="text-xs px-1.5 py-0.5 rounded"
                      style={{
                        color: label.color,
                        backgroundColor: label.color + "18",
                      }}
                    >
                      {label.name}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
