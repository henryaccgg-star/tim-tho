/**
 * Sighting Report & Team Quick Point Interactions:
 * - Inline GPS / Map-Pick Sighting Report (#bao-tin) -> Apps Script / SMS & Zalo fallback
 * - 8-state validation on #gps-direction (blur first -> revalidate on input)
 * - Team Quick Point Entry (?mode=team)
 */
(function (global) {
  function scrollToSection(el, focusEl) {
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    if (focusEl && typeof focusEl.focus === "function") {
      try {
        focusEl.focus({ preventScroll: true });
      } catch (_err) {
        focusEl.focus();
      }
    }
  }

  function initModals() {
    const cfg = global.THO_CONFIG;
    const reportSection = document.getElementById("bao-tin");
    const mapSection = document.getElementById("diem-dieu-phoi");
    const mapEl = document.getElementById("map");
    const gpsForm = document.getElementById("form-gps");
    const directionInput = document.getElementById("gps-direction");
    const directionMsg = document.getElementById("gps-direction-msg");
    const submitBtn = document.getElementById("btn-submit-gps");
    const statusBox = document.getElementById("gps-status-box");
    const mapHint = document.getElementById("map-panel-hint");

    let directionTouched = false;

    function validateDirection() {
      if (!directionInput || !directionMsg) return true;
      const val = directionInput.value.trim();
      if (!val) {
        directionInput.setAttribute("aria-invalid", "true");
        directionInput.dataset.state = "invalid";
        directionMsg.textContent = "Bạn vui lòng ghi rõ tuyến đường hoặc khu vực vừa thấy bé.";
        return false;
      }
      directionInput.removeAttribute("aria-invalid");
      directionInput.dataset.state = "valid";
      directionMsg.textContent = "";
      return true;
    }

    if (directionInput) {
      directionInput.addEventListener("blur", () => {
        directionTouched = true;
        validateDirection();
      });

      directionInput.addEventListener("input", () => {
        if (directionTouched) {
          validateDirection();
        }
      });
    }

    // Sticky CTA "Báo GPS" & Hero "Báo vị trí GPS" -> smooth scroll to #bao-tin and focus #gps-direction
    document.getElementById("btn-sticky-report")?.addEventListener("click", () => {
      scrollToSection(reportSection, directionInput);
    });

    document.getElementById("btn-jump-report")?.addEventListener("click", (e) => {
      if (reportSection) {
        e.preventDefault();
        scrollToSection(reportSection, directionInput);
      }
    });

    // Get current device GPS
    document.getElementById("btn-get-gps")?.addEventListener("click", () => {
      if (!statusBox) return;
      if (!navigator.geolocation) {
        statusBox.textContent =
          "Trình duyệt không hỗ trợ GPS. Hãy bấm 'Chạm trên bản đồ' hoặc điền tên đường bên dưới.";
        return;
      }
      statusBox.textContent = "Đang xác định tọa độ GPS hiện tại...";
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude.toFixed(6);
          const lng = pos.coords.longitude.toFixed(6);
          const acc = Math.round(pos.coords.accuracy || 0);
          document.getElementById("gps-lat").value = lat;
          document.getElementById("gps-lng").value = lng;
          statusBox.innerHTML = `<strong>Đã lấy GPS (±${acc}m):</strong> ${lat}, ${lng} — <a href="https://www.google.com/maps?q=${lat},${lng}" target="_blank" rel="noopener noreferrer">Kiểm tra Maps</a>`;
          global.ThoMap.setPickedCoord(parseFloat(lat), parseFloat(lng));
        },
        () => {
          statusBox.textContent =
            "Chưa bật quyền GPS trên trình duyệt. Hãy bấm 'Chạm trên bản đồ' hoặc điền tên đường bên dưới.";
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    });

    // Pick point directly on Leaflet map
    document.getElementById("btn-pick-on-map")?.addEventListener("click", () => {
      if (mapHint) {
        mapHint.textContent = "Chạm 1 điểm trên bản đồ chỗ bạn vừa thấy bé Thỏ...";
      }
      scrollToSection(mapEl || mapSection);

      global.ThoMap.enableCoordinatePick((lat, lng) => {
        const latStr = lat.toFixed(6);
        const lngStr = lng.toFixed(6);
        document.getElementById("gps-lat").value = latStr;
        document.getElementById("gps-lng").value = lngStr;
        if (statusBox) {
          statusBox.textContent = `Đã ghim trên bản đồ: ${latStr}, ${lngStr}`;
        }
        if (mapHint) mapHint.textContent = "";
        global.ThoMap.disableCoordinatePick();
        scrollToSection(reportSection, directionInput);
      });
    });

    async function postToAppsScript(payload) {
      if (!cfg.APPS_SCRIPT_WEBAPP_URL) {
        return { sent: false, reason: "no_webapp_url" };
      }
      const res = await fetch(cfg.APPS_SCRIPT_WEBAPP_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { sent: true, data: await res.json().catch(() => ({ ok: true })) };
    }

    function buildBackupActionsHtml(smsBody) {
      return `
        <div class="status-actions">
          <a class="btn btn-outline" href="sms:${cfg.CONTACT.phoneRaw}?&body=${smsBody}">Gửi SMS kèm tọa độ</a>
          <a class="btn btn-outline" href="${cfg.CONTACT.zaloUrl}" target="_blank" rel="noopener noreferrer">Mở Zalo ${cfg.CONTACT.phoneRaw}</a>
          <a class="btn btn-primary" href="tel:${cfg.CONTACT.phoneRaw}">Gọi ngay</a>
        </div>
      `;
    }

    // Submit GPS Sighting Report
    gpsForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      directionTouched = true;
      if (!validateDirection()) {
        directionInput?.focus();
        return;
      }

      const resultEl = document.getElementById("gps-submit-result");
      const lat = document.getElementById("gps-lat").value.trim();
      const lng = document.getElementById("gps-lng").value.trim();
      const payload = {
        type: "sighting_gps",
        tinh_trang: document.getElementById("gps-state").value,
        lat,
        lng,
        huong_di_chuyen: directionInput ? directionInput.value.trim() : "",
        sdt_nguoi_bao: document.getElementById("gps-phone").value.trim(),
        mo_ta_them: document.getElementById("gps-note").value.trim(),
      };

      const gmapsLink =
        lat && lng ? `https://www.google.com/maps?q=${lat},${lng}` : "(chưa kèm GPS)";
      const smsBody = encodeURIComponent(
        `Bao tin be Tho: ${payload.tinh_trang}. Vi tri: ${gmapsLink}. Huong/Mo ta: ${payload.huong_di_chuyen} ${payload.mo_ta_them}`.trim()
      );
      const backupActions = buildBackupActionsHtml(smsBody);

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.dataset.state = "loading";
      }

      if (resultEl) {
        resultEl.className = "status-banner status-ok";
        resultEl.classList.remove("hidden");
        resultEl.textContent = "Đang gửi báo tin khẩn...";
      }

      try {
        const res = await postToAppsScript(payload);
        if (submitBtn) {
          submitBtn.dataset.state = "success";
          submitBtn.disabled = false;
        }
        if (resultEl) {
          resultEl.className = "status-banner status-ok";
          if (res.sent) {
            resultEl.innerHTML = `<p class="status-text"><strong>Đã gửi tin khẩn tới Zalo của anh ${cfg.CONTACT.ownerName}.</strong> Nếu có ảnh vừa chụp, bạn có thể gửi thêm qua các kênh bên dưới:</p>${backupActions}`;
          } else {
            resultEl.innerHTML = `<p class="status-text"><strong>Đã tạo sẵn nội dung vị trí.</strong> Chọn kênh bên dưới để gửi ngay cho anh ${cfg.CONTACT.ownerName}:</p>${backupActions}`;
          }
        }
      } catch (_err) {
        if (submitBtn) {
          submitBtn.dataset.state = "success";
          submitBtn.disabled = false;
        }
        if (resultEl) {
          resultEl.className = "status-banner status-warn";
          resultEl.innerHTML = `<p class="status-text">Kết nối tạm gián đoạn — vui lòng bấm một trong các kênh dự phòng bên dưới để báo ngay cho anh ${cfg.CONTACT.ownerName} (${cfg.CONTACT.phoneDisplay}):</p>${backupActions}`;
        }
      }
    });

    // Team Quick Point Entry (?mode=team)
    document.getElementById("form-team-point")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const resultEl = document.getElementById("team-submit-result");
      const rawCoord = document.getElementById("team-coords").value.trim();
      const parsed = global.ThoSheets.extractLatLng(rawCoord);
      const payload = {
        type: "team_point",
        team_pin: document.getElementById("team-pin").value.trim(),
        nhom: document.getElementById("team-nhom").value,
        tieu_de_cong_khai: document.getElementById("team-title").value.trim(),
        dia_chi_khu_vuc: document.getElementById("team-area").value.trim(),
        raw_coord_or_url: rawCoord,
        lat: parsed ? parsed.lat : "",
        lng: parsed ? parsed.lng : "",
        so_luong: parseInt(document.getElementById("team-qty").value || "1", 10) || 1,
        trang_thai: document.getElementById("team-status").value.trim(),
        ghi_chu_cong_khai: document.getElementById("team-note").value.trim(),
      };

      resultEl.className = "status-banner status-ok";
      resultEl.classList.remove("hidden");
      resultEl.textContent = "Đang ghi điểm vào Tim_Be_Tho_Tracking_DB...";

      try {
        const res = await postToAppsScript(payload);
        if (res.sent && res.data?.ok) {
          resultEl.textContent =
            "Đã lưu điểm mới vào Google Sheet. Tải lại trang sau vài giây để thấy ghim trên bản đồ.";
          e.target.reset();
        } else if (!res.sent) {
          resultEl.className = "status-banner status-warn";
          resultEl.textContent =
            "Chưa cấu hình APPS_SCRIPT_WEBAPP_URL trong js/config.js (xem google-backend/SETUP-BACKEND.md).";
        } else {
          resultEl.className = "status-banner status-warn";
          resultEl.textContent = `Không ghi được: ${res.data?.error || "Sai mã PIN hoặc lỗi Apps Script"}`;
        }
      } catch (err) {
        resultEl.className = "status-banner status-warn";
        resultEl.textContent = `Lỗi kết nối Apps Script: ${err.message}`;
      }
    });
  }

  global.ThoModals = { initModals };
})(window);
