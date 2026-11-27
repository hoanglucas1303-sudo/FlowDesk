import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAgent } from "@/lib/agent-auth";
import { markdownToBlocks } from "@/lib/markdown-blocks";
import {
  PROJECT_CATEGORIES,
  PROJECT_PHASES,
  PROJECT_HEALTH,
  LOG_KINDS,
  TASK_STATUS_LABELS,
  TASK_PRIORITY_LABELS,
} from "@/lib/constants";

// POST /api/agent/sync — một cửa để agent ghi tiến độ, nhật ký, việc, tài liệu.
//
// Luật tôn trọng dữ liệu nhập tay:
//  - Dự án đã có: chỉ ghi những trường được gửi lên; KHÔNG đổi tên trừ khi rename=true.
//  - Việc / trang do Lộc tạo (source rỗng): không sửa, trả về trong "skipped".
//  - Nhật ký trùng (cùng loại + tiêu đề + ngày): bỏ qua, nên chạy lại không sinh bản lặp.

const AGENT = "Claude";
const STATUS_TEXT_FIELDS = [
  "summary",
  "currentState",
  "nextStep",
  "waitingOn",
  "localPath",
  "repoUrl",
  "liveUrl",
  "stack",
  "kbPath",
] as const;

function bad(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

function dayRange(d: Date) {
  const start = new Date(d);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { gte: start, lt: end };
}

export async function POST(request: NextRequest) {
  const agent = await getAgent(request);
  if (!agent) {
    return NextResponse.json({ error: "Token agent không hợp lệ" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return bad("Body không phải JSON");
  }

  const p = (body.project || {}) as Record<string, unknown>;
  const slug = typeof p.slug === "string" ? p.slug.trim() : "";
  if (!slug || !/^[a-z0-9][a-z0-9-_.]*$/i.test(slug)) return bad("Thiếu project.slug hợp lệ");

  if (p.category !== undefined && p.category !== null && !PROJECT_CATEGORIES[String(p.category)])
    return bad(`category không hợp lệ: ${p.category}`);
  if (p.phase !== undefined && p.phase !== null && !PROJECT_PHASES[String(p.phase)])
    return bad(`phase không hợp lệ: ${p.phase}`);
  if (p.health !== undefined && p.health !== null && !PROJECT_HEALTH[String(p.health)])
    return bad(`health không hợp lệ: ${p.health}`);

  try {
    // ── 1. Tìm hoặc tạo dự án ──────────────────────────────────
    let project = await prisma.project.findFirst({
      where: { slug, userId: agent.userId },
    });
    let created = false;

    if (!project && typeof body.matchName === "string") {
      // Nhận lại dự án Lộc đã tạo tay (chưa có slug) theo đúng tên.
      project = await prisma.project.findFirst({
        where: { name: body.matchName, slug: null, userId: agent.userId },
      });
    }

    const data: Record<string, unknown> = {};
    let statusTouched = false;
    for (const f of STATUS_TEXT_FIELDS) {
      if (p[f] !== undefined) {
        data[f] = p[f] === null ? null : String(p[f]);
        statusTouched = true;
      }
    }
    for (const f of ["category", "phase", "health"] as const) {
      if (p[f] !== undefined) {
        data[f] = p[f];
        statusTouched = true;
      }
    }
    if (p.needsOwner !== undefined) {
      data.needsOwner = Boolean(p.needsOwner);
      statusTouched = true;
    }
    if (p.localPort !== undefined) data.localPort = p.localPort === null ? null : Number(p.localPort);
    if (p.lastActivityAt !== undefined)
      data.lastActivityAt = p.lastActivityAt ? new Date(String(p.lastActivityAt)) : null;
    if (p.status === "ACTIVE" || p.status === "ARCHIVED") data.status = p.status;
    if (p.description !== undefined) data.description = p.description;
    if (p.icon !== undefined) data.icon = p.icon;
    if (p.color !== undefined) data.color = p.color;
    if (statusTouched) {
      data.statusUpdatedAt = new Date();
      data.statusUpdatedBy = AGENT;
    }

    if (!project) {
      const name = typeof p.name === "string" && p.name.trim() ? p.name.trim() : slug;
      const maxSort = await prisma.project.aggregate({
        where: { userId: agent.userId },
        _max: { sortOrder: true },
      });
      project = await prisma.project.create({
        data: {
          ...data,
          name,
          slug,
          userId: agent.userId,
          sortOrder: (maxSort._max.sortOrder ?? -1) + 1,
        } as never,
      });
      created = true;
    } else {
      if (!project.slug) data.slug = slug;
      const rename = body.rename === true;
      if (rename && typeof p.name === "string" && p.name.trim()) data.name = p.name.trim();
      // Không ghi đè mô tả / icon / màu của dự án Lộc tạo tay.
      const agentOwnsLook = project.statusUpdatedBy === AGENT || rename;
      if (!agentOwnsLook) {
        if (project.description) delete data.description;
        delete data.icon;
        delete data.color;
      }
      if (Object.keys(data).length) {
        project = await prisma.project.update({ where: { id: project.id }, data: data as never });
      }
    }

    const result = {
      project: { id: project.id, slug: project.slug, name: project.name, created },
      logs: { added: 0, duplicate: 0 },
      tasks: { added: 0, updated: 0, skipped: [] as string[] },
      pages: { added: 0, updated: 0, skipped: [] as string[] },
    };

    // ── 2. Nhật ký ─────────────────────────────────────────────
    const logs = Array.isArray(body.logs) ? (body.logs as Record<string, unknown>[]) : [];
    let latestLog: Date | null = null;
    for (const l of logs) {
      const title = typeof l.title === "string" ? l.title.trim() : "";
      if (!title) return bad("Nhật ký thiếu title");
      const kind = l.kind ? String(l.kind) : "SESSION";
      if (!LOG_KINDS[kind]) return bad(`kind không hợp lệ: ${kind}`);
      const date = l.date ? new Date(String(l.date)) : new Date();
      if (isNaN(date.getTime())) return bad(`date không hợp lệ: ${l.date}`);

      const dup = await prisma.projectLog.findFirst({
        where: { projectId: project.id, kind, title, date: dayRange(date) },
      });
      if (dup) {
        result.logs.duplicate += 1;
        continue;
      }
      await prisma.projectLog.create({
        data: {
          projectId: project.id,
          kind,
          title,
          date,
          body: l.body ? String(l.body) : null,
          author: AGENT,
        },
      });
      result.logs.added += 1;
      if (!latestLog || date > latestLog) latestLog = date;
    }
    if (latestLog && (!project.lastActivityAt || latestLog > project.lastActivityAt)) {
      await prisma.project.update({
        where: { id: project.id },
        data: { lastActivityAt: latestLog },
      });
    }

    // ── 3. Việc ────────────────────────────────────────────────
    const tasks = Array.isArray(body.tasks) ? (body.tasks as Record<string, unknown>[]) : [];
    for (const t of tasks) {
      const title = typeof t.title === "string" ? t.title.trim() : "";
      if (!title) return bad("Việc thiếu title");
      if (t.status && !TASK_STATUS_LABELS[String(t.status)]) return bad(`status không hợp lệ: ${t.status}`);
      if (t.priority && !TASK_PRIORITY_LABELS[String(t.priority)])
        return bad(`priority không hợp lệ: ${t.priority}`);

      const existing = await prisma.task.findFirst({
        where: { projectId: project.id, title: { equals: title, mode: "insensitive" } },
      });

      const td: Record<string, unknown> = {};
      if (t.status) td.status = t.status;
      if (t.priority) td.priority = t.priority;
      if (t.description !== undefined) td.description = t.description ? String(t.description) : null;
      if (t.dueDate !== undefined) td.dueDate = t.dueDate ? new Date(String(t.dueDate)) : null;
      if (t.waitingOn !== undefined) td.waitingOn = t.waitingOn ? String(t.waitingOn) : null;
      if (t.needsOwner !== undefined) td.needsOwner = Boolean(t.needsOwner);

      if (existing) {
        if (existing.source !== AGENT) {
          result.tasks.skipped.push(title);
          continue;
        }
        await prisma.task.update({ where: { id: existing.id }, data: td as never });
        result.tasks.updated += 1;
      } else {
        const maxSort = await prisma.task.aggregate({
          where: { projectId: project.id },
          _max: { sortOrder: true },
        });
        await prisma.task.create({
          data: {
            ...td,
            title,
            projectId: project.id,
            source: AGENT,
            sortOrder: (maxSort._max.sortOrder ?? -1) + 1,
          } as never,
        });
        result.tasks.added += 1;
      }
    }

    // ── 4. Tài liệu ────────────────────────────────────────────
    const pages = Array.isArray(body.pages) ? (body.pages as Record<string, unknown>[]) : [];
    for (const pg of pages) {
      const title = typeof pg.title === "string" ? pg.title.trim() : "";
      if (!title) return bad("Trang thiếu title");
      const markdown = typeof pg.markdown === "string" ? pg.markdown : "";

      const existing = await prisma.page.findFirst({
        where: { projectId: project.id, title, parentId: null },
      });
      const pd: Record<string, unknown> = {
        content: markdownToBlocks(markdown),
        sourcePath: pg.sourcePath ? String(pg.sourcePath) : null,
      };
      if (pg.icon) pd.icon = String(pg.icon);
      if (pg.pinned !== undefined) pd.isPinned = Boolean(pg.pinned);

      if (existing) {
        if (existing.source !== AGENT) {
          result.pages.skipped.push(title);
          continue;
        }
        await prisma.page.update({ where: { id: existing.id }, data: pd as never });
        result.pages.updated += 1;
      } else {
        const maxSort = await prisma.page.aggregate({
          where: { projectId: project.id, parentId: null },
          _max: { sortOrder: true },
        });
        await prisma.page.create({
          data: {
            ...pd,
            title,
            projectId: project.id,
            source: AGENT,
            sortOrder: (maxSort._max.sortOrder ?? -1) + 1,
          } as never,
        });
        result.pages.added += 1;
      }
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("Agent sync error:", error);
    return NextResponse.json({ error: "Không ghi được: " + (error as Error).message }, { status: 500 });
  }
}
