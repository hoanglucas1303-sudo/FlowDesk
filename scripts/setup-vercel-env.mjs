// Đặt biến môi trường production trên Vercel mà không in giá trị ra màn hình.
// - DATABASE_URL: lấy từ .env (local và online dùng chung DB Neon).
// - AUTH_SECRET, APP_PASSWORD: sinh riêng cho bản online, lưu ở .env.production.local
//   (file bị gitignore) để Lộc mở ra xem mật khẩu.
// Chạy: node scripts/setup-vercel-env.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { randomBytes, randomInt } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const parse = (file) => {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim().replace(/^"(.*)"$/, "$1");
  }
  return out;
};

const local = parse(path.join(root, ".env"));
const prodFile = path.join(root, ".env.production.local");
const prod = parse(prodFile);

if (!prod.AUTH_SECRET) prod.AUTH_SECRET = randomBytes(36).toString("base64url");
if (!prod.APP_PASSWORD) {
  const words = ["Lab", "Flow", "Desk", "Nova", "Bien", "May", "Song", "Nui", "Trang", "Gio"];
  const pick = () => words[randomInt(words.length)];
  prod.APP_PASSWORD = `${pick()}-${pick()}-${randomInt(1000, 9999)}-${randomBytes(3).toString("hex")}`;
}
writeFileSync(
  prodFile,
  `# Bản online FlowDesk (Vercel). Không commit.\n# Mật khẩu đăng nhập bản online:\nAPP_PASSWORD=${prod.APP_PASSWORD}\nAUTH_SECRET=${prod.AUTH_SECRET}\n`
);

const vars = {
  DATABASE_URL: local.DATABASE_URL,
  AUTH_SECRET: prod.AUTH_SECRET,
  APP_PASSWORD: prod.APP_PASSWORD,
};

for (const [name, value] of Object.entries(vars)) {
  if (!value) {
    console.error(`Thiếu ${name}`);
    process.exit(1);
  }
  spawnSync("npx", ["vercel", "env", "rm", name, "production", "--yes"], { cwd: root, shell: true, stdio: "ignore" });
  const r = spawnSync("npx", ["vercel", "env", "add", name, "production", "--sensitive"], {
    cwd: root,
    shell: true,
    input: value,
    encoding: "utf8",
  });
  console.log(`${name}: ${r.status === 0 ? "đã đặt" : "LỖI — " + (r.stderr || r.stdout || "").trim().split("\n").pop()}`);
  if (r.status !== 0) process.exit(1);
}
console.log("Xong. Mật khẩu bản online nằm ở .env.production.local");
