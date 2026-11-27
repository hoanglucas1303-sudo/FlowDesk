#!/usr/bin/env node
// fd — dòng lệnh để agent đọc / ghi FlowDesk qua cửa /api/agent.
//
//   node scripts/fd.mjs list                 toàn cảnh mọi dự án
//   node scripts/fd.mjs show <slug>          trạng thái + việc + nhật ký một dự án
//   node scripts/fd.mjs sync <file.json>     ghi (file chứa 1 object hoặc mảng object)
//
// Đọc FLOWDESK_URL + FLOWDESK_TOKEN từ .env.agent ở thư mục gốc FlowDesk.
// Khuôn dữ liệu của "sync": xem docs/agent-api.md.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadEnv() {
  const env = {};
  let text;
  try {
    text = readFileSync(path.join(root, ".env.agent"), "utf8");
  } catch {
    console.error("Không thấy .env.agent — chạy scripts/create-agent-token.mjs trước.");
    process.exit(2);
  }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].trim();
  }
  return env;
}

const env = loadEnv();
const base = (process.env.FLOWDESK_URL || env.FLOWDESK_URL || "").replace(/\/$/, "");
const token = env.FLOWDESK_TOKEN;

async function call(method, route, body) {
  const res = await fetch(base + route, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { error: text.slice(0, 300) };
  }
  if (!res.ok) throw new Error(`${res.status} ${json.error || text.slice(0, 200)}`);
  return json;
}

const day = (d) => (d ? String(d).slice(0, 10) : "—");
const [cmd, arg] = process.argv.slice(2);

try {
  if (cmd === "list") {
    const rows = await call("GET", "/api/agent/projects");
    for (const p of rows) {
      console.log(
        [
          (p.slug || "(chưa có slug)").padEnd(34),
          (p.phase || "-").padEnd(8),
          (p.health || "-").padEnd(9),
          p.needsOwner ? "CHỜ LỘC" : "       ",
          day(p.lastActivityAt),
          `${p.openTasks} việc mở`,
          "|",
          p.name,
        ].join(" ")
      );
    }
    console.log(`\n${rows.length} dự án · ${base}`);
  } else if (cmd === "show" && arg) {
    const p = await call("GET", `/api/agent/projects/${encodeURIComponent(arg)}`);
    console.log(`${p.name}  [${p.phase || "-"} · ${p.health || "-"}]${p.needsOwner ? "  ← CHỜ LỘC" : ""}`);
    for (const [label, key] of [
      ["Là gì", "summary"],
      ["Hiện trạng", "currentState"],
      ["Tiếp theo", "nextStep"],
      ["Đang chờ", "waitingOn"],
      ["Thư mục", "localPath"],
      ["Live", "liveUrl"],
      ["KB", "kbPath"],
    ]) {
      if (p[key]) console.log(`  ${label}: ${p[key]}`);
    }
    console.log(`\nViệc (${p.tasks.length}):`);
    for (const t of p.tasks)
      console.log(`  [${t.status}] ${t.title}${t.needsOwner ? "  ← chờ Lộc" : ""}${t.source ? "" : "  (Lộc tạo)"}`);
    console.log(`\nNhật ký gần đây:`);
    for (const l of p.logs) console.log(`  ${day(l.date)} ${l.kind.padEnd(9)} ${l.title}`);
    console.log(`\nTài liệu: ${p.pages.map((x) => x.title).join(" · ") || "—"}`);
  } else if (cmd === "sync" && arg) {
    const data = JSON.parse(readFileSync(path.resolve(arg), "utf8"));
    const items = Array.isArray(data) ? data : [data];
    let failed = 0;
    for (const item of items) {
      try {
        const r = await call("POST", "/api/agent/sync", item);
        const skipped = [...r.tasks.skipped, ...r.pages.skipped];
        console.log(
          `${r.project.created ? "TẠO " : "SỬA "} ${String(r.project.slug).padEnd(34)} nhật ký +${r.logs.added} · việc +${r.tasks.added}/~${r.tasks.updated} · trang +${r.pages.added}/~${r.pages.updated}` +
            (skipped.length ? ` · bỏ qua (Lộc tạo): ${skipped.join(", ")}` : "")
        );
      } catch (e) {
        failed += 1;
        console.error(`LỖI  ${item?.project?.slug}: ${e.message}`);
      }
    }
    console.log(`\n${items.length - failed}/${items.length} dự án ghi xong · ${base}`);
    if (failed) process.exit(1);
  } else {
    console.log("Dùng: fd.mjs list | show <slug> | sync <file.json>");
    process.exit(2);
  }
} catch (e) {
  console.error("Lỗi:", e.message);
  process.exit(1);
}
