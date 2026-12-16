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
      ngayDang: "16/12/2026 · 12:54",
      gioDangIso: "2026-12-16T12:54:00+07:00",
      loaiBai: "Video Reels · Tập 1",
      tieuDe: "Ký ức ở nhà — Tập 1: Thỏ ơi, mở mắt chào mọi người nào",
      tomTat: "Ở nhà sáng nào Thỏ cũng nằm cuộn trong chăn ôm chú thú bông màu cam. Bé sinh 24/12/2018 (sắp tròn 8 tuổi) — nhờ mọi người xem mặt bé và để ý giúp gia đình.",
      anhMinhHoa: "./assets/images/slides/slide-03-can-mat.jpg",
      lienKet: "https://www.facebook.com/reel/1095027893597160/",
      trangThai: "Đã đăng trên Page",
      daDang: true,
    },
    {
      id: "FP03",
      ngayDang: "15/12/2026 · 19:30",
      gioDangIso: "2026-12-15T19:30:00+07:00",
      loaiBai: "Bài ghim nhận dạng",
      tieuDe: "Bạn ở quanh Thanh Nhàn – Bạch Mai – Minh Khai – Tam Trinh – Lĩnh Nam? Nhờ bạn để ý giúp bé Thỏ!",
      tomTat: "Tổng hợp ảnh thực tế lúc lạc đeo đai ngực đỏ + rọ mõm nhựa hồng nhạt cùng trục tìm kiếm trọng điểm và hotline trực 24/24 Hiếu 0348 260 064.",
      anhMinhHoa: "./assets/images/poster-quang-cao.jpg",
      lienKet: "https://www.facebook.com/permalink.php?story_fbid=pfbid033oxKAVFabiVoMZ72a6u5mNfTjKWGuTuJAGXxFUAm3cupAeijfXWgsyfkGJZo9ABAl&id=61597375510923",
      trangThai: "Đang ghim đầu Page",
      daDang: true,
    },
  ];

  function hasSpecificFacebookPostUrl(rawUrl) {
    const url = String(rawUrl || "").trim();
    if (!url || !/^https?:\/\/([a-z0-9-]+\.)?facebook\.com\//i.test(url)) return false;
    // Reject generic profile/page root URLs — must point to an actual published post/reel/video/photo
    return /\/(reel|reels|videos|posts|photo)\/|permalink\.php\?[^#]*story_fbid=|story_fbid=pfbid|\/pfbid[0-9A-Za-z]+/i.test(
      url
    );
  }

  function parsePostTimestampMs(post) {
    const iso = String(post.gioDangIso || "").trim();
    if (iso) {
      const t = Date.parse(iso);
      if (Number.isFinite(t)) return t;
    }
    const label = String(post.ngayDang || "").trim();
    const m = label.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[^\d]+(\d{1,2}):(\d{2}))?/);
    if (m) {
      const dd = String(m[1]).padStart(2, "0");
      const mm = String(m[2]).padStart(2, "0");
      const yyyy = m[3];
      const hh = m[4] !== undefined ? String(m[4]).padStart(2, "0") : "00";
      const min = m[5] !== undefined ? String(m[5]).padStart(2, "0") : "00";
      const parsed = Date.parse(`${yyyy}-${mm}-${dd}T${hh}:${min}:00+07:00`);
      if (Number.isFinite(parsed)) return parsed;
    }
    return NaN;
  }

  function isPublishedFanpagePost(post, verifiedState, nowMs = Date.now()) {
    if (!post || !post.tieuDe) return false;
    if (!post.daDang) return false;
    if (!hasSpecificFacebookPostUrl(post.lienKet)) return false;

    const statusLower = String(post.trangThai || "").toLowerCase();
    if (
      statusLower.includes("chưa đăng") ||
      statusLower.includes("nháp") ||
      statusLower.includes("dự kiến") ||
      statusLower.includes("lên lịch")
    ) {
      return false;
    }

    const postTs = parsePostTimestampMs(post);
    if (Number.isFinite(postTs) && postTs > nowMs + 60 * 1000) {
      return false;
    }

    if (verifiedState && verifiedState.byUrl && Object.prototype.hasOwnProperty.call(verifiedState.byUrl, post.lienKet)) {
      return Boolean(verifiedState.byUrl[post.lienKet]);
    }
    if (verifiedState && verifiedState.byId && Object.prototype.hasOwnProperty.call(verifiedState.byId, post.id)) {
      return Boolean(verifiedState.byId[post.id]);
    }
    return true;
  }

  function normalizeFanpagePost(row) {
    const rawDaDang = row.da_dang !== undefined ? row.da_dang : "TRUE";
    return {
      id: String(row.id || "").trim(),
      ngayDang: String(row.ngay_dang || "").trim(),
      gioDangIso: String(row.gio_dang_iso || "").trim(),
      loaiBai: String(row.loai_bai || "Bài đăng Fanpage").trim(),
      tieuDe: String(row.tieu_de || "").trim(),
      tomTat: String(row.tom_tat || "").trim(),
      anhMinhHoa: String(row.anh_minh_hoa || "./assets/images/slides/slide-01-luc-lac.jpg").trim(),
      lienKet: String(row.lien_ket || "").trim(),
      trangThai: String(row.trang_thai || "Đã đăng").trim(),
      daDang: isTruthyFlag(rawDaDang),
    };
  }

  async function fetchFanpageVerificationState(candidates, cfg) {
    const byId = {};
    const byUrl = {};
    let checkedAt = "";
    let source = "local-rules";

    // 1. Snapshot verified JSON updated by check-fanpage-posts.mjs / GitHub Actions
    try {
      const snapResp = await fetch("./data/fanpage-verified.json", { cache: "no-store" });
      if (snapResp.ok) {
        const snap = await snapResp.json();
        checkedAt = String(snap.checkedAt || "");
        if (Array.isArray(snap.posts)) {
          snap.posts.forEach((item) => {
            if (item && item.id) byId[item.id] = Boolean(item.live);
            if (item && item.url) byUrl[item.url] = Boolean(item.live);
          });
          source = "verified-snapshot";
        }
      }
    } catch (_err) {
      // Optional snapshot file
    }

    // 2. Real-time verification via Apps Script Web App if configured
    const webappUrl = String((cfg && cfg.APPS_SCRIPT_WEBAPP_URL) || "").trim();
    const urlsToCheck = candidates
      .filter((p) => p.daDang && hasSpecificFacebookPostUrl(p.lienKet))
      .map((p) => p.lienKet);

    if (webappUrl && urlsToCheck.length > 0) {
      try {
        const sep = webappUrl.includes("?") ? "&" : "?";
        const liveCheckUrl = `${webappUrl}${sep}action=check_fanpage&urls=${encodeURIComponent(urlsToCheck.join("|"))}`;
        const resp = await fetch(liveCheckUrl, { method: "GET" });
        if (resp.ok) {
          const body = await resp.json();
          if (body && body.ok && body.results) {
            Object.keys(body.results).forEach((u) => {
              byUrl[u] = Boolean(body.results[u] && body.results[u].live);
            });
            checkedAt = String(body.checkedAt || checkedAt);
            source = "live-webapp";
          }
        }
      } catch (_liveErr) {
        // Fallback cleanly to snapshot + strict permalink/date filter
      }
    }

    return { byId, byUrl, checkedAt, source };
  }

  async function loadFanpagePosts(cfg) {
    const liveUrl = cfg.CSV && cfg.CSV.FANPAGE_POSTS;
    const fallbackUrl = (cfg.FALLBACK_CSV && cfg.FALLBACK_CSV.FANPAGE_POSTS) || "./data/FanpagePosts.csv";
    let candidates = DEFAULT_FANPAGE_POSTS;
    try {
      const url = liveUrl || fallbackUrl;
      const rows = await parseCsvUrl(url);
      const parsed = rows.map(normalizeFanpagePost).filter((p) => p.tieuDe);
      if (parsed.length > 0) candidates = parsed;
    } catch (_err) {
      candidates = DEFAULT_FANPAGE_POSTS;
    }

    const verifiedState = await fetchFanpageVerificationState(candidates, cfg);
    const published = candidates.filter((p) => isPublishedFanpagePost(p, verifiedState));
    return {
      posts: published,
      totalCandidates: candidates.length,
      hiddenCount: Math.max(0, candidates.length - published.length),
      checkedAt: verifiedState.checkedAt,
      verifySource: verifiedState.source,
    };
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
    hasSpecificFacebookPostUrl,
    isPublishedFanpagePost,
    loadAllData,
    extractLatLng,
    parseLocaleNumber,
    isValidHanoiCoord,
  };
})(window);
