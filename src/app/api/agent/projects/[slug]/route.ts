import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAgent } from "@/lib/agent-auth";

type RouteContext = { params: Promise<{ slug: string }> };

// GET /api/agent/projects/[slug] — chi tiết một dự án: trạng thái, việc, nhật ký gần đây
export async function GET(request: NextRequest, context: RouteContext) {
  const agent = await getAgent(request);
  if (!agent) {
    return NextResponse.json({ error: "Token agent không hợp lệ" }, { status: 401 });
  }

  const { slug } = await context.params;
  const project = await prisma.project.findFirst({
    where: { slug, userId: agent.userId },
    include: {
      tasks: {
        orderBy: [{ status: "asc" }, { sortOrder: "asc" }],
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          waitingOn: true,
          needsOwner: true,
          source: true,
        },
      },
      logs: {
        orderBy: { date: "desc" },
        take: 20,
        select: { id: true, kind: true, date: true, title: true, body: true, author: true },
      },
      pages: { select: { id: true, title: true, source: true, sourcePath: true, updatedAt: true } },
    },
  });

  if (!project) {
    return NextResponse.json({ error: "Không tìm thấy dự án" }, { status: 404 });
  }
  return NextResponse.json(project);
}
