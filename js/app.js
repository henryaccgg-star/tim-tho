/**
 * Main application entrypoint: parses ?mode=, loads Google Sheets CSV + fallback,
 * computes KPI counters, handles global DA_TIM_THAY status, and initializes Leaflet/UI.
 */
(function (global) {
  let flipTimer = null;

  function pad2(n) {
    return String(Math.max(0, Math.floor(n))).padStart(2, "0");
  }

  function setFlipDigit(id, nextStr) {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.textContent !== nextStr) {
      el.textContent = nextStr;
      const card = el.closest(".flip-card");
      if (card) {
        card.classList.remove("is-flipping");
        void card.offsetWidth;
        card.classList.add("is-flipping");
      }
    }
  }

  function updateFlipClock(lostTimeMs) {
    const diffMs = Math.max(0, Date.now() - lostTimeMs);
    const totalSecs = Math.floor(diffMs / 1000);
    const days = Math.floor(totalSecs / 86400);
    const hours = Math.floor((totalSecs % 86400) / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;

    setFlipDigit("flip-days", pad2(days));
    setFlipDigit("flip-hours", pad2(hours));
    setFlipDigit("flip-mins", pad2(mins));
    setFlipDigit("flip-secs", pad2(secs));

    const mastDay = document.getElementById("mast-day");
    if (mastDay) {
      mastDay.textContent = `NGÀY ${days + 1}`;
    }
  }

  function startFlipClock(lostDateIso) {
    if (flipTimer) {
      clearInterval(flipTimer);
      flipTimer = null;
    }
    const lostTimeMs = new Date(lostDateIso).getTime();
    if (!Number.isFinite(lostTimeMs)) return;
    updateFlipClock(lostTimeMs);
    flipTimer = setInterval(() => updateFlipClock(lostTimeMs), 1000);
  }

  function renderFanpagePosts(posts) {
    const container = document.getElementById("fanpage-posts-list");
    if (!container) return;
    const cfg = global.THO_CONFIG;
    const items = Array.isArray(posts) && posts.length > 0
      ? posts
      : global.ThoSheets?.DEFAULT_FANPAGE_POSTS || [];

    container.innerHTML = items
      .map((p) => {
        const postUrl = escapeHtml(p.lienKet || cfg.CONTACT.fanpageUrl);
        return `
          <article class="fp-post-card">
            <img class="fp-post-thumb" src="${escapeHtml(p.anhMinhHoa)}" alt="${escapeHtml(p.tieuDe)}" loading="lazy" />
            <div class="fp-post-body">
              <div class="fp-post-meta">
                <span class="fp-post-badge">${escapeHtml(p.loaiBai)}</span>
                <span>${escapeHtml(p.ngayDang)} · ${escapeHtml(p.trangThai)}</span>
              </div>
              <h4 class="fp-post-title">${escapeHtml(p.tieuDe)}</h4>
              <p class="fp-post-desc">${escapeHtml(p.tomTat)}</p>
              <div class="fp-post-actions">
                <a class="btn btn-primary" href="${postUrl}" target="_blank" rel="noopener noreferrer">Xem bài trên Page</a>
                <button class="btn btn-outline btn-share-fp" type="button" data-title="${escapeHtml(p.tieuDe)}" data-url="${postUrl}">Chia sẻ giúp</button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    container.querySelectorAll(".btn-share-fp").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const title = btn.dataset.title || "Tìm bé Corgi Thỏ - Hà Nội";
        const shareUrl = btn.dataset.url || cfg.CONTACT.fanpageUrl;
        if (navigator.share) {
          try {
            await navigator.share({
              title,
              text: `${title} — Gọi/Zalo Hiếu: ${cfg.CONTACT.phoneDisplay}`,
              url: shareUrl,
            });
            return;
          } catch (err) {
            if (err && err.name === "AbortError") return;
          }
        }
        window.open(
          `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`,
          "_blank",
          "noopener,noreferrer"
        );
      });
    });
  }

  function wireFbEmbedToggle() {
    const btn = document.getElementById("btn-toggle-fb-embed");
    const wrap = document.getElementById("fb-embed-wrap");
    if (!btn || !wrap) return;
    const cfg = global.THO_CONFIG;
    let loaded = false;

    btn.addEventListener("click", () => {
      const willShow = wrap.classList.contains("hidden");
      if (willShow && !loaded) {
        loaded = true;
        const pageHref = encodeURIComponent(cfg.CONTACT.fanpageUrl);
        wrap.innerHTML = `<iframe title="Fanpage Tìm chó Corgi Thỏ - Hà Nội" src="https://www.facebook.com/plugins/page.php?href=${pageHref}&tabs=timeline&width=500&height=520&small_header=true&adapt_container_width=true&hide_cover=false&show_facepile=false" allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share" loading="lazy"></iframe>`;
      }
      wrap.classList.toggle("hidden", !willShow);
      btn.setAttribute("aria-expanded", String(willShow));
      btn.textContent = willShow ? "Ẩn khung trực tiếp FB" : "Xem trực tiếp khung FB";
    });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function computeStats(data) {
    const cfg = global.THO_CONFIG;
    const lostTime = new Date(cfg.LOST_DATE_ISO).getTime();
    const diffDays = Math.max(1, Math.floor((Date.now() - lostTime) / 86400000) + 1);
    const daily = data.daily || {};

    const daysLost = parseInt(String(daily.ngay_thu || "").trim(), 10) || diffDays;

    const autoPosters = data.points
      .filter((p) => p.nhom === "AP_PHICH")
      .reduce((acc, p) => acc + p.soLuong, 0);

    const autoRoutes = data.points.filter((p) => p.nhom === "TRUC_RA").length;

    const autoShops = data.points.filter(
      (p) => p.nhom === "DIEM_BAN" || p.nhom === "THU_Y" || p.nhom === "CHO_PHIEN"
    ).length;

    const autoClues = data.points.filter((p) => p.nhom === "MANH_MOI").length;
    const autoCampaigns = data.campaigns.length;

    const pickCount = (raw, autoVal) => {
      const s = String(raw || "").trim();
      if (!s || s.toLowerCase().startsWith("auto")) return String(autoVal);
      return s;
    };

    const rawPosters = String(daily.ap_phich_dan || "").trim();
    const isPostersAuto = !rawPosters || rawPosters.toLowerCase().startsWith("auto");
    let postersDisplay;
    let postersLabel;
    let postersSub;

    if (isPostersAuto) {
      if (autoPosters > 0) {
        postersDisplay = String(autoPosters);
        postersLabel = "Áp phích đã dán";
        postersSub = "Cột điện, trà đá, ngõ xóm";
      } else {
        postersDisplay = String(autoRoutes);
        postersLabel = "Tuyến rà thực địa";
        postersSub = "Đang bổ sung cụm áp phích";
      }
    } else {
      postersDisplay = rawPosters;
      postersLabel = "Áp phích đã dán";
      postersSub = "Cột điện, trà đá, ngõ xóm";
    }

    const shopsDisplay = pickCount(daily.diem_ban_thu_y, autoShops);
    const campaignsCount = pickCount(daily.chien_dich_chay, autoCampaigns);
    const scannedDisplay = String(daily.bai_da_quet || "261+").trim();
    const cluesDisplay = pickCount(daily.manh_moi_tin, autoClues);
    const isFound = String(daily.trang_thai_be || "").trim().toUpperCase() === "DA_TIM_THAY";

    return {
      daysLost,
      postersDisplay,
      postersLabel,
      postersSub,
      shopsDisplay,
      campaignsCount,
      scannedDisplay,
      cluesDisplay,
      isFound,
    };
  }

  function renderCampaigns(campaigns) {
    const list = document.getElementById("campaigns-list");
    if (!list) return;
    list.innerHTML = campaigns
      .map((c) => {
        const linkHtml = c.lienKet
          ? `<div class="campaign-link-wrap"><a class="campaign-link" href="${escapeHtml(c.lienKet)}" target="_blank" rel="noopener noreferrer">Mở kênh chiến dịch</a></div>`
          : "";
        return `
          <div class="campaign-item">
            <div>
              <div class="campaign-name">${escapeHtml(c.ten)}</div>
              <div class="campaign-note">${escapeHtml(c.chiSo)} · Cập nhật: ${escapeHtml(c.capNhat)}</div>
              <div class="campaign-note">${escapeHtml(c.ghiChu)}</div>
              ${linkHtml}
            </div>
            <span class="status-badge">${escapeHtml(c.trangThai || "Đang chạy")}</span>
          </div>
        `;
      })
      .join("");
  }

  function renderTimeline(points) {
    const el = document.getElementById("timeline-list");
    if (!el) return;
    const ordered = [...points].slice(0, 18);
    el.innerHTML = ordered
      .map((p) => {
        const gmaps = p.hasCoords
          ? `<a class="timeline-link" href="https://www.google.com/maps?q=${encodeURIComponent(p.lat)},${encodeURIComponent(p.lng)}" target="_blank" rel="noopener noreferrer">Maps</a>`
          : "";
        return `
          <div class="timeline-item">
            <div class="timeline-top">
              <span>${escapeHtml(p.thoiGian)} · <strong>${escapeHtml(p.trangThai)}</strong></span>
              <span>${gmaps}</span>
            </div>
            <div class="timeline-title">${escapeHtml(p.tieuDe)}</div>
            <div class="timeline-desc">${escapeHtml(p.diaChi)} — ${escapeHtml(p.ghiChu)}</div>
          </div>
        `;
      })
      .join("");
  }

  function renderLunarMarkets() {
    const grid = document.getElementById("lunar-markets-grid");
    if (!grid || !global.ThoLunar) return;
    const { todayLunar, markets } = global.ThoLunar.getUpcomingMarkets(new Date());
    const headerNote = document.getElementById("lunar-today-label");
    if (headerNote) {
      headerNote.textContent = `Hôm nay Âm lịch: ${todayLunar.day}/${todayLunar.month}`;
    }
    grid.innerHTML = markets
      .map((m) => {
        const badge =
          m.daysUntil === 0
            ? "HÔM NAY CÓ PHIÊN"
            : m.daysUntil === 1
              ? "NGÀY MAI HỌP PHIÊN"
              : `Còn ${m.daysUntil} ngày (${m.solarLabel})`;
        return `
          <div class="lunar-card ${m.daysUntil <= 1 ? "today" : ""}">
            <div class="lunar-badge">${escapeHtml(badge)}</div>
            <div class="lunar-name">${escapeHtml(m.name)}</div>
            <div class="lunar-meta">${escapeHtml(m.lunarLabel)} · ${escapeHtml(m.hours)}</div>
            <div class="lunar-note">${escapeHtml(m.note)}</div>
          </div>
        `;
      })
      .join("");
  }

  async function bootstrap() {
    const params = new URLSearchParams(window.location.search);
    const mode = (params.get("mode") || "default").toLowerCase();
    const cfg = global.THO_CONFIG;

    const defaultView = document.getElementById("default-view");
    const posterView = document.getElementById("poster-view");
    const flyerView = document.getElementById("flyer-view");
    const teamPanel = document.getElementById("team-panel");

    if (mode === "poster") {
      defaultView?.classList.add("hidden");
      posterView?.classList.remove("hidden");
    } else if (mode === "flyer") {
      defaultView?.classList.add("hidden");
      flyerView?.classList.remove("hidden");
    } else if (mode === "team") {
      teamPanel?.classList.remove("hidden");
      renderLunarMarkets();
    }

    // Initialize timer, carousel, modals, fanpage section, and map immediately before remote CSV
    startFlipClock(cfg.LOST_DATE_ISO);
    global.ThoCarousel?.init();
    global.ThoModals.initModals();
    renderFanpagePosts(global.ThoSheets?.DEFAULT_FANPAGE_POSTS || []);
    wireFbEmbedToggle();

    if (mode === "default" || mode === "team") {
      global.ThoMap.init("map", cfg.LOST_CENTER.lat, cfg.LOST_CENTER.lng);
      global.ThoMap.invalidateSize();
    }

    const data = await global.ThoSheets.loadAllData();
    const stats = computeStats(data);

    // Apply global DA_TIM_THAY status if found
    if (stats.isFound) {
      if (flipTimer) {
        clearInterval(flipTimer);
        flipTimer = null;
      }
      document.getElementById("found-banner")?.classList.remove("hidden");
      document.getElementById("flyer-found-override")?.classList.remove("hidden");
    }

    // Populate KPIs
    const kpiDays = document.getElementById("kpi-days");
    if (kpiDays) kpiDays.textContent = `Ngày ${stats.daysLost}`;
    const kpiPosters = document.getElementById("kpi-posters");
    if (kpiPosters) kpiPosters.textContent = stats.postersDisplay;
    const kpiPostersLabel = document.getElementById("kpi-posters-label");
    if (kpiPostersLabel) kpiPostersLabel.textContent = stats.postersLabel;
    const kpiPostersSub = document.getElementById("kpi-posters-sub");
    if (kpiPostersSub) kpiPostersSub.textContent = stats.postersSub;
    const kpiShops = document.getElementById("kpi-shops");
    if (kpiShops) kpiShops.textContent = stats.shopsDisplay;
    const kpiCamp = document.getElementById("kpi-campaigns");
    if (kpiCamp) kpiCamp.textContent = String(stats.campaignsCount);

    const srcNote = document.getElementById("data-source-note");
    if (srcNote) {
      srcNote.textContent = data.usingFallback
        ? "Đang hiển thị một phần dữ liệu dự phòng cục bộ"
        : "Đồng bộ trực tiếp từ Google Sheets (Tim_Be_Tho_Tracking_DB)";
    }

    if (mode === "default" || mode === "team") {
      global.ThoMap.renderPoints(data.points);
      renderFanpagePosts(data.fanpagePosts);
      renderCampaigns(data.campaigns);
      renderTimeline(data.points);

      document.querySelectorAll(".pill[data-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          document.querySelectorAll(".pill[data-filter]").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          global.ThoMap.applyFilter(btn.dataset.filter);
        });
      });

      document.getElementById("toggle-coverage")?.addEventListener("change", (e) => {
        global.ThoMap.setPosterCoverageVisible(e.target.checked);
      });
    }

    global.ThoPoster.renderPosterAndFlyer(stats, data.daily || {});
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})(window);
