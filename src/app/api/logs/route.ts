import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { LOG_KINDS } from "@/lib/constants";

// POST /api/logs — Lộc tự thêm một dòng nhật ký cho dự án
export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });

  const { projectId, kind, title, body, date } = await request.json();
  if (!projectId || !title?.trim()) {
    return NextResponse.json({ error: "Thiếu dự án hoặc tiêu đề" }, { status: 400 });
  }
  const k = kind || "NOTE";
  if (!LOG_KINDS[k]) return NextResponse.json({ error: "Loại nhật ký không hợp lệ" }, { status: 400 });

  const project = await prisma.project.findFirst({
    where: { id: projectId, userId: session.userId },
  });
  if (!project) return NextResponse.json({ error: "Không tìm thấy dự án" }, { status: 404 });

  const when = date ? new Date(date) : new Date();
  const log = await prisma.projectLog.create({
    data: { projectId, kind: k, title: title.trim(), body: body || null, date: when, author: "Lộc" },
  });
  if (!project.lastActivityAt || when > project.lastActivityAt) {
    await prisma.project.update({ where: { id: projectId }, data: { lastActivityAt: when } });
  }
  return NextResponse.json(log, { status: 201 });
}
