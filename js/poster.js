/**
 * Poster Mode (?mode=poster) & Flyer Mode (?mode=flyer):
 * Renders live Google Sheets stats, generates dynamic QR codes,
 * exports 1080x1350 PNG via html-to-image, and prepares Fanpage caption.
 */
(function (global) {
  function drawQr(containerEl, url, sizePx) {
    if (!containerEl || !global.QRCode) return;
    containerEl.innerHTML = "";
    new global.QRCode(containerEl, {
      text: url,
      width: sizePx,
      height: sizePx,
      colorDark: "#13294B",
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
      titleEl.textContent = daily.tieu_de_poster || `BÁO CÁO NGÀY ${stats.daysLost} • TÌM BÉ THỎ`;
    }
    if (routeEl) {
      routeEl.textContent =
        "📍 " + (daily.truc_duong_chinh || "Trục Thanh Nhàn – Minh Khai – Tam Trinh – Lĩnh Nam");
    }

    document.getElementById("poster-posters").textContent = stats.postersDisplay;
    document.getElementById("poster-shops").textContent = stats.shopsDisplay;
    document.getElementById("poster-campaigns").textContent = String(stats.campaignsCount);
    document.getElementById("poster-scanned").textContent = stats.scannedDisplay;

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
        statusEl.textContent = "✅ Đã tải xuống PNG 1080×1350 sắc nét!";
      } catch (err) {
        statusEl.textContent = `⚠️ Không xuất được PNG tự động (${err.message}). Bạn có thể dùng trình duyệt chụp ảnh phần khung.`;
      }
    });

    // Copy caption button
    document.getElementById("btn-copy-caption")?.addEventListener("click", async () => {
      const caption = [
        `🙏 [CẬP NHẬT NGÀY ${stats.daysLost} – TÌM BÉ CORGI THỎ TẠI HÀ NỘI]`,
        ``,
        `📍 Lạc 11h ngày 13/12/2026 tại Công viên Võ Thị Sáu (Thanh Nhàn, Hai Bà Trưng).`,
        `🧭 Khu vực rà gần nhất: ${daily.truc_duong_chinh || "Thanh Nhàn – Minh Khai – Tam Trinh – Lĩnh Nam"}.`,
        ``,
        `📊 Tổng kết chiến dịch hôm nay:`,
        `• Áp phích đã dán: ${stats.postersDisplay}`,
        `• Điểm bán thú y / chợ đã tiếp cận: ${stats.shopsDisplay}`,
        `• Bài đăng & nhóm cộng đồng đã rà: ${stats.scannedDisplay}`,
        ``,
        `🐶 Nhận dạng: Corgi cái 7–8 tuổi, vàng trắng, bờm trắng quanh cổ, sọc trắng mảnh giữa trán, đuôi cụt, lúc lạc đeo ĐAI ĐỎ & RỌ MÕM NHỰA.`,
        `⚠️ NẾU THẤY BÉ XIN ĐỪNG ĐUỔI — CHỤP ẢNH / BÁO VỊ TRÍ GIÚP GIA ĐÌNH!`,
        `🤝 Nếu anh/chị đang giữ bé hoặc có thông tin và muốn trao đổi riêng về hậu tạ, gia đình cam kết giữ kín 100% và luôn thiện chí.`,
        ``,
        `☎️ Gọi / Zalo Hiếu: ${cfg.CONTACT.phoneRaw}`,
        `🗺️ Bản đồ & báo vị trí 1 chạm: ${baseUrl}`,
        `#TimChoLac #TimTho #CorgiLac #ThanhNhan #TamTrinh #LinhNam #HaNoi`,
      ].join("\n");

      const statusEl = document.getElementById("poster-copy-status");
      try {
        await navigator.clipboard.writeText(caption);
        statusEl.textContent = "✅ Đã copy Caption Fanpage 20:00 vào bộ nhớ tạm!";
      } catch (_err) {
        statusEl.textContent = caption;
      }
    });

    document.getElementById("btn-print-flyer")?.addEventListener("click", () => {
      window.print();
    });
  }

  global.ThoPoster = { renderPosterAndFlyer };
})(window);
