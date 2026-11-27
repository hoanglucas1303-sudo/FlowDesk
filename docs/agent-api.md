# FlowDesk — context và cửa ghi cho agent

FlowDesk là hệ thống tự quản trị dự án của AI-LAB. Lộc mở ra để nắm mọi dự án; Claude làm PM + ghi chép qua cửa `/api/agent`.

## Mô hình

- **Project**: ngoài tên / icon còn có trường tiến độ — `slug`, `category`, `phase`, `health`, `summary`, `currentState`, `nextStep`, `waitingOn`, `needsOwner`, `localPath`, `repoUrl`, `liveUrl`, `localPort`, `stack`, `kbPath`, `lastActivityAt`, `statusUpdatedAt/By`.
- **ProjectLog**: nhật ký theo ngày, có loại `SESSION` / `DECISION` / `LESSON` / `MILESTONE` / `NOTE`. Lọc Quyết định + Bài học là phần tri thức cô đọng của dự án.
- **Task**, **Page** có thêm `source` (`"Claude"` nếu agent ghi). **AgentToken** lưu token dạng băm.
- Danh mục giá trị và nhãn tiếng Việt: `src/lib/constants.ts`.

## Màn hình

- `/` — Toàn cảnh Lab: số tổng, "Đang chờ anh quyết", "Vừa diễn ra", bảng dự án theo nhóm.
- `/projects/[id]` — khối tiến độ + nhật ký gần đây; nút **Sửa tiến độ**.
- `/projects/[id]/log` — nhật ký đầy đủ, lọc theo loại, ô ghi nhanh.
- `/board` — bảng Kanban gộp mọi dự án (trang tổng quan cũ).
- `/vault`, `/production` — không đổi.

## Cửa ghi cho agent

Xác thực bằng `Authorization: Bearer fd_…`. Middleware cho `/api/agent/*` đi qua, từng route tự kiểm token (`src/lib/agent-auth.ts`). Agent **không** có route nào vào Vault; các route cũ vẫn đòi cookie phiên.

| Route | Việc |
|---|---|
| `GET /api/agent/projects` | Toàn cảnh mọi dự án |
| `GET /api/agent/projects/[slug]` | Chi tiết: tiến độ, việc, 20 nhật ký gần nhất, danh sách trang |
| `POST /api/agent/sync` | Ghi tiến độ + nhật ký + việc + trang cho một dự án |

Khuôn dữ liệu của `sync` và luật ghi: `D:\AI-LAB\.claude\skills\flowdesk-ghi-chep\SKILL.md`.

Luật bảo vệ dữ liệu nhập tay (trong `src/app/api/agent/sync/route.ts`):

- Dự án đã có: chỉ ghi trường được gửi; không đổi tên trừ khi `rename: true`; không đè mô tả / icon / màu của dự án Lộc tạo.
- Việc và trang có `source` rỗng (Lộc tạo): không sửa, trả về trong `skipped`.
- Nhật ký trùng loại + tiêu đề + ngày: bỏ qua.
- `matchName`: nhận lại một dự án Lộc tạo tay (chưa có slug) theo đúng tên, dùng lúc nạp đầu.

## Lệnh

```bash
npm run dev -- -p 3034                                              # local (preview_start flowdesk)
node scripts/fd.mjs list | show <slug> | sync <file.json>
node --env-file=.env scripts/create-agent-token.mjs "Claude Code" <url>   # tạo lại token, thu hồi token cũ cùng tên
npx prisma db push                                                  # dự án không dùng migration
```

## Biến môi trường

`DATABASE_URL` (Neon, schema `flowdesk`) · `AUTH_SECRET` (khoá ký phiên, bắt buộc ở production) · `APP_PASSWORD` (mật khẩu đăng nhập). `.env.agent` giữ `FLOWDESK_URL` + `FLOWDESK_TOKEN` cho `fd.mjs`.

Local và bản online dùng **chung một DB**: ghi ở đâu cũng hiện ở cả hai.

## Nạp đầu 27/11/2026

`seed-ailab/build_seed.py` soạn dữ liệu 59 dự án từ nhật ký `D:\AI-LAB\CLAUDE.md` + kết quả quét thư mục. Dự án không có ghi chép để tình trạng "Chưa rà". Chạy lại được, không sinh bản lặp.

## Lưu ý kỹ thuật

- Next.js 16: đọc `node_modules/next/dist/docs/` trước khi viết code (xem `AGENTS.md`).
- Lớp `dark:` của Tailwind ở đây chạy theo cài đặt hệ điều hành, không theo nút đổi theme. Code mới dùng token (`bg-bg-surface`, `text-text-primary`, `border-border`).
- Agent ghi tài liệu bằng markdown; `src/lib/markdown-blocks.ts` đổi sang khối BlockNote (tiêu đề, danh sách, ô tick, code, đậm, link).
