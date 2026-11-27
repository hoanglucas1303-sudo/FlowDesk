import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAgent } from "@/lib/agent-auth";

// GET /api/agent/projects — toàn cảnh mọi dự án (cho agent đọc trước khi ghi)
export async function GET(request: NextRequest) {
  const agent = await getAgent(request);
  if (!agent) {
    return NextResponse.json({ error: "Token agent không hợp lệ" }, { status: 401 });
  }

  const projects = await prisma.project.findMany({
    where: { userId: agent.userId },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    select: {
      id: true,
      slug: true,
      name: true,
      status: true,
      category: true,
      phase: true,
      health: true,
      currentState: true,
      nextStep: true,
      waitingOn: true,
      needsOwner: true,
      lastActivityAt: true,
      statusUpdatedAt: true,
      tasks: { where: { status: { not: "DONE" } }, select: { id: true } },
    },
  });

  return NextResponse.json(
    projects.map(({ tasks, ...p }) => ({ ...p, openTasks: tasks.length }))
  );
}
