/**
 * Main application entrypoint: parses ?mode=, loads Google Sheets CSV + fallback,
 * computes KPI counters, handles global DA_TIM_THAY status, and initializes Leaflet/UI.
 */
(function (global) {
  let elapsedTimer = null;

  function pad2(n) {
    return String(Math.max(0, Math.floor(n))).padStart(2, "0");
  }

  function updateElapsedHeader(lostTimeMs) {
    const diffMs = Math.max(0, Date.now() - lostTimeMs);
    const totalMins = Math.floor(diffMs / 60000);
    const days = Math.floor(totalMins / 1440);
    const hours = Math.floor((totalMins % 1440) / 60);
    const mins = totalMins % 60;

    const elapsedEl = document.getElementById("mast-elapsed");
    if (elapsedEl) {
      elapsedEl.textContent = `${days} NGÀY ${pad2(hours)} GIỜ ${pad2(mins)} PHÚT`;
    }
    const mastDay = document.getElementById("mast-day");
    if (mastDay) {
      mastDay.textContent = `NGÀY ${days + 1}`;
    }
  }

  function startElapsedClock(lostDateIso) {
    if (elapsedTimer) {
      clearInterval(elapsedTimer);
      elapsedTimer = null;
    }
    const lostTimeMs = new Date(lostDateIso).getTime();
    if (!Number.isFinite(lostTimeMs)) return;
    updateElapsedHeader(lostTimeMs);
    elapsedTimer = setInterval(() => updateElapsedHeader(lostTimeMs), 30000);
  }

  const FANPAGE_PAGE_SIZE = 3;
  const FANPAGE_AUTO_SEC = 25;

  const fpState = {
    posts: [],
    page: 0,
    remaining: FANPAGE_AUTO_SEC,
    pausedManual: false,
    hovering: false,
    focusing: false,
    timer: null,
    wiredEvents: false,
  };

  function getFanpageTotalPages() {
    if (!fpState.posts.length) return 1;
    return Math.max(1, Math.ceil(fpState.posts.length / FANPAGE_PAGE_SIZE));
  }

  function getFanpagePageItems(pageIdx) {
    const all = fpState.posts;
    const total = all.length;
    if (total <= FANPAGE_PAGE_SIZE) return all;
    const start = pageIdx * FANPAGE_PAGE_SIZE;
    let slice = all.slice(start, start + FANPAGE_PAGE_SIZE);
    // Guarantee at least 3 cards visible on the last page too
    if (slice.length < FANPAGE_PAGE_SIZE) {
      slice = all.slice(Math.max(0, total - FANPAGE_PAGE_SIZE), total);
    }
    return slice;
  }

  function isFanpagePaused() {
    return fpState.pausedManual || fpState.hovering || fpState.focusing || document.hidden;
  }

  function updateFanpageAutoStatus() {
    const labelEl = document.getElementById("fp-auto-label");
    const barEl = document.getElementById("fp-progress-bar");
    const totalPages = getFanpageTotalPages();
    const cur = fpState.page + 1;
    if (labelEl) {
      if (totalPages <= 1) {
        labelEl.textContent = `Hiển thị ${fpState.posts.length} bài mới nhất`;
      } else if (fpState.pausedManual) {
        labelEl.textContent = `Trang ${cur}/${totalPages} · Đã tạm dừng tự chuyển`;
      } else if (fpState.hovering || fpState.focusing || document.hidden) {
        labelEl.textContent = `Trang ${cur}/${totalPages} · Tạm giữ khi đang xem (${fpState.remaining}s)`;
      } else {
        labelEl.textContent = `Trang ${cur}/${totalPages} · Tự đổi trang sau ${fpState.remaining}s`;
      }
    }
    if (barEl) {
      const pct =
        totalPages <= 1
          ? 100
          : Math.min(100, Math.max(0, ((FANPAGE_AUTO_SEC - fpState.remaining) / FANPAGE_AUTO_SEC) * 100));
      barEl.style.width = `${pct.toFixed(1)}%`;
    }
  }

  function renderFanpagePage() {
    const container = document.getElementById("fanpage-posts-list");
    const pager = document.getElementById("fanpage-pagination");
    if (!container) return;
    const cfg = global.THO_CONFIG;
    const totalPages = getFanpageTotalPages();
    fpState.page = ((fpState.page % totalPages) + totalPages) % totalPages;
    const items = getFanpagePageItems(fpState.page);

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

    if (pager) {
      if (totalPages <= 1) {
        pager.innerHTML = "";
        pager.classList.add("hidden");
      } else {
        pager.classList.remove("hidden");
        const numsHtml = Array.from({ length: totalPages }, (_, idx) => {
          const active = idx === fpState.page;
          return `<button type="button" class="fp-page-btn fp-page-num ${active ? "is-active" : ""}" data-fp-page="${idx}" ${active ? 'aria-current="page"' : ""} aria-label="Trang ${idx + 1}">${idx + 1}</button>`;
        }).join("");

        pager.innerHTML = `
          <div class="fp-page-controls">
            <button id="fp-prev" class="btn btn-outline fp-nav-btn" type="button" aria-label="Trang bài viết trước">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
              <span>Trước</span>
            </button>
            <div class="fp-page-nums" role="group" aria-label="Chọn trang">${numsHtml}</div>
            <button id="fp-next" class="btn btn-outline fp-nav-btn" type="button" aria-label="Trang bài viết tiếp theo">
              <span>Tiếp</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
            </button>
          </div>
          <div class="fp-auto-wrap tnum">
            <div class="fp-auto-top">
              <span id="fp-auto-label" class="fp-auto-label" aria-live="off"></span>
              <button id="fp-pause-btn" class="fp-pause-link" type="button">${fpState.pausedManual ? "Tiếp tục 25s" : "Tạm dừng"}</button>
            </div>
            <div class="fp-progress-track" aria-hidden="true">
              <div id="fp-progress-bar" class="fp-progress-bar"></div>
            </div>
          </div>
        `;

        document.getElementById("fp-prev")?.addEventListener("click", () => {
          fpState.page = (fpState.page - 1 + totalPages) % totalPages;
          fpState.remaining = FANPAGE_AUTO_SEC;
          renderFanpagePage();
        });
        document.getElementById("fp-next")?.addEventListener("click", () => {
          fpState.page = (fpState.page + 1) % totalPages;
          fpState.remaining = FANPAGE_AUTO_SEC;
          renderFanpagePage();
        });
        pager.querySelectorAll("[data-fp-page]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const idx = parseInt(btn.dataset.fpPage || "0", 10);
            if (!Number.isFinite(idx)) return;
            fpState.page = idx;
            fpState.remaining = FANPAGE_AUTO_SEC;
            renderFanpagePage();
          });
        });
        document.getElementById("fp-pause-btn")?.addEventListener("click", () => {
          fpState.pausedManual = !fpState.pausedManual;
          if (!fpState.pausedManual && fpState.remaining <= 0) {
            fpState.remaining = FANPAGE_AUTO_SEC;
          }
          const pauseBtn = document.getElementById("fp-pause-btn");
          if (pauseBtn) {
            pauseBtn.textContent = fpState.pausedManual ? "Tiếp tục 25s" : "Tạm dừng";
          }
          updateFanpageAutoStatus();
        });

        updateFanpageAutoStatus();
      }
    }
  }

  function wireFanpageEventsOnce() {
    if (fpState.wiredEvents) return;
    fpState.wiredEvents = true;
    const sheet = document.querySelector(".fanpage-sheet");
    if (sheet) {
      sheet.addEventListener("mouseenter", () => {
        fpState.hovering = true;
        updateFanpageAutoStatus();
      });
      sheet.addEventListener("mouseleave", () => {
        fpState.hovering = false;
        updateFanpageAutoStatus();
      });
      sheet.addEventListener("focusin", () => {
        fpState.focusing = true;
        updateFanpageAutoStatus();
      });
      sheet.addEventListener("focusout", (e) => {
        if (!sheet.contains(e.relatedTarget)) {
          fpState.focusing = false;
          updateFanpageAutoStatus();
        }
      });
    }
    document.addEventListener("visibilitychange", updateFanpageAutoStatus);

    if (fpState.timer) clearInterval(fpState.timer);
    fpState.timer = setInterval(() => {
      const totalPages = getFanpageTotalPages();
      if (totalPages <= 1 || isFanpagePaused()) {
        updateFanpageAutoStatus();
        return;
      }
      fpState.remaining -= 1;
      if (fpState.remaining <= 0) {
        fpState.page = (fpState.page + 1) % totalPages;
        fpState.remaining = FANPAGE_AUTO_SEC;
        renderFanpagePage();
      } else {
        updateFanpageAutoStatus();
      }
    }, 1000);
  }

  function renderFanpagePosts(fanpagePayload) {
    const section = document.getElementById("fanpage-section") || document.querySelector(".fanpage-sheet");
    const container = document.getElementById("fanpage-posts-list");
    const noteEl = document.getElementById("fanpage-sync-note");
    if (!container) return;

    const normalized = Array.isArray(fanpagePayload)
      ? { posts: fanpagePayload, hiddenCount: 0, checkedAt: "" }
      : fanpagePayload || { posts: [], hiddenCount: 0, checkedAt: "" };

    const items = Array.isArray(normalized.posts) ? normalized.posts : [];

    if (items.length === 0) {
      section?.classList.add("hidden");
      return;
    }
    section?.classList.remove("hidden");

    container.classList.toggle("is-two-up", items.length === 2);
    container.classList.toggle("is-single", items.length === 1);

    if (noteEl) {
      noteEl.textContent =
        normalized.hiddenCount > 0
          ? `Đang hiển thị ${items.length} bài đã đăng trên Fanpage · Đã tự động ẩn ${normalized.hiddenCount} bài chưa đăng`
          : `Đang hiển thị ${items.length} bài đã đăng xác thực trên Fanpage`;
    }

    fpState.posts = items;
    fpState.page = 0;
    fpState.remaining = FANPAGE_AUTO_SEC;
    wireFanpageEventsOnce();
    renderFanpagePage();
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
      btn.textContent = willShow ? "Ẩn khung FB" : "Khung trực tiếp FB";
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

    const apPhichPoints = data.points.filter((p) => p.nhom === "AP_PHICH");
    const autoPosters = apPhichPoints.reduce((acc, p) => acc + p.soLuong, 0);
    const autoPosterPoints = apPhichPoints.length;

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
        postersSub =
          autoPosterPoints > 0
            ? `${autoPosterPoints} điểm ghim · Tam Trinh – Lĩnh Nam – Vĩnh Hưng`
            : "Cột điện, trà đá, ngõ xóm";
      } else {
        postersDisplay = String(autoRoutes);
        postersLabel = "Tuyến rà thực địa";
        postersSub = "Đang bổ sung cụm áp phích";
      }
    } else {
      postersDisplay = rawPosters;
      postersLabel = "Áp phích đã dán";
      postersSub =
        autoPosterPoints > 0
          ? `${autoPosterPoints} điểm ghim · Tam Trinh – Lĩnh Nam – Vĩnh Hưng`
          : "Cột điện, trà đá, ngõ xóm";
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
    const rank = { TAM_LAC: 0, MANH_MOI: 1, AP_PHICH: 2, CHO_PHIEN: 3, TRUC_RA: 4, DIEM_BAN: 5, THU_Y: 6 };
    const ordered = [...points]
      .sort((a, b) => (rank[a.nhom] ?? 9) - (rank[b.nhom] ?? 9))
      .slice(0, 30);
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

  async function copyTextReliable(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_err) {
      // Fallback below
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (_err2) {
      return false;
    }
  }

  async function deliverZaloInvite(inviteText, shareTitle, statusBoxId, sourceBtn) {
    const cfg = global.THO_CONFIG;
    const copied = await copyTextReliable(inviteText);

    const isMobileTouch =
      Boolean(navigator.share) &&
      (navigator.maxTouchPoints > 0 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
    if (isMobileTouch) {
      try {
        await navigator.share({ title: shareTitle, text: inviteText });
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }

    if (sourceBtn) {
      const labelSpan = sourceBtn.querySelector("span") || sourceBtn;
      const orig = labelSpan.dataset.origLabel || labelSpan.textContent;
      labelSpan.dataset.origLabel = orig;
      labelSpan.textContent = copied ? "Đã chép lịch & Maps!" : "Sẵn sàng gửi Zalo!";
      sourceBtn.setAttribute("data-state", "success");
      setTimeout(() => {
        labelSpan.textContent = orig;
        sourceBtn.removeAttribute("data-state");
      }, 2400);
    }

    const box = document.getElementById(statusBoxId);
    if (box) {
      box.className = "status-banner status-ok";
      box.innerHTML = `
        <p class="status-text">
          ${copied
            ? "Đã chép sẵn <strong>lịch, khung giờ &amp; link Google Maps</strong> — bấm mở Zalo và <strong>Dán (Ctrl+V)</strong> vào nhóm bạn bè/người thân ngay!"
            : "Đã tạo tin nhắn kèm <strong>khung giờ &amp; link Google Maps</strong> để gửi qua Zalo:"}
        </p>
        <pre class="zalo-invite-preview">${escapeHtml(inviteText)}</pre>
        <div class="status-actions">
          <a class="btn btn-zalo" href="https://chat.zalo.me/" target="_blank" rel="noopener noreferrer">Mở Zalo dán gửi ngay</a>
          <a class="btn btn-outline" href="${escapeHtml(cfg.CONTACT.zaloUrl)}" target="_blank" rel="noopener noreferrer">Nhắn Zalo ${escapeHtml(cfg.CONTACT.ownerName)} (${escapeHtml(cfg.CONTACT.phoneDisplay)})</a>
        </div>
      `;
    }
  }

  function applyZaloBotRouting() {
    const cfg = global.THO_CONFIG;
    if (!cfg || !cfg.CONTACT) return;
    const botUrl = String(cfg.CONTACT.zaloCommunityBotUrl || "").trim();
    const useBot = Boolean(botUrl && cfg.CONTACT.preferBotForPublicZalo !== false);
    const targetHref = useBot ? botUrl : cfg.CONTACT.zaloUrl;
    const botLabel = cfg.CONTACT.zaloCommunityBotName || cfg.CONTACT.zaloCommunityBotLabel || "Bot Tìm bé Thỏ";

    document.querySelectorAll(".js-primary-zalo-link").forEach((el) => {
      el.setAttribute("href", targetHref);
    });
    document.querySelectorAll(".js-primary-zalo-label").forEach((el) => {
      el.textContent = `Chat ${botLabel}`;
    });
    document.querySelectorAll(".js-sticky-zalo-label").forEach((el) => {
      el.textContent = "Chat Bot";
    });
  }

  function renderMarketsIntoGrid(gridEl, statusBoxId, markets, highlightId) {
    if (!gridEl || !global.ThoLunar) return;
    const cfg = global.THO_CONFIG;
    const baseUrl = window.location.href;
    const marketById = new Map(markets.map((m) => [m.id, m]));

    gridEl.innerHTML = markets
      .map((m) => {
        const badge =
          m.daysUntil === 0
            ? "HÔM NAY CÓ PHIÊN"
            : m.daysUntil === 1
              ? "NGÀY MAI HỌP PHIÊN"
              : `Còn ${m.daysUntil} ngày (${m.solarLabel})`;
        const isHighlighted = highlightId && highlightId === m.id;
        const thumbHtml = m.image
          ? `<div class="lunar-media">
               <img class="lunar-thumb" src="${escapeHtml(m.image)}" alt="${escapeHtml(m.imageAlt || m.name)}" width="800" height="480" loading="lazy" />
             </div>`
          : "";
        return `
          <article class="lunar-card ${m.daysUntil <= 1 ? "today" : ""} ${isHighlighted ? "is-highlighted" : ""}" data-market-id="${escapeHtml(m.id)}">
            ${thumbHtml}
            <div class="lunar-card-body">
              <div class="lunar-card-top">
                <div class="lunar-badge">${escapeHtml(badge)}</div>
                <span class="lunar-area-tag">${escapeHtml(m.area)}</span>
              </div>
              <h4 class="lunar-name">${escapeHtml(m.name)}</h4>
              <div class="lunar-meta tnum">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
                <span>${escapeHtml(m.fullSolarLabel)} (${escapeHtml(m.lunarLabel)}) · ${escapeHtml(m.hours)}</span>
              </div>
              <div class="lunar-note">${escapeHtml(m.note)}</div>
              <div class="lunar-card-actions">
                <button type="button" class="btn btn-zalo-outline btn-share-market-zalo" data-market-id="${escapeHtml(m.id)}">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
                  </svg>
                  <span>Gửi giờ &amp; Maps qua Zalo</span>
                </button>
                <div class="lunar-sub-actions">
                  <a class="btn btn-outline" href="${escapeHtml(m.mapsUrl)}" target="_blank" rel="noopener noreferrer">Mở Google Maps</a>
                  <button type="button" class="btn btn-outline btn-focus-market-map" data-lat="${escapeHtml(m.lat)}" data-lng="${escapeHtml(m.lng)}">Xem trên bản đồ</button>
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    gridEl.querySelectorAll(".btn-share-market-zalo").forEach((btn) => {
      btn.addEventListener("click", () => {
        const market = marketById.get(btn.dataset.marketId);
        if (!market) return;
        const msg = global.ThoLunar.buildSingleMarketZaloInvite(market, baseUrl, cfg.CONTACT);
        deliverZaloInvite(msg, `Cùng tìm bé Thỏ tại ${market.name}`, statusBoxId, btn);
      });
    });

    gridEl.querySelectorAll(".btn-focus-market-map").forEach((btn) => {
      btn.addEventListener("click", () => {
        const lat = parseFloat(btn.dataset.lat || "");
        const lng = parseFloat(btn.dataset.lng || "");
        global.ThoMap?.focusPointByCoords?.(lat, lng, 15);
      });
    });

    gridEl.querySelectorAll(".btn-claim-market-zalo").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const market = marketById.get(btn.dataset.marketId);
        if (!market) return;
        const claimMsg = `Hiếu ơi, mình nhận hỗ trợ qua điểm ${market.name} (${market.fullSolarLabel} · ${market.hours}, Maps: ${market.mapsUrl}) để để ý tìm bé Thỏ nhé!`;
        await copyTextReliable(claimMsg);
        window.open(cfg.CONTACT.zaloUrl, "_blank", "noopener,noreferrer");
        const box = document.getElementById(statusBoxId);
        if (box) {
          box.className = "status-banner status-ok";
          box.innerHTML = `<p class="status-text">Đã chép câu nhắn nhận điểm <strong>${escapeHtml(market.name)}</strong> và mở Zalo ${escapeHtml(cfg.CONTACT.ownerName)} — chỉ cần bấm Dán gửi cho ${escapeHtml(cfg.CONTACT.ownerName)}!</p>`;
        }
      });
    });
  }

  function renderLunarMarkets(highlightId) {
    if (!global.ThoLunar) return;
    const cfg = global.THO_CONFIG;
    const { todayLunar, markets } = global.ThoLunar.getUpcomingMarkets(new Date());
    const headerNote = document.getElementById("lunar-today-label");
    if (headerNote) {
      headerNote.textContent = `Hôm nay Âm lịch: ${todayLunar.day}/${todayLunar.month}`;
    }

    renderMarketsIntoGrid(
      document.getElementById("public-markets-grid"),
      "public-zalo-share-status",
      markets,
      highlightId
    );
    renderMarketsIntoGrid(
      document.getElementById("lunar-markets-grid"),
      "team-zalo-share-status",
      markets,
      highlightId
    );

    const bindShareAll = (btnId, statusBoxId) => {
      const btn = document.getElementById(btnId);
      if (!btn || btn.dataset.wired) return;
      btn.dataset.wired = "1";
      btn.addEventListener("click", () => {
        const latest = global.ThoLunar.getUpcomingMarkets(new Date()).markets;
        const allMsg = global.ThoLunar.buildAllMarketsZaloInvite(
          latest,
          window.location.href,
          cfg.CONTACT
        );
        deliverZaloInvite(allMsg, "Lịch 4 chợ phiên & vị trí tìm bé Thỏ", statusBoxId, btn);
      });
    };

    bindShareAll("btn-public-share-all-zalo", "public-zalo-share-status");
    bindShareAll("btn-team-share-all-zalo", "team-zalo-share-status");
  }

  async function bootstrap() {
    const params = new URLSearchParams(window.location.search);
    const mode = (params.get("mode") || "default").toLowerCase();
    const joinId = (params.get("join") || "").trim();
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
    }

    if (mode === "default" || mode === "team") {
      renderLunarMarkets(joinId);
    }

    // Initialize timer, carousel, modals, fanpage section, Zalo Bot routing, and map immediately before remote CSV
    applyZaloBotRouting();
    startElapsedClock(cfg.LOST_DATE_ISO);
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
      if (elapsedTimer) {
        clearInterval(elapsedTimer);
        elapsedTimer = null;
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

      if (joinId && global.ThoLunar) {
        const joined = global.ThoLunar.getUpcomingMarkets(new Date()).markets.find(
          (m) => m.id === joinId
        );
        if (joined) {
          global.ThoMap.focusPointByCoords(joined.lat, joined.lng, 15);
        }
      }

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
