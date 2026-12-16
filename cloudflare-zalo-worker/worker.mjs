/**
 * Cloudflare Worker tiếp nhận Webhook từ Zalo Bot Cộng Đồng (bot-api.zaloplatforms.com)
 * cho chiến dịch tìm bé Corgi Thỏ.
 * - Xác thực X-Bot-Api-Secret-Token bằng constant-time comparison
 * - Lọc nhiễu (bot echo, sticker) & phản hồi onboarding (/start, lời chào)
 * - Chuẩn hóa payload (SĐT, tọa độ/Maps, ảnh, ý định giữ bé/chuộc)
 * - Chuyển tiếp sang Google Apps Script và tự động cảm ơn người dân tức thì
 */

const ZALO_BOT_API_BASE = "https://bot-api.zaloplatforms.com";
const DEFAULT_HOTLINE_DISPLAY = "0348 260 064";
const OWNER_HOTLINE_DIGITS = "0348260064";

const ONBOARDING_GREETINGS = new Set([
  "/start",
  "start",
  "hi",
  "hello",
  "xin chào",
  "chào shop",
  "báo tin",
]);

const HOLDING_KEYWORDS = [
  "giữ bé",
  "giữ chó",
  "đang giữ",
  "chuộc",
  "hậu tạ",
  "nhặt được",
  "bắt được",
  "chuyển cọc",
  "đặt cọc",
  "chuyển khoản",
];

const MAPS_URL_REGEX =
  /https:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|maps\.google\.com|(?:www\.)?google\.com\/maps)[^\s<>"')\]}]*/i;

/**
 * So sánh 2 chuỗi theo thời gian hằng (constant-time) tránh timing attack.
 */
export function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }
  const encoder = new TextEncoder();
  const bufA = encoder.encode(a);
  const bufB = encoder.encode(b);
  const maxLen = Math.max(bufA.length, bufB.length);
  let diff = bufA.length ^ bufB.length;
  for (let i = 0; i < maxLen; i += 1) {
    const byteA = i < bufA.length ? bufA[i] : 0;
    const byteB = i < bufB.length ? bufB[i] : 0;
    diff |= byteA ^ byteB;
  }
  return diff === 0;
}

/**
 * Tách số điện thoại Việt Nam đầu tiên (0[35789]\d{8} hoặc +84[35789]\d{8}
 * sau khi bỏ khoảng trắng, dấu chấm, dấu gạch ngang), bỏ qua hotline của anh Hiếu.
 */
export function extractPhoneFromText(text) {
  if (typeof text !== "string" || !text) {
    return "";
  }
  const pattern = /((?:\+84|0)[.\s-]*[35789](?:[.\s-]*\d){8})(?!\d)/g;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const idx = match.index;
    const prevChar = idx > 0 ? text[idx - 1] : "";
    const prevPrevChar = idx > 1 ? text[idx - 2] : "";
    // Tránh bắt nhầm chuỗi số dài hơn hoặc phần thập phân của tọa độ GPS (vd: 21.0357891234)
    if (/\d|\+/.test(prevChar)) continue;
    if (prevChar === "." && /\d/.test(prevPrevChar)) continue;

    const cleaned = match[1].replace(/[.\s-]+/g, "");
    const canonical = cleaned.startsWith("+84") ? `0${cleaned.slice(3)}` : cleaned;
    if (canonical === OWNER_HOTLINE_DIGITS) continue;
    return cleaned;
  }
  return "";
}

function parseFiniteCoord(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

/**
 * Trích xuất tọa độ (ưu tiên message.location, fallback cặp thập phân trong text vùng VN)
 * và link Google Maps đầu tiên trong text.
 */
export function extractLocationInfo(message, text) {
  const sourceText =
    typeof text === "string"
      ? text
      : String(message?.text || message?.caption || "");

  let detected_lat = null;
  let detected_lng = null;
  let raw_maps_url = "";

  const mapsMatch = sourceText.match(MAPS_URL_REGEX);
  if (mapsMatch) {
    raw_maps_url = mapsMatch[0].replace(/[.,;:!?]+$/, "");
  }

  const loc = message?.location;
  if (loc && typeof loc === "object") {
    const lat = parseFiniteCoord(loc.latitude ?? loc.lat);
    const lng = parseFiniteCoord(loc.longitude ?? loc.lng ?? loc.lon);
    if (
      lat !== null &&
      lng !== null &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      detected_lat = lat;
      detected_lng = lng;
    }
  }

  if ((detected_lat === null || detected_lng === null) && sourceText) {
    const coordPattern =
      /(?:^|[^\d.])(\d{1,2}\.\d+)(?:\s*,\s*|\s+)(\d{3}\.\d+)(?!\d)/g;
    let coordMatch;
    while ((coordMatch = coordPattern.exec(sourceText)) !== null) {
      const lat = Number(coordMatch[1]);
      const lng = Number(coordMatch[2]);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= 8 &&
        lat <= 24 &&
        lng >= 102 &&
        lng <= 110
      ) {
        detected_lat = lat;
        detected_lng = lng;
        break;
      }
    }
  }

  return {
    detected_lat,
    detected_lng,
    raw_maps_url,
  };
}

