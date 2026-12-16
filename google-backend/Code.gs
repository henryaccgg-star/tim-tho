/**
 * Google Apps Script (24/7 Cloud Backend 0đ trên henryaccgg@gmail.com)
 * 1. Nhận tin từ Website:
 *    - Flow 1 (sighting_gps): Ghi vào Sheet PRIVATE (RawSightings) + Gemini 2.5 Flash phân loại + Bắn Zalo Bot Hagent
 *    - Flow 4 (private_negotiation): Ghi vào Sheet PRIVATE (PrivateNegotiations, KHÔNG GPS) + Gemini 2.5 Flash + Bắn Zalo Hagent kèm nhắc Video Call 15s & Không chuyển cọc trước
 *    - Team (?mode=team): Xác thực TEAM_PIN, bung link rút gọn maps.app.goo.gl, ghi vào Sheet PUBLIC (Points)
 * 2. Nhận tin cộng đồng từ Cloudflare Worker (zalo_community_report):
 *    - Xác thực WORKER_FORWARD_SECRET (nếu cài) + chống trùng message_id bằng CacheService
 *    - Tải ảnh Zalo về Drive, phân loại Gemini 2.5 Flash (kèm Vision ảnh đầu tiên) & chống lừa đảo
 *    - Tự động phân luồng PrivateNegotiations / RawSightings + Bắn cảnh báo về Zalo Bot Hagent
 * 3. Quét thông báo Fanpage từ Gmail (scanFanpageGmailToZalo - Trigger 5 phút/lần):
 *    - Tự đọc email thông báo tin nhắn Hộp thư / Bình luận Facebook mới trên Fanpage -> Gemini 2.5 Flash tóm tắt -> Bắn Zalo Bot Hagent
 *
 * Bảo mật: Tất cả secret (GEMINI_API_KEY, ZALO_BOT_TOKEN, ZALO_CHAT_ID, TEAM_PIN, WORKER_FORWARD_SECRET) nằm trong Script Properties!
 */

const PUBLIC_SHEET_ID = "1CxqcWEOBQz7gh75sUqUKOH-vCKirrMPrw_LqwNlA0Jc";
const PRIVATE_SHEET_ID = "18R55fPKaIUufz8Guq4uCn_Km6klE0N_aVM_dAtaz14o";
const DRIVE_PROJECT_FOLDER_ID = "1SLV-2jkRrn-tff-xh2QO9lnNhCnjV2vK";
const FANPAGE_INBOX_URL = "https://business.facebook.com/latest/inbox/all?asset_id=1541087015753219";

function getProp_(key, fallbackVal) {
  return PropertiesService.getScriptProperties().getProperty(key) || fallbackVal || "";
}

function nowVnString_() {
  return Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "yyyy-MM-dd HH:mm:ss");
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Endpoint GET: Tự động kiểm tra bài viết thật trên Fanpage Facebook theo URL hoặc danh sách posts.
 * Hỗ trợ website gọi trực tiếp ?action=check_fanpage (khi đã cài APPS_SCRIPT_WEBAPP_URL).
 */
