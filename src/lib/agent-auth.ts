import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";

// Cửa ghi cho agent (Claude ghi chép). Token chỉ lưu dạng băm; agent KHÔNG có
// đường nào vào Vault: mọi route /api/agent/* chỉ đụng Project / Task / Page / Log.

export function hashAgentToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateAgentToken(): string {
  return "fd_" + randomBytes(32).toString("base64url");
}

export interface AgentIdentity {
  userId: string;
  tokenId: string;
  name: string;
}

export async function getAgent(request: Request): Promise<AgentIdentity | null> {
  const header = request.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(fd_[A-Za-z0-9_-]{20,})$/);
  if (!match) return null;

  const row = await prisma.agentToken.findUnique({
    where: { tokenHash: hashAgentToken(match[1]) },
  });
  if (!row || row.revokedAt) return null;

  // Ghi dấu lần dùng gần nhất, không chặn request nếu lỗi.
  prisma.agentToken
    .update({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
    .catch(() => {});

  return { userId: row.userId, tokenId: row.id, name: row.name };
}
