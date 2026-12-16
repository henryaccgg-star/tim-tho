/**
 * Poster Mode (?mode=poster) & Flyer Mode (?mode=flyer):
 * Renders live Google Sheets stats, generates dynamic QR codes,
 * exports 1080x1350 PNG via html-to-image, and prepares Fanpage caption.
 */
(function (global) {
  function getInkColor() {
    if (!global.getComputedStyle || !document.documentElement) return "#13294B";
    return (
      global.getComputedStyle(document.documentElement).getPropertyValue("--color-ink").trim() ||
      "#13294B"
    );
  }

  function drawQr(containerEl, url, sizePx) {
    if (!containerEl || !global.QRCode) return;
    containerEl.innerHTML = "";
    new global.QRCode(containerEl, {
      text: url,
      width: sizePx,
      height: sizePx,
      colorDark: getInkColor(),
      colorLight: "#FFFFFF",
      correctLevel: global.QRCode.CorrectLevel.M,
    });
  }

  function renderPosterAndFlyer(stats, daily) {
    const cfg = global.THO_CONFIG;
    const baseUrl = window.location.href.split("?")[0];

    // Poster fields
    const titleEl = document.getElementById("poster-title");
    const routeEl = document.getElementById("poster-route");
    if (titleEl) {
      titleEl.textContent = daily.tieu_de_poster || `BÁO CÁO NGÀY ${stats.daysLost} · TÌM BÉ THỎ`;
    }
    if (routeEl) {
      routeEl.textContent =
        daily.truc_duong_chinh || "Trục Thanh Nhàn – Minh Khai – Tam Trinh – Lĩnh Nam";
    }

    const posterPostersEl = document.getElementById("poster-posters");
    if (posterPostersEl) posterPostersEl.textContent = stats.postersDisplay;
    const posterPostersLabelEl = document.getElementById("poster-posters-label");
    if (posterPostersLabelEl && stats.postersLabel) {
      posterPostersLabelEl.textContent = stats.postersLabel;
    }
    const posterShopsEl = document.getElementById("poster-shops");
    if (posterShopsEl) posterShopsEl.textContent = stats.shopsDisplay;
    const posterCampEl = document.getElementById("poster-campaigns");
    if (posterCampEl) posterCampEl.textContent = String(stats.campaignsCount);
    const posterScannedEl = document.getElementById("poster-scanned");
    if (posterScannedEl) posterScannedEl.textContent = stats.scannedDisplay;

    drawQr(document.getElementById("poster-qr"), baseUrl, 136);
    drawQr(document.getElementById("flyer-qr"), baseUrl, 140);

    // Download PNG button
    document.getElementById("btn-download-poster")?.addEventListener("click", async () => {
      const node = document.getElementById("poster-capture");
      if (!node || !global.htmlToImage) return;
      const statusEl = document.getElementById("poster-copy-status");
      statusEl.textContent = "Đang xuất ảnh 1080×1350...";
      try {
        const dataUrl = await global.htmlToImage.toPng(node, {
          width: 1080,
          height: 1350,
          pixelRatio: 1,
          cacheBust: true,
        });
        const a = document.createElement("a");
        a.download = `Bao-cao-ngay-${stats.daysLost}-Tim-be-Tho.png`;
        a.href = dataUrl;
        a.click();
        statusEl.textContent = "Đã tải xuống PNG 1080×1350 sắc nét.";
      } catch (err) {
        statusEl.textContent = `Không xuất được PNG tự động (${err.message}). Bạn có thể dùng trình duyệt chụp ảnh phần khung.`;
      }
    });

    // Copy caption button
    document.getElementById("btn-copy-caption")?.addEventListener("click", async () => {
      const routeSummary =
        daily.truc_duong_chinh || "Thanh Nhàn – Minh Khai – Tam Trinh – Lĩnh Nam";
      const postersLabel = stats.postersLabel || "Điểm rà & áp phích";
      const caption = [
        `[CẬP NHẬT NGÀY ${stats.daysLost} — TÌM BÉ CORGI THỎ TẠI HÀ NỘI]`,
        ``,
        `— Lạc lúc 11:00 ngày 13/12/2026 tại Công viên Võ Thị Sáu (Thanh Nhàn, Hai Bà Trưng).`,
        `— Khu vực rà gần nhất: ${routeSummary}.`,
        ``,
        `Tổng kết chiến dịch hôm nay:`,
        `· ${postersLabel}: ${stats.postersDisplay}`,
        `· Điểm bán thú y / chợ đã tiếp cận: ${stats.shopsDisplay}`,
        `· Bài đăng & nhóm cộng đồng đã rà: ${stats.scannedDisplay}`,
        ``,
        `Nhận dạng: Corgi cái 7–8 tuổi, lông vàng kem, bờm trắng kín 360° quanh cổ, sọc trắng mảnh giữa trán, đuôi cụt tròn, lúc lạc đeo ĐAI NGỰC ĐỎ & RỌ MÕM NHỰA.`,
        `NẾU THẤY BÉ XIN ĐỪNG ĐUỔI — CHỤP ẢNH TỪ XA & BÁO VỊ TRÍ GIÚP GIA ĐÌNH.`,
        `Nếu anh/chị đang giữ hộ bé hoặc có thông tin, xin nhắn trực tiếp cho anh Hiếu — gia đình xin hậu tạ xứng đáng và giữ kín thông tin.`,
        ``,
        `Gọi / Zalo Hiếu: ${cfg.CONTACT.phoneRaw}`,
        `Bản đồ & báo vị trí nhanh: ${baseUrl}`,
        `#TimChoLac #TimTho #CorgiLac #ThanhNhan #TamTrinh #LinhNam #HaNoi`,
      ].join("\n");

      const statusEl = document.getElementById("poster-copy-status");
      try {
        await navigator.clipboard.writeText(caption);
        statusEl.textContent = "Đã copy Caption Fanpage 20:00 vào bộ nhớ tạm.";
      } catch (_err) {
        statusEl.textContent = caption;
      }
    });

    document.getElementById("btn-print-flyer")?.addEventListener("click", () => {
      window.print();
    });

    const togglePosterBtn = document.getElementById("btn-toggle-ad-poster");
    const stdSheet = document.getElementById("flyer-standard-sheet");
    const adSheet = document.getElementById("flyer-ad-poster-sheet");
    togglePosterBtn?.addEventListener("click", () => {
      if (!stdSheet || !adSheet) return;
      const showAd = adSheet.classList.contains("hidden");
      adSheet.classList.toggle("hidden", !showAd);
      stdSheet.classList.toggle("hidden", showAd);
      togglePosterBtn.textContent = showAd
        ? "Chuyển sang mẫu Tờ rơi 2 ảnh + QR"
        : "Chuyển sang mẫu Poster Quảng cáo";
    });
  }

  global.ThoPoster = { renderPosterAndFlyer };
})(window);
