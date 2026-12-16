import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CODE_GS_PATH = path.join(__dirname, "Code.gs");
const CODE_GS_SOURCE = fs.readFileSync(CODE_GS_PATH, "utf8");

function formatDateMock(date, _tz, fmt) {
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, "0");
  const yyyy = String(d.getUTCFullYear());
  const MM = pad(d.getUTCMonth() + 1);
  const dd = pad(d.getUTCDate());
  const HH = pad(d.getUTCHours());
  const mm = pad(d.getUTCMinutes());
  const ss = pad(d.getUTCSeconds());
  return fmt
    .replace("yyyy", yyyy)
    .replace("MM", MM)
    .replace("dd", dd)
    .replace("HH", HH)
    .replace("mm", mm)
    .replace("ss", ss);
}

function createGasSandbox(options = {}) {
  const scriptProps = {
    GEMINI_API_KEY: "test-gemini-key",
    ZALO_BOT_TOKEN: "test-hagent-bot-token",
    ZALO_CHAT_ID: "owner-chat-123",
    TEAM_PIN: "123456",
    ...(options.props || {}),
  };

  const sheets = new Map();
  const getOrCreateSheet = (sheetId, name) => {
    const key = `${sheetId}:${name}`;
    if (!sheets.has(key)) {
      sheets.set(key, {
        name,
        rows: [],
        appendRow(row) {
          this.rows.push(row);
        },
        getLastRow() {
          return this.rows.length;
        },
      });
    }
    return sheets.get(key);
  };

  const driveFiles = [];
  const createdFolders = [];
  const makeFolder = (folderName) => ({
    name: folderName,
    getFoldersByName(subName) {
      const existing = createdFolders.find((f) => f.name === subName);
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
      const folder = makeFolder(subName);
      createdFolders.push(folder);
      return folder;
    },
    createFile(blob) {
      const id = `drive-file-${driveFiles.length + 1}`;
      const record = {
        id,
        name: typeof blob.getName === "function" ? blob.getName() : blob.name || "unnamed",
        mimeType: typeof blob.getContentType === "function" ? blob.getContentType() : "application/octet-stream",
        bytes: typeof blob.getBytes === "function" ? blob.getBytes() : Buffer.alloc(0),
        sharing: null,
        url: `https://drive.google.com/file/d/${id}/view`,
      };
      driveFiles.push(record);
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

  const rootFolder = makeFolder("ROOT");
  const projectFolder = makeFolder("Tim_Be_Tho_Project");
  const cacheMap = new Map();
  const cachePutLog = [];
  const fetchLog = [];

  const defaultFetchHandler = (url, fetchOpts = {}) => {
    if (url.includes("generativelanguage.googleapis.com")) {
      return {
        getResponseCode: () => 200,
        getContentText: () =>
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        muc_khan: "🟠 VỪA THẤY CÓ VỊ TRÍ",
                        tom_tat_1_dong: "Thấy bé Corgi chạy qua gần công viên",
                        nghi_van_lua_dao: "Bình thường (vẫn cần Video Call 15s)",
                        goi_y_tra_loi: "Cảm ơn bạn, bạn quay giúp mình video ngắn 15s nhé!",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
      };
    }
    if (url.includes("bot-api.zaloplatforms.com")) {
      return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({ ok: true }),
      };
    }
    if (options.onFetch) {
      return options.onFetch(url, fetchOpts);
    }
    return {
      getResponseCode: () => 404,
      getHeaders: () => ({}),
      getContentText: () => "",
      getBlob: () => null,
    };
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
            return getOrCreateSheet(sheetId, name);
          },
        };
      },
    },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: "ANYONE_WITH_LINK" },
      Permission: { VIEW: "VIEW" },
      getFolderById() {
        return projectFolder;
      },
      getRootFolder() {
        return rootFolder;
      },
    },
    UrlFetchApp: {
      fetch(url, fetchOpts = {}) {
        fetchLog.push({ url, fetchOpts });
        if (options.onFetch) {
          const custom = options.onFetch(url, fetchOpts);
          if (custom) return custom;
        }
        return defaultFetchHandler(url, fetchOpts);
      },
    },
    PropertiesService: {
      getScriptProperties() {
        return {
          getProperty(key) {
            return Object.prototype.hasOwnProperty.call(scriptProps, key) ? scriptProps[key] : null;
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
      formatDate: formatDateMock,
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

  return {
    sandbox,
    callDoPost(payload) {
      const output = sandbox.doPost({
        postData: {
          contents: JSON.stringify(payload),
        },
      });
      return JSON.parse(output.getContent());
    },
    getSheetRows(sheetId, name) {
      return getOrCreateSheet(sheetId, name).rows;
    },
    driveFiles,
    createdFolders,
    cacheMap,
    cachePutLog,
    fetchLog,
  };
}

const PRIVATE_SHEET_ID = "18R55fPKaIUufz8Guq4uCn_Km6klE0N_aVM_dAtaz14o";

test("1. zalo_community_report sighting with maps.app.goo.gl & photo_urls resolves coords, uploads photos to Drive, calls Gemini inlineData, writes 12 cols to RawSightings, notifies Zalo", () => {
  const ctx = createGasSandbox({
    props: { WORKER_FORWARD_SECRET: "worker-secret-abc" },
    onFetch(url, opts) {
      if (url === "https://maps.app.goo.gl/ThoSpot1") {
        assert.equal(opts.followRedirects, false);
        return {
          getResponseCode: () => 302,
          getHeaders: () => ({
            Location: "https://www.google.com/maps/place/@21.005678,105.854321,17z",
          }),
        };
      }
      if (url === "https://cdn.zaloapp.com/photo1.jpg") {
        let name = "download";
        return {
          getResponseCode: () => 200,
          getBlob: () => ({
            getContentType: () => "image/jpeg",
            getBytes: () => Buffer.from("zalo-photo-1-bytes"),
            getName: () => name,
            setName(next) {
              name = next;
              return this;
            },
          }),
        };
      }
      if (url === "https://cdn.zaloapp.com/photo2.png") {
        let name = "download2";
        return {
          getResponseCode: () => 200,
          getBlob: () => ({
            getContentType: () => "image/png",
            getBytes: () => Buffer.from("zalo-photo-2-bytes"),
            getName: () => name,
            setName(next) {
              name = next;
              return this;
            },
          }),
        };
      }
      return null;
    },
  });

  const result = ctx.callDoPost({
    type: "zalo_community_report",
    worker_secret: "worker-secret-abc",
    message_id: "msg_sighting_01",
    sender_id: "zalo_user_99",
    sender_name: "Nguyễn Văn An",
    detected_phone: "0912345678",
    text: "Mình vừa thấy bé chạy gần cổng Võ Thị Sáu",
    raw_maps_url: "https://maps.app.goo.gl/ThoSpot1",
    photo_urls: [
      "https://cdn.zaloapp.com/photo1.jpg",
      "http://insecure.example.com/should-skip.jpg",
      "https://cdn.zaloapp.com/photo2.png",
    ],
    is_holding_or_negotiation: false,
  });

  assert.equal(result.ok, true);
  assert.match(result.code, /^ZALO-/);
  assert.equal(result.routedSheet, "RawSightings");
  assert.equal(result.uploadedImages, 2);

  // Verify Drive folder & public sharing
  assert.equal(ctx.createdFolders[0].name, "Anh_Nguoi_Dan_Bao_Tin");
  assert.equal(ctx.driveFiles.length, 2);
  assert.match(ctx.driveFiles[0].name, /^ZALO-\d{4}-\d{6}_zalo_1\.jpg$/);
  assert.match(ctx.driveFiles[1].name, /^ZALO-\d{4}-\d{6}_zalo_3\.jpg$/);
  assert.deepEqual(ctx.driveFiles[0].sharing, { access: "ANYONE_WITH_LINK", permission: "VIEW" });
  assert.equal(
    ctx.fetchLog.some((entry) => entry.url.startsWith("http://insecure.example.com")),
    false
  );

  // Verify Gemini Vision inlineData from first photo
  const geminiCall = ctx.fetchLog.find((f) => f.url.includes("generativelanguage.googleapis.com"));
  assert.ok(geminiCall);
  const geminiBody = JSON.parse(geminiCall.fetchOpts.payload);
  const parts = geminiBody.contents[0].parts;
  assert.equal(parts.length, 2);
  assert.equal(parts[1].inlineData.mimeType, "image/jpeg");
  assert.equal(parts[1].inlineData.data, Buffer.from("zalo-photo-1-bytes").toString("base64"));

  // Verify RawSightings 12 columns
  const rows = ctx.getSheetRows(PRIVATE_SHEET_ID, "RawSightings");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].length, 12);
  assert.equal(rows[0][1], result.code);
  assert.equal(rows[0][2], "Zalo Bot Cộng Đồng (Nguyễn Văn An)");
  assert.equal(rows[0][3], "21.005678");
  assert.equal(rows[0][4], "105.854321");
  assert.equal(rows[0][5], "https://www.google.com/maps?q=21.005678,105.854321");
  assert.equal(rows[0][6], "Mình vừa thấy bé chạy gần cổng Võ Thị Sáu");
  assert.match(rows[0][7], /Nguyễn Văn An.*0912345678.*zalo_user_99/);
  assert.equal(rows[0][8], "Zalo sender ID: zalo_user_99");
  assert.match(rows[0][9], /VỪA THẤY CÓ VỊ TRÍ/);
  assert.equal(rows[0][10], "Chờ duyệt công khai");
  assert.match(rows[0][11], /^2 ảnh: https:\/\/drive\.google\.com/);

  // Verify Zalo Bot Hagent notification
  const zaloCall = ctx.fetchLog.find((f) => f.url.includes("bot-api.zaloplatforms.com"));
  assert.ok(zaloCall);
  const zaloPayload = JSON.parse(zaloCall.fetchOpts.payload);
  assert.equal(zaloPayload.chat_id, "owner-chat-123");
  assert.match(zaloPayload.text, /BÁO TIN MỚI QUA ZALO BOT CỘNG ĐỒNG!/);
  assert.match(zaloPayload.text, /21\.005678,105\.854321/);
  assert.match(zaloPayload.text, /0912345678/);
  assert.match(zaloPayload.text, /drive\.google\.com/);
});

test("2. zalo_community_report with holding/deposit keywords routes 11 cols to PrivateNegotiations & includes Video Call 15s + no deposit checklist", () => {
  const ctx = createGasSandbox({
    onFetch(url) {
      if (url.includes("generativelanguage.googleapis.com")) {
        return {
          getResponseCode: () => 200,
          getContentText: () =>
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          muc_khan: "⚠️ NGHI CÒ ĐÒI CỌC LỪA ĐẢO",
                          tom_tat_1_dong: "Nhận đang giữ chó và đòi chuyển khoản cọc 500k",
                          nghi_van_lua_dao: "Đòi cọc trước qua STK lạ, dấu hiệu lừa đảo cao",
                          goi_y_tra_loi: "Bạn cho mình gọi Video Call 15s xem bé trước nhé.",
                        }),
                      },
                    ],
                  },
                },
              ],
            }),
        };
      }
      return null;
    },
  });

  const result = ctx.callDoPost({
    type: "zalo_community_report",
    message_id: "msg_priv_01",
    sender_id: "zalo_suspicious_7",
    sender_name: "Lê Minh",
    detected_phone: "0988777666",
    text: "Mình đang giữ bé Thỏ, chuyển khoản cọc trước 500k mình mang qua",
    is_holding_or_negotiation: true,
  });

  assert.equal(result.ok, true);
  assert.match(result.code, /^ZPRIV-/);
  assert.equal(result.routedSheet, "PrivateNegotiations");

  const privRows = ctx.getSheetRows(PRIVATE_SHEET_ID, "PrivateNegotiations");
  assert.equal(privRows.length, 1);
  assert.equal(privRows[0].length, 11);
  assert.equal(privRows[0][1], result.code);
  assert.equal(privRows[0][2], "Zalo Bot Cộng Đồng");
  assert.match(privRows[0][3], /Lê Minh.*0988777666.*zalo_suspicious_7/);
  assert.equal(privRows[0][4], "Mình đang giữ bé Thỏ, chuyển khoản cọc trước 500k mình mang qua");
  assert.equal(privRows[0][5], "(Xem nội dung Zalo Bot)");
  assert.equal(privRows[0][6], "");
  assert.match(privRows[0][7], /NGHI CÒ ĐÒI CỌC LỪA ĐẢO/);
  assert.match(privRows[0][8], /Đòi cọc trước/);
  assert.equal(privRows[0][9], "Chờ Hiếu liên hệ");

  assert.equal(ctx.getSheetRows(PRIVATE_SHEET_ID, "RawSightings").length, 0);

  const zaloCall = ctx.fetchLog.find((f) => f.url.includes("bot-api.zaloplatforms.com"));
  assert.ok(zaloCall);
  const zaloPayload = JSON.parse(zaloCall.fetchOpts.payload);
  assert.match(zaloPayload.text, /TIN TỪ ZALO BOT CỘNG ĐỒNG \(GIỮ BÉ \/ HẬU TẠ\)/);
  assert.match(zaloPayload.text, /Video Call 15 giây/);
  assert.match(zaloPayload.text, /KHÔNG CỌC TRƯỚC/);
});

