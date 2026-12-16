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

    const MAX_PHOTOS = 6;
    const photosInput = document.getElementById("gps-photos");
    const photosMeta = document.getElementById("gps-photos-meta");
    const photosPreview = document.getElementById("gps-photos-preview");
    let selectedPhotoFiles = [];
    let activeObjectUrls = [];

    function revokeActiveUrls() {
      activeObjectUrls.forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch (_err) {}
      });
      activeObjectUrls = [];
    }

    function renderPhotoPreviews() {
      if (!photosMeta || !photosPreview) return;
      revokeActiveUrls();

      if (selectedPhotoFiles.length === 0) {
        photosMeta.classList.add("hidden");
        photosMeta.innerHTML = "";
        photosPreview.classList.add("hidden");
        photosPreview.innerHTML = "";
        return;
      }

      photosMeta.classList.remove("hidden");
      photosMeta.innerHTML = `
        <span>Đã đính kèm ${selectedPhotoFiles.length}/${MAX_PHOTOS} ảnh</span>
        <button id="btn-clear-photos" class="photo-clear-link" type="button">Xóa tất cả</button>
      `;
      photosMeta.querySelector("#btn-clear-photos")?.addEventListener("click", () => {
        selectedPhotoFiles = [];
        if (photosInput) photosInput.value = "";
        renderPhotoPreviews();
      });

      photosPreview.classList.remove("hidden");
      photosPreview.innerHTML = selectedPhotoFiles
        .map((file, idx) => {
          const url = URL.createObjectURL(file);
          activeObjectUrls.push(url);
          return `
            <div class="photo-thumb-item">
              <img src="${url}" alt="Ảnh đính kèm ${idx + 1}" />
              <button class="photo-thumb-remove" type="button" data-remove-index="${idx}" aria-label="Bỏ ảnh ${idx + 1}">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          `;
        })
        .join("");

      photosPreview.querySelectorAll(".photo-thumb-remove").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = parseInt(btn.dataset.removeIndex || "-1", 10);
          if (idx >= 0 && idx < selectedPhotoFiles.length) {
            selectedPhotoFiles.splice(idx, 1);
            if (photosInput && selectedPhotoFiles.length === 0) {
              photosInput.value = "";
            }
            renderPhotoPreviews();
          }
        });
      });
    }

    function fileFingerprint(f) {
      return `${f.name}|${f.size}|${f.lastModified}`;
    }

    photosInput?.addEventListener("change", () => {
      const incoming = Array.from(photosInput.files || []).filter(
        (f) => !f.type || f.type.startsWith("image/")
      );
      const seen = new Set(selectedPhotoFiles.map(fileFingerprint));
      incoming.forEach((file) => {
        if (selectedPhotoFiles.length < MAX_PHOTOS && !seen.has(fileFingerprint(file))) {
          selectedPhotoFiles.push(file);
          seen.add(fileFingerprint(file));
        }
      });
      photosInput.value = "";
      renderPhotoPreviews();
    });

    function readBlobAsBase64(blob) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || "");
          const comma = result.indexOf(",");
          resolve(comma >= 0 ? result.slice(comma + 1) : result);
        };
        reader.onerror = () => reject(new Error("FileReader error"));
        reader.readAsDataURL(blob);
      });
    }

    function compressImageFile(file, maxDim = 1280, quality = 0.78) {
      return new Promise((resolve) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = async () => {
          URL.revokeObjectURL(url);
          try {
            let { width, height } = img;
            if (width > maxDim || height > maxDim) {
              const scale = maxDim / Math.max(width, height);
              width = Math.max(1, Math.round(width * scale));
              height = Math.max(1, Math.round(height * scale));
            }
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, width, height);
            const blob = await new Promise((res) =>
              canvas.toBlob((b) => res(b), "image/jpeg", quality)
            );
            const finalBlob = blob || file;
            const dataBase64 = await readBlobAsBase64(finalBlob);
            const safeName = (file.name || "tho-sighting.jpg").replace(/\.[^.]+$/, "") + ".jpg";
            resolve({
              name: safeName,
              mimeType: "image/jpeg",
              dataBase64,
              shareFile: new File([finalBlob], safeName, { type: "image/jpeg" }),
            });
          } catch (_err) {
            const rawB64 = await readBlobAsBase64(file).catch(() => "");
            resolve({
              name: file.name || "tho-sighting.jpg",
              mimeType: file.type || "image/jpeg",
              dataBase64: rawB64,
              shareFile: file,
            });
          }
        };
        img.onerror = async () => {
          URL.revokeObjectURL(url);
          const rawB64 = await readBlobAsBase64(file).catch(() => "");
          resolve({
            name: file.name || "tho-sighting.jpg",
            mimeType: file.type || "image/jpeg",
            dataBase64: rawB64,
            shareFile: file,
          });
        };
        img.src = url;
      });
    }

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
          statusBox.innerHTML = `<strong>Đã lấy vị trí hiện tại (±${acc}m)</strong> — <a href="https://www.google.com/maps?q=${lat},${lng}" target="_blank" rel="noopener noreferrer">Xem trên Google Maps</a>`;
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
          statusBox.innerHTML = `<strong>Đã ghim vị trí bạn vừa chọn trên bản đồ</strong> — <a href="https://www.google.com/maps?q=${latStr},${lngStr}" target="_blank" rel="noopener noreferrer">Xem trên Google Maps</a>`;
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

    function buildBackupActionsHtml(smsBody, shareFiles) {
      const canShareFiles =
        Array.isArray(shareFiles) &&
        shareFiles.length > 0 &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: shareFiles });
      const shareBtnHtml = canShareFiles
        ? `<button id="btn-share-report-files" class="btn btn-primary" type="button">Gửi ${shareFiles.length} ảnh + vị trí qua Zalo</button>`
        : "";
      const botUrl = String(cfg.CONTACT.zaloCommunityBotUrl || "").trim();
      const useBotFirst = Boolean(botUrl && cfg.CONTACT.preferBotForPublicZalo !== false);
      const zaloButtonsHtml = useBotFirst
        ? `
          <a class="btn btn-zalo" href="${botUrl}" target="_blank" rel="noopener noreferrer">${cfg.CONTACT.zaloCommunityBotLabel || "Zalo Bot AI 24/7"}</a>
          <a class="btn btn-zalo-outline" href="${cfg.CONTACT.zaloUrl}" target="_blank" rel="noopener noreferrer">Zalo ${cfg.CONTACT.ownerName} (${cfg.CONTACT.phoneRaw})</a>`
        : `
          <a class="btn btn-zalo-outline" href="${cfg.CONTACT.zaloUrl}" target="_blank" rel="noopener noreferrer">Mở Zalo ${cfg.CONTACT.phoneRaw}</a>${
            botUrl
              ? `\n          <a class="btn btn-zalo-outline" href="${botUrl}" target="_blank" rel="noopener noreferrer">${cfg.CONTACT.zaloCommunityBotLabel || "Zalo Bot AI 24/7"}</a>`
              : ""
          }`;
      return `
        <div class="status-actions">
          ${shareBtnHtml}${zaloButtonsHtml}
          <a class="btn btn-outline" href="sms:${cfg.CONTACT.phoneRaw}?&body=${smsBody}">Gửi SMS kèm vị trí</a>
          <a class="btn btn-primary" href="tel:${cfg.CONTACT.phoneRaw}">Gọi ngay</a>
        </div>
      `;
    }

    function wireShareButton(resultEl, plainText, shareFiles) {
      const shareBtn = resultEl?.querySelector("#btn-share-report-files");
      if (!shareBtn || !navigator.share) return;
      shareBtn.addEventListener("click", async () => {
        try {
          await navigator.share({
            title: "Báo tin bé Corgi Thỏ",
            text: plainText,
            files: shareFiles,
          });
        } catch (_err) {}
      });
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

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.dataset.state = "loading";
      }

      if (resultEl) {
        resultEl.className = "status-banner status-ok";
        resultEl.classList.remove("hidden");
        resultEl.textContent = selectedPhotoFiles.length > 0
          ? `Đang nén ${selectedPhotoFiles.length} ảnh và gửi báo tin khẩn...`
          : "Đang gửi báo tin khẩn...";
      }

      const preparedImages = selectedPhotoFiles.length > 0
        ? await Promise.all(selectedPhotoFiles.map((f) => compressImageFile(f)))
        : [];
      const shareFiles = preparedImages.map((item) => item.shareFile).filter(Boolean);

      const payload = {
        type: "sighting_gps",
        tinh_trang: document.getElementById("gps-state").value,
        lat,
        lng,
        huong_di_chuyen: directionInput ? directionInput.value.trim() : "",
        sdt_nguoi_bao: document.getElementById("gps-phone").value.trim(),
        mo_ta_them: document.getElementById("gps-note").value.trim(),
        so_anh: preparedImages.length,
        images: preparedImages.map(({ name, mimeType, dataBase64 }) => ({
          name,
          mimeType,
          dataBase64,
        })),
      };

      const gmapsLink =
        lat && lng ? `https://www.google.com/maps?q=${lat},${lng}` : "(chưa ghim bản đồ)";
      const plainReportText = `Bao tin be Tho: ${payload.tinh_trang}. Vi tri: ${gmapsLink}. Huong/Mo ta: ${payload.huong_di_chuyen} ${payload.mo_ta_them}`.trim();
      const smsBody = encodeURIComponent(plainReportText);
      const backupActions = buildBackupActionsHtml(smsBody, shareFiles);

      try {
        const res = await postToAppsScript(payload);
        if (submitBtn) {
          submitBtn.dataset.state = "success";
          submitBtn.disabled = false;
        }
        if (resultEl) {
          resultEl.className = "status-banner status-ok";
          if (res.sent) {
            resultEl.innerHTML = `<p class="status-text"><strong>Đã gửi tin khẩn${preparedImages.length > 0 ? ` kèm ${preparedImages.length} ảnh` : ""} tới anh ${cfg.CONTACT.ownerName}.</strong> Bạn có thể nhắn thêm qua Zalo bên dưới:</p>${backupActions}`;
          } else {
            resultEl.innerHTML = `<p class="status-text"><strong>Đã chuẩn bị sẵn nội dung${preparedImages.length > 0 ? ` cùng ${preparedImages.length} ảnh` : ""}.</strong> Bấm nút bên dưới để gửi ngay cho anh ${cfg.CONTACT.ownerName}:</p>${backupActions}`;
          }
          wireShareButton(resultEl, plainReportText, shareFiles);
        }
      } catch (_err) {
        if (submitBtn) {
          submitBtn.dataset.state = "success";
          submitBtn.disabled = false;
        }
        if (resultEl) {
          resultEl.className = "status-banner status-warn";
          resultEl.innerHTML = `<p class="status-text">Kết nối tạm gián đoạn — vui lòng bấm nút bên dưới để gửi ngay cho anh ${cfg.CONTACT.ownerName} (${cfg.CONTACT.phoneDisplay}):</p>${backupActions}`;
          wireShareButton(resultEl, plainReportText, shareFiles);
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
