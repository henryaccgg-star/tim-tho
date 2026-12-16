# Hướng dẫn cài đặt Backend 0đ (Gemini 2.5 Flash + Zalo Bot Hagent trên `henryaccgg@gmail.com`)

Backend này chạy **24/24 trên Google Cloud** (kể cả khi máy Mac tắt nguồn) để tự động:
1. Nhận tin **Báo GPS** và **Thỏa thuận hậu tạ kín (Không GPS)** từ Website → tách lưu vào Google Sheet riêng tư `Tim_Be_Tho_LienHeKin_PRIVATE` (`18R55fPKaIUufz8Guq4uCn_Km6klE0N_aVM_dAtaz14o`).
2. Nhờ **Gemini 2.5 Flash Free Tier** phân loại mức khẩn cấp & soi dấu hiệu cò lừa đảo đòi cọc trước.
3. Gửi thông báo tức thì vào **Zalo cá nhân của Hiếu qua Bot Hagent**.
4. Tự động quét email thông báo **Hộp thư / Bình luận Fanpage Facebook** trên `henryaccgg@gmail.com` mỗi 5 phút để báo về Zalo.

---

## Bước 1 — Lấy Gemini API Key miễn phí (30 giây)
1. Đăng nhập **[Google AI Studio](https://aistudio.google.com/apikey)** bằng tài khoản `henryaccgg@gmail.com`.
2. Bấm **Create API key** → sao chép chuỗi `AIzaSy...` (Free Tier hoàn toàn miễn phí).

---

## Bước 2 — Gắn `Code.gs` vào Google Sheet riêng tư
1. Mở Google Sheet riêng tư **`Tim_Be_Tho_LienHeKin_PRIVATE`** trong thư mục `Tim_Be_Tho_Project` trên tài khoản `henryaccgg@gmail.com`:
   `https://docs.google.com/spreadsheets/d/18R55fPKaIUufz8Guq4uCn_Km6klE0N_aVM_dAtaz14o/edit`
2. Chọn menu **Tiện ích (Extensions) → Apps Script**.
3. Xóa mã mặc định, dán toàn bộ nội dung file [`Code.gs`](./Code.gs) vào và bấm Lưu (`Cmd+S`).

---

## Bước 3 — Khai báo Script Properties (Bảo mật Token 100%)
Trong giao diện Apps Script → bấm **Cài đặt dự án (⚙️ Project Settings)** → kéo xuống mục **Thuộc tính tập lệnh (Script Properties)** → bấm **Thêm thuộc tính tập lệnh** cho đúng 4 khóa sau:

| Thuộc tính | Giá trị cần điền |
|---|---|
| `GEMINI_API_KEY` | Khóa `AIzaSy...` lấy ở Bước 1 *(nếu bỏ trống vẫn gửi Zalo bình thường theo chế độ fallback)* |
| `ZALO_BOT_TOKEN` | Token đọc từ máy Mac tại `~/Library/Application Support/Zalo T3 Bridge/token` |
| `ZALO_CHAT_ID` | `owner_chat_id` đọc từ `~/Library/Application Support/Zalo T3 Bridge/owner.json` |
| `TEAM_PIN` | Mã PIN tự đặt cho gia đình (ví dụ 6 số bí mật để dùng màn hình `?mode=team`) |

---

## Bước 4 — Deploy Web App & Chạy thử
1. Bấm nút **Triển khai (Deploy) → Tùy chọn triển khai mới (New deployment)** → chọn loại **Ứng dụng web (Web app)**.
   - **Thực thi dưới danh nghĩa (Execute as):** `Tôi (henryaccgg@gmail.com)`
   - **Người có quyền truy cập (Who has access):** `Bất kỳ ai (Anyone)` *(để người dân đi đường bấm Báo GPS / Hậu tạ kín trên Website gửi được mà không cần đăng nhập Google)*.
2. Bấm **Triển khai** → cấp quyền Google Sheets & Gmail cho chính mình → sao chép URL dạng `https://script.google.com/macros/s/.../exec`.
3. Dán URL đó vào trường `APPS_SCRIPT_WEBAPP_URL` trong [`js/config.js`](../js/config.js).
4. Trong Apps Script editor, chọn hàm `testZaloConnection` trên thanh trên cùng và bấm **Chạy (Run)** để kiểm tra tin nhắn thử nghiệm nhảy ngay vào Zalo cá nhân Hiếu.

---

## Bước 5 — Bật Trigger quét Hộp thư Fanpage qua Gmail (Tùy chọn khuyên dùng)
1. Trong Fanpage Facebook, bật nhận email thông báo về `henryaccgg@gmail.com` khi có tin nhắn / bình luận mới.
2. Trong Apps Script editor → chọn biểu tượng **Đồng hồ báo thức (Triggers)** ở thanh trái → **Thêm trình kích hoạt (Add Trigger)**:
   - Chọn hàm: `scanFanpageGmailToZalo`
   - Nguồn sự kiện: `Theo thời gian (Time-driven)`
   - Tần suất: `Bộ đếm phút (Minutes timer)` → `5 phút một lần`.

---

# Phần 2 — Cài đặt Zalo Bot Cộng Đồng + Cloudflare Worker 0đ (Không cần VPS, ~5 phút)

Kiến trúc: **Người dân nhắn Zalo Bot Cộng Đồng → Cloudflare Worker (miễn phí 100.000 req/ngày) → Google Apps Script `Code.gs` (`type: "zalo_community_report"`) → Lưu ảnh vào Google Drive + Ghi Google Sheet PRIVATE + Gemini 2.5 Flash phân loại & chống lừa đảo → Đẩy cảnh báo về Zalo cá nhân Hiếu qua Bot Hagent.**

---

## Bước 6 — Tạo Bot Zalo Cộng Đồng mới trên Zalo Bot Creator
1. Truy cập **Zalo Bot Creator** (trên hệ thống Zalo Platforms) và tạo **1 Bot mới hoàn toàn** dành riêng cho người dân nhắn tin báo tin (ví dụ: *Bot Báo Tin Bé Thỏ 24/7*).
2. Sao chép Token của Bot mới này làm **`COMMUNITY_ZALO_BOT_TOKEN`**.
   - ⚠️ **QUAN TRỌNG:** **TUYỆT ĐỐI KHÔNG** dùng chung Token với Bot Hagent của `Zalo T3 Bridge` (`ZALO_BOT_TOKEN` dùng để đẩy cảnh báo nội bộ cho Hiếu). Tách riêng 2 bot giúp tránh vòng lặp tin nhắn và bảo vệ bot điều phối nội bộ.
3. *(Tùy chọn trên Website)* Sau khi có đường dẫn công khai của Bot Zalo Cộng Đồng, dán vào `CONTACT.zaloCommunityBotUrl` trong [`js/config.js`](../js/config.js) để website tự hiện thêm nút **Nhắn Zalo Bot Báo Tin 24/7** trong phần hành động dự phòng (để trống `""` nếu chưa dùng).

---

## Bước 7 — Cập nhật `Code.gs`, thêm `WORKER_FORWARD_SECRET` và Deploy lại Web App
1. Mở lại Apps Script của Google Sheet `Tim_Be_Tho_LienHeKin_PRIVATE` (`18R55fPKaIUufz8Guq4uCn_Km6klE0N_aVM_dAtaz14o`).
2. Dán toàn bộ nội dung [`Code.gs`](./Code.gs) bản mới nhất (đã hỗ trợ `type: "zalo_community_report"`, tự tải ảnh Zalo về Drive, chống trùng `message_id` bằng `CacheService` và phân luồng `PrivateNegotiations` / `RawSightings`).
3. Vào **Cài đặt dự án (⚙️ Project Settings) → Thuộc tính tập lệnh (Script Properties)** → bấm **Thêm thuộc tính tập lệnh**:

| Thuộc tính | Giá trị cần điền |
|---|---|
| `WORKER_FORWARD_SECRET` | *(Tùy chọn khuyên dùng)* Chuỗi mật khẩu ngẫu nhiên do bạn tự đặt để xác thực request chỉ đến từ Cloudflare Worker của bạn |

4. Bấm **Triển khai (Deploy) → Tùy chọn triển khai mới (New deployment)** *(hoặc **Quản lý triển khai (Manage deployments) → Sửa (Edit) → Phiên bản mới (New version)** để giữ nguyên URL cũ)* rồi bấm **Triển khai** để kích hoạt phiên bản code mới.

---

## Bước 8 — Triển khai `cloudflare-zalo-worker/` (Chọn 1 trong 2 cách)

Thư mục [`cloudflare-zalo-worker/`](../cloudflare-zalo-worker) đã chứa sẵn mã nguồn Worker và script đăng ký Webhook. Bạn có thể triển khai bằng CLI hoặc trực tiếp trên Web UI mà không cần cài gì thêm:

### Cách 1: Triển khai nhanh bằng CLI (`wrangler`)
1. Mở Terminal vào thư mục worker:
   ```bash
   cd cloudflare-zalo-worker
   ```
2. Đăng nhập Cloudflare (chỉ lần đầu) và deploy Worker:
   ```bash
   npx wrangler login
   npx wrangler deploy
   ```
   Ghi lại URL Worker vừa được cấp (dạng `https://tim-tho-zalo-bot.<subdomain>.workers.dev`).
3. Nạp đủ **4 Secrets** vào Worker (mỗi lệnh sẽ hỏi bạn dán giá trị tương ứng):
   ```bash
   npx wrangler secret put ZALO_WEBHOOK_SECRET
   npx wrangler secret put COMMUNITY_ZALO_BOT_TOKEN
   npx wrangler secret put APPS_SCRIPT_WEBAPP_URL
   npx wrangler secret put WORKER_FORWARD_SECRET
   ```
   - `ZALO_WEBHOOK_SECRET`: Chuỗi bí mật tự đặt để xác thực header webhook từ Zalo Bot API.
   - `COMMUNITY_ZALO_BOT_TOKEN`: Token Bot Zalo Cộng Đồng tạo ở Bước 6 (**không dùng token Bot Hagent**).
   - `APPS_SCRIPT_WEBAPP_URL`: URL `/exec` của Web App Apps Script (Bước 4 / Bước 7).
   - `WORKER_FORWARD_SECRET`: Khớp y hệt giá trị `WORKER_FORWARD_SECRET` đã khai báo ở Bước 7.
4. Đăng ký Webhook URL với Zalo Bot API (truyền đủ 3 biến môi trường):
   ```bash
   COMMUNITY_ZALO_BOT_TOKEN="<token-bot-moi>" \
   WORKER_WEBHOOK_URL="https://tim-tho-zalo-bot.<subdomain>.workers.dev/webhook" \
   ZALO_WEBHOOK_SECRET="<chuoi-bi-mat-8-den-256-ky-tu>" \
   npm run webhook:set
   ```

### Cách 2: Triển khai qua Cloudflare Web UI (0 cài đặt trên máy)
1. Đăng nhập [Cloudflare Dashboard](https://dash.cloudflare.com/) (gói **Workers Free**) → vào **Workers & Pages → Create → Create Worker** → bấm **Edit code**.
2. Copy toàn bộ nội dung file `worker.mjs` trong `cloudflare-zalo-worker/` dán vào trình soạn thảo trên web và bấm **Deploy**.
3. Vào tab **Settings → Variables and Secrets** của Worker vừa tạo, thêm đủ 4 biến dưới dạng **Secret**:
   - `ZALO_WEBHOOK_SECRET`
   - `COMMUNITY_ZALO_BOT_TOKEN`
   - `APPS_SCRIPT_WEBAPP_URL`
   - `WORKER_FORWARD_SECRET`
   Sau đó bấm **Save & Deploy**.
4. Đăng ký Webhook cho Bot Zalo Cộng Đồng bằng 1 trong 2 lệnh sau:
   - Dùng script có sẵn:
     ```bash
     cd cloudflare-zalo-worker
     COMMUNITY_ZALO_BOT_TOKEN="<token-bot-moi>" \
     WORKER_WEBHOOK_URL="https://<ten-worker>.<subdomain>.workers.dev/webhook" \
     ZALO_WEBHOOK_SECRET="<chuoi-bi-mat-8-den-256-ky-tu>" \
     node scripts/set-webhook.mjs set
     ```
   - Hoặc chạy trực tiếp 1 lệnh `curl` tới `setWebhook`:
     ```bash
     curl -X POST "https://bot-api.zaloplatforms.com/bot<COMMUNITY_ZALO_BOT_TOKEN>/setWebhook" \
       -H "Content-Type: application/json" \
       -d '{"url":"https://<ten-worker>.<subdomain>.workers.dev/webhook","secret_token":"<ZALO_WEBHOOK_SECRET>"}'
     ```

### Kiểm tra sau khi hoàn tất
- Nhắn thử cho Bot Zalo Cộng Đồng 1 tin kèm ảnh và link `maps.app.goo.gl` → ảnh sẽ tự lưu vào thư mục `Anh_Nguoi_Dan_Bao_Tin` trên Google Drive, tin ghi vào Google Sheet và đẩy cảnh báo kèm đánh giá Gemini AI về Zalo cá nhân của Hiếu qua Bot Hagent.