test("3. Duplicate message_id is deduplicated via CacheService without duplicate Sheet rows or Zalo spam", () => {
  const ctx = createGasSandbox();
  const payload = {
    type: "zalo_community_report",
    message_id: "msg_dup_123",
    sender_id: "zalo_u_1",
    sender_name: "Trần Bình",
    detected_lat: 21.004,
    detected_lng: 105.856,
    text: "Thấy bé ở gần Thanh Nhàn",
  };

  const first = ctx.callDoPost(payload);
  assert.equal(first.ok, true);
  assert.equal(first.routedSheet, "RawSightings");
  assert.equal(ctx.getSheetRows(PRIVATE_SHEET_ID, "RawSightings").length, 1);
  assert.equal(
    ctx.fetchLog.filter((f) => f.url.includes("bot-api.zaloplatforms.com")).length,
    1
  );
  assert.equal(ctx.cachePutLog[0].key, "zalo_msg_msg_dup_123");
  assert.equal(ctx.cachePutLog[0].val, "1");
  assert.equal(ctx.cachePutLog[0].ttl, 600);

  const second = ctx.callDoPost(payload);
  assert.deepEqual(second, {
    ok: true,
    deduplicated: true,
    message_id: "msg_dup_123",
  });
  assert.equal(ctx.getSheetRows(PRIVATE_SHEET_ID, "RawSightings").length, 1);
  assert.equal(
    ctx.fetchLog.filter((f) => f.url.includes("bot-api.zaloplatforms.com")).length,
    1
  );
});

