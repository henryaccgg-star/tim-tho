/**
 * Google Sheets CSV loader + Vietnamese locale number normalizer + fallback handler.
 */
(function (global) {
  function parseLocaleNumber(val) {
    if (val === null || val === undefined) return NaN;
    const cleaned = String(val).trim().replace(",", ".");
    return parseFloat(cleaned);
  }

  function isTruthyFlag(val) {
    const s = String(val || "").trim().toUpperCase();
    return s === "TRUE" || s === "1" || s === "CO" || s === "YES";
  }

  function extractLatLng(input) {
    const str = String(input || "").trim();
    if (!str) return null;

    // Pattern 1: @lat,lng or q=lat,lng or ll=lat,lng
    let m = str.match(/[@?=,\s](-?\d{1,2}\.\d{3,8})\s*,\s*(-?\d{1,3}\.\d{3,8})/);
    if (m) {
      const lat = parseFloat(m[1]);
      const lng = parseFloat(m[2]);
      if (isValidHanoiCoord(lat, lng)) return { lat, lng };
    }

    // Pattern 2: plain "lat, lng" (even with decimal comma if semicolon separated)
    m = str.match(/^\s*(-?\d{1,2}[.,]\d+)\s*[;,\s]\s*(-?\d{1,3}[.,]\d+)\s*$/);
    if (m) {
      const lat = parseLocaleNumber(m[1]);
      const lng = parseLocaleNumber(m[2]);
      if (isValidHanoiCoord(lat, lng)) return { lat, lng };
    }

    // Pattern 3: Google Maps !3d<lat>!4d<lng>
    m = str.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
    if (m) {
      const lat = parseFloat(m[1]);
      const lng = parseFloat(m[2]);
      if (isValidHanoiCoord(lat, lng)) return { lat, lng };
    }

    return null;
  }

  function isValidHanoiCoord(lat, lng) {
    return (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= 19.5 &&
      lat <= 22.0 &&
      lng >= 104.5 &&
      lng <= 107.0
    );
  }

  function parseCsvUrl(url) {
    return new Promise((resolve, reject) => {
      if (!url) {
        reject(new Error("Missing CSV URL"));
        return;
      }
      global.Papa.parse(url, {
        download: true,
        header: true,
        skipEmptyLines: true,
        complete: (res) => {
          if (res && Array.isArray(res.data) && res.data.length > 0 && res.meta?.fields?.length > 1) {
            // Sanity check against HTML error/login page accidentally parsed as CSV
            const firstField = String(res.meta.fields[0] || "");
            if (firstField.includes("<") || firstField.toLowerCase().includes("html")) {
              reject(new Error("Received HTML instead of CSV"));
              return;
            }
            resolve(res.data);
          } else {
            reject(new Error("Empty or invalid CSV"));
          }
        },
        error: (err) => reject(err || new Error("PapaParse network error")),
      });
    });
  }

  async function loadTabWithFallback(liveUrl, fallbackUrl, label) {
    try {
      const rows = await parseCsvUrl(liveUrl);
      return { rows, source: "live", label };
    } catch (_err) {
      const rows = await parseCsvUrl(fallbackUrl);
      return { rows, source: "fallback", label };
    }
  }

  function normalizePoint(row) {
    const lat = parseLocaleNumber(row.lat);
    const lng = parseLocaleNumber(row.lng);
    const qty = parseInt(String(row.so_luong || "1").trim(), 10);
    return {
      id: String(row.id || "").trim(),
      nhom: String(row.nhom || "TRUC_RA").trim().toUpperCase(),
      tieuDe: String(row.tieu_de_cong_khai || "").trim(),
      diaChi: String(row.dia_chi_khu_vuc || "").trim(),
      lat,
      lng,
      hasCoords: isValidHanoiCoord(lat, lng),
      thoiGian: String(row.thoi_gian || "").trim(),
      trangThai: String(row.trang_thai || "").trim(),
      soLuong: Number.isFinite(qty) && qty > 0 ? qty : 1,
      ghiChu: String(row.ghi_chu_cong_khai || "").trim(),
      congKhai: isTruthyFlag(row.cong_khai),
    };
  }

  const DEFAULT_FANPAGE_POSTS = [
    {
      id: "FP01",
      ngayDang: "15/12/2026 · 19:30",
      loaiBai: "Bài ghim khẩn",
      tieuDe: "Bạn ở quanh Thanh Nhàn – Bạch Mai – Minh Khai – Tam Trinh – Lĩnh Nam? Nhờ bạn để ý giúp bé Thỏ!",
      tomTat: "Tổng hợp đặc điểm nhận dạng đai ngực đỏ + rọ mõm nhựa hồng nhạt cùng bản đồ vùng tìm kiếm và hotline trực 24/24 Hiếu 0348 260 064.",
      anhMinhHoa: "./assets/images/poster-quang-cao.jpg",
      lienKet: "https://www.facebook.com/profile.php?id=61597375510923",
      trangThai: "Đã đăng",
    },
    {
      id: "FP02",
      ngayDang: "16/12/2026 · Tập 1",
      loaiBai: "Series Video Reels",
      tieuDe: "Ký ức ở nhà — Tập 1: Thỏ ơi mở mắt chào mọi người nào",
      tomTat: "Mỗi ngày một mẩu chuyện nhỏ về cô bé Corgi sắp tròn 8 tuổi (sinh nhật 24/12) để bà con quanh Hà Nội nhớ mặt bé kỹ hơn.",
      anhMinhHoa: "./assets/images/slides/slide-03-can-mat.jpg",
      lienKet: "https://www.facebook.com/profile.php?id=61597375510923",
      trangThai: "Chuỗi bài hàng ngày",
    },
    {
      id: "FP03",
      ngayDang: "20:00 mỗi tối",
      loaiBai: "Poster tổng kết",
      tieuDe: "Báo cáo hành trình rà tìm từ 5h sáng & cập nhật điểm dán tờ rơi",
      tomTat: "Tổng kết các tuyến phố gia đình vừa rà và lịch đón chợ phiên Âm lịch kèm mã QR bản đồ để cư dân chia sẻ vào nhóm Zalo tổ dân phố.",
      anhMinhHoa: "./assets/images/slides/slide-02-dai-do.jpg",
      lienKet: "https://www.facebook.com/profile.php?id=61597375510923",
      trangThai: "Cập nhật 20:00",
    },
  ];

  function normalizeFanpagePost(row) {
    return {
      id: String(row.id || "").trim(),
      ngayDang: String(row.ngay_dang || "").trim(),
      loaiBai: String(row.loai_bai || "Bài đăng Fanpage").trim(),
      tieuDe: String(row.tieu_de || "").trim(),
      tomTat: String(row.tom_tat || "").trim(),
      anhMinhHoa: String(row.anh_minh_hoa || "./assets/images/slides/slide-01-luc-lac.jpg").trim(),
      lienKet: String(row.lien_ket || "https://www.facebook.com/profile.php?id=61597375510923").trim(),
      trangThai: String(row.trang_thai || "Đã đăng").trim(),
    };
  }

  async function loadFanpagePosts(cfg) {
    const liveUrl = cfg.CSV && cfg.CSV.FANPAGE_POSTS;
    const fallbackUrl = (cfg.FALLBACK_CSV && cfg.FALLBACK_CSV.FANPAGE_POSTS) || "./data/FanpagePosts.csv";
    try {
      const url = liveUrl || fallbackUrl;
      const rows = await parseCsvUrl(url);
      const parsed = rows.map(normalizeFanpagePost).filter((p) => p.tieuDe);
      return parsed.length > 0 ? parsed : DEFAULT_FANPAGE_POSTS;
    } catch (_err) {
      return DEFAULT_FANPAGE_POSTS;
    }
  }

  async function loadAllData() {
    const cfg = global.THO_CONFIG;
    const [ptsRes, campRes, dailyRes, fanpagePosts] = await Promise.all([
      loadTabWithFallback(cfg.CSV.POINTS, cfg.FALLBACK_CSV.POINTS, "Points"),
      loadTabWithFallback(cfg.CSV.CAMPAIGNS, cfg.FALLBACK_CSV.CAMPAIGNS, "Campaigns"),
      loadTabWithFallback(cfg.CSV.DAILY_SUMMARY, cfg.FALLBACK_CSV.DAILY_SUMMARY, "DailySummary"),
      loadFanpagePosts(cfg),
    ]);

    const points = ptsRes.rows.map(normalizePoint).filter((p) => p.congKhai);
    const campaigns = campRes.rows.map((c) => ({
      id: String(c.id || "").trim(),
      ten: String(c.ten_chien_dich || "").trim(),
      loai: String(c.loai || "").trim(),
      trangThai: String(c.trang_thai || "").trim(),
      chiSo: String(c.chi_so_chinh || "").trim(),
      capNhat: String(c.cap_nhat_cuoi || "").trim(),
      lienKet: String(c.lien_ket || "").trim(),
      ghiChu: String(c.ghi_chu || "").trim(),
    }));
    const daily = dailyRes.rows[0] || {};
    const usingFallback =
      ptsRes.source !== "live" || campRes.source !== "live" || dailyRes.source !== "live";

    return {
      points,
      campaigns,
      fanpagePosts,
      daily,
      usingFallback,
      sources: {
        points: ptsRes.source,
        campaigns: campRes.source,
        daily: dailyRes.source,
      },
    };
  }

  global.ThoSheets = {
    DEFAULT_FANPAGE_POSTS,
    loadAllData,
    extractLatLng,
    parseLocaleNumber,
    isValidHanoiCoord,
  };
})(window);
