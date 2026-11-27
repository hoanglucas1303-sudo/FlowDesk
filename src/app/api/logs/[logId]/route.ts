import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

type RouteContext = { params: Promise<{ logId: string }> };

// DELETE /api/logs/[logId]
export async function DELETE(_request: NextRequest, context: RouteContext) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });

  const { logId } = await context.params;
  const log = await prisma.projectLog.findFirst({
    where: { id: logId, project: { userId: session.userId } },
  });
  if (!log) return NextResponse.json({ error: "Không tìm thấy" }, { status: 404 });

  await prisma.projectLog.delete({ where: { id: logId } });
  return NextResponse.json({ success: true });
}
