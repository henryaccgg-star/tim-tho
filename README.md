# Tìm Bé Corgi Thỏ • Bản Đồ & Hệ Thống Theo Dõi (0đ Static + Google Backend)

Website theo dõi tìm kiếm bé **Thỏ** (Pembroke Welsh Corgi cái, 7–8 tuổi, thất lạc lúc **11:00 ngày 13/12/2026** tại **Công viên Võ Thị Sáu, Thanh Nhàn, Hai Bà Trưng, Hà Nội**).

- **Hotline / Zalo 24/24:** Hiếu — `0348 260 064`
- **Fanpage chính thức:** [Tìm chó Corgi Thỏ - Hà Nội](https://web.facebook.com/profile.php?id=61597375510923)
- **Kiến trúc bản đồ tham chiếu:** [`HandsOnDataViz/leaflet-maps-with-google-sheets`](https://github.com/HandsOnDataViz/leaflet-maps-with-google-sheets) & [`carderne/leaflet-gsheets`](https://github.com/carderne/leaflet-gsheets) (Leaflet + OpenStreetMap + PapaParse, 0đ phí API Google Maps).

## Các chế độ trên Website
- **Trang chủ (`/`):** Bản đồ theo dõi trực tiếp, bộ lọc danh mục, thư viện nhận dạng an toàn, 2 kênh báo tin tách biệt (**📍 Báo GPS 1 chạm** & **🤝 Liên hệ riêng thỏa thuận hậu tạ — Không bật GPS**).
- **Xuất báo cáo Fanpage 20:00 (`/?mode=poster`):** Render tự động từ Google Sheets sang khung `1080×1350` kèm mã QR sống + nút tải PNG & copy caption.
- **In tờ rơi A4 (`/?mode=flyer`):** Tờ rơi A4 kèm QR động; khi đổi trạng thái `DA_TIM_THAY` trên `DailySummary` toàn bộ QR cũ tự chuyển sang thông báo cảm ơn.
- **Điều phối gia đình (`/?mode=team`):** Đếm ngược lịch Chợ Phiên Âm lịch Hà Nội (`js/lunar.js`), lớp vùng phủ áp phích 150m lộ **"vùng trắng"**, và form nhập điểm nhanh ngoài đường.

## Triển khai Hosting miễn phí (GitHub Pages hoặc Cloudflare Pages)
1. Push mã nguồn trong thư mục này lên repo `henryaccgg-star/tim-tho` nhánh `main`.
2. **GitHub Pages:** Vào `Settings -> Pages -> Source: Deploy from a branch (main / root)` → có link `https://henryaccgg-star.github.io/tim-tho/`.
3. **Cloudflare Pages (Khuyên dùng — link ngắn đẹp):** Kết nối repo `henryaccgg-star/tim-tho` trên Cloudflare Pages (Framework preset: `None`, Build command: để trống, Output directory: `/`) → nhận link `https://tim-tho.pages.dev`.
4. Cài đặt Backend tự động phân loại Gemini AI & bắn thông báo Zalo Bot Hagent theo hướng dẫn tại [`google-backend/SETUP-BACKEND.md`](./google-backend/SETUP-BACKEND.md).