test("4. Wrong worker_secret is rejected when WORKER_FORWARD_SECRET is configured", () => {
  const ctx = createGasSandbox({
    props: { WORKER_FORWARD_SECRET: "correct-worker-secret" },
  });

  const res = ctx.callDoPost({
    type: "zalo_community_report",
    worker_secret: "wrong-secret",
    message_id: "msg_bad_secret",
    text: "Tin giả mạo",
  });

  assert.equal(res.ok, false);
  assert.match(res.error, /worker_secret/);
  assert.equal(ctx.getSheetRows(PRIVATE_SHEET_ID, "RawSightings").length, 0);
  assert.equal(ctx.getSheetRows(PRIVATE_SHEET_ID, "PrivateNegotiations").length, 0);
  assert.equal(ctx.fetchLog.length, 0);
});

test("5. Regression: existing sighting_gps flow continues writing 12 cols to RawSightings, saving Drive images, and notifying Zalo", () => {
  const ctx = createGasSandbox();
  const sampleBase64 = Buffer.from("website-gps-image").toString("base64");

  const res = ctx.callDoPost({
    type: "sighting_gps",
    tinh_trang: "Vừa chạy qua",
    lat: "21.004525",
    lng: "105.856167",
    huong_di_chuyen: "Ngõ 42 Thanh Nhàn hướng ra Kim Ngưu",
    sdt_nguoi_bao: "0348000111",
    mo_ta_them: "Bé đeo vòng cổ đỏ",
    images: [
      {
        name: "anh-1.jpg",
        mimeType: "image/jpeg",
        dataBase64: sampleBase64,
      },
    ],
  });

  assert.equal(res.ok, true);
  assert.match(res.code, /^GPS-/);
  assert.equal(res.uploadedImages, 1);

  const rows = ctx.getSheetRows(PRIVATE_SHEET_ID, "RawSightings");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].length, 12);
  assert.equal(rows[0][1], res.code);
  assert.equal(rows[0][2], "Vừa chạy qua");
  assert.equal(rows[0][5], "https://www.google.com/maps?q=21.004525,105.856167");
  assert.match(rows[0][11], /^1 ảnh: https:\/\/drive\.google\.com/);

  const zaloCall = ctx.fetchLog.find((f) => f.url.includes("bot-api.zaloplatforms.com"));
  assert.ok(zaloCall);
  const zaloPayload = JSON.parse(zaloCall.fetchOpts.payload);
  assert.match(zaloPayload.text, /BÁO VỊ TRÍ VỪA THẤY THỎ!/);
});

