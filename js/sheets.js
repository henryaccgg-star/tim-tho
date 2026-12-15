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

  async function loadAllData() {
    const cfg = global.THO_CONFIG;
    const [ptsRes, campRes, dailyRes] = await Promise.all([
      loadTabWithFallback(cfg.CSV.POINTS, cfg.FALLBACK_CSV.POINTS, "Points"),
      loadTabWithFallback(cfg.CSV.CAMPAIGNS, cfg.FALLBACK_CSV.CAMPAIGNS, "Campaigns"),
      loadTabWithFallback(cfg.CSV.DAILY_SUMMARY, cfg.FALLBACK_CSV.DAILY_SUMMARY, "DailySummary"),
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
    loadAllData,
    extractLatLng,
    parseLocaleNumber,
    isValidHanoiCoord,
  };
})(window);