function verifyFacebookPostLiveGas_(postUrl) {
  const url = String(postUrl || "").trim();
  if (
    !url ||
    !/^https?:\/\/([a-z0-9-]+\.)?facebook\.com\//i.test(url) ||
    !/\/(reel|reels|videos|posts|photo)\/|permalink\.php\?[^#]*story_fbid=|story_fbid=pfbid|\/pfbid[0-9A-Za-z]+/i.test(url)
  ) {
    return { live: false, reason: "missing_specific_permalink" };
  }

  const cache = typeof CacheService !== "undefined" ? CacheService.getScriptCache() : null;
  const cacheKey = "fb_post_chk_" + Utilities.base64Encode(url).slice(0, 180);
  if (cache) {
    const cached = cache.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch (_e) {}
    }
  }

  try {
    const pluginUrl = "https://www.facebook.com/plugins/post.php?href=" + encodeURIComponent(url) + "&width=500";
    const resp = UrlFetchApp.fetch(pluginUrl, {
      muteHttpExceptions: true,
      followRedirects: true,
      headers: {
        "User-Agent": "Mozilla/5.0",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (!resp || resp.getResponseCode() !== 200) {
      return { live: false, reason: "http_" + (resp ? resp.getResponseCode() : 0) };
    }
    const html = String(resp.getContentText() || "");
    const plain = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    const deadPatterns = [
      "Bài viết này trên Facebook không còn nữa",
      "Nội dung này hiện không hiển thị",
      "This Facebook post is no longer available",
      "This content isn't available right now",
    ];
    for (let i = 0; i < deadPatterns.length; i++) {
      if (plain.indexOf(deadPatterns[i]) !== -1) {
        const deadRes = { live: false, reason: "post_unavailable_or_removed" };
        if (cache) cache.put(cacheKey, JSON.stringify(deadRes), 600);
        return deadRes;
      }
    }

    const belongs =
      html.indexOf("61597375510923") !== -1 ||
      html.indexOf("1541087015753219") !== -1 ||
      plain.indexOf("Tìm chó Corgi Thỏ") !== -1;
    const out = belongs
      ? { live: true, reason: "verified_public_post" }
      : { live: false, reason: "page_mismatch" };
    if (cache) cache.put(cacheKey, JSON.stringify(out), 900);
    return out;
  } catch (err) {
    return { live: false, reason: "fetch_error" };
  }
}

function doGet(e) {
  const params = (e && e.parameter) || {};
  const action = String(params.action || "health").trim();
  if (action === "check_fanpage") {
    const rawUrls = String(params.urls || "").trim();
    const list = rawUrls
      ? rawUrls
          .split("|")
          .map(function (u) {
            return u.trim();
          })
          .filter(Boolean)
          .slice(0, 15)
      : [];
    const results = {};
    list.forEach(function (u) {
      results[u] = verifyFacebookPostLiveGas_(u);
    });
    return jsonOut_({
      ok: true,
      checkedAt: nowVnString_(),
      results: results,
    });
  }
  return jsonOut_({ ok: true, service: "tim-tho-backend", ts: nowVnString_() });
}

/**
 * Web App Endpoint receiving POST from tim-tho website.
 */
function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) || "{}";
    const data = JSON.parse(raw);
    const type = String(data.type || "").trim();

    if (type === "private_negotiation") {
      return handlePrivateNegotiation_(data);
    }
    if (type === "sighting_gps") {
      return handleSightingGps_(data);
    }
    if (type === "team_point") {
      return handleTeamPoint_(data);
    }
    if (type === "zalo_community_report") {
      return handleZaloCommunityReport_(data);
    }
    return jsonOut_({ ok: false, error: "Loại yêu cầu không hợp lệ" });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

/**
 * Flow 4: Kênh Liên hệ riêng & Thỏa thuận hậu tạ (100% KHÔNG GPS, KHÔNG hiện công khai).
 */
function handlePrivateNegotiation_(data) {
  const ss = SpreadsheetApp.openById(PRIVATE_SHEET_ID);
  const sh = ss.getSheetByName("PrivateNegotiations");
  const ts = nowVnString_();
  const code = "PRIV-" + Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "MMdd-HHmmss");

  const summaryInput = [
    "Kênh: " + (data.kenh_lien_he || ""),
    "Liên hệ: " + (data.thong_tin_lien_he || ""),
    "Tình trạng: " + (data.tinh_trang_be || ""),
    "Đề xuất hậu tạ / lời nhắn: " + (data.de_xuat_hau_ta_loi_nhan || ""),
    "Khung giờ gọi 15s: " + (data.khung_gio_goi_15s || ""),
  ].join("\n");

  const ai = triageWithGemini_("WEBSITE - THỎA THUẬN HẬU TẠ KÍN", summaryInput);

  sh.appendRow([
    ts,
    code,
    data.kenh_lien_he || "",
    data.thong_tin_lien_he || "",
    data.tinh_trang_be || "",
    data.de_xuat_hau_ta_loi_nhan || "",
    data.khung_gio_goi_15s || "",
    ai.muc_khan + " | " + ai.tom_tat_1_dong,
    ai.nghi_van_lua_dao,
    "Chờ Hiếu liên hệ",
    "",
  ]);

  const zaloMsg = [
    "🤝 [" + code + "] TIN KÍN TỪ WEBSITE (ĐÀM PHÁN HẬU TẠ - KHÔNG GPS)",
    "🕒 " + ts,
    "• Phân loại AI: " + ai.muc_khan,
    "• Cảnh báo rủi ro: " + ai.nghi_van_lua_dao,
    "• Kênh & SĐT/Zalo: " + (data.kenh_lien_he || "") + " — " + (data.thong_tin_lien_he || ""),
    "• Tình trạng báo: " + (data.tinh_trang_be || ""),
    "• Lời nhắn / Đề xuất: " + (data.de_xuat_hau_ta_loi_nhan || "(Không ghi)"),
    "• Giờ tiện gọi: " + (data.khung_gio_goi_15s || "(Chưa ghi)"),
    "• Gợi ý trả lời AI: " + ai.goi_y_tra_loi,
    "",
    "⚠️ NHẮC AN TOÀN KHI CHUỘC BÉ:",
    "1) Nói chuyện nhẹ nhàng thiện chí, không truy cứu.",
    "2) BẮT BUỘC Video Call 15 giây kiểm tra đặc điểm riêng của riêng gia đình (tuyệt đối không gợi ý trước).",
    "3) Gặp nơi công cộng 2 người, ôm được Thỏ mới trao tiền mặt/chuyển khoản — KHÔNG CỌC TRƯỚC!",
  ].join("\n");

  sendZaloHagent_(zaloMsg);
  return jsonOut_({ ok: true, code: code });
}

function getOrCreateSightingsPhotoFolder_() {
  try {
    const parent = DriveApp.getFolderById(DRIVE_PROJECT_FOLDER_ID);
    const it = parent.getFoldersByName("Anh_Nguoi_Dan_Bao_Tin");
    return it.hasNext() ? it.next() : parent.createFolder("Anh_Nguoi_Dan_Bao_Tin");
  } catch (_err) {
    return DriveApp.getRootFolder();
  }
}

function saveDriveBlobPublicRead_(targetFolder, blob) {
  const file = targetFolder.createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (_shareErr) {}
  return file.getUrl();
}

function saveSightingImagesToDrive_(code, images) {
  if (!Array.isArray(images) || images.length === 0) {
    return { count: 0, urls: [], firstImage: null };
  }
  const safeImages = images.slice(0, 6);
  const urls = [];
  let firstImage = null;
  const targetFolder = getOrCreateSightingsPhotoFolder_();

  safeImages.forEach(function (item, idx) {
    if (!item || !item.dataBase64) return;
    try {
      const mime = String(item.mimeType || "image/jpeg");
      const rawName = String(item.name || "anh-" + (idx + 1) + ".jpg").replace(/[^a-zA-Z0-9._-]/g, "_");
      const fileName = code + "_" + (idx + 1) + "_" + rawName;
      const bytes = Utilities.base64Decode(String(item.dataBase64));
      const blob = Utilities.newBlob(bytes, mime, fileName);
      urls.push(saveDriveBlobPublicRead_(targetFolder, blob));
      if (!firstImage) {
        firstImage = { mimeType: mime, dataBase64: String(item.dataBase64) };
      }
    } catch (_fileErr) {}
  });

  return { count: urls.length, urls: urls, firstImage: firstImage };
}

function fetchZaloPhotoUrlsToDrive_(code, photoUrls) {
  if (!Array.isArray(photoUrls) || photoUrls.length === 0) {
    return { count: 0, urls: [], firstImage: null };
  }
  const safeUrls = photoUrls.slice(0, 6);
  const urls = [];
  let firstImage = null;
  let targetFolder = null;

  safeUrls.forEach(function (rawUrl, idx) {
    const url = typeof rawUrl === "string" ? rawUrl.trim() : "";
    if (url.indexOf("https://") !== 0) return;

    try {
      const resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
      if (!resp || resp.getResponseCode() !== 200) return;

      const blob = resp.getBlob();
      if (!blob) return;

      if (!targetFolder) {
        targetFolder = getOrCreateSightingsPhotoFolder_();
      }

      const safeName = code + "_zalo_" + (idx + 1) + ".jpg";
      const rawMime = typeof blob.getContentType === "function" ? String(blob.getContentType() || "") : "";
      const mime = rawMime.indexOf("image/") === 0 ? rawMime : "image/jpeg";
      const bytes = typeof blob.getBytes === "function" ? blob.getBytes() : null;

      let uploadBlob = blob;
      if (typeof blob.setName === "function") {
        blob.setName(safeName);
      } else if (bytes && typeof Utilities !== "undefined" && typeof Utilities.newBlob === "function") {
        uploadBlob = Utilities.newBlob(bytes, mime, safeName);
      }

      urls.push(saveDriveBlobPublicRead_(targetFolder, uploadBlob));

      if (!firstImage && bytes && bytes.length > 0) {
        firstImage = {
          mimeType: mime,
          dataBase64: Utilities.base64Encode(bytes),
        };
      }
    } catch (_fileErr) {}
  });

  return { count: urls.length, urls: urls, firstImage: firstImage };
}

/**
 * Extract coordinates from explicit fields, raw Maps URL, or message text.
 */
function resolveZaloReportLocation_(data) {
  let lat = data.detected_lat !== undefined && data.detected_lat !== null ? String(data.detected_lat).trim() : "";
  let lng = data.detected_lng !== undefined && data.detected_lng !== null ? String(data.detected_lng).trim() : "";

  if (!lat || !lng) {
    const rawSource = String(data.raw_maps_url || data.text || "").trim();
    if (rawSource) {
      const mapsUrlMatch = rawSource.match(
        /https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|www\.google\.com\/maps|maps\.google\.com)[^\s]*/i
      );
      const target = data.raw_maps_url ? rawSource : mapsUrlMatch ? mapsUrlMatch[0] : rawSource;
      const resolved = resolveShortGoogleMapsUrl_(target);
      if (resolved) {
        lat = String(resolved.lat);
        lng = String(resolved.lng);
      }
    }
  }

  const mapsUrl =
    lat && lng ? "https://www.google.com/maps?q=" + lat + "," + lng : String(data.raw_maps_url || "(Chưa có tọa độ)");
  return { lat: lat, lng: lng, mapsUrl: mapsUrl };
}