test("6. Regression: existing private_negotiation flow continues writing 11 cols to PrivateNegotiations and notifying Zalo", () => {
  const ctx = createGasSandbox();

  const res = ctx.callDoPost({
    type: "private_negotiation",
    kenh_lien_he: "Zalo",
    thong_tin_lien_he: "0909123456",
    tinh_trang_be: "Đang giữ hộ bé khỏe mạnh",
    de_xuat_hau_ta_loi_nhan: "Muốn gặp trao đổi trực tiếp",
    khung_gio_goi_15s: "19:00 - 21:00",
  });

  assert.equal(res.ok, true);
  assert.match(res.code, /^PRIV-/);

  const rows = ctx.getSheetRows(PRIVATE_SHEET_ID, "PrivateNegotiations");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].length, 11);
  assert.equal(rows[0][1], res.code);
  assert.equal(rows[0][2], "Zalo");
  assert.equal(rows[0][3], "0909123456");
  assert.equal(rows[0][9], "Chờ Hiếu liên hệ");

  const zaloCall = ctx.fetchLog.find((f) => f.url.includes("bot-api.zaloplatforms.com"));
  assert.ok(zaloCall);
  const zaloPayload = JSON.parse(zaloCall.fetchOpts.payload);
  assert.match(zaloPayload.text, /TIN KÍN TỪ WEBSITE/);
  assert.match(zaloPayload.text, /Video Call 15 giây/);
  assert.match(zaloPayload.text, /KHÔNG CỌC TRƯỚC/);
});

