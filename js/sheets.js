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
      ngayDang: "16/12/2026 · Tập 1",
      loaiBai: "Series Video Reels",
      tieuDe: "Ký ức ở nhà — Tập 1: Thỏ ơi, mở mắt chào mọi người nào",
      tomTat: "Mỗi ngày một mẩu chuyện nhỏ về cô bé Corgi sắp tròn 8 tuổi (sinh nhật 24/12) để bà con quanh Hà Nội nhớ mặt bé kỹ hơn.",
      anhMinhHoa: "./assets/images/slides/slide-03-can-mat.jpg",
      lienKet: "https://www.facebook.com/profile.php?id=61597375510923",
      trangThai: "Mới đăng hôm nay",
    },
    {
      id: "FP02",
      ngayDang: "16/12/2026 · Cập nhật bản đồ",
      loaiBai: "Áp phích thực địa",
      tieuDe: "Cập nhật 7 điểm vừa dán áp phích dọc Tam Trinh – Lĩnh Nam – Vĩnh Hưng – KĐT Vĩnh Hoàng",
      tomTat: "Đã ghim đủ 7 tọa độ thực tế lên bản đồ tìm kiếm để mọi người theo dõi vùng đã dán áp phích và tiếp tục phủ thêm vùng trắng.",
      anhMinhHoa: "./assets/images/slides/slide-01-luc-lac.jpg",
      lienKet: "https://www.facebook.com/profile.php?id=61597375510923",
      trangThai: "Đã đăng",
    },
    {
      id: "FP03",
      ngayDang: "15/12/2026 · 19:30",
      loaiBai: "Bài ghim khẩn",
      tieuDe: "Bạn ở quanh Thanh Nhàn – Bạch Mai – Minh Khai – Tam Trinh – Lĩnh Nam? Nhờ bạn để ý giúp bé Thỏ!",
      tomTat: "Tổng hợp đặc điểm nhận dạng đai ngực đỏ + rọ mõm nhựa hồng nhạt cùng bản đồ vùng tìm kiếm và hotline trực 24/24 Hiếu 0348 260 064.",
      anhMinhHoa: "./assets/images/poster-quang-cao.jpg",
      lienKet: "https://www.facebook.com/profile.php?id=61597375510923",
      trangThai: "Đang ghim đầu Page",
    },
    {
      id: "FP04",
      ngayDang: "16/12/2026 · 20:00",
      loaiBai: "Poster tổng kết",
      tieuDe: "Báo cáo tổng kết Ngày 4 & Lịch đón Phiên chợ Bưởi sáng 17/12 (09/11 ÂL)",
      tomTat: "Tổng kết các tuyến phố gia đình vừa rà và lịch đón chợ phiên Âm lịch kèm mã QR bản đồ để cư dân chia sẻ vào nhóm Zalo tổ dân phố.",
      anhMinhHoa: "./assets/images/slides/slide-02-dai-do.jpg",
      lienKet: "https://www.facebook.com/profile.php?id=61597375510923",
      trangThai: "Khung 20:00 tối",
    },
    {
      id: "FP05",
      ngayDang: "17/12/2026 · Tập 2",
      loaiBai: "Series Video Reels",
      tieuDe: "Ký ức ở nhà — Tập 2: Vì sao nuôi Corgi mà gia đình lại đặt tên con là Thỏ?",
      tomTat: "Vì Thỏ mê bãi cỏ vô cùng — hễ ra bãi cỏ công viên là chạy nhảy cười tít mắt. Nếu gặp bé quanh vườn hoa hay bãi cỏ, xin đừng đuổi mà báo Hiếu.",
      anhMinhHoa: "./assets/images/slides/slide-06-ngoai-troi.jpg",
      lienKet: "https://www.facebook.com/profile.php?id=61597375510923",
      trangThai: "Lịch 11:45 hàng ngày",
    },
    {
      id: "FP06",
      ngayDang: "18/12/2026 · Tập 3",
      loaiBai: "Series Video Reels",
      tieuDe: "Ký ức ở nhà — Tập 3: Cô nàng mê bánh thưởng… và cực kỳ hợp tác khi đánh răng",
      tomTat: "Thói quen đáng yêu ở nhà của bé Thỏ để cô chú nhớ rõ khuôn mặt sọc trắng mảnh, chấm tim trên mũi và gọi ngay Hiếu 0348 260 064 nếu đang giữ hộ bé.",
      anhMinhHoa: "./assets/images/slides/slide-08-nu-cuoi.jpg",
      lienKet: "https://www.facebook.com/profile.php?id=61597375510923",
      trangThai: "Chuỗi bài nhận dạng",
    },
    {
      id: "FP07",
      ngayDang: "19/12/2026 · Tập 4",
      loaiBai: "Series Video Reels",
      tieuDe: "Ký ức ở nhà — Tập 4: Một chiếc sofa, trăm dáng ngủ — nhận diện lưng vàng kem & đuôi cụt",
      tomTat: "Nhấn mạnh dáng nằm thân hình lưng vàng kem đều không mảng đen, bờm trắng quanh cổ và phần đuôi cụt tròn sát dễ nhận diện chỉ trong 3 giây.",
      anhMinhHoa: "./assets/images/slides/slide-07-dang-nam.jpg",
      lienKet: "https://www.facebook.com/profile.php?id=61597375510923",
      trangThai: "Chuỗi bài nhận dạng",
    },
    {
      id: "FP08",
      ngayDang: "20/12/2026 · Tập 5",
      loaiBai: "Cẩm nang 3 giây",
      tieuDe: "3 dấu hiệu cố định trên người Thỏ để nhận ra ngay cả khi đai ngực đỏ đã bị tháo",
      tomTat: "Hướng dẫn đối chiếu nhanh trong 3 giây: sọc trán mảnh + mũi chấm tim, lưng vàng kem đều không mảng đen, và đuôi cụt tròn sát.",
      anhMinhHoa: "./assets/images/slides/slide-04-toan-than.jpg",
      lienKet: "https://www.facebook.com/profile.php?id=61597375510923",
      trangThai: "Ghim đối chiếu nhanh",
    },
    {
      id: "FP09",
      ngayDang: "22/12/2026 · Tập 7",
      loaiBai: "Nhật ký 5h sáng",
      tieuDe: "Những cung đường rà tìm 5h sáng Trường Chinh – Tam Trinh – Lĩnh Nam & lời cảm ơn cộng đồng",
      tomTat: "Ghi lại hành trình rà xe máy sáng sớm từ 5h của gia đình và lời cảm ơn bà con, nhóm cứu hộ đã luôn kiên nhẫn chia sẻ tin tìm Thỏ.",
      anhMinhHoa: "./assets/images/slides/slide-05-goc-nghieng.jpg",
      lienKet: "https://www.facebook.com/profile.php?id=61597375510923",
      trangThai: "Hành trình tìm bé",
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

    let rawPointRows = ptsRes.rows;
    if (ptsRes.source === "live" && cfg.FALLBACK_CSV?.POINTS) {
      try {
        const localRows = await parseCsvUrl(cfg.FALLBACK_CSV.POINTS);
        const liveIds = new Set(
          ptsRes.rows.map((r) => String(r.id || "").trim()).filter(Boolean)
        );
        const extraRows = localRows.filter((r) => {
          const rid = String(r.id || "").trim();
          return rid && !liveIds.has(rid);
        });
        if (extraRows.length > 0) {
          rawPointRows = [...ptsRes.rows, ...extraRows];
        }
      } catch (_err) {
        // Ignore fallback merge errors if live CSV succeeded
      }
    }

    const points = rawPointRows.map(normalizePoint).filter((p) => p.congKhai);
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
