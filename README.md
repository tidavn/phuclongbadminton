# PhucLong 2.0 — Phúc Long Badminton · Giải Nội Bộ lần 2 năm 2026

Site RIÊNG, giao diện mới (bản 2.0) cho giải đấu nội bộ CLB Phúc Long
Badminton — không phải bản live cũ (`phuc-long-badminton.vercel.app`).
Bốc thăm chia đội, lịch thi đấu 2 sân, nhập điểm trực tiếp, xếp hạng, sơ đồ
play-off/bán kết/chung kết. Thể thức Cuộc Đua 80 Điểm — 5 đội × 4 VĐV,
8 lượt đấu, 32 trận.

Khác bản live cũ: hero logo rồng in mờ + đếm ngược, lịch timeline theo
vòng, nút "Chia nhánh — Xếp nhánh đấu ngay" ở 15/15, nhập điểm tay ở mục
riêng, bục Vinh danh Nhất lên đầu (phát sáng theo hạng), banner vô địch
thẻ vàng riêng dưới CK-01.

## Chạy local

```bash
npm install
npm run build
ALLOW_MEMORY_DB=1 npm run start   # mo http://localhost:3000
```

Không cần database khi chạy local: app tự dùng Postgres ảo trong bộ nhớ
(pg-mem) và seed đủ dữ liệu giải (20 VĐV, 8 lượt, 32 trận chưa đấu). Dùng
`npm run start` (bản build) để kiểm thử tương tác đầy đủ — `npm run dev`
vẫn chạy được nhưng Next dev tách module theo route nên thao tác ghi không
giữ lại giữa các request. **Bản local chỉ để kiểm thử — bốc thử xong thì
dùng nút "Đặt lại bốc thăm" trong tab Bốc thăm để reset trước giờ bốc
chính thức.**

## API

- `GET /api/health` — kiểm tra server.
- `GET /api/state` — toàn bộ state giải (tự seed khi database trống).
- `POST /api/action` — mọi thao tác: `drawNext`, `redrawDraw`, `swapPlayers`,
  `setTeamBranch`, `randomizeBranches`, `resetDraw`, `tapScore`,
  `undoLastPoint`, `setContentScore`, `startMatch`, `endMatch`, `reopenMatch`,
  `setMatchTimes`, `resetMatch`, `resetPairing`, `setPairingWinner`,
  `renamePlayer`, `changePosition`, `addPlayer`, `replacePlayer`,
  `deletePlayer`.
- Trả JSON `{ ok: true, data }` hoặc `{ ok: false, error }`.

## Database (bản public trên Vercel)

Production **bắt buộc** dùng Postgres thật — database RIÊNG của site 2.0,
không dùng chung database của bản live cũ. Dùng **Neon** (free tier,
database mới `phuclongbadminton-db`, nối qua `DATABASE_URL`); cũng chấp
nhận Vercel Postgres qua `POSTGRES_URL`. Không có URL mà chạy production
thì API trả lỗi "Chưa cấu hình database" (không tự dùng bộ nhớ).

Lần đầu mở web, app tự tạo bảng và seed dữ liệu giải (chưa bốc thăm lượt
nào — sạch 0/15). Muốn reset toàn bộ bốc thăm: nút "Đặt lại bốc thăm" ở
tab Bốc thăm.

Biến môi trường (xem `.env.example`):

```bash
POSTGRES_URL=postgres://...   # Vercel Postgres (production)
# DATABASE_URL=...            # thay thế POSTGRES_URL nếu dùng Neon/Supabase
```

Không commit file `.env` thật.

## Trailer video

Trình phát ở tab Tổng quan đọc file `public/trailer.mp4` (bản v3, 47 giây,
đã có trong repo) với poster là logo CLB (`public/logo.png`). Logo rồng
in mờ dùng file `public/logo-watermark.png` (nền trắng đã tách trong
suốt).

## Deploy Vercel

1. Push repo này lên GitHub `tidavn/phuclongbadminton`.
2. Vercel Dashboard (team `tida`) → Add New → Project → Import repo
   `phuclongbadminton`.
3. Tạo database Postgres mới (Neon free tier, database
   `phuclongbadminton-db`) và gắn `DATABASE_URL` vào project (Settings →
   Environment Variables). Không dùng database của bản live cũ.
4. Deploy. Mở link `https://phuclongbadminton.vercel.app` kiểm tra lại:
   bốc đủ 15 lượt, bấm "Chia nhánh — Xếp nhánh đấu ngay", nhập điểm 1
   lượt, thử mục Nhập điểm tay riêng.

## Cấu trúc giải (để đối chiếu)

- Nhánh 1: 3 đội vòng tròn (N1-01, N1-02, N1-03). Nhánh 2: 2 đội (N2-01).
- Play-off PO-01: hạng 3 Nhánh 1 vs hạng 2 Nhánh 2 → thắng vào BK-01.
- BK-01: nhất Nhánh 1 vs thắng PO-01. BK-02: nhì Nhánh 1 vs nhất Nhánh 2.
- CK-01: thắng BK-01 vs thắng BK-02.
- Mỗi lượt: 4 trận đôi — trận 1 cặp (B1+B2), trận 2 cặp (A+Nữ),
  trận 3 cặp (B1+Nữ), trận 4 cặp (A+B2) (Đua 80). Cả 4 trận đều chạm 21
  điểm riêng là thắng trận, không cần cách 2, không bao giờ 21–21. Đội
  thắng lượt tính theo tổng điểm: đội nào chạm 80 tổng trước thì thắng
  lượt (khóa ngay); nếu trận 4 kết thúc mà chưa đội nào chạm 80 thì đội
  có tổng cao hơn thắng lượt; hòa tổng thì đội thắng trận 4 thắng lượt.
- Xếp hạng nhánh theo điểm (+1 thắng lượt / −1 thua lượt), hòa điểm thì
  xét tổng điểm ghi.
- 3 trận đầu chạm 21 là thắng (không cần cách 2). Đồng hồ đếm lên từ lúc bắt đầu trận.
- Lịch: 2 sân song song, khai mạc 7h30, bắt đầu 8h00, không nghỉ trưa,
  kết thúc ~15:05. Giờ trong lịch chỉ là dự kiến — trận có thể nhanh hoặc
  chậm hơn; khi trận đầu tiên bắt đầu, giờ bắt đầu thực tế đó làm mốc
  chuẩn và các trận sau dời theo giờ kết thúc thật. Giờ bắt đầu/kết thúc
  thực tế của từng trận được ghi vào số liệu.
- Giải thưởng: Nhất 1 đội (vô địch chung kết), Nhì 1 đội (thua chung
  kết), Giải Ba 1 đội duy nhất (đội thua bán kết có tổng điểm bán kết cao
  hơn; hòa thì xét hiệu số trong trận bán kết đó, vẫn hòa thì đội thua
  BK-01), Khuyến khích 2 đội (đội thua bán kết còn lại + đội thua
  play-off). Cả 5 đội đều có giải.