/**
 * Phát hiện dấu hiệu người nhắn đang giữ bé hoặc đề cập chuộc/hậu tạ/đặt cọc.
 */
export function detectHoldingIntent(text) {
  if (typeof text !== "string" || !text) {
    return false;
  }
  const lower = text.toLowerCase();
  return HOLDING_KEYWORDS.some((keyword) => lower.includes(keyword));
}

function addHttpsUrl(urlSet, candidate) {
  if (typeof candidate !== "string") return;
  const trimmed = candidate.trim();
  if (trimmed.startsWith("https://")) {
    urlSet.add(trimmed);
  }
}

function extractPhotoUrls(message) {
  const urls = new Set();
  if (!message || typeof message !== "object") {
    return [];
  }

  if (typeof message.photo_url === "string") {
    addHttpsUrl(urls, message.photo_url);
  } else if (Array.isArray(message.photo_url)) {
    for (const item of message.photo_url) {
      addHttpsUrl(urls, item);
    }
  }

  if (typeof message.photo === "string") {
    addHttpsUrl(urls, message.photo);
  } else if (Array.isArray(message.photo)) {
    for (const item of message.photo) {
      if (typeof item === "string") {
        addHttpsUrl(urls, item);
      } else if (item && typeof item === "object") {
        addHttpsUrl(urls, item.url || item.file_url);
      }
    }
  } else if (message.photo && typeof message.photo === "object") {
    addHttpsUrl(urls, message.photo.url || message.photo.file_url);
  }

  if (Array.isArray(message.attachments)) {
    for (const att of message.attachments) {
      if (att && typeof att === "object" && att.type === "image") {
        addHttpsUrl(urls, att.payload?.url || att.url);
      }
    }
  }

  return Array.from(urls);
}

/**
 * Chuẩn hóa webhook payload từ Zalo Bot API sang schema gửi Google Apps Script.
 */
export function normalizeZaloPayload(body, env = {}) {
  const safeBody = body && typeof body === "object" ? body : {};
  const rawMessage =
    safeBody.message || (safeBody.result && safeBody.result.message) || {};
  const message =
    rawMessage && typeof rawMessage === "object" ? rawMessage : {};

  const event_name = String(safeBody.event_name || "");
  const message_id = String(message.message_id || message.msg_id || "");

  const rawTs = message.date || safeBody.timestamp || Date.now();
  const parsedTs = Number(rawTs);
  const timestamp_ms = Number.isFinite(parsedTs) ? parsedTs : Date.now();

  const zalo_chat_id = String(message.chat?.id || message.from?.id || "");
  const zalo_sender_id = String(
    message.from?.id || message.sender?.id || zalo_chat_id
  );
  const zalo_sender_name = String(
    message.from?.display_name ||
      message.from?.name ||
      message.sender?.display_name ||
      message.sender?.name ||
      "Người dân Zalo"
  );

  const text = String(message.text || message.caption || "").trim();
  const photo_urls = extractPhotoUrls(message);
  const detected_phone = extractPhoneFromText(text);
  const { detected_lat, detected_lng, raw_maps_url } = extractLocationInfo(
    message,
    text
  );
  const is_holding_or_negotiation = detectHoldingIntent(text);

  return {
    type: "zalo_community_report",
    worker_secret: env?.WORKER_FORWARD_SECRET || "",
    event_name,
    message_id,
    timestamp_ms,
    zalo_chat_id,
    zalo_sender_id,
    zalo_sender_name,
    text,
    photo_urls,
    detected_phone,
    detected_lat,
    detected_lng,
    raw_maps_url,
    is_holding_or_negotiation,
  };
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function buildOnboardingMessage(hotline) {
  return [
    "Xin chào bạn! Đây là kênh tiếp nhận tin báo tìm bé Corgi Thỏ.",
    "Để báo tin nhanh nhất, bạn vui lòng gửi trực tiếp vào đây:",
    "1. Ảnh chụp bé Thỏ (nếu chụp được)",
    "2. Vị trí / link Google Maps hoặc địa chỉ cụ thể",
    "3. Số điện thoại để gia đình liên hệ lại",
    "",
    `Hoặc gọi trực tiếp anh Hiếu: ${hotline}. Cảm ơn bạn rất nhiều!`,
  ].join("\n");
}

function buildAutoReplyMessage(hotline) {
  return [
    "Cảm ơn bạn đã báo tin về bé Corgi Thỏ!",
    `Hệ thống đã chuyển khẩn thông tin của bạn cho anh Hiếu (${hotline}).`,
    "Bạn vui lòng giữ máy nhé, gia đình có thể gọi lại hoặc Video Call 15 giây để xác nhận bé. Trân trọng cảm ơn!",
  ].join("\n");
}

async function sendZaloMessage(botToken, chatId, text) {
  if (!botToken || !chatId || !text) {
    return null;
  }
  const endpoint = `${ZALO_BOT_API_BASE}/bot${botToken}/sendMessage`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
    }),
  });
  return response;
}

