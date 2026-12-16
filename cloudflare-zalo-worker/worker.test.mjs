import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

import worker, {
  timingSafeEqualStr,
  extractPhoneFromText,
  extractLocationInfo,
  detectHoldingIntent,
  normalizeZaloPayload,
} from "./worker.mjs";

const TEST_ENV = {
  ZALO_WEBHOOK_SECRET: "super-secret-zalo-token-2026",
  COMMUNITY_ZALO_BOT_TOKEN: "zalo-bot-token-secret-xyz",
  APPS_SCRIPT_WEBAPP_URL:
    "https://script.google.com/macros/s/AKfycbTestWebApp/exec",
  WORKER_FORWARD_SECRET: "forward-secret-key-999",
  AUTO_REPLY_ENABLED: "true",
  OWNER_HOTLINE_DISPLAY: "0348 260 064",
};

function createWaitUntilCtx() {
  const pending = [];
  return {
    ctx: {
      waitUntil(promise) {
        pending.push(promise);
      },
    },
    async flush() {
      await Promise.all(pending);
    },
  };
}

function makeWebhookRequest(body, options = {}) {
  const path = options.path || "/webhook";
  const secret =
    options.secret !== undefined
      ? options.secret
      : TEST_ENV.ZALO_WEBHOOK_SECRET;
  const headers = new Headers({
    "Content-Type": "application/json",
  });
  if (secret !== null) {
    headers.set("X-Bot-Api-Secret-Token", secret);
  }
  return new Request(`https://tim-tho-zalo-bot.example.workers.dev${path}`, {
    method: options.method || "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("Cloudflare Zalo Worker - Helpers", () => {
  it("timingSafeEqualStr compares strings safely", () => {
    assert.equal(timingSafeEqualStr("abc12345", "abc12345"), true);
    assert.equal(timingSafeEqualStr("abc12345", "abc12346"), false);
    assert.equal(timingSafeEqualStr("abc12345", "abc"), false);
    assert.equal(timingSafeEqualStr("", ""), true);
    assert.equal(timingSafeEqualStr(null, "abc"), false);
    assert.equal(timingSafeEqualStr("abc", undefined), false);
  });

  it("extractPhoneFromText extracts Vietnamese phone and skips Hieu hotline", () => {
    assert.equal(
      extractPhoneFromText(
        "Gọi Hiếu 0348.260.064 hoặc số tôi 0912.345.678 nhé"
      ),
      "0912345678"
    );
    assert.equal(
      extractPhoneFromText("Liên hệ +84 987-654-321 gần công viên"),
      "+84987654321"
    );
    assert.equal(extractPhoneFromText("Hotline anh Hiếu 0348260064"), "");
    assert.equal(
      extractPhoneFromText("Hotline +84 348 260 064"),
      ""
    );
    assert.equal(
      extractPhoneFromText("Tọa độ 21.0357891234, 105.8592 không phải SĐT"),
      ""
    );
  });

  it("extractLocationInfo extracts message.location, VN coords, and Google Maps URL", () => {
    assert.deepEqual(
      extractLocationInfo(
        { location: { latitude: 21.0285, longitude: 105.8542 } },
        "Xem thêm https://maps.app.goo.gl/AbC123,"
      ),
      {
        detected_lat: 21.0285,
        detected_lng: 105.8542,
        raw_maps_url: "https://maps.app.goo.gl/AbC123",
      }
    );

    assert.deepEqual(
      extractLocationInfo(
        { location: { lat: "10.7769", lng: "106.7009" } },
        ""
      ),
      {
        detected_lat: 10.7769,
        detected_lng: 106.7009,
        raw_maps_url: "",
      }
    );

    assert.deepEqual(
      extractLocationInfo(
        {},
        "Bé chạy qua 21.0051, 105.8592 xem tại https://www.google.com/maps?q=21.0051,105.8592"
      ),
      {
        detected_lat: 21.0051,
        detected_lng: 105.8592,
        raw_maps_url: "https://www.google.com/maps?q=21.0051,105.8592",
      }
    );

    // Out of Vietnam bounds should not be treated as VN coordinates
    assert.deepEqual(extractLocationInfo({}, "Ở 35.6762, 139.6503"), {
      detected_lat: null,
      detected_lng: null,
      raw_maps_url: "",
    });
  });

  it("detectHoldingIntent detects holding/negotiation keywords case-insensitively", () => {
    assert.equal(detectHoldingIntent("Nhà mình Đang Giữ bé nhé"), true);
    assert.equal(detectHoldingIntent("Có tiền HẬU TẠ không bạn"), true);
    assert.equal(detectHoldingIntent("Mình mới nhặt được bé Corgi"), true);
    assert.equal(detectHoldingIntent("Chuyển cọc trước thì gọi"), true);
    assert.equal(
      detectHoldingIntent("Thấy bé chạy qua ngã tư lúc 7h sáng"),
      false
    );
  });

  it("normalizeZaloPayload supports nested result.message and deduplicates https photos", () => {
    const payload = normalizeZaloPayload(
      {
        event_name: "message.image.received",
        timestamp: 1734331000000,
        result: {
          message: {
            msg_id: "msg-nested-1",
            from: { id: "user-1", name: "Cô Lan" },
            caption: "Đang giữ chó ở 21.0051, 105.8592 gọi 0912 345 678",
            photo_url: "https://cdn.zalo.me/img1.jpg",
            photo: [
              { url: "https://cdn.zalo.me/img1.jpg" },
              { file_url: "https://cdn.zalo.me/img2.jpg" },
              { url: "http://insecure.example.com/bad.jpg" },
            ],
            attachments: [
              {
                type: "image",
                payload: { url: "https://cdn.zalo.me/img3.jpg" },
              },
              {
                type: "video",
                payload: { url: "https://cdn.zalo.me/video.mp4" },
              },
            ],
          },
        },
      },
      TEST_ENV
    );

    assert.deepEqual(payload, {
      type: "zalo_community_report",
      worker_secret: TEST_ENV.WORKER_FORWARD_SECRET,
      event_name: "message.image.received",
      message_id: "msg-nested-1",
      timestamp_ms: 1734331000000,
      zalo_chat_id: "user-1",
      zalo_sender_id: "user-1",
      zalo_sender_name: "Cô Lan",
      text: "Đang giữ chó ở 21.0051, 105.8592 gọi 0912 345 678",
      photo_urls: [
        "https://cdn.zalo.me/img1.jpg",
        "https://cdn.zalo.me/img2.jpg",
        "https://cdn.zalo.me/img3.jpg",
      ],
      detected_phone: "0912345678",
      detected_lat: 21.0051,
      detected_lng: 105.8592,
      raw_maps_url: "",
      is_holding_or_negotiation: true,
    });
  });
});

describe("Cloudflare Zalo Worker - Fetch Handler", () => {
  let originalFetch;
  let fetchCalls;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    fetchCalls = [];
    globalThis.fetch = async (url, init = {}) => {
      fetchCalls.push({
        url: String(url),
        method: init.method || "GET",
        redirect: init.redirect,
        headers: init.headers,
        body: init.body ? JSON.parse(init.body) : null,
      });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("1) GET /health and GET / return 200 without leaking secrets", async () => {
    for (const path of ["/health", "/"]) {
      const req = new Request(
        `https://tim-tho-zalo-bot.example.workers.dev${path}`,
        { method: "GET" }
      );
      const res = await worker.fetch(req, TEST_ENV);
      assert.equal(res.status, 200);
      const text = await res.text();
      assert.deepEqual(JSON.parse(text), {
        ok: true,
        service: "tim-tho-zalo-bot-worker",
        status: "healthy",
      });
      for (const secretValue of Object.values(TEST_ENV)) {
        if (secretValue.length > 10) {
          assert.equal(text.includes(secretValue), false);
        }
      }
      assert.equal(fetchCalls.length, 0);
    }
  });

  it("2) Missing or wrong X-Bot-Api-Secret-Token returns 401 and makes no fetch calls", async () => {
    const payload = {
      event_name: "message.text.received",
      message: { text: "hello" },
    };

    const missingHeaderReq = makeWebhookRequest(payload, { secret: null });
    const res1 = await worker.fetch(missingHeaderReq, TEST_ENV);
    assert.equal(res1.status, 401);
    assert.deepEqual(await res1.json(), { ok: false, error: "unauthorized" });

    const wrongHeaderReq = makeWebhookRequest(payload, {
      secret: "wrong-token-value",
    });
    const res2 = await worker.fetch(wrongHeaderReq, TEST_ENV);
    assert.equal(res2.status, 401);
    assert.deepEqual(await res2.json(), { ok: false, error: "unauthorized" });

    const missingEnvReq = makeWebhookRequest(payload);
    const res3 = await worker.fetch(missingEnvReq, {
      ...TEST_ENV,
      ZALO_WEBHOOK_SECRET: "",
    });
    assert.equal(res3.status, 401);
    assert.deepEqual(await res3.json(), { ok: false, error: "unauthorized" });

    assert.equal(fetchCalls.length, 0);
  });

  it("3) Malformed JSON payload returns 400", async () => {
    const req = makeWebhookRequest("{not-valid-json");
    const res = await worker.fetch(req, TEST_ENV);
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { ok: false, error: "invalid_json" });
    assert.equal(fetchCalls.length, 0);
  });

  it("4) Ignores bot echo (from.is_bot=true) and stickers (message.sticker.received) with 200", async () => {
    const botEchoReq = makeWebhookRequest({
      event_name: "message.text.received",
      message: {
        message_id: "m-bot-1",
        from: { id: "bot-1", is_bot: true },
        text: "Cảm ơn bạn",
      },
    });
    const resBot = await worker.fetch(botEchoReq, TEST_ENV);
    assert.equal(resBot.status, 200);
    assert.deepEqual(await resBot.json(), {
      message: "Success",
      ignored: "bot_echo",
    });

    const stickerReq = makeWebhookRequest({
      event_name: "message.sticker.received",
      message: {
        message_id: "m-sticker-1",
        from: { id: "user-1", is_bot: false },
      },
    });
    const resSticker = await worker.fetch(stickerReq, TEST_ENV);
    assert.equal(resSticker.status, 200);
    assert.deepEqual(await resSticker.json(), {
      message: "Success",
      ignored: "sticker",
    });

    assert.equal(fetchCalls.length, 0);
  });

  it("5) /start greeting sends Vietnamese onboarding via Zalo Bot and does NOT forward to Code.gs", async () => {
    const { ctx, flush } = createWaitUntilCtx();
    const req = makeWebhookRequest(
      {
        event_name: "message.text.received",
        message: {
          message_id: "m-start-1",
          date: 1734331462000,
          chat: { id: "chat-101" },
          from: { id: "user-101", display_name: "Bạn Minh" },
          text: "/start",
        },
      },
      { path: "/zalo-webhook" }
    );

    const res = await worker.fetch(req, TEST_ENV, ctx);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), {
      message: "Success",
      handled: "onboarding",
    });

    await flush();

    assert.equal(fetchCalls.length, 1);
    assert.equal(
      fetchCalls[0].url,
      `https://bot-api.zaloplatforms.com/bot${TEST_ENV.COMMUNITY_ZALO_BOT_TOKEN}/sendMessage`
    );
    assert.equal(fetchCalls[0].method, "POST");
    assert.equal(fetchCalls[0].body.chat_id, "chat-101");
    assert.match(fetchCalls[0].body.text, /Thỏ/);
    assert.match(fetchCalls[0].body.text, /0348 260 064/);
    assert.equal(
      fetchCalls.some((c) => c.url === TEST_ENV.APPS_SCRIPT_WEBAPP_URL),
      false
    );
  });

  it("6) message.text.received extracts phone (skipping 0348260064), Maps link & coords, forwards schema and auto-replies", async () => {
    const { ctx, flush } = createWaitUntilCtx();
    const req = makeWebhookRequest(
      {
        event_name: "message.text.received",
        message: {
          message_id: "m-sight-1",
          date: 1734331500000,
          chat: { id: "chat-202" },
          from: { id: "user-202", display_name: "Anh Tuấn" },
          text: "Thấy bé ở 21.0051, 105.8592 https://maps.app.goo.gl/ThoSpot123 gọi Hiếu 0348260064 k được thì gọi số mình 0912.345.678",
        },
      },
      { path: "/" }
    );

    const res = await worker.fetch(req, TEST_ENV, ctx);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { message: "Success" });

    await flush();

    assert.equal(fetchCalls.length, 2);

    const gasCall = fetchCalls.find(
      (c) => c.url === TEST_ENV.APPS_SCRIPT_WEBAPP_URL
    );
    assert.ok(gasCall, "Expected forward fetch to APPS_SCRIPT_WEBAPP_URL");
    assert.equal(gasCall.method, "POST");
    assert.equal(gasCall.redirect, "follow");
    assert.deepEqual(gasCall.body, {
      type: "zalo_community_report",
      worker_secret: TEST_ENV.WORKER_FORWARD_SECRET,
      event_name: "message.text.received",
      message_id: "m-sight-1",
      timestamp_ms: 1734331500000,
      zalo_chat_id: "chat-202",
      zalo_sender_id: "user-202",
      zalo_sender_name: "Anh Tuấn",
      text: "Thấy bé ở 21.0051, 105.8592 https://maps.app.goo.gl/ThoSpot123 gọi Hiếu 0348260064 k được thì gọi số mình 0912.345.678",
      photo_urls: [],
      detected_phone: "0912345678",
      detected_lat: 21.0051,
      detected_lng: 105.8592,
      raw_maps_url: "https://maps.app.goo.gl/ThoSpot123",
      is_holding_or_negotiation: false,
    });

    const zaloCall = fetchCalls.find((c) =>
      c.url.startsWith("https://bot-api.zaloplatforms.com/")
    );
    assert.ok(zaloCall, "Expected auto-reply sendMessage fetch to Zalo Bot API");
    assert.equal(
      zaloCall.url,
      `https://bot-api.zaloplatforms.com/bot${TEST_ENV.COMMUNITY_ZALO_BOT_TOKEN}/sendMessage`
    );
    assert.equal(zaloCall.body.chat_id, "chat-202");
    assert.match(zaloCall.body.text, /0348 260 064/);
    assert.match(zaloCall.body.text, /Video Call 15 giây/i);
  });

  it("7) message.image.received extracts deduplicated https photo_urls and flags holding/negotiation intent", async () => {
    const req = makeWebhookRequest({
      event_name: "message.image.received",
      message: {
        message_id: "m-img-303",
        date: 1734331600000,
        chat: { id: "chat-303" },
        from: { id: "user-303", display_name: "Chị Hoa" },
        caption: "Mình đang giữ bé trong nhà, gia đình liên hệ hậu tạ nhé",
        photo_url: "https://cdn.zalo.me/tho-1.jpg",
        attachments: [
          {
            type: "image",
            payload: { url: "https://cdn.zalo.me/tho-1.jpg" },
          },
          {
            type: "image",
            url: "https://cdn.zalo.me/tho-2.jpg",
          },
          {
            type: "image",
            url: "http://not-https.example.com/skip.jpg",
          },
        ],
      },
    });

    // Test fallback without ctx (worker awaits background promises directly)
    const res = await worker.fetch(req, {
      ...TEST_ENV,
      AUTO_REPLY_ENABLED: "false",
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { message: "Success" });

    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].url, TEST_ENV.APPS_SCRIPT_WEBAPP_URL);
    assert.deepEqual(fetchCalls[0].body.photo_urls, [
      "https://cdn.zalo.me/tho-1.jpg",
      "https://cdn.zalo.me/tho-2.jpg",
    ]);
    assert.equal(fetchCalls[0].body.is_holding_or_negotiation, true);
  });
});