/**
 * Flow Zalo Bot Cộng Đồng: Nhận tin forward từ Cloudflare Worker -> Lưu Drive/Sheet -> Gemini AI -> Bắn Zalo Hagent.
 */
function handleZaloCommunityReport_(data) {
  const expectedSecret = getProp_("WORKER_FORWARD_SECRET", "");
  if (expectedSecret && String(data.worker_secret || "") !== expectedSecret) {
    return jsonOut_({ ok: false, error: "worker_secret không hợp lệ" });
  }

  const msgId = String(data.message_id || "").trim();
  if (msgId && typeof CacheService !== "undefined") {
    const cache = CacheService.getScriptCache();
    if (cache) {
      const cacheKey = "zalo_msg_" + msgId;
      if (cache.get(cacheKey) === "1") {
        return jsonOut_({ ok: true, deduplicated: true, message_id: msgId });
      }
      cache.put(cacheKey, "1", 600);
    }
  }

  const ts = nowVnString_();
  const timeTag = Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "MMdd-HHmmss");
  const mediaPrefix = (data.is_holding_or_negotiation ? "ZPRIV-" : "ZALO-") + timeTag;

  const senderName = String(
    data.zalo_sender_name || data.sender_name || data.senderName || data.display_name || "Người dùng Zalo"
  ).trim();
  const senderId = String(
    data.zalo_sender_id || data.sender_id || data.senderId || data.zalo_chat_id || data.chat_id || ""
  ).trim();
  const rawPhone = String(data.detected_phone || data.phone || data.sdt || "").trim();
  const phoneMatch =
    !rawPhone && data.text
      ? String(data.text).match(/(?:\+84|0)(?:3|5|7|8|9)(?:[\s.\-]?\d){8}\b/)
      : null;
  const phone = rawPhone || (phoneMatch ? phoneMatch[0].replace(/[\s.\-]/g, "") : "");

  const contactParts = [senderName];
  if (phone) contactParts.push("SĐT: " + phone);
  if (senderId) contactParts.push("Zalo ID: " + senderId);
  const contactInfo = String(data.contact_info || "").trim() || contactParts.join(" | ");

  const loc = resolveZaloReportLocation_(data);
  const hasPhotoUrls = Array.isArray(data.photo_urls) && data.photo_urls.length > 0;
  let media = hasPhotoUrls
    ? fetchZaloPhotoUrlsToDrive_(mediaPrefix, data.photo_urls)
    : { count: 0, urls: [], firstImage: null };
  if (media.count === 0 && Array.isArray(data.images) && data.images.length > 0) {
    media = saveSightingImagesToDrive_(mediaPrefix, data.images);
  }

  const summaryInput = [
    "Người gửi Zalo: " + contactInfo,
    "Nội dung: " + (data.text || ""),
    "Maps: " + loc.mapsUrl,
    "Ảnh đính kèm: " + media.count + " ảnh",
  ].join("\n");
  const ai = triageWithGemini_("ZALO BOT CỘNG ĐỒNG", summaryInput, media.firstImage);

  const isPrivateFlow =
    Boolean(data.is_holding_or_negotiation) ||
    String(ai.muc_khan || "").indexOf("GIỮ CHÓ") !== -1 ||
    String(ai.muc_khan || "").indexOf("LỪA ĐẢO") !== -1;

  const code = (isPrivateFlow ? "ZPRIV-" : "ZALO-") + timeTag;
  const photoCell = media.urls.length > 0 ? media.count + " ảnh: " + media.urls.join(" | ") : "";
  const ss = SpreadsheetApp.openById(PRIVATE_SHEET_ID);

  if (isPrivateFlow) {
    const sh = ss.getSheetByName("PrivateNegotiations");
    sh.appendRow([
      ts,
      code,
      "Zalo Bot Cộng Đồng",
      contactInfo,
      data.text || "",
      "(Xem nội dung Zalo Bot)",
      "",
      ai.muc_khan + " | " + ai.tom_tat_1_dong,
      ai.nghi_van_lua_dao,
      "Chờ Hiếu liên hệ",
      photoCell,
    ]);

    const privLines = [
      "🤝 [" + code + "] TIN TỪ ZALO BOT CỘNG ĐỒNG (GIỮ BÉ / HẬU TẠ)",
      "🕒 " + ts,
      "• Phân loại AI: " + ai.muc_khan + " — " + ai.tom_tat_1_dong,
      "• Cảnh báo rủi ro: " + ai.nghi_van_lua_dao,
      "• Người báo: " + contactInfo,
      "• Nội dung: " + (data.text || "(Không có chữ)"),
    ];
    if (loc.mapsUrl && loc.mapsUrl !== "(Chưa có tọa độ)") {
      privLines.push("• Vị trí / Maps: " + loc.mapsUrl);
    }
    if (media.urls.length > 0) {
      privLines.push("📸 Ảnh đính kèm (" + media.urls.length + " ảnh): " + media.urls.join(" | "));
    }
    privLines.push("• Gợi ý trả lời AI: " + ai.goi_y_tra_loi);
    privLines.push("");
    privLines.push("⚠️ NHẮC AN TOÀN KHI CHUỘC BÉ:");
    privLines.push("1) Nói chuyện nhẹ nhàng thiện chí, không truy cứu.");
    privLines.push("2) BẮT BUỘC Video Call 15 giây kiểm tra đặc điểm riêng của riêng gia đình (tuyệt đối không gợi ý trước).");
    privLines.push("3) Gặp nơi công cộng 2 người, ôm được Thỏ mới trao tiền mặt/chuyển khoản — KHÔNG CỌC TRƯỚC!");
    sendZaloHagent_(privLines.join("\n"));
  } else {
    const sh = ss.getSheetByName("RawSightings");
    sh.appendRow([
      ts,
      code,
      "Zalo Bot Cộng Đồng (" + senderName + ")",
      loc.lat,
      loc.lng,
      loc.mapsUrl,
      data.text || "",
      contactInfo,
      "Zalo sender ID: " + senderId,
      ai.muc_khan + " | " + ai.tom_tat_1_dong,
      "Chờ duyệt công khai",
      photoCell,
    ]);

    const pubLines = [
      "🚨 [" + code + "] BÁO TIN MỚI QUA ZALO BOT CỘNG ĐỒNG!",
      "🕒 " + ts,
      "• Đánh giá AI: " + ai.muc_khan + " — " + ai.tom_tat_1_dong,
      "• Cảnh báo rủi ro: " + ai.nghi_van_lua_dao,
      "• Người gửi: " + senderName + (senderId ? " (Zalo ID: " + senderId + ")" : ""),
      "• SĐT liên hệ: " + (phone || "(Không để lại)"),
      "• Nội dung: " + (data.text || "(Không có chữ)"),
      "• Vị trí Google Maps: " + loc.mapsUrl,
    ];
    if (media.urls.length > 0) {
      pubLines.push("📸 Ảnh đính kèm (" + media.urls.length + " ảnh): " + media.urls.join(" | "));
    }
    pubLines.push("• Gợi ý trả lời AI: " + ai.goi_y_tra_loi);
    sendZaloHagent_(pubLines.join("\n"));
  }

  return jsonOut_({
    ok: true,
    code: code,
    routedSheet: isPrivateFlow ? "PrivateNegotiations" : "RawSightings",
    uploadedImages: media.count,
  });
}

