import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { signToken, setSessionCookie, clearSessionCookie } from "@/lib/auth";

// ── Chống dò mật khẩu: khoá tạm 15 phút sau 8 lần sai (theo IP, trong RAM) ──
const MAX_FAILURES = 8;
const LOCK_MS = 15 * 60 * 1000;
const failures = new Map<string, { count: number; first: number }>();

function isLocked(ip: string): boolean {
  const f = failures.get(ip);
  if (!f) return false;
  if (Date.now() - f.first > LOCK_MS) {
    failures.delete(ip);
    return false;
  }
  return f.count >= MAX_FAILURES;
}

function recordFailure(ip: string) {
  const f = failures.get(ip);
  if (!f || Date.now() - f.first > LOCK_MS) failures.set(ip, { count: 1, first: Date.now() });
  else f.count += 1;
}

function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

// POST /api/auth — Login
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { password } = body;

    if (!password) {
      return NextResponse.json(
        { error: "Vui lòng nhập mật khẩu" },
        { status: 400 }
      );
    }

    const ip =
      request.headers.get("x-real-ip") ||
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown";
    if (isLocked(ip)) {
      return NextResponse.json(
        { error: "Nhập sai quá nhiều lần. Thử lại sau 15 phút." },
        { status: 429 }
      );
    }

    const expected = process.env.APP_PASSWORD;
    if (!expected) {
      return NextResponse.json(
        { error: "Hệ thống chưa đặt mật khẩu truy cập (APP_PASSWORD)" },
        { status: 500 }
      );
    }

    if (!safeEqual(String(password), expected)) {
      recordFailure(ip);
      return NextResponse.json(
        { error: "Mật khẩu truy cập không đúng" },
        { status: 401 }
      );
    }
    failures.delete(ip);

    const user = await prisma.user.findFirst();

    if (!user) {
      return NextResponse.json(
        { error: "Hệ thống chưa được khởi tạo người dùng" },
        { status: 500 }
      );
    }

    const token = await signToken({ userId: user.id, email: user.email });
    await setSessionCookie(token);

    return NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "Đã xảy ra lỗi khi đăng nhập" },
      { status: 500 }
    );
  }
}

// DELETE /api/auth — Logout
export async function DELETE() {
  try {
    await clearSessionCookie();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Logout error:", error);
    return NextResponse.json(
      { error: "Đã xảy ra lỗi khi đăng xuất" },
      { status: 500 }
    );
  }
}