test("7. Edge cases: caps photo_urls at 6, extracts maps.app.goo.gl inside text, accepts zalo_sender_id/zalo_sender_name, and falls back cleanly without GEMINI_API_KEY", () => {
  const ctx = createGasSandbox({
    props: { GEMINI_API_KEY: "" },
    onFetch(url) {
      if (url === "https://maps.app.goo.gl/InText") {
        return {
          getResponseCode: () => 302,
          getHeaders: () => ({ location: "https://www.google.com/maps?q=21.009999,105.851111" }),
        };
      }
      if (url.startsWith("https://cdn.zaloapp.com/cap/")) {
        return {
          getResponseCode: () => 200,
          getBlob: () => ({
            getContentType: () => "application/octet-stream",
            getBytes: () => Buffer.from("cap-img"),
          }),
        };
      }
      return null;
    },
  });

  const urls = Array.from({ length: 8 }, (_, i) => `https://cdn.zaloapp.com/cap/${i + 1}.jpg`);
  const res = ctx.callDoPost({
    type: "zalo_community_report",
    message_id: "msg_edge_cap",
    zalo_chat_id: "zchat_888",
    zalo_sender_id: "zsender_777",
    zalo_sender_name: "Phạm Hùng",
    text: "Thấy bé ở https://maps.app.goo.gl/InText gọi 0911 222 333",
    photo_urls: urls,
  });

  assert.equal(res.ok, true);
  assert.equal(res.uploadedImages, 6);
  assert.equal(ctx.driveFiles.length, 6);
  const rows = ctx.getSheetRows(PRIVATE_SHEET_ID, "RawSightings");
  assert.equal(rows[0][2], "Zalo Bot Cộng Đồng (Phạm Hùng)");
  assert.equal(rows[0][3], "21.009999");
  assert.equal(rows[0][4], "105.851111");
  assert.match(rows[0][7], /0911222333/);
  assert.equal(rows[0][8], "Zalo sender ID: zsender_777");
  assert.match(rows[0][9], /CẦN HIẾU KIỂM TRA NGAY/);
});

