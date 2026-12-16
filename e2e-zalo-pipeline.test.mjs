import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

import worker from "./cloudflare-zalo-worker/worker.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CODE_GS_PATH = path.join(__dirname, "google-backend", "Code.gs");
const CODE_GS_SOURCE = fs.readFileSync(CODE_GS_PATH, "utf8");

const COMMUNITY_ZALO_BOT_TOKEN = "COMMUNITY_TEST_TOKEN_999";
const HAGENT_ZALO_BOT_TOKEN = "HAGENT_INTERNAL_TOKEN_111";
const ZALO_WEBHOOK_SECRET = "test-webhook-secret-2026";
const WORKER_FORWARD_SECRET = "test-forward-secret-2026";
const HAGENT_ZALO_CHAT_ID = "hieu-hagent-owner-chat-888";
const GEMINI_API_KEY = "test-gemini-key-2026";
const APPS_SCRIPT_WEBAPP_URL =
  "https://script.google.com/macros/s/AKfycbE2ETestWebApp/exec";

const PRIVATE_SHEET_ID = "18R55fPKaIUufz8Guq4uCn_Km6klE0N_aVM_dAtaz14o";
const PUBLIC_SHEET_ID = "1CxqcWEOBQz7gh75sUqUKOH-vCKirrMPrw_LqwNlA0Jc";
const DRIVE_PROJECT_FOLDER_ID = "1SLV-2jkRrn-tff-xh2QO9lnNhCnjV2vK";
const FAKE_PHOTO_BYTES = Buffer.from("fake-jpeg-tho-photo-binary-2026");

