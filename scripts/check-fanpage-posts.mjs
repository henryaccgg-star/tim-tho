#!/usr/bin/env node
/**
 * Tự động kiểm tra các bài viết trên Fanpage Facebook "Tìm chó Corgi Thỏ - Hà Nội"
 * qua endpoint công khai https://www.facebook.com/plugins/post.php (không cần App Token).
 * - Bài nào có permalink thật (reel / posts / story_fbid / pfbid / videos / photo) và còn hiển thị công khai -> giữ da_dang=TRUE
 * - Bài nào chưa có permalink bài viết riêng hoặc Facebook báo không tồn tại / đã gỡ -> đánh dấu da_dang=FALSE để web tự ẩn đi
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CSV_PATH = path.resolve(__dirname, "../data/FanpagePosts.csv");
const JSON_OUT_PATH = path.resolve(__dirname, "../data/fanpage-verified.json");

const UNAVAILABLE_PATTERNS = [
  "Bài viết này trên Facebook không còn nữa",
  "Nội dung này hiện không hiển thị",
  "This Facebook post is no longer available",
  "This content isn't available right now",
];

export function hasSpecificFacebookPostUrl(rawUrl) {
  const url = String(rawUrl || "").trim();
  if (!url || !/^https?:\/\/([a-z0-9-]+\.)?facebook\.com\//i.test(url)) return false;
  return /\/(reel|reels|videos|posts|photo)\/|permalink\.php\?[^#]*story_fbid=|story_fbid=pfbid|\/pfbid[0-9A-Za-z]+/i.test(
    url
  );
}

export async function verifyFacebookPostLive(postUrl) {
  if (!hasSpecificFacebookPostUrl(postUrl)) {
    return { live: false, reason: "missing_specific_permalink" };
  }
  const pluginUrl = `https://www.facebook.com/plugins/post.php?href=${encodeURIComponent(postUrl)}&width=500`;
  try {
    const resp = await fetch(pluginUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0",
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      return { live: false, reason: `http_${resp.status}` };
    }
    const html = await resp.text();
    const plain = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (UNAVAILABLE_PATTERNS.some((pat) => plain.includes(pat))) {
      return { live: false, reason: "post_unavailable_or_removed" };
    }

    const belongsToPage =
      html.includes("61597375510923") ||
      html.includes("1541087015753219") ||
      plain.includes("Tìm chó Corgi Thỏ");

    return belongsToPage
      ? { live: true, reason: "verified_public_post" }
      : { live: false, reason: "page_mismatch_or_login_wall" };
  } catch (err) {
    return { live: false, reason: `network_error:${err.message}` };
  }
}

function parseCsvSimple(text) {
  const rows = [];
  let row = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cur);
      cur = "";
    } else if (ch === "\n") {
      row.push(cur.replace(/\r$/, ""));
      cur = "";
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) {
    row.push(cur.replace(/\r$/, ""));
    if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  }
  return rows;
}

async function main() {
  const csvRaw = fs.readFileSync(CSV_PATH, "utf8");
  const matrix = parseCsvSimple(csvRaw);
  const [headers, ...dataRows] = matrix;
  const idxMap = Object.fromEntries(headers.map((h, i) => [h.trim(), i]));

  const verifiedIds = [];
  const details = [];

  for (const r of dataRows) {
    const id = (r[idxMap.id] || "").trim();
    const title = (r[idxMap.tieu_de] || "").trim();
    const url = (r[idxMap.lien_ket] || "").trim();
    const iso = (r[idxMap.gio_dang_iso] || "").trim();
    const scheduledInFuture = iso && Number.isFinite(Date.parse(iso)) && Date.parse(iso) > Date.now();

    if (scheduledInFuture && !hasSpecificFacebookPostUrl(url)) {
      details.push({ id, title, url, live: false, reason: "scheduled_in_future" });
      continue;
    }

    const check = await verifyFacebookPostLive(url);
    if (check.live) verifiedIds.push(id);
    details.push({ id, title, url, ...check });
  }

  const out = {
    checkedAt: new Date().toISOString(),
    fanpageId: "61597375510923",
    verifiedCount: verifiedIds.length,
    verifiedIds,
    posts: details,
  };

  fs.writeFileSync(JSON_OUT_PATH, `${JSON.stringify(out, null, 2)}\n`, "utf8");
  console.log(`Checked ${details.length} posts -> ${verifiedIds.length} live on Fanpage:`, verifiedIds.join(", "));
}

import { pathToFileURL } from "node:url";

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