async function forwardToAppsScript(webAppUrl, normalizedPayload) {
  if (!webAppUrl) {
    return null;
  }
  const response = await fetch(webAppUrl, {
    method: "POST",
    redirect: "follow",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(normalizedPayload),
  });
  return response;
}

async function runBackgroundTask(ctx, promise) {
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(promise);
  } else {
    await promise;
  }
}

export default {
  async fetch(request, env = {}, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    if (method === "GET" && (pathname === "/" || pathname === "/health")) {
      return jsonResponse({
        ok: true,
        service: "tim-tho-zalo-bot-worker",
        status: "healthy",
      });
    }

    const isWebhookPath =
      pathname === "/" ||
      pathname === "/webhook" ||
      pathname === "/zalo-webhook";

    if (!isWebhookPath && pathname !== "/health") {
      return jsonResponse({ ok: false, error: "not_found" }, 404);
    }

    if (method !== "POST") {
      return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
    }

    const expectedSecret =
      typeof env?.ZALO_WEBHOOK_SECRET === "string"
        ? env.ZALO_WEBHOOK_SECRET
        : "";
    const providedSecret =
      request.headers.get("X-Bot-Api-Secret-Token") || "";

    if (
      !expectedSecret ||
      !providedSecret ||
      !timingSafeEqualStr(providedSecret, expectedSecret)
    ) {
      return jsonResponse({ ok: false, error: "unauthorized" }, 401);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: "invalid_json" }, 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse({ ok: false, error: "invalid_json" }, 400);
    }

    const event_name = String(body.event_name || "");
    const message =
      body.message || (body.result && body.result.message) || {};

    if (message?.from?.is_bot === true) {
      return jsonResponse({ message: "Success", ignored: "bot_echo" });
    }

    if (event_name === "message.sticker.received") {
      return jsonResponse({ message: "Success", ignored: "sticker" });
    }

    const normalizedPayload = normalizeZaloPayload(body, env);
    const hotline = env?.OWNER_HOTLINE_DISPLAY || DEFAULT_HOTLINE_DISPLAY;
    const botToken = env?.COMMUNITY_ZALO_BOT_TOKEN || "";

    const isSimpleGreeting =
      normalizedPayload.photo_urls.length === 0 &&
      normalizedPayload.detected_lat === null &&
      normalizedPayload.detected_lng === null &&
      ONBOARDING_GREETINGS.has(normalizedPayload.text.toLowerCase());

    if (isSimpleGreeting) {
      if (botToken && normalizedPayload.zalo_chat_id) {
        const onboardingPromise = Promise.allSettled([
          sendZaloMessage(
            botToken,
            normalizedPayload.zalo_chat_id,
            buildOnboardingMessage(hotline)
          ),
        ]);
        await runBackgroundTask(ctx, onboardingPromise);
      }
      return jsonResponse({ message: "Success", handled: "onboarding" });
    }

    const forwardPromise = env?.APPS_SCRIPT_WEBAPP_URL
      ? forwardToAppsScript(env.APPS_SCRIPT_WEBAPP_URL, normalizedPayload)
      : Promise.resolve(null);

    const shouldAutoReply =
      env?.AUTO_REPLY_ENABLED !== "false" &&
      Boolean(botToken) &&
      Boolean(normalizedPayload.zalo_chat_id);

    const autoReplyPromise = shouldAutoReply
      ? sendZaloMessage(
          botToken,
          normalizedPayload.zalo_chat_id,
          buildAutoReplyMessage(hotline)
        )
      : Promise.resolve(null);

    await runBackgroundTask(
      ctx,
      Promise.allSettled([forwardPromise, autoReplyPromise])
    );

    return jsonResponse({ message: "Success" });
  },
};