/**
 * Flow 1: Tin cộng đồng vừa thấy Thỏ gửi kèm GPS & nhiều ảnh -> Lưu Drive + Sheet Private + Bắn Zalo ngay.
 */
function handleSightingGps_(data) {
  const ss = SpreadsheetApp.openById(PRIVATE_SHEET_ID);
  const sh = ss.getSheetByName("RawSightings");
  const ts = nowVnString_();
  const code = "GPS-" + Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "MMdd-HHmmss");

  const lat = String(data.lat || "").trim();
  const lng = String(data.lng || "").trim();
  const mapsUrl = lat && lng ? "https://www.google.com/maps?q=" + lat + "," + lng : "(Chưa có tọa độ)";
  const media = saveSightingImagesToDrive_(code, data.images);

  const summaryInput = [
    "Tình trạng: " + (data.tinh_trang || ""),
    "Maps: " + mapsUrl,
    "Địa điểm / Hướng chạy: " + (data.huong_di_chuyen || ""),
    "SĐT người báo: " + (data.sdt_nguoi_bao || ""),
    "Mô tả thêm: " + (data.mo_ta_them || ""),
    "Ảnh đính kèm: " + media.count + " ảnh",
  ].join("\n");

  const ai = triageWithGemini_("WEBSITE - BÁO VỊ TRÍ GPS", summaryInput, media.firstImage);
  const photoCell = media.urls.length > 0 ? media.count + " ảnh: " + media.urls.join(" | ") : "";

  sh.appendRow([
    ts,
    code,
    data.tinh_trang || "",
    lat,
    lng,
    mapsUrl,
    data.huong_di_chuyen || "",
    data.sdt_nguoi_bao || "",
    data.mo_ta_them || "",
    ai.muc_khan + " | " + ai.tom_tat_1_dong,
    "Chờ duyệt công khai",
    photoCell,
  ]);

  const lines = [
    "🚨 [" + code + "] BÁO VỊ TRÍ VỪA THẤY THỎ!",
    "🕒 " + ts,
    "• Đánh giá AI: " + ai.muc_khan + " — " + ai.tom_tat_1_dong,
    "• Tình trạng: " + (data.tinh_trang || ""),
    "• Vị trí Google Maps: " + mapsUrl,
    "• Hướng chạy / Điểm: " + (data.huong_di_chuyen || ""),
    "• SĐT người báo: " + (data.sdt_nguoi_bao || "(Không để lại)"),
    "• Mô tả: " + (data.mo_ta_them || "(Không ghi)"),
  ];
  if (media.urls.length > 0) {
    lines.push("📸 Ảnh đính kèm (" + media.urls.length + " ảnh): " + media.urls.join(" | "));
  }

  sendZaloHagent_(lines.join("\n"));
  return jsonOut_({ ok: true, code: code, uploadedImages: media.urls.length });
}

