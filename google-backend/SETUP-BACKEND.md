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
