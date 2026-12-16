/**
 * Vietnamese Solar -> Lunar calendar converter (Ho Ngoc Duc algorithm, UTC+7)
 * Used in ?mode=team to track periodic Ha Noi pet market dates cleanly without external libs.
 */
(function (global) {
  const PI = Math.PI;

  function jdFromDate(dd, mm, yy) {
    const a = Math.floor((14 - mm) / 12);
    const y = yy + 4800 - a;
    const m = mm + 12 * a - 3;
    let jd =
      dd +
      Math.floor((153 * m + 2) / 5) +
      365 * y +
      Math.floor(y / 4) -
      Math.floor(y / 100) +
      Math.floor(y / 400) -
      32045;
    if (jd < 2299161) {
      jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
    }
    return jd;
  }

  function newMoon(k) {
    const T = k / 1236.85;
    const T2 = T * T;
    const T3 = T2 * T;
    const dr = PI / 180;
    let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
    Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
    const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
    const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
    const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
    let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
    C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
    C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
    C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
    C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
    C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
    C1 = C1 + 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
    const deltat =
      T < -11
        ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
        : -0.000278 + 0.000265 * T + 0.000262 * T2;
    return Jd1 + C1 - deltat;
  }

  function getNewMoonDay(k, timeZone) {
    return Math.floor(newMoon(k) + 0.5 + timeZone / 24);
  }

  function sunLongitude(jdn) {
    const T = (jdn - 2451545.0) / 36525;
    const T2 = T * T;
    const dr = PI / 180;
    const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
    const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
    let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
    DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
    let L = L0 + DL;
    L = L * dr;
    L = L - PI * 2 * Math.floor(L / (PI * 2));
    return L;
  }

  function getSunLongitude(dayNumber, timeZone) {
    return Math.floor((sunLongitude(dayNumber - 0.5 - timeZone / 24) / PI) * 6);
  }

  function getLunarMonth11(yy, timeZone) {
    const off = jdFromDate(31, 12, yy) - 2415021;
    const k = Math.floor(off / 29.530588853);
    let nm = getNewMoonDay(k, timeZone);
    const sunLong = getSunLongitude(nm, timeZone);
    if (sunLong >= 9) {
      nm = getNewMoonDay(k - 1, timeZone);
    }
    return nm;
  }

  function getLeapMonthOffset(a11, timeZone) {
    const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
    let last = 0;
    let i = 1;
    let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
    do {
      last = arc;
      i += 1;
      arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
    } while (arc !== last && i < 14);
    return i - 1;
  }

  function convertSolar2Lunar(dd, mm, yy, timeZone = 7) {
    const dayNumber = jdFromDate(dd, mm, yy);
    const k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853);
    let monthStart = getNewMoonDay(k + 1, timeZone);
    if (monthStart > dayNumber) {
      monthStart = getNewMoonDay(k, timeZone);
    }
    let a11 = getLunarMonth11(yy, timeZone);
    let b11 = a11;
    let lunarYear;
    if (a11 >= monthStart) {
      lunarYear = yy;
      a11 = getLunarMonth11(yy - 1, timeZone);
    } else {
      lunarYear = yy + 1;
      b11 = getLunarMonth11(yy + 1, timeZone);
    }
    const lunarDay = dayNumber - monthStart + 1;
    const diff = Math.floor((monthStart - a11) / 29);
    let lunarLeap = 0;
    let lunarMonth = diff + 11;
    if (b11 - a11 > 365) {
      const leapMonthDiff = getLeapMonthOffset(a11, timeZone);
      if (diff >= leapMonthDiff) {
        lunarMonth = diff + 10;
        if (diff === leapMonthDiff) lunarLeap = 1;
      }
    }
    if (lunarMonth > 12) lunarMonth -= 12;
    if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
    return { day: lunarDay, month: lunarMonth, year: lunarYear, leap: lunarLeap };
  }

  const MARKET_SCHEDULES = [
    {
      id: "cho-buoi",
      pointId: "P15",
      name: "Chợ Bưởi (Hoàng Hoa Thám)",
      lunarDays: [4, 9, 14, 19, 24, 29],
      hours: "06:30 – 12:00",
      note: "Đầu Hoàng Quốc Việt – Hoàng Hoa Thám",
      area: "Cầu Giấy – Ba Đình",
      image: "./assets/images/markets/cho-buoi.jpg",
      imageAlt: "Không gian chợ phiên cây cảnh & thú cưng dọc phố Hoàng Hoa Thám – Chợ Bưởi",
      meetingTip: "Để ý các sạp bán chó cảnh dọc đầu Hoàng Quốc Việt & cổng Chợ Bưởi.",
      lat: 21.048188,
      lng: 105.806608,
      mapsUrl: "https://www.google.com/maps?q=21.048188,105.806608",
    },
    {
      id: "cho-ha-dong",
      pointId: "P16",
      name: "Chợ chó mèo 365 Hà Đông",
      lunarDays: [5, 10, 15, 20, 25, 30],
      hours: "07:00 – 11:30",
      note: "Sau chợ Hà Đông cũ, mặt phố Bà Triệu",
      area: "Hà Đông",
      image: "./assets/images/markets/cho-ha-dong.jpg",
      imageAlt: "Khu họp chợ thú cưng sáng sớm mặt phố Bà Triệu – Hà Đông",
      meetingTip: "Đi quanh dãy lồng thú cưng mặt phố Bà Triệu, ưu tiên chụp ảnh kín đáo nếu nghi ngờ.",
      lat: 20.9702,
      lng: 105.7778,
      mapsUrl: "https://www.google.com/maps?q=20.9702,105.7778",
    },
    {
      id: "cho-den-lu",
      pointId: "P13",
      name: "Phiên chợ Đền Lừ",
      lunarDays: [2, 7, 12, 17, 22, 27],
      hours: "06:00 – 12:00",
      note: "Hồ Đền Lừ, Hoàng Mai",
      area: "Hoàng Mai (gần tâm lạc)",
      image: "./assets/images/markets/cho-den-lu.jpg",
      imageAlt: "Ven đường công viên Hồ Đền Lừ – điểm họp phiên sáng sớm tại Hoàng Mai",
      meetingTip: "Đi sớm khung 06:30–09:00 ven đường công viên Hồ Đền Lừ và đầu Tam Trinh.",
      lat: 20.984988,
      lng: 105.855031,
      mapsUrl: "https://www.google.com/maps?q=20.984988,105.855031",
    },
    {
      id: "cho-mo",
      pointId: "P14",
      name: "Chợ Mơ mới (Kim Ngưu)",
      lunarDays: [2, 7, 12, 17, 22, 27],
      hours: "06:00 – 12:00",
      note: "Bờ sông Kim Ngưu / Minh Khai",
      area: "Hai Bà Trưng (sát Thanh Nhàn)",
      image: "./assets/images/markets/cho-mo.jpg",
      imageAlt: "Khu vực bờ sông Kim Ngưu – Chợ Mơ mới sát trục Thanh Nhàn",
      meetingTip: "Rà khu vực bờ sông Kim Ngưu – cầu Mai Động và dãy hàng trước cổng Chợ Mơ.",
      lat: 20.996903,
      lng: 105.850586,
      mapsUrl: "https://www.google.com/maps?q=20.996903,105.850586",
    },
  ];

  function getUpcomingMarkets(baseDate = new Date()) {
    // Normalize to Asia/Ho_Chi_Minh date components
    const vnParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .format(baseDate)
      .split("-")
      .map(Number);

    const startUtc = Date.UTC(vnParts[0], vnParts[1] - 1, vnParts[2]);
    const todayLunar = convertSolar2Lunar(vnParts[2], vnParts[1], vnParts[0], 7);

    const markets = MARKET_SCHEDULES.map((m) => {
      for (let offset = 0; offset <= 10; offset++) {
        const d = new Date(startUtc + offset * 86400000);
        const sd = d.getUTCDate();
        const sm = d.getUTCMonth() + 1;
        const sy = d.getUTCFullYear();
        const lunar = convertSolar2Lunar(sd, sm, sy, 7);
        if (m.lunarDays.includes(lunar.day)) {
          const dd = String(sd).padStart(2, "0");
          const mm = String(sm).padStart(2, "0");
          return {
            id: m.id,
            pointId: m.pointId,
            name: m.name,
            hours: m.hours,
            note: m.note,
            area: m.area,
            image: m.image || "",
            imageAlt: m.imageAlt || m.name,
            meetingTip: m.meetingTip,
            lat: m.lat,
            lng: m.lng,
            mapsUrl: m.mapsUrl,
            daysUntil: offset,
            solarLabel: `${dd}/${mm}`,
            fullSolarLabel: `${dd}/${mm}/${sy}`,
            lunarLabel: `${String(lunar.day).padStart(2, "0")}/${String(lunar.month).padStart(2, "0")} ÂL`,
          };
        }
      }
      return null;
    }).filter(Boolean);

    return { todayLunar, markets };
  }

  function buildSingleMarketZaloInvite(market, siteBaseUrl, contact) {
    if (!market) return "";
    const ownerPhone = (contact && contact.phoneDisplay) || "0348 260 064";
    const botUrl = String((contact && contact.zaloCommunityBotUrl) || "").trim();
    const ownerZalo = botUrl || (contact && contact.zaloUrl) || "https://zalo.me/0348260064";
    const cleanBase = String(siteBaseUrl || "").split("?")[0].split("#")[0];
    const joinLink = `${cleanBase}?join=${encodeURIComponent(market.id)}#cung-tim-tho`;
    const whenBadge =
      market.daysUntil === 0
        ? "HÔM NAY"
        : market.daysUntil === 1
          ? "NGÀY MAI"
          : `Trong ${market.daysUntil} ngày tới`;

    return [
      `🐾 [CÙNG RÀ TÌM BÉ CORGI THỎ] — ${market.name}`,
      `⏰ Thời gian (${whenBadge}): ${market.fullSolarLabel} (${market.lunarLabel}) · ${market.hours}`,
      `📍 Địa điểm: ${market.note} (${market.area})`,
      `🗺️ Mở Google Maps đi thẳng: ${market.mapsUrl}`,
      `🔎 Ghi chú nhận dạng: Corgi cái 7–8 tuổi, vàng trắng (không đen lưng), sọc trắng giữa trán, đuôi cụt (lúc lạc đeo đai ngực đỏ & rọ mõm hồng nhạt). Thấy bé xin KHÔNG CHẠY ĐUỔI — chụp ảnh & báo ngay!`,
      `🌐 Xem bản đồ & bấm tham gia: ${joinLink}`,
      `📞 Gọi / Zalo Hiếu: ${ownerPhone} (${ownerZalo})`,
    ].join("\n");
  }

  function buildAllMarketsZaloInvite(markets, siteBaseUrl, contact) {
    const ownerPhone = (contact && contact.phoneDisplay) || "0348 260 064";
    const botUrl = String((contact && contact.zaloCommunityBotUrl) || "").trim();
    const ownerZalo = botUrl || (contact && contact.zaloUrl) || "https://zalo.me/0348260064";
    const cleanBase = String(siteBaseUrl || "").split("?")[0].split("#")[0];
    const lines = [
      "🐾 [KÊU GỌI CÙNG ĐÓN CHỢ PHIÊN TÌM BÉ CORGI THỎ – HÀ NỘI]",
      "Nhờ anh chị/bạn bè tiện đường hoặc ở gần các điểm dưới đây ghé để ý giúp gia đình (xin KHÔNG chạy đuổi, chụp ảnh giữ tầm mắt và báo ngay Hiếu):",
      "",
    ];

    (markets || []).forEach((m, idx) => {
      const tag = m.daysUntil === 0 ? "HÔM NAY" : m.daysUntil === 1 ? "NGÀY MAI" : m.fullSolarLabel;
      lines.push(`${idx + 1}. ${m.name} — ${tag} (${m.lunarLabel}) · ${m.hours}`);
      lines.push(`   📍 ${m.note} | Maps: ${m.mapsUrl}`);
    });

    lines.push("");
    lines.push(`🌐 Bản đồ & các điểm áp phích: ${cleanBase}#cung-tim-tho`);
    lines.push(`📞 Gọi / Zalo Hiếu 24/24: ${ownerPhone} (${ownerZalo})`);
    return lines.join("\n");
  }

  global.ThoLunar = {
    MARKET_SCHEDULES,
    convertSolar2Lunar,
    getUpcomingMarkets,
    buildSingleMarketZaloInvite,
    buildAllMarketsZaloInvite,
  };
})(window);