/**
 * Team Form (?mode=team): Thêm nhanh điểm dán áp phích / cơ sở vào Sheet công khai Points.
 */
function handleTeamPoint_(data) {
  const expectedPin = getProp_("TEAM_PIN", "");
  if (!expectedPin || String(data.team_pin || "").trim() !== expectedPin) {
    return jsonOut_({ ok: false, error: "Mã PIN gia đình không đúng hoặc chưa cài TEAM_PIN trong Script Properties." });
  }

  let lat = String(data.lat || "").trim();
  let lng = String(data.lng || "").trim();
  if ((!lat || !lng) && data.raw_coord_or_url) {
    const resolved = resolveShortGoogleMapsUrl_(String(data.raw_coord_or_url).trim());
    if (resolved) {
      lat = String(resolved.lat);
      lng = String(resolved.lng);
    }
  }

  const ss = SpreadsheetApp.openById(PUBLIC_SHEET_ID);
  const sh = ss.getSheetByName("Points");
  const nextNum = sh.getLastRow();
  const id = "P" + (nextNum < 10 ? "0" + nextNum : String(nextNum));
  const ts = Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "yyyy-MM-dd HH:mm");

  sh.appendRow([
    id,
    data.nhom || "AP_PHICH",
    data.tieu_de_cong_khai || "",
    data.dia_chi_khu_vuc || "",
    lat,
    lng,
    ts,
    data.trang_thai || "Đã cập nhật",
    Number(data.so_luong || 1),
    data.ghi_chu_cong_khai || "",
    "TRUE",
  ]);

  return jsonOut_({ ok: true, id: id, lat: lat, lng: lng });
}

