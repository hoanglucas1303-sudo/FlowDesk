// Tạo token cho agent ghi chép và lưu vào .env.agent (không in token ra màn hình).
// Chạy:  node --env-file=.env scripts/create-agent-token.mjs "Claude Code" [url]
// Tạo lại sẽ THU HỒI token cũ cùng tên.
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const name = process.argv[2] || "Claude Code";
const url = process.argv[3] || "http://localhost:3034";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const prisma = new PrismaClient();
try {
  const user = await prisma.user.findFirst();
  if (!user) throw new Error("Chưa có người dùng nào trong DB");

  const revoked = await prisma.agentToken.updateMany({
    where: { name, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  const token = "fd_" + randomBytes(32).toString("base64url");
  await prisma.agentToken.create({
    data: {
      name,
      userId: user.id,
      tokenHash: createHash("sha256").update(token).digest("hex"),
    },
  });

  writeFileSync(
    path.join(root, ".env.agent"),
    `# Token agent ghi chép FlowDesk — KHÔNG commit, KHÔNG dán vào chat.\nFLOWDESK_URL=${url}\nFLOWDESK_TOKEN=${token}\n`
  );
  console.log(`Đã tạo token "${name}" (thu hồi ${revoked.count} token cũ). Lưu ở .env.agent, URL = ${url}`);
} finally {
  await prisma.$disconnect();
}
