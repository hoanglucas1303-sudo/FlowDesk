import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { LOG_KINDS } from "@/lib/constants";
import { formatDate } from "@/lib/utils";
import { LogKindBadge } from "@/components/project/status-badges";
import { LogComposer, LogDeleteButton } from "@/components/project/log-composer";

interface Props {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ kind?: string }>;
}

// Nhật ký dự án: phiên làm việc, quyết định đã chốt, bài học, mốc.
// Lọc "Quyết định" + "Bài học" chính là phần tri thức cô đọng của dự án.
export default async function ProjectLogPage({ params, searchParams }: Props) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { projectId } = await params;
  const { kind } = await searchParams;
  const activeKind = kind && LOG_KINDS[kind] ? kind : null;

  const project = await prisma.project.findFirst({
    where: { id: projectId, userId: session.userId },
    select: { id: true },
  });
  if (!project) redirect("/");

  const [logs, counts] = await Promise.all([
    prisma.projectLog.findMany({
      where: { projectId, ...(activeKind ? { kind: activeKind } : {}) },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
    prisma.projectLog.groupBy({ by: ["kind"], where: { projectId }, _count: true }),
  ]);
  const countOf = (k: string) => counts.find((c) => c.kind === k)?._count ?? 0;
  const total = counts.reduce((sum, c) => sum + c._count, 0);

  const chip = (href: string, label: string, active: boolean) => (
    <Link
      key={href}
      href={href}
      className={
        "rounded-full border px-3 py-1 text-sm " +
        (active
          ? "border-accent bg-bg-elevated font-semibold text-accent"
          : "border-border text-text-secondary hover:bg-bg-elevated")
      }
    >
      {label}
    </Link>
  );

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-6">
      <LogComposer projectId={projectId} />

      <div className="flex flex-wrap gap-2">
        {chip(`/projects/${projectId}/log`, `Tất cả · ${total}`, !activeKind)}
        {Object.entries(LOG_KINDS)
          .filter(([k]) => countOf(k) > 0)
          .map(([k, label]) =>
            chip(`/projects/${projectId}/log?kind=${k}`, `${label} · ${countOf(k)}`, activeKind === k)
          )}
      </div>

      {logs.length === 0 ? (
        <p className="text-sm text-text-muted">Chưa có nhật ký.</p>
      ) : (
        <div className="space-y-3">
          {logs.map((l) => (
            <article key={l.id} className="rounded-xl border border-border bg-bg-surface p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
                <span>{formatDate(l.date)}</span>
                <LogKindBadge kind={l.kind} />
                <span>{l.author} ghi</span>
                <span className="ml-auto">
                  <LogDeleteButton logId={l.id} />
                </span>
              </div>
              <h3 className="mt-1.5 text-base font-semibold text-text-primary">{l.title}</h3>
              {l.body && (
                <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-text-secondary">
                  {l.body}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