/**
 * Trigger 5 phút/lần: Quét Gmail (henryaccgg@gmail.com) tìm thông báo tin nhắn Inbox / Comment
 * của Fanpage Facebook -> Nhờ Gemini 2.5 Flash phân loại -> Gửi Zalo Bot Hagent.
 */
function scanFanpageGmailToZalo() {
  const labelName = "TimTho_DaBaoZalo";
  let label = GmailApp.getUserLabelByName(labelName);
  if (!label) label = GmailApp.createLabel(labelName);

  const query = "(from:facebookmail.com OR from:facebook.com) -label:" + labelName + " newer_than:2d";
  const threads = GmailApp.search(query, 0, 10);

  threads.forEach(function (thread) {
    const msgs = thread.getMessages();
    const last = msgs[msgs.length - 1];
    const subject = last.getSubject() || "";
    const snippet = (last.getPlainBody() || "").replace(/\s+/g, " ").slice(0, 900);

    // Chỉ chuyển tiếp nếu liên quan tin nhắn, bình luận, trang Tìm Thỏ hoặc từ khóa chó Corgi
    const combined = (subject + " " + snippet).toLowerCase();
    const relevant =
      combined.indexOf("thỏ") !== -1 ||
      combined.indexOf("corgi") !== -1 ||
      combined.indexOf("tin nhắn") !== -1 ||
      combined.indexOf("bình luận") !== -1 ||
      combined.indexOf("message") !== -1 ||
      combined.indexOf("comment") !== -1;

    if (relevant) {
      const ai = triageWithGemini_("HỘP THƯ / THÔNG BÁO FANPAGE (GMAIL)", "Tiêu đề: " + subject + "\nNội dung: " + snippet);
      const alertText = [
        "📩 [FANPAGE] CÓ THÔNG BÁO / TIN NHẮN MỚI!",
        "• Tiêu đề email: " + subject,
        "• Phân loại AI: " + ai.muc_khan + " — " + ai.tom_tat_1_dong,
        "• Liên hệ/Gợi ý: " + ai.goi_y_tra_loi,
        "👉 Mở ngay Hộp thư Fanpage: " + FANPAGE_INBOX_URL,
      ].join("\n");
      sendZaloHagent_(alertText);
    }

    thread.addLabel(label);
  });
}