function formatVnDate(date, _tz, fmt) {
  // Format timestamps in Asia/Ho_Chi_Minh (UTC+7)
  const vnDate = new Date(new Date(date).getTime() + 7 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return fmt
    .replace("yyyy", String(vnDate.getUTCFullYear()))
    .replace("MM", pad(vnDate.getUTCMonth() + 1))
    .replace("dd", pad(vnDate.getUTCDate()))
    .replace("HH", pad(vnDate.getUTCHours()))
    .replace("mm", pad(vnDate.getUTCMinutes()))
    .replace("ss", pad(vnDate.getUTCSeconds()));
}

function parseZaloBotTokenFromUrl(url) {
  const match = String(url).match(
    /^https:\/\/bot-api\.zaloplatforms\.com\/bot([^/]+)\/sendMessage$/
  );
  return match ? match[1] : null;
}

function createE2EHarness() {
  const communityBotSentMessages = [];
  const hagentAlerts = [];
  const codeGsCalls = [];
  const geminiCalls = [];
  const mapsRedirectCalls = [];
  const photoDownloadCalls = [];
  const rawSightingsRows = [];
  const privateNegotiationsRows = [];
  const pointsRows = [];
  const otherSheetRows = new Map();
  const driveSavedFiles = [];
  const networkAuditLog = [];
  const harnessErrors = [];
  const cacheMap = new Map();
  const cachePutLog = [];

  const scriptProps = {
    ZALO_BOT_TOKEN: HAGENT_ZALO_BOT_TOKEN,
    ZALO_CHAT_ID: HAGENT_ZALO_CHAT_ID,
    GEMINI_API_KEY,
    WORKER_FORWARD_SECRET,
    TEAM_PIN: "999999",
  };

  const workerEnv = {
    COMMUNITY_ZALO_BOT_TOKEN,
    ZALO_WEBHOOK_SECRET,
    WORKER_FORWARD_SECRET,
    APPS_SCRIPT_WEBAPP_URL,
    AUTO_REPLY_ENABLED: "true",
    OWNER_HOTLINE_DISPLAY: "0348 260 064",
  };

  const getSheetTarget = (sheetId, name) => {
    if (sheetId === PRIVATE_SHEET_ID && name === "RawSightings") {
      return rawSightingsRows;
    }
    if (sheetId === PRIVATE_SHEET_ID && name === "PrivateNegotiations") {
      return privateNegotiationsRows;
    }
    if (sheetId === PUBLIC_SHEET_ID && name === "Points") {
      return pointsRows;
    }
    const key = `${sheetId}:${name}`;
    if (!otherSheetRows.has(key)) {
      otherSheetRows.set(key, []);
    }
    return otherSheetRows.get(key);
  };

  const createdSubfolders = new Map();
  const makeFolder = (folderName, parentFolderId = null) => ({
    name: folderName,
    getFoldersByName(subName) {
      const existing = createdSubfolders.get(`${folderName}:${subName}`) || null;
      let consumed = false;
      return {
        hasNext() {
          return Boolean(existing) && !consumed;
        },
        next() {
          consumed = true;
          return existing;
        },
      };
    },
    createFolder(subName) {
      const sub = makeFolder(subName, folderName);
      createdSubfolders.set(`${folderName}:${subName}`, sub);
      return sub;
    },
    createFile(blob) {
      const id = `drive-file-${driveSavedFiles.length + 1}`;
      const bytes =
        typeof blob.getBytes === "function"
          ? Buffer.from(blob.getBytes())
          : Buffer.alloc(0);
      const record = {
        id,
        folderName,
        parentFolderId,
        name:
          typeof blob.getName === "function"
            ? blob.getName()
            : blob.name || "unnamed",
        mimeType:
          typeof blob.getContentType === "function"
            ? blob.getContentType()
            : "application/octet-stream",
        bytes,
        base64: bytes.toString("base64"),
        sharing: null,
        url: `https://drive.google.com/file/d/${id}/view`,
      };
      driveSavedFiles.push(record);
      return {
        setSharing(access, permission) {
          record.sharing = { access, permission };
        },
        getUrl() {
          return record.url;
        },
      };
    },
  });

  const projectFolder = makeFolder(
    `PROJECT_${DRIVE_PROJECT_FOLDER_ID}`,
    DRIVE_PROJECT_FOLDER_ID
  );
  const rootFolder = makeFolder("ROOT", "ROOT");

  const recordAndThrow = (err) => {
    harnessErrors.push(err);
    throw err;
  };

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    String,
    Number,
    Boolean,
    Array,
    Object,
    RegExp,
    Error,
    encodeURIComponent,
    decodeURIComponent,
    parseFloat,
    parseInt,
    SpreadsheetApp: {
      openById(sheetId) {
        return {
          getSheetByName(name) {
            const targetRows = getSheetTarget(sheetId, name);
            return {
              name,
              appendRow(row) {
                targetRows.push(row);
              },
              getLastRow() {
                return targetRows.length;
              },
            };
          },
        };
      },
    },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: "ANYONE_WITH_LINK" },
      Permission: { VIEW: "VIEW" },
      getFolderById(folderId) {
        if (folderId !== DRIVE_PROJECT_FOLDER_ID) {
          recordAndThrow(
            new Error(`Unexpected Drive folder ID requested: ${folderId}`)
          );
        }
        return projectFolder;
      },
      getRootFolder() {
        return rootFolder;
      },
    },
    UrlFetchApp: {
      fetch(rawUrl, fetchOpts = {}) {
        const url = String(rawUrl);
        const method = String(fetchOpts.method || "get").toLowerCase();
        const bodyText =
          fetchOpts.payload !== undefined ? String(fetchOpts.payload) : "";
        networkAuditLog.push({
          source: "code_gs",
          url,
          method,
          bodyText,
        });

        if (url.startsWith("https://maps.app.goo.gl/")) {
          if (fetchOpts.followRedirects !== false) {
            recordAndThrow(
              new Error(
                `Expected followRedirects:false for maps shortener, got ${fetchOpts.followRedirects}`
              )
            );
          }
          mapsRedirectCalls.push({
            url,
            followRedirects: fetchOpts.followRedirects,
          });
          return {
            getResponseCode: () => 302,
            getHeaders: () => ({
              Location:
                "https://www.google.com/maps/place/@21.006123,105.858456,17z",
            }),
            getContentText: () => "",
          };
        }

        if (url === "https://zalo-cdn.example/tho-photo.jpg") {
          photoDownloadCalls.push({ url });
          let blobName = "tho-photo.jpg";
          return {
            getResponseCode: () => 200,
            getBlob: () => ({
              getContentType: () => "image/jpeg",
              getBytes: () => Buffer.from(FAKE_PHOTO_BYTES),
              getName: () => blobName,
              setName(nextName) {
                blobName = nextName;
                return this;
              },
            }),
          };
        }

        if (url.startsWith("https://generativelanguage.googleapis.com/")) {
          const payload = JSON.parse(bodyText);
          const parts = payload?.contents?.[0]?.parts || [];
          const textPrompt =
            parts.find((p) => typeof p?.text === "string")?.text || "";
          const inlineData =
            parts.find((p) => p?.inlineData)?.inlineData || null;

          geminiCalls.push({
            url,
            payload,
            parts,
            textPrompt,
            inlineData,
          });

          const marker = "Nội dung cần phân tích:\n";
          const markerIdx = textPrompt.indexOf(marker);
          const analyzedContent = (
            markerIdx !== -1
              ? textPrompt.slice(markerIdx + marker.length)
              : textPrompt
          ).toLowerCase();

          const isHoldingOrScam =
            analyzedContent.includes("chuyển cọc") ||
            analyzedContent.includes("đòi cọc") ||
            analyzedContent.includes("giữ bé") ||
            analyzedContent.includes("giữ chó") ||
            analyzedContent.includes("chuộc") ||
            analyzedContent.includes("hậu tạ");

          const aiResponse = isHoldingOrScam
            ? {
                muc_khan: "⚠️ NGHI CÒ ĐÒI CỌC LỪA ĐẢO",
                tom_tat_1_dong:
                  "Người lạ nhận đang giữ bé Corgi và yêu cầu chuyển cọc 2 triệu",
                nghi_van_lua_dao:
                  "Dấu hiệu lừa đảo cao: đòi chuyển cọc trước — bắt buộc Video Call 15s",
                goi_y_tra_loi:
                  "Chào bạn, gia đình xin phép gọi Video Call 15s xem trực tiếp bé trước nhé.",
              }
            : {
                muc_khan: "🟠 VỪA THẤY CÓ VỊ TRÍ",
                tom_tat_1_dong:
                  "Người dân báo vừa thấy bé Corgi, cần Hiếu kiểm tra xác nhận",
                nghi_van_lua_dao: "Bình thường (vẫn cần Video Call 15s)",
                goi_y_tra_loi:
                  "Cảm ơn bạn đã báo tin! Bạn giữ máy giúp gia đình gọi xác nhận nhanh nhé.",
              };

          return {
            getResponseCode: () => 200,
            getContentText: () =>
              JSON.stringify({
                candidates: [
                  {
                    content: {
                      parts: [{ text: JSON.stringify(aiResponse) }],
                    },
                  },
                ],
              }),
          };
        }

        if (url.startsWith("https://bot-api.zaloplatforms.com/")) {
          const token = parseZaloBotTokenFromUrl(url);
          if (token === COMMUNITY_ZALO_BOT_TOKEN) {
            recordAndThrow(
              new Error(
                `TOKEN ISOLATION VIOLATION: Code.gs attempted to send with COMMUNITY_ZALO_BOT_TOKEN (${COMMUNITY_ZALO_BOT_TOKEN})`
              )
            );
          }
          if (token !== HAGENT_ZALO_BOT_TOKEN) {
            recordAndThrow(
              new Error(
                `TOKEN ISOLATION VIOLATION: Code.gs used unexpected Zalo token (${token || url})`
              )
            );
          }
          const body = JSON.parse(bodyText);
          hagentAlerts.push({ url, token, body });
          return {
            getResponseCode: () => 200,
            getContentText: () => JSON.stringify({ ok: true }),
          };
        }

        recordAndThrow(new Error(`Unexpected Code.gs UrlFetchApp URL: ${url}`));
      },
    },
    PropertiesService: {
      getScriptProperties() {
        return {
          getProperty(key) {
            return Object.prototype.hasOwnProperty.call(scriptProps, key)
              ? scriptProps[key]
              : null;
          },
        };
      },
    },
    CacheService: {
      getScriptCache() {
        return {
          get(key) {
            return cacheMap.has(key) ? cacheMap.get(key) : null;
          },
          put(key, val, ttl) {
            cachePutLog.push({ key, val, ttl });
            cacheMap.set(key, val);
          },
        };
      },
    },
    Utilities: {
      formatDate: formatVnDate,
      base64Decode(b64) {
        return Buffer.from(b64, "base64");
      },
      base64Encode(bytes) {
        return Buffer.from(bytes).toString("base64");
      },
      newBlob(bytes, mimeType, name) {
        let blobName = name || "blob";
        return {
          getBytes: () => Buffer.from(bytes),
          getContentType: () => mimeType || "application/octet-stream",
          getName: () => blobName,
          setName(nextName) {
            blobName = nextName;
            return this;
          },
        };
      },
    },
    ContentService: {
      MimeType: { JSON: "JSON" },
      createTextOutput(text) {
        return {
          _text: text,
          _mime: null,
          setMimeType(mime) {
            this._mime = mime;
            return this;
          },
          getContent() {
            return this._text;
          },
        };
      },
    },
    GmailApp: {
      getUserLabelByName() {
        return null;
      },
      createLabel(name) {
        return { name };
      },
      search() {
        return [];
      },
    },
  };

  vm.createContext(sandbox);
  vm.runInContext(CODE_GS_SOURCE, sandbox);

  async function dispatchWebhook(payload, options = {}) {
    const reqPath = options.path || "/webhook";
    const secret =
      options.secret !== undefined ? options.secret : ZALO_WEBHOOK_SECRET;
    const headers = new Headers({
      "Content-Type": "application/json",
    });
    if (secret !== null) {
      headers.set("X-Bot-Api-Secret-Token", secret);
    }

    const request = new Request(
      `https://tim-tho-zalo-bot.example.workers.dev${reqPath}`,
      {
        method: options.method || "POST",
        headers,
        body:
          typeof payload === "string" ? payload : JSON.stringify(payload),
      }
    );

    const pendingPromises = [];
    const ctx = {
      waitUntil(promise) {
        pendingPromises.push(Promise.resolve(promise));
      },
    };

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (rawUrl, init = {}) => {
      const url = String(rawUrl);
      const method = String(init.method || "GET").toUpperCase();
      const bodyText = init.body !== undefined ? String(init.body) : "";
      networkAuditLog.push({
        source: "worker",
        url,
        method,
        bodyText,
      });

      if (url === APPS_SCRIPT_WEBAPP_URL) {
        const gasOutput = sandbox.doPost({
          postData: {
            contents: bodyText,
          },
        });
        const gasJsonText = gasOutput.getContent();
        const gasResponseJson = JSON.parse(gasJsonText);
        codeGsCalls.push({
          requestBody: JSON.parse(bodyText),
          responseJson: gasResponseJson,
        });
        return new Response(gasJsonText, {
          status: 200,
          headers: { "Content-Type": "application/json; charset=utf-8" },
        });
      }

      if (url.startsWith("https://bot-api.zaloplatforms.com/")) {
        const token = parseZaloBotTokenFromUrl(url);
        if (token === HAGENT_ZALO_BOT_TOKEN) {
          recordAndThrow(
            new Error(
              `TOKEN ISOLATION VIOLATION: worker.mjs attempted to send with HAGENT_ZALO_BOT_TOKEN (${HAGENT_ZALO_BOT_TOKEN})`
            )
          );
        }
        if (token !== COMMUNITY_ZALO_BOT_TOKEN) {
          recordAndThrow(
            new Error(
              `TOKEN ISOLATION VIOLATION: worker.mjs used unexpected Zalo token (${token || url})`
            )
          );
        }
        const body = JSON.parse(bodyText);
        communityBotSentMessages.push({ url, token, body });
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json; charset=utf-8" },
        });
      }

      recordAndThrow(new Error(`Unexpected worker fetch URL: ${url}`));
    };

    try {
      const response = await worker.fetch(request, workerEnv, ctx);
      const rawText = await response.text();
      await Promise.all(pendingPromises);
      assert.deepEqual(
        harnessErrors,
        [],
        `Harness caught internal error(s): ${harnessErrors.map((e) => e.message).join("; ")}`
      );
      return {
        status: response.status,
        rawText,
        json: JSON.parse(rawText),
        waitUntilCount: pendingPromises.length,
      };
    } finally {
      globalThis.fetch = originalFetch;
    }
  }

  return {
    dispatchWebhook,
    communityBotSentMessages,
    hagentAlerts,
    codeGsCalls,
    geminiCalls,
    mapsRedirectCalls,
    photoDownloadCalls,
    rawSightingsRows,
    privateNegotiationsRows,
    pointsRows,
    driveSavedFiles,
    networkAuditLog,
    harnessErrors,
    cacheMap,
    cachePutLog,
  };
}

