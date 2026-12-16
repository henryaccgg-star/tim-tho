/**
 * Configuration for Tim Be Tho Tracking Website (0-cost static deployment).
 */
window.THO_CONFIG = {
  DOG_NAME: "Thỏ",
  LOST_DATE_ISO: "2026-12-13T11:00:00+07:00",
  LOST_CENTER: {
    lat: 21.004525,
    lng: 105.856167,
    name: "Công viên Võ Thị Sáu, đường Thanh Nhàn, Hai Bà Trưng, Hà Nội",
    mapsUrl: "https://maps.app.goo.gl/2HXcSBUxGCdxoNub8",
  },
  CONTACT: {
    ownerName: "Hiếu",
    phoneRaw: "0348260064",
    phoneDisplay: "0348 260 064",
    zaloUrl: "https://zalo.me/0348260064",
    // Tên chuẩn & link Bot Zalo Cộng Đồng để lấy thông tin nhận dạng và báo tin 24/7
    zaloCommunityBotName: "Bot Tìm bé Thỏ - Corgi Hà Nội",
    zaloCommunityBotUrl: "",
    zaloCommunityBotLabel: "Bot Tìm bé Thỏ - Corgi Hà Nội",
    preferBotForPublicZalo: true,
    fanpageUrl: "https://www.facebook.com/profile.php?id=61597375510923",
    fanpageName: "Tìm chó Corgi Thỏ - Hà Nội",
  },
  PUBLIC_SHEET_ID: "1CxqcWEOBQz7gh75sUqUKOH-vCKirrMPrw_LqwNlA0Jc",
  CSV: {
    POINTS:
      "https://docs.google.com/spreadsheets/d/e/2PACX-1vQ0W75daPnjVnSuPv7hX1-0bEVEbnofcs6yz47wAPhdCaQYiEOLec0XHwXEf1skzNJeQqrYtwIrBe6J/pub?gid=1014107342&single=true&output=csv",
    CAMPAIGNS:
      "https://docs.google.com/spreadsheets/d/e/2PACX-1vQ0W75daPnjVnSuPv7hX1-0bEVEbnofcs6yz47wAPhdCaQYiEOLec0XHwXEf1skzNJeQqrYtwIrBe6J/pub?gid=1399514559&single=true&output=csv",
    DAILY_SUMMARY:
      "https://docs.google.com/spreadsheets/d/e/2PACX-1vQ0W75daPnjVnSuPv7hX1-0bEVEbnofcs6yz47wAPhdCaQYiEOLec0XHwXEf1skzNJeQqrYtwIrBe6J/pub?gid=1886860060&single=true&output=csv",
    FANPAGE_POSTS: "",
  },
  FALLBACK_CSV: {
    POINTS: "./data/Points.csv",
    CAMPAIGNS: "./data/Campaigns.csv",
    DAILY_SUMMARY: "./data/DailySummary.csv",
    FANPAGE_POSTS: "./data/FanpagePosts.csv",
  },
  /**
   * Sau khi Deploy Google Apps Script Web App theo google-backend/SETUP-BACKEND.md,
   * dán URL https://script.google.com/macros/s/.../exec vào đây để website tự ghi sheet & bắn Zalo Hagent.
   */
  APPS_SCRIPT_WEBAPP_URL: "",
};