/**
 * Gọi Gemini 2.5 Flash Free Tier (Google AI Studio) để phân loại khẩn cấp & chống lừa đảo.
 * Nếu chưa cấu hình GEMINI_API_KEY vẫn trả về fallback sạch để không bao giờ mất tin báo.
 */
function triageWithGemini_(sourceLabel, rawText, optionalImage) {
  const fallback = {
    muc_khan: "🟠 CẦN HIẾU KIỂM TRA NGAY",
    tom_tat_1_dong: rawText.slice(0, 120),
    nghi_van_lua_dao: "Luôn Video Call 15s xác nhận & không chuyển cọc trước",
    goi_y_tra_loi: "Chào bạn, cảm ơn bạn đã nhắn! Cho mình xin video/gọi nhanh 15 giây xem bé rồi mình bàn giao hậu tạ nhé.",
  };

  const apiKey = getProp_("GEMINI_API_KEY", "");
  if (!apiKey) return fallback;

  const prompt = [
    "Bạn là trợ lý điều phối khẩn cấp tìm bé chó Pembroke Welsh Corgi tên Thỏ (cái, 7-8 tuổi, mất tại Hà Nội 13/12/2026).",
    "Hãy phân tích tin nhắn từ [" + sourceLabel + "] dưới đây (và ảnh đính kèm nếu có) rồi CHỈ trả về JSON hợp lệ với đúng 4 key:",
    '{ "muc_khan": "🔴 ĐANG GIỮ CHÓ / HẬU TẠ" | "🟠 VỪA THẤY CÓ VỊ TRÍ" | "⚠️ NGHI CÒ ĐÒI CỌC LỪA ĐẢO" | "🔵 THÔNG TIN KHÁC",',
    '  "tom_tat_1_dong": "tóm tắt ngắn gọn dưới 20 từ",',
    '  "nghi_van_lua_dao": "nêu rõ dấu hiệu nếu đòi chuyển khoản/cọc trước hoặc không dám video call, nếu bình thường ghi Bình thường (vẫn cần Video Call 15s)",',
    '  "goi_y_tra_loi": "1 câu trả lời tiếng Việt lịch sự, khéo léo xin gọi Video Call 15 giây xác nhận bé" }',
    "",
    "Nội dung cần phân tích:",
    rawText,
  ].join("\n");

  const parts = [{ text: prompt }];
  if (optionalImage && optionalImage.dataBase64) {
    parts.push({
      inlineData: {
        mimeType: optionalImage.mimeType || "image/jpeg",
        data: optionalImage.dataBase64,
      },
    });
  }

  try {
    const url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + encodeURIComponent(apiKey);
    const resp = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      muteHttpExceptions: true,
      payload: JSON.stringify({
        contents: [{ parts: parts }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    });
    if (resp.getResponseCode() !== 200) return fallback;
    const body = JSON.parse(resp.getContentText());
    const text = body.candidates[0].content.parts[0].text;
    const parsed = JSON.parse(text);
    return {
      muc_khan: parsed.muc_khan || fallback.muc_khan,
      tom_tat_1_dong: parsed.tom_tat_1_dong || fallback.tom_tat_1_dong,
      nghi_van_lua_dao: parsed.nghi_van_lua_dao || fallback.nghi_van_lua_dao,
      goi_y_tra_loi: parsed.goi_y_tra_loi || fallback.goi_y_tra_loi,
    };
  } catch (_err) {
    return fallback;
  }
}

/**
 * Resolve Google Maps URLs including shortened maps.app.goo.gl links to lat, lng.
 */
function resolveShortGoogleMapsUrl_(input) {
  let target = input;
  if (/^https?:\/\/(maps\.app\.goo\.gl|goo\.gl)\//i.test(input)) {
    try {
      const resp = UrlFetchApp.fetch(input, { followRedirects: false, muteHttpExceptions: true });
      const loc = resp.getHeaders()["Location"] || resp.getHeaders()["location"];
      if (loc) target = loc;
    } catch (_err) {}
  }

  let m = target.match(/[@?=,\s](-?\d{1,2}\.\d{3,8})\s*,\s*(-?\d{1,3}\.\d{3,8})/);
  if (!m) m = target.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (!m) return null;
  return { lat: parseFloat(m[1]), lng: parseFloat(m[2]) };
}

/**
 * Push message directly to personal Zalo via Bot Hagent.
 */
function sendZaloHagent_(text) {
  const token = getProp_("ZALO_BOT_TOKEN", "");
  const chatId = getProp_("ZALO_CHAT_ID", "");
  if (!token || !chatId) return;

  const url = "https://bot-api.zaloplatforms.com/bot" + token + "/sendMessage";
  const maxLen = 1800;
  for (let i = 0; i < text.length; i += maxLen) {
    const chunk = text.slice(i, i + maxLen);
    UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      muteHttpExceptions: true,
      payload: JSON.stringify({ chat_id: chatId, text: chunk }),
    });
  }
}

/**
 * Chạy thử hàm này 1 lần trong trình soạn thảo Apps Script để kiểm tra Zalo Bot Hagent + Gemini.
 */
function testZaloConnection() {
  const ai = triageWithGemini_("KIỂM TRA KẾT NỐI", "Có người nhắn giữ hộ bé Corgi màu vàng trắng gần Kim Ngưu, muốn gặp trao đổi.");
  sendZaloHagent_(
    "✅ Kết nối Google Apps Script (henryaccgg@gmail.com) → Gemini 2.5 Flash → Zalo Bot Hagent thành công!\n• Test AI: " +
      ai.muc_khan +
      " — " +
      ai.tom_tat_1_dong
  );
}