test("8. Edge cases: routes to PrivateNegotiations when AI classifies GIỮ CHÓ even with is_holding_or_negotiation=false, and falls back to data.images when photo_urls absent", () => {
  const ctx = createGasSandbox({
    onFetch(url) {
      if (url.includes("generativelanguage.googleapis.com")) {
        return {
          getResponseCode: () => 200,
          getContentText: () =>
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          muc_khan: "🔴 ĐANG GIỮ CHÓ / HẬU TẠ",
                          tom_tat_1_dong: "Người dân đang bế hộ bé trong nhà",
                          nghi_van_lua_dao: "Bình thường (vẫn cần Video Call 15s)",
                          goi_y_tra_loi: "Cảm ơn bạn nhiều, cho mình xin video call 15s nhé!",
                        }),
                      },
                    ],
                  },
                },
              ],
            }),
        };
      }
      return null;
    },
  });

  const imgB64 = Buffer.from("fallback-base64-photo").toString("base64");
  const res = ctx.callDoPost({
    type: "zalo_community_report",
    message_id: "msg_ai_hold_01",
    zalo_sender_id: "zsender_hold_9",
    zalo_sender_name: "Chị Lan",
    text: "Nhà chị đang ôm bé chờ người nhà tới đón",
    is_holding_or_negotiation: false,
    images: [{ name: "be-tho.jpg", mimeType: "image/jpeg", dataBase64: imgB64 }],
  });

  assert.equal(res.ok, true);
  assert.match(res.code, /^ZPRIV-/);
  assert.equal(res.routedSheet, "PrivateNegotiations");
  assert.equal(res.uploadedImages, 1);

  const privRows = ctx.getSheetRows(PRIVATE_SHEET_ID, "PrivateNegotiations");
  assert.equal(privRows.length, 1);
  assert.equal(privRows[0].length, 11);
  assert.match(privRows[0][3], /Chị Lan.*zsender_hold_9/);
  assert.match(privRows[0][10], /^1 ảnh: https:\/\/drive\.google\.com/);
});
