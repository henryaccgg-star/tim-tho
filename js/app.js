/**
 * Main application entrypoint: parses ?mode=, loads Google Sheets CSV + fallback,
 * computes KPI counters, handles global DA_TIM_THAY status, and initializes Leaflet/UI.
 */
(function (global) {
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

    // Initialize carousel, modals, and map immediately before awaiting remote CSV
    global.ThoCarousel?.init();
    global.ThoModals.initModals();

    if (mode === "default" || mode === "team") {
      global.ThoMap.init("map", cfg.LOST_CENTER.lat, cfg.LOST_CENTER.lng);
      global.ThoMap.invalidateSize();
    }

    const data = await global.ThoSheets.loadAllData();
    const stats = computeStats(data);

    // Apply global DA_TIM_THAY status if found
    if (stats.isFound) {
      document.getElementById("found-banner")?.classList.remove("hidden");
      document.getElementById("flyer-found-override")?.classList.remove("hidden");
    }

    // Update masthead day counter
    const mastDay = document.getElementById("mast-day");
    if (mastDay) mastDay.textContent = `NGÀY ${stats.daysLost}`;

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
    const kpiScanned = document.getElementById("kpi-scanned");
    if (kpiScanned) kpiScanned.textContent = stats.scannedDisplay;

    const srcNote = document.getElementById("data-source-note");
    if (srcNote) {
      srcNote.textContent = data.usingFallback
        ? "Đang hiển thị một phần dữ liệu dự phòng cục bộ"
        : "Đồng bộ trực tiếp từ Google Sheets (Tim_Be_Tho_Tracking_DB)";
    }

    if (mode === "default" || mode === "team") {
      global.ThoMap.renderPoints(data.points);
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