describe("E2E Zalo Community Pipeline (worker.mjs -> Code.gs)", () => {
  it("Kịch bản 1: Text sighting + link Maps rút gọn + SĐT -> Worker 200, auto-reply Community Bot, bung tọa độ, Gemini, RawSightings & Hagent alert", async () => {
    const h = createE2EHarness();

    const result = await h.dispatchWebhook({
      event_name: "message.text.received",
      message: {
        message_id: "e2e-msg-sighting-1",
        date: 1734332000000,
        chat: { id: "citizen-chat-101" },
        from: { id: "citizen-user-101", display_name: "Anh Hùng" },
        text: "Vừa thấy bé Corgi chạy qua ngã tư https://maps.app.goo.gl/abc123 gọi mình 0987 654 321",
      },
    });

    assert.equal(result.status, 200);
    assert.deepEqual(result.json, { message: "Success" });
    assert.equal(result.waitUntilCount, 1);

    // Worker auto-reply via COMMUNITY_ZALO_BOT_TOKEN
    assert.equal(h.communityBotSentMessages.length, 1);
    assert.equal(
      h.communityBotSentMessages[0].url,
      `https://bot-api.zaloplatforms.com/bot${COMMUNITY_ZALO_BOT_TOKEN}/sendMessage`
    );
    assert.equal(h.communityBotSentMessages[0].body.chat_id, "citizen-chat-101");
    assert.match(h.communityBotSentMessages[0].body.text, /0348 260 064/);

    // Forwarded to Code.gs & Maps shortlink expanded
    assert.equal(h.codeGsCalls.length, 1);
    assert.equal(h.codeGsCalls[0].responseJson.ok, true);
    assert.equal(h.codeGsCalls[0].responseJson.routedSheet, "RawSightings");
    assert.equal(h.mapsRedirectCalls.length, 1);
    assert.equal(
      h.mapsRedirectCalls[0].url,
      "https://maps.app.goo.gl/abc123"
    );
    assert.equal(h.mapsRedirectCalls[0].followRedirects, false);

    // Gemini called without image inlineData
    assert.equal(h.geminiCalls.length, 1);
    assert.equal(h.geminiCalls[0].inlineData, null);
    assert.match(
      h.geminiCalls[0].textPrompt,
      /https:\/\/www\.google\.com\/maps\?q=21\.006123,105\.858456/
    );

    // 1 row in RawSightings (12 cols), 0 rows in PrivateNegotiations
    assert.equal(h.rawSightingsRows.length, 1);
    assert.equal(h.privateNegotiationsRows.length, 0);
    const row = h.rawSightingsRows[0];
    assert.equal(row.length, 12);
    assert.match(row[1], /^ZALO-/);
    assert.equal(row[2], "Zalo Bot Cộng Đồng (Anh Hùng)");
    assert.equal(row[3], "21.006123");
    assert.equal(row[4], "105.858456");
    assert.equal(
      row[5],
      "https://www.google.com/maps?q=21.006123,105.858456"
    );
    assert.match(row[7], /Anh Hùng.*0987654321.*citizen-user-101/);
    assert.equal(row[8], "Zalo sender ID: citizen-user-101");
    assert.match(row[9], /🟠 VỪA THẤY CÓ VỊ TRÍ/);

    // Alert sent to Hieu via HAGENT_ZALO_BOT_TOKEN with Maps link
    assert.equal(h.hagentAlerts.length, 1);
    assert.equal(
      h.hagentAlerts[0].url,
      `https://bot-api.zaloplatforms.com/bot${HAGENT_ZALO_BOT_TOKEN}/sendMessage`
    );
    assert.equal(h.hagentAlerts[0].body.chat_id, HAGENT_ZALO_CHAT_ID);
    assert.match(h.hagentAlerts[0].body.text, /BÁO TIN MỚI QUA ZALO BOT CỘNG ĐỒNG!/);
    assert.match(
      h.hagentAlerts[0].body.text,
      /https:\/\/www\.google\.com\/maps\?q=21\.006123,105\.858456/
    );
    assert.match(h.hagentAlerts[0].body.text, /0987654321/);
  });

  it("Kịch bản 2: Gửi ảnh message.image.received -> tải ảnh lưu Drive Anh_Nguoi_Dan_Bao_Tin, truyền base64 inlineData cho Gemini Vision, ghi RawSightings & đính link ảnh gửi Hiếu", async () => {
    const h = createE2EHarness();

    const result = await h.dispatchWebhook({
      event_name: "message.image.received",
      message: {
        message_id: "e2e-msg-image-2",
        date: 1734332100000,
        chat: { id: "citizen-chat-202" },
        from: { id: "citizen-user-202", display_name: "Chị Mai" },
        photo_url: "https://zalo-cdn.example/tho-photo.jpg",
        caption: "Bé Corgi đang ngồi trước cửa hàng số 10 phố Huế, gọi 0912 345 678",
      },
    });

    assert.equal(result.status, 200);
    assert.deepEqual(result.json, { message: "Success" });

    assert.equal(h.communityBotSentMessages.length, 1);
    assert.equal(h.communityBotSentMessages[0].body.chat_id, "citizen-chat-202");

    // Photo downloaded and saved to Drive folder Anh_Nguoi_Dan_Bao_Tin
    assert.equal(h.photoDownloadCalls.length, 1);
    assert.equal(
      h.photoDownloadCalls[0].url,
      "https://zalo-cdn.example/tho-photo.jpg"
    );
    assert.equal(h.driveSavedFiles.length, 1);
    const saved = h.driveSavedFiles[0];
    assert.equal(saved.folderName, "Anh_Nguoi_Dan_Bao_Tin");
    assert.equal(saved.parentFolderId, `PROJECT_${DRIVE_PROJECT_FOLDER_ID}`);
    assert.equal(saved.mimeType, "image/jpeg");
    assert.deepEqual(saved.sharing, {
      access: "ANYONE_WITH_LINK",
      permission: "VIEW",
    });

    // Gemini Vision received inlineData with matching base64
    assert.equal(h.geminiCalls.length, 1);
    assert.ok(h.geminiCalls[0].inlineData, "Expected Gemini Vision inlineData");
    assert.equal(h.geminiCalls[0].inlineData.mimeType, "image/jpeg");
    assert.equal(
      h.geminiCalls[0].inlineData.data,
      FAKE_PHOTO_BYTES.toString("base64")
    );

    // RawSightings row contains Drive URL
    assert.equal(h.rawSightingsRows.length, 1);
    assert.equal(h.privateNegotiationsRows.length, 0);
    assert.equal(
      h.rawSightingsRows[0][11],
      `1 ảnh: ${saved.url}`
    );

    // Hagent alert includes Drive URL
    assert.equal(h.hagentAlerts.length, 1);
    assert.equal(h.hagentAlerts[0].body.chat_id, HAGENT_ZALO_CHAT_ID);
    assert.match(
      h.hagentAlerts[0].body.text,
      new RegExp(saved.url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    );
  });

  it("Kịch bản 3: Giữ chó / Đòi cọc lừa đảo -> định tuyến PrivateNegotiations (không vào RawSightings) & cảnh báo Hiếu đúng tiêu đề + Video Call 15s + KHÔNG CỌC TRƯỚC!", async () => {
    const h = createE2EHarness();

    const result = await h.dispatchWebhook({
      event_name: "message.text.received",
      message: {
        message_id: "e2e-msg-scam-3",
        date: 1734332200000,
        chat: { id: "stranger-chat-303" },
        from: { id: "stranger-user-303", display_name: "Người Lạ" },
        text: "Mình đang giữ bé Corgi, chuyển cọc 2 triệu mình chỉ chỗ",
      },
    });

    assert.equal(result.status, 200);
    assert.deepEqual(result.json, { message: "Success" });

    assert.equal(h.codeGsCalls.length, 1);
    assert.equal(
      h.codeGsCalls[0].requestBody.is_holding_or_negotiation,
      true
    );
    assert.equal(
      h.codeGsCalls[0].responseJson.routedSheet,
      "PrivateNegotiations"
    );
    assert.match(h.codeGsCalls[0].responseJson.code, /^ZPRIV-/);

    // Routed ONLY to PrivateNegotiations, NOT RawSightings
    assert.equal(h.privateNegotiationsRows.length, 1);
    assert.equal(h.rawSightingsRows.length, 0);
    const privRow = h.privateNegotiationsRows[0];
    assert.equal(privRow.length, 11);
    assert.equal(privRow[2], "Zalo Bot Cộng Đồng");
    assert.equal(
      privRow[4],
      "Mình đang giữ bé Corgi, chuyển cọc 2 triệu mình chỉ chỗ"
    );
    assert.match(privRow[7], /⚠️ NGHI CÒ ĐÒI CỌC LỪA ĐẢO/);

    // Hagent alert contains title, AI scam classification, Video Call 15s/giây, and KHÔNG CỌC TRƯỚC!
    assert.equal(h.hagentAlerts.length, 1);
    const alertText = h.hagentAlerts[0].body.text;
    assert.match(
      alertText,
      /TIN TỪ ZALO BOT CỘNG ĐỒNG \(GIỮ BÉ \/ HẬU TẠ\)/
    );
    assert.match(alertText, /⚠️ NGHI CÒ ĐÒI CỌC LỪA ĐẢO/);
    assert.match(alertText, /Video Call 15\s*(?:s|giây)/i);
    assert.match(alertText, /KHÔNG CỌC TRƯỚC!/);
  });

  it("Kịch bản 4: Sai hoặc thiếu X-Bot-Api-Secret-Token -> chặn 401 và 0 lượt gọi Code.gs, Gemini, Sheet, Drive, Zalo", async () => {
    const h = createE2EHarness();
    const attackerPayload = {
      event_name: "message.text.received",
      message: {
        message_id: "e2e-msg-attack-4",
        chat: { id: "attacker-chat" },
        from: { id: "attacker-id", display_name: "Attacker" },
        text: "Vừa thấy bé ở 21.006123, 105.858456",
      },
    };

    const missingRes = await h.dispatchWebhook(attackerPayload, {
      secret: null,
    });
    assert.equal(missingRes.status, 401);
    assert.deepEqual(missingRes.json, { ok: false, error: "unauthorized" });

    const wrongRes = await h.dispatchWebhook(attackerPayload, {
      secret: "wrong-webhook-secret-999",
    });
    assert.equal(wrongRes.status, 401);
    assert.deepEqual(wrongRes.json, { ok: false, error: "unauthorized" });

    assert.equal(h.codeGsCalls.length, 0);
    assert.equal(h.geminiCalls.length, 0);
    assert.equal(h.rawSightingsRows.length, 0);
    assert.equal(h.privateNegotiationsRows.length, 0);
    assert.equal(h.driveSavedFiles.length, 0);
    assert.equal(h.communityBotSentMessages.length, 0);
    assert.equal(h.hagentAlerts.length, 0);
    assert.equal(h.networkAuditLog.length, 0);
  });

  it("Kịch bản 5: /start onboarding chỉ gửi hướng dẫn qua Community Bot (0 báo Hiếu / 0 Sheet) và from.is_bot=true bị bỏ qua hoàn toàn", async () => {
    const h = createE2EHarness();

    // 5a: /start onboarding
    const startRes = await h.dispatchWebhook({
      event_name: "message.text.received",
      message: {
        message_id: "e2e-msg-start-5a",
        date: 1734332300000,
        chat: { id: "citizen-chat-501" },
        from: { id: "citizen-user-501", display_name: "Bạn Lan" },
        text: "/start",
      },
    });

    assert.equal(startRes.status, 200);
    assert.deepEqual(startRes.json, {
      message: "Success",
      handled: "onboarding",
    });
    assert.equal(h.communityBotSentMessages.length, 1);
    assert.equal(
      h.communityBotSentMessages[0].url,
      `https://bot-api.zaloplatforms.com/bot${COMMUNITY_ZALO_BOT_TOKEN}/sendMessage`
    );
    assert.equal(h.communityBotSentMessages[0].body.chat_id, "citizen-chat-501");
    assert.match(h.communityBotSentMessages[0].body.text, /Corgi Thỏ/);
    assert.match(h.communityBotSentMessages[0].body.text, /0348 260 064/);
    assert.equal(h.codeGsCalls.length, 0);
    assert.equal(h.hagentAlerts.length, 0);
    assert.equal(h.geminiCalls.length, 0);
    assert.equal(h.rawSightingsRows.length, 0);
    assert.equal(h.privateNegotiationsRows.length, 0);

    // 5b: bot echo (from.is_bot: true) ignored completely
    const networkCountBeforeEcho = h.networkAuditLog.length;
    const echoRes = await h.dispatchWebhook({
      event_name: "message.text.received",
      message: {
        message_id: "e2e-msg-echo-5b",
        date: 1734332305000,
        chat: { id: "citizen-chat-501" },
        from: { id: "bot-self-1", is_bot: true, display_name: "Bot Cộng Đồng" },
        text: "Cảm ơn bạn đã báo tin về bé Corgi Thỏ!",
      },
    });

    assert.equal(echoRes.status, 200);
    assert.deepEqual(echoRes.json, {
      message: "Success",
      ignored: "bot_echo",
    });
    assert.equal(h.communityBotSentMessages.length, 1);
    assert.equal(h.codeGsCalls.length, 0);
    assert.equal(h.hagentAlerts.length, 0);
    assert.equal(h.rawSightingsRows.length, 0);
    assert.equal(h.privateNegotiationsRows.length, 0);
    assert.equal(h.networkAuditLog.length, networkCountBeforeEcho);
  });

  it("Kịch bản 6: Audit tách biệt tuyệt đối 2 Bot Token xuyên suốt chuỗi & CacheService chặn trùng retry message_id", async () => {
    assert.notEqual(COMMUNITY_ZALO_BOT_TOKEN, HAGENT_ZALO_BOT_TOKEN);
    const h = createE2EHarness();

    // 1. Onboarding /start
    await h.dispatchWebhook({
      event_name: "message.text.received",
      message: {
        message_id: "e2e-audit-start",
        date: 1734332400000,
        chat: { id: "citizen-audit-1" },
        from: { id: "citizen-audit-1", display_name: "Cô Hoa" },
        text: "/start",
      },
    });

    // 2. First delivery of sighting message_id = "e2e-audit-dup-001"
    const duplicatePayload = {
      event_name: "message.text.received",
      message: {
        message_id: "e2e-audit-dup-001",
        date: 1734332410000,
        chat: { id: "citizen-audit-1" },
        from: { id: "citizen-audit-1", display_name: "Cô Hoa" },
        text: "Thấy bé chạy qua https://maps.app.goo.gl/abc123 gọi 0911 222 333",
      },
    };
    const firstDelivery = await h.dispatchWebhook(duplicatePayload);
    assert.equal(firstDelivery.status, 200);
    assert.equal(h.rawSightingsRows.length, 1);
    assert.equal(h.hagentAlerts.length, 1);
    assert.equal(h.geminiCalls.length, 1);
    assert.equal(h.cacheMap.get("zalo_msg_e2e-audit-dup-001"), "1");

    // 3. Duplicate retry of exact same message_id = "e2e-audit-dup-001"
    const retryDelivery = await h.dispatchWebhook(duplicatePayload);
    assert.equal(retryDelivery.status, 200);
    assert.equal(h.codeGsCalls.length, 2);
    assert.deepEqual(h.codeGsCalls[1].responseJson, {
      ok: true,
      deduplicated: true,
      message_id: "e2e-audit-dup-001",
    });
    // CacheService prevented duplicate Sheet row, duplicate Hagent alert, and duplicate Gemini call
    assert.equal(h.rawSightingsRows.length, 1);
    assert.equal(h.hagentAlerts.length, 1);
    assert.equal(h.geminiCalls.length, 1);

    // 4. Image sighting + holding/scam message to exercise full multi-path audit
    await h.dispatchWebhook({
      event_name: "message.image.received",
      message: {
        message_id: "e2e-audit-img-2",
        date: 1734332420000,
        chat: { id: "citizen-audit-2" },
        from: { id: "citizen-audit-2", display_name: "Chú Ba" },
        photo_url: "https://zalo-cdn.example/tho-photo.jpg",
        caption: "Chụp được ảnh bé đang đi gần hồ",
      },
    });

    await h.dispatchWebhook({
      event_name: "message.text.received",
      message: {
        message_id: "e2e-audit-scam-3",
        date: 1734332430000,
        chat: { id: "citizen-audit-3" },
        from: { id: "citizen-audit-3", display_name: "Tài khoản lạ" },
        text: "Mình đang giữ bé Corgi, chuyển cọc 2 triệu mình chỉ chỗ",
      },
    });

    assert.equal(h.rawSightingsRows.length, 2);
    assert.equal(h.privateNegotiationsRows.length, 1);
    assert.equal(h.hagentAlerts.length, 3);
    assert.equal(h.communityBotSentMessages.length, 5);

    // Cross-cutting token separation audit across all calls & storage
    for (const msg of h.communityBotSentMessages) {
      assert.equal(msg.token, COMMUNITY_ZALO_BOT_TOKEN);
      assert.ok(msg.url.includes(COMMUNITY_ZALO_BOT_TOKEN));
      assert.equal(msg.url.includes(HAGENT_ZALO_BOT_TOKEN), false);
      assert.equal(
        JSON.stringify(msg).includes(HAGENT_ZALO_BOT_TOKEN),
        false
      );
      assert.notEqual(msg.body.chat_id, HAGENT_ZALO_CHAT_ID);
    }

    for (const alert of h.hagentAlerts) {
      assert.equal(alert.token, HAGENT_ZALO_BOT_TOKEN);
      assert.ok(alert.url.includes(HAGENT_ZALO_BOT_TOKEN));
      assert.equal(alert.url.includes(COMMUNITY_ZALO_BOT_TOKEN), false);
      assert.equal(
        JSON.stringify(alert).includes(COMMUNITY_ZALO_BOT_TOKEN),
        false
      );
      assert.equal(alert.body.chat_id, HAGENT_ZALO_CHAT_ID);
    }

    const workerZaloCalls = h.networkAuditLog.filter(
      (entry) =>
        entry.source === "worker" &&
        entry.url.includes("bot-api.zaloplatforms.com")
    );
    const codeGsZaloCalls = h.networkAuditLog.filter(
      (entry) =>
        entry.source === "code_gs" &&
        entry.url.includes("bot-api.zaloplatforms.com")
    );

    assert.equal(workerZaloCalls.length, h.communityBotSentMessages.length);
    assert.equal(codeGsZaloCalls.length, h.hagentAlerts.length);

    for (const call of workerZaloCalls) {
      assert.ok(call.url.includes(COMMUNITY_ZALO_BOT_TOKEN));
      assert.equal(call.url.includes(HAGENT_ZALO_BOT_TOKEN), false);
    }
    for (const call of codeGsZaloCalls) {
      assert.ok(call.url.includes(HAGENT_ZALO_BOT_TOKEN));
      assert.equal(call.url.includes(COMMUNITY_ZALO_BOT_TOKEN), false);
    }

    // Ensure neither Bot Token nor webhook secret leaked into forwarded Code.gs payloads or Sheet rows
    const serializedForwardsAndSheets = JSON.stringify({
      codeGsCalls: h.codeGsCalls,
      rawSightingsRows: h.rawSightingsRows,
      privateNegotiationsRows: h.privateNegotiationsRows,
    });
    assert.equal(
      serializedForwardsAndSheets.includes(COMMUNITY_ZALO_BOT_TOKEN),
      false
    );
    assert.equal(
      serializedForwardsAndSheets.includes(HAGENT_ZALO_BOT_TOKEN),
      false
    );
    assert.equal(
      serializedForwardsAndSheets.includes(ZALO_WEBHOOK_SECRET),
      false
    );
  });
});
