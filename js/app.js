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

    const postersDisplay = pickCount(daily.ap_phich_dan, autoPosters);
    const shopsDisplay = pickCount(daily.diem_ban_thu_y, autoShops);
    const campaignsCount = pickCount(daily.chien_dich_chay, autoCampaigns);
    const scannedDisplay = String(daily.bai_da_quet || "261+").trim();
    const cluesDisplay = pickCount(daily.manh_moi_tin, autoClues);
    const isFound = String(daily.trang_thai_be || "").trim().toUpperCase() === "DA_TIM_THAY";

    return {
      daysLost,
      postersDisplay,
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
          ? `<div style="margin-top:4px;"><a href="${escapeHtml(c.lienKet)}" target="_blank" rel="noopener" style="color:#F06418;font-weight:700;font-size:12px;">Mở kênh chiến dịch →</a></div>`
          : "";
        return `
          <div class="campaign-item">
            <div>
              <div class="campaign-name">${escapeHtml(c.ten)}</div>
              <div class="campaign-note">${escapeHtml(c.chiSo)} • Cập nhật: ${escapeHtml(c.capNhat)}</div>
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
          ? `<a href="https://www.google.com/maps?q=${p.lat},${p.lng}" target="_blank" rel="noopener" style="color:#0F766E;font-weight:700;">Maps →</a>`
          : "";
        return `
          <div class="timeline-item">
            <div class="timeline-top">
              <span>${escapeHtml(p.thoiGian)} • <strong>${escapeHtml(p.trangThai)}</strong></span>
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
            ? "🔴 HÔM NAY CÓ PHIÊN"
            : m.daysUntil === 1
              ? "🟠 NGÀY MAI HỌP PHIÊN"
              : `Còn ${m.daysUntil} ngày (${m.solarLabel})`;
        return `
          <div class="lunar-card ${m.daysUntil <= 1 ? "today" : ""}">
            <div style="font-size:11.5px;font-weight:800;color:#B91C1C;">${escapeHtml(badge)}</div>
            <div style="font-weight:800;font-size:13.5px;color:#13294B;margin:3px 0;">${escapeHtml(m.name)}</div>
            <div style="font-size:12px;color:#4B5563;">${escapeHtml(m.lunarLabel)} • ${escapeHtml(m.hours)}</div>
            <div style="font-size:11.5px;color:#6B7280;margin-top:2px;">${escapeHtml(m.note)}</div>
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
      defaultView.classList.add("hidden");
      posterView.classList.remove("hidden");
    } else if (mode === "flyer") {
      defaultView.classList.add("hidden");
      flyerView.classList.remove("hidden");
    } else if (mode === "team") {
      teamPanel.classList.remove("hidden");
      renderLunarMarkets();
    }

    // Initialize map whenever default/team view is active
    if (mode === "default" || mode === "team") {
      global.ThoMap.init("map", cfg.LOST_CENTER.lat, cfg.LOST_CENTER.lng);
      global.ThoMap.invalidateSize();
    }

    const data = await global.ThoSheets.loadAllData();
    const stats = computeStats(data);

    // Apply global DA_TIM_THAY status if found
    if (stats.isFound) {
      document.getElementById("found-banner")?.classList.remove("hidden");
      document.getElementById("hero-strip")?.classList.add("hidden");
      document.getElementById("flyer-found-override")?.classList.remove("hidden");
    }

    // Populate KPIs
    const kpiDays = document.getElementById("kpi-days");
    if (kpiDays) kpiDays.textContent = `Ngày ${stats.daysLost}`;
    const kpiPosters = document.getElementById("kpi-posters");
    if (kpiPosters) kpiPosters.textContent = stats.postersDisplay;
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
    global.ThoModals.initModals();
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})(window);
