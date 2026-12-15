/**
 * Modals & Submissions:
 * - Flow 1: 1-Tap GPS / Map-Pick Sighting Report -> Apps Script / Zalo fallback
 * - Flow 4: Private Negotiation & Reward Contact (STRICTLY ZERO GPS collection)
 * - Team Quick Point Entry (?mode=team)
 */
(function (global) {
  function initModals() {
    const cfg = global.THO_CONFIG;
    const modalGps = document.getElementById("modal-gps");
    const modalPriv = document.getElementById("modal-private");

    function openGpsModal() {
      modalGps.classList.remove("hidden");
    }

    function closeGpsModal() {
      modalGps.classList.add("hidden");
      global.ThoMap.disableCoordinatePick();
    }

    function openPrivateModal() {
      // Strictly NO geolocation calls here so holders feel 100% safe contacting privately.
      modalPriv.classList.remove("hidden");
    }

    function closePrivateModal() {
      modalPriv.classList.add("hidden");
    }

    ["btn-open-gps-top", "btn-open-gps-hero", "btn-open-gps-mobile", "btn-open-gps-panel"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", openGpsModal);
    });

    ["btn-open-private-top", "btn-open-private-card"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", openPrivateModal);
    });

    document.getElementById("btn-close-gps")?.addEventListener("click", closeGpsModal);
    document.getElementById("btn-close-private")?.addEventListener("click", closePrivateModal);

    modalGps?.addEventListener("click", (e) => {
      if (e.target === modalGps) closeGpsModal();
    });
    modalPriv?.addEventListener("click", (e) => {
      if (e.target === modalPriv) closePrivateModal();
    });

    // Flow 1: Get current device GPS
    document.getElementById("btn-get-gps")?.addEventListener("click", () => {
      const box = document.getElementById("gps-status-box");
      if (!navigator.geolocation) {
        box.textContent = "Trình duyệt không hỗ trợ GPS. Vui lòng chọn trực tiếp trên bản đồ hoặc nhập địa chỉ.";
        return;
      }
      box.textContent = "Đang xác định tọa độ GPS hiện tại...";
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude.toFixed(6);
          const lng = pos.coords.longitude.toFixed(6);
          const acc = Math.round(pos.coords.accuracy || 0);
          document.getElementById("gps-lat").value = lat;
          document.getElementById("gps-lng").value = lng;
          box.innerHTML = `✅ <strong>Đã lấy GPS (±${acc}m):</strong> ${lat}, ${lng} — <a href="https://www.google.com/maps?q=${lat},${lng}" target="_blank" rel="noopener">Kiểm tra Maps</a>`;
          global.ThoMap.setPickedCoord(parseFloat(lat), parseFloat(lng));
        },
        () => {
          box.textContent =
            "⚠️ Bạn chưa bật GPS. Hãy bấm nút 'Chạm chọn trên bản đồ' hoặc điền tên đường/số nhà bên dưới.";
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    });

    // Flow 1: Pick point directly on Leaflet map
    document.getElementById("btn-pick-on-map")?.addEventListener("click", () => {
      modalGps.classList.add("hidden");
      const mapTitle = document.getElementById("map-panel-hint");
      if (mapTitle) {
        mapTitle.textContent = "👆 Chạm 1 điểm trên bản đồ chỗ bạn vừa thấy bé Thỏ...";
      }
      global.ThoMap.enableCoordinatePick((lat, lng) => {
        document.getElementById("gps-lat").value = lat.toFixed(6);
        document.getElementById("gps-lng").value = lng.toFixed(6);
        document.getElementById("gps-status-box").textContent = `✅ Đã ghim trên bản đồ: ${lat.toFixed(6)}, ${lng.toFixed(6)}`;
        if (mapTitle) mapTitle.textContent = "";
        global.ThoMap.disableCoordinatePick();
        modalGps.classList.remove("hidden");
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

    // Submit Flow 1 (GPS Sighting)
    document.getElementById("form-gps")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const resultEl = document.getElementById("gps-submit-result");
      const lat = document.getElementById("gps-lat").value.trim();
      const lng = document.getElementById("gps-lng").value.trim();
      const payload = {
        type: "sighting_gps",
        tinh_trang: document.getElementById("gps-state").value,
        lat,
        lng,
        huong_di_chuyen: document.getElementById("gps-direction").value.trim(),
        sdt_nguoi_bao: document.getElementById("gps-phone").value.trim(),
        mo_ta_them: document.getElementById("gps-note").value.trim(),
      };

      const gmapsLink = lat && lng ? `https://www.google.com/maps?q=${lat},${lng}` : "(chưa kèm GPS)";
      const smsBody = encodeURIComponent(
        `Bao tin be Tho: ${payload.tinh_trang}. Vi tri: ${gmapsLink}. Huong/Mo ta: ${payload.huong_di_chuyen} ${payload.mo_ta_them}`
      );

      resultEl.className = "status-banner status-ok";
      resultEl.classList.remove("hidden");
      resultEl.textContent = "Đang gửi báo tin khẩn...";

      try {
        const res = await postToAppsScript(payload);
        if (res.sent) {
          resultEl.innerHTML = `✅ <strong>Đã gửi tin khẩn tới Zalo của ${cfg.CONTACT.ownerName}!</strong> Nếu có ảnh vừa chụp, bấm mở nhanh: <a href="${cfg.CONTACT.zaloUrl}" target="_blank" rel="noopener"><strong>Nhắn Zalo ${cfg.CONTACT.phoneRaw}</strong></a> hoặc <a href="tel:${cfg.CONTACT.phoneRaw}"><strong>Gọi ngay</strong></a>.`;
        } else {
          resultEl.innerHTML = `📋 <strong>Đã tạo sẵn nội dung vị trí!</strong> Bấm gửi ngay qua: <a href="sms:${cfg.CONTACT.phoneRaw}?&body=${smsBody}"><strong>Gửi SMS có kèm GPS</strong></a> • <a href="${cfg.CONTACT.zaloUrl}" target="_blank" rel="noopener"><strong>Mở Zalo ${cfg.CONTACT.phoneRaw}</strong></a> • <a href="tel:${cfg.CONTACT.phoneRaw}"><strong>Gọi ngay</strong></a>.`;
        }
      } catch (_err) {
        resultEl.className = "status-banner status-warn";
        resultEl.innerHTML = `⚠️ Kết nối tạm gián đoạn — vui lòng bấm gọi thẳng <a href="tel:${cfg.CONTACT.phoneRaw}"><strong>${cfg.CONTACT.phoneDisplay}</strong></a> hoặc gửi SMS tọa độ: <a href="sms:${cfg.CONTACT.phoneRaw}?&body=${smsBody}"><strong>Gửi SMS ngay</strong></a>.`;
      }
    });

    // Submit Flow 4 (Private Negotiation — NO GPS)
    document.getElementById("form-private")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const resultEl = document.getElementById("priv-submit-result");
      const contact = document.getElementById("priv-contact").value.trim();
      if (!contact) {
        resultEl.className = "status-banner status-warn";
        resultEl.classList.remove("hidden");
        resultEl.textContent = "Vui lòng nhập SĐT, Zalo hoặc cách liên hệ kín để gia đình gọi lại.";
        return;
      }

      const payload = {
        type: "private_negotiation",
        kenh_lien_he: document.getElementById("priv-channel").value,
        thong_tin_lien_he: contact,
        tinh_trang_be: document.getElementById("priv-status").value,
        de_xuat_hau_ta_loi_nhan: document.getElementById("priv-offer").value.trim(),
        khung_gio_goi_15s: document.getElementById("priv-calltime").value.trim(),
      };

      resultEl.className = "status-banner status-ok";
      resultEl.classList.remove("hidden");
      resultEl.textContent = "Đang gửi thông tin vào kênh riêng tư...";

      const smsPrivBody = encodeURIComponent(
        `Lien he rieng thoa thuan hau ta be Tho (${payload.kenh_lien_he}: ${payload.thong_tin_lien_he}). Tinh trang: ${payload.tinh_trang_be}. Trao doi: ${payload.de_xuat_hau_ta_loi_nhan}`
      );

      try {
        const res = await postToAppsScript(payload);
        if (res.sent) {
          resultEl.innerHTML = `🔒 <strong>Đã chuyển kín tới riêng anh ${cfg.CONTACT.ownerName}!</strong> Thông tin KHÔNG hiển thị lên bản đồ công khai và không kèm GPS. Anh ${cfg.CONTACT.ownerName} sẽ liên hệ lại kín theo ${payload.kenh_lien_he}.`;
        } else {
          resultEl.innerHTML = `🔒 <strong>Kênh trực tiếp kín 1-1:</strong> Bấm nhắn Zalo riêng <a href="${cfg.CONTACT.zaloUrl}" target="_blank" rel="noopener"><strong>Zalo ${cfg.CONTACT.phoneRaw}</strong></a> hoặc <a href="sms:${cfg.CONTACT.phoneRaw}?&body=${smsPrivBody}"><strong>Nhắn SMS riêng</strong></a> hoặc <a href="tel:${cfg.CONTACT.phoneRaw}"><strong>Gọi ${cfg.CONTACT.phoneDisplay}</strong></a>.`;
        }
      } catch (_err) {
        resultEl.className = "status-banner status-warn";
        resultEl.innerHTML = `🔒 Vui lòng nhắn trực tiếp vào <a href="${cfg.CONTACT.zaloUrl}" target="_blank" rel="noopener"><strong>Zalo ${cfg.CONTACT.phoneRaw}</strong></a> hoặc gọi <a href="tel:${cfg.CONTACT.phoneRaw}"><strong>${cfg.CONTACT.phoneDisplay}</strong></a> — gia đình cam kết giữ kín danh tính.`;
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
          resultEl.textContent = "✅ Đã lưu điểm mới vào Google Sheet! Tải lại trang sau vài giây để thấy ghim trên bản đồ.";
          e.target.reset();
        } else if (!res.sent) {
          resultEl.className = "status-banner status-warn";
          resultEl.textContent = "⚠️ Chưa cấu hình APPS_SCRIPT_WEBAPP_URL trong js/config.js (xem google-backend/SETUP-BACKEND.md).";
        } else {
          resultEl.className = "status-banner status-warn";
          resultEl.textContent = `⚠️ Không ghi được: ${res.data?.error || "Sai mã PIN hoặc lỗi Apps Script"}`;
        }
      } catch (err) {
        resultEl.className = "status-banner status-warn";
        resultEl.textContent = `⚠️ Lỗi kết nối Apps Script: ${err.message}`;
      }
    });
  }

  global.ThoModals = { initModals };
})(window);
