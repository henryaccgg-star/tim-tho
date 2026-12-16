#!/usr/bin/env node

/**
 * CLI quản lý Webhook cho Zalo Bot Cộng Đồng (bot-api.zaloplatforms.com).
 * Dùng fetch tích hợp sẵn của Node.js (không cần cài dependency ngoài).
 *
 * Biến môi trường cần thiết:
 * - COMMUNITY_ZALO_BOT_TOKEN (bắt buộc cho mọi lệnh)
 * - WORKER_WEBHOOK_URL       (bắt buộc cho lệnh `set`, phải bắt đầu bằng https://)
 * - ZALO_WEBHOOK_SECRET      (bắt buộc cho lệnh `set`, dài 8-256 ký tự)
 */

const ZALO_BOT_API_BASE = "https://bot-api.zaloplatforms.com";

function printUsage() {
  console.log(`Cách dùng:
  node scripts/set-webhook.mjs <command>

Các lệnh hỗ trợ:
  set     Đăng ký webhook tới Zalo Bot API (cần COMMUNITY_ZALO_BOT_TOKEN, WORKER_WEBHOOK_URL, ZALO_WEBHOOK_SECRET)
  info    Kiểm tra trạng thái webhook hiện tại (getWebhookInfo)
  test    Kiểm tra kết nối Bot Token (getMe), getWebhookInfo và health Worker (nếu có WORKER_WEBHOOK_URL)
  delete  Hủy đăng ký webhook hiện tại (deleteWebhook)

Ví dụ:
  COMMUNITY_ZALO_BOT_TOKEN="..." \\
  WORKER_WEBHOOK_URL="https://tim-tho-zalo-bot.<subdomain>.workers.dev/webhook" \\
  ZALO_WEBHOOK_SECRET="my-strong-secret-token" \\
  node scripts/set-webhook.mjs set`);
}

function requireBotToken() {
  const token = (process.env.COMMUNITY_ZALO_BOT_TOKEN || "").trim();
  if (!token) {
    console.error(
      "Lỗi: Thiếu biến môi trường COMMUNITY_ZALO_BOT_TOKEN.\n" +
        "Hướng dẫn: export COMMUNITY_ZALO_BOT_TOKEN=\"<token-bot-zalo-cua-ban>\"\n"
    );
    process.exit(1);
  }
  return token;
}

function validateSetParams() {
  const webhookUrl = (process.env.WORKER_WEBHOOK_URL || "").trim();
  const webhookSecret = (process.env.ZALO_WEBHOOK_SECRET || "").trim();

  if (!webhookUrl || !webhookUrl.startsWith("https://")) {
    console.error(
      "Lỗi: WORKER_WEBHOOK_URL bắt buộc phải bắt đầu bằng https://.\n" +
        "Ví dụ: export WORKER_WEBHOOK_URL=\"https://tim-tho-zalo-bot.<subdomain>.workers.dev/webhook\"\n"
    );
    process.exit(1);
  }

  try {
    const parsed = new URL(webhookUrl);
    if (parsed.protocol !== "https:" || !parsed.hostname) {
      throw new Error("Invalid URL");
    }
  } catch {
    console.error(
      "Lỗi: WORKER_WEBHOOK_URL không phải là URL HTTPS hợp lệ.\n"
    );
    process.exit(1);
  }

  if (
    !webhookSecret ||
    webhookSecret.length < 8 ||
    webhookSecret.length > 256
  ) {
    console.error(
      "Lỗi: ZALO_WEBHOOK_SECRET bắt buộc phải có độ dài từ 8 đến 256 ký tự.\n" +
        "Hướng dẫn: export ZALO_WEBHOOK_SECRET=\"<chuoi-bi-mat-8-den-256-ky-tu>\"\n"
    );
    process.exit(1);
  }

  return { webhookUrl, webhookSecret };
}

async function callZaloBotApi(botToken, methodName, payload) {
  const endpoint = `${ZALO_BOT_API_BASE}/bot${botToken}/${methodName}`;
  const init = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  };
  if (payload !== undefined) {
    init.body = JSON.stringify(payload);
  }

  const response = await fetch(endpoint, init);
  const rawText = await response.text();
  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    data = { raw: rawText };
  }

  if (!response.ok || data?.ok === false) {
    console.error(
      `Zalo Bot API (${methodName}) trả về lỗi HTTP ${response.status}:`,
      JSON.stringify(data, null, 2)
    );
    process.exit(1);
  }

  return data;
}

async function handleSet(botToken) {
  const { webhookUrl, webhookSecret } = validateSetParams();
  console.log(`Đang đăng ký webhook tới ${webhookUrl} ...`);
  const result = await callZaloBotApi(botToken, "setWebhook", {
    url: webhookUrl,
    secret_token: webhookSecret,
  });
  console.log("Đăng ký webhook thành công:");
  console.log(JSON.stringify(result, null, 2));
}

async function handleInfo(botToken) {
  const result = await callZaloBotApi(botToken, "getWebhookInfo");
  console.log("Thông tin webhook hiện tại:");
  console.log(JSON.stringify(result, null, 2));
}

async function handleDelete(botToken) {
  const result = await callZaloBotApi(botToken, "deleteWebhook");
  console.log("Đã hủy đăng ký webhook:");
  console.log(JSON.stringify(result, null, 2));
}

async function handleTest(botToken) {
  console.log("1. Kiểm tra Bot Token (getMe)...");
  const me = await callZaloBotApi(botToken, "getMe");
  console.log("   OK:", JSON.stringify(me, null, 2));

  console.log("2. Kiểm tra trạng thái Webhook (getWebhookInfo)...");
  const info = await callZaloBotApi(botToken, "getWebhookInfo");
  console.log("   OK:", JSON.stringify(info, null, 2));

  const webhookUrl = (process.env.WORKER_WEBHOOK_URL || "").trim();
  if (webhookUrl) {
    try {
      const origin = new URL(webhookUrl).origin;
      const healthUrl = `${origin}/health`;
      console.log(`3. Kiểm tra Worker health (${healthUrl})...`);
      const healthRes = await fetch(healthUrl, { method: "GET" });
      const healthText = await healthRes.text();
      if (!healthRes.ok) {
        console.error(
          `   Worker health lỗi HTTP ${healthRes.status}: ${healthText}`
        );
        process.exit(1);
      }
      console.log("   OK:", healthText);
    } catch (err) {
      console.error("   Không thể kiểm tra Worker health:", err.message);
      process.exit(1);
    }
  } else {
    console.log(
      "3. Bỏ qua kiểm tra Worker health (chưa đặt WORKER_WEBHOOK_URL)."
    );
  }
}

async function main() {
  const command = (process.argv[2] || "").trim().toLowerCase();

  if (!command || command === "-h" || command === "--help" || command === "help") {
    printUsage();
    process.exit(command ? 0 : 1);
  }

  const botToken = requireBotToken();

  switch (command) {
    case "set":
      await handleSet(botToken);
      break;
    case "info":
      await handleInfo(botToken);
      break;
    case "test":
      await handleTest(botToken);
      break;
    case "delete":
      await handleDelete(botToken);
      break;
    default:
      console.error(`Lệnh không hợp lệ: "${command}"\n`);
      printUsage();
      process.exit(1);
  }
}

main().catch((err) => {
  console.error("Lỗi thực thi set-webhook.mjs:", err.message);
  process.exit(1);
});
