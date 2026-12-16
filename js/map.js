/**
 * Leaflet Map controller: Open-source OSM HOT, OSM Germany & OSM France tiles
 * (100% free OpenStreetMap community tiles with automatic failover & layer switcher),
 * category filters, radius circles, 150m poster blank-zone overlay (?mode=team),
 * cute Corgi-paw origin marker, and click-to-pick GPS helper.
 */
(function (global) {
  let map = null;
  let markersLayer = null;
  let coverageLayer = null;
  let pickerMarker = null;
  let renderedMarkers = [];
  let allPoints = [];
  let activeFilter = "ALL";
  let pickCallback = null;

  function getTokenColor(varName, fallback) {
    if (!global.getComputedStyle || !document.documentElement) return fallback;
    const val = global.getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    return val || fallback;
  }

  function getCategoryMeta(group) {
    const pinOrigin = getTokenColor("--color-pin-origin", "#D93829");
    const pinPoster = getTokenColor("--color-pin-poster", "#F06418");
    const pinShop = getTokenColor("--color-pin-shop", "#7C3AED");
    const pinRoute = getTokenColor("--color-pin-route", "#2563EB");
    const pinClue = getTokenColor("--color-pin-clue", "#059669");

    const catalog = {
      TAM_LAC: { label: "Tâm lạc", color: pinOrigin, modifier: "origin", radius: 10 },
      AP_PHICH: { label: "Áp phích", color: pinPoster, modifier: "poster", radius: 8 },
      DIEM_BAN: { label: "Nơi bán / Thú y", color: pinShop, modifier: "shop", radius: 8 },
      THU_Y: { label: "Phòng khám Thú y", color: pinShop, modifier: "shop", radius: 8 },
      CHO_PHIEN: { label: "Chợ phiên Âm lịch", color: pinShop, modifier: "shop", radius: 8 },
      TRUC_RA: { label: "Trục đã rà", color: pinRoute, modifier: "route", radius: 7 },
      MANH_MOI: { label: "Manh mối xác minh", color: pinClue, modifier: "clue", radius: 8 },
    };

    return catalog[group] || catalog.TRUC_RA;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function buildPopupHtml(pt, meta) {
    const gmapsUrl = `https://www.google.com/maps?q=${encodeURIComponent(pt.lat)},${encodeURIComponent(pt.lng)}`;
    const qtyHtml =
      pt.nhom === "AP_PHICH" && pt.soLuong > 1
        ? `<div class="map-popup-meta"><strong>Số lượng:</strong> ${pt.soLuong} tờ</div>`
        : "";
    const noteHtml = pt.ghiChu
      ? `<div class="map-popup-note">${escapeHtml(pt.ghiChu)}</div>`
      : "";

    return `
      <div class="map-popup">
        <div class="map-popup-tag map-popup-tag--${escapeHtml(meta.modifier)}">${escapeHtml(meta.label)}</div>
        <div class="map-popup-title">${escapeHtml(pt.tieuDe)}</div>
        <div class="map-popup-meta">${escapeHtml(pt.diaChi)}</div>
        <div class="map-popup-meta">${escapeHtml(pt.thoiGian)} · <strong>${escapeHtml(pt.trangThai)}</strong></div>
        ${qtyHtml}
        ${noteHtml}
        <a class="map-popup-link" href="${gmapsUrl}" target="_blank" rel="noopener noreferrer">Mở Google Maps</a>
      </div>
    `;
  }

  function matchesFilter(point, filter) {
    if (filter === "ALL") return true;
    if (filter === "AP_PHICH") return point.nhom === "AP_PHICH";
    if (filter === "DIEM_BAN") {
      return point.nhom === "DIEM_BAN" || point.nhom === "THU_Y" || point.nhom === "CHO_PHIEN";
    }
    if (filter === "MANH_MOI") {
      return point.nhom === "TRUC_RA" || point.nhom === "MANH_MOI" || point.nhom === "TAM_LAC";
    }
    return true;
  }

  function init(containerId, centerLat, centerLng) {
    const container = document.getElementById(containerId);
    const L = global.L;
    if (!container || !L) return null;

    map = L.map(containerId, { zoomControl: true }).setView([centerLat, centerLng], 13);

    const osmHot = L.tileLayer("https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png", {
      subdomains: "abc",
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · HOT',
    });

    const osmDe = L.tileLayer("https://tile.openstreetmap.de/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> DE',
    });

    const osmFr = L.tileLayer("https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png", {
      subdomains: "abc",
      maxZoom: 20,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> France',
    });

    let hotLoaded = 0;
    let hotErrors = 0;
    let switchedFallback = false;
    osmHot.on("tileload", () => {
      hotLoaded += 1;
    });
    osmHot.on("tileerror", () => {
      hotErrors += 1;
      if (!switchedFallback && hotLoaded === 0 && hotErrors >= 3 && map.hasLayer(osmHot)) {
        switchedFallback = true;
        map.removeLayer(osmHot);
        osmDe.addTo(map);
      }
    });

    osmHot.addTo(map);

    L.control
      .layers(
        {
          "OpenStreetMap Rõ nét (HOT)": osmHot,
          "OpenStreetMap Chi tiết (DE)": osmDe,
          "OpenStreetMap Đường phố (FR)": osmFr,
        },
        null,
        { position: "topright", collapsed: true }
      )
      .addTo(map);

    const posterRingColor = getTokenColor("--color-pin-poster", "#F06418");
    const routeRingColor = getTokenColor("--color-pin-route", "#2563EB");

    // Search priority radius circles (1.5km & 3km)
    L.circle([centerLat, centerLng], {
      radius: 1500,
      color: posterRingColor,
      weight: 2,
      dashArray: "6 6",
      fillColor: posterRingColor,
      fillOpacity: 0.06,
    }).addTo(map);

    L.circle([centerLat, centerLng], {
      radius: 3000,
      color: routeRingColor,
      weight: 1.5,
      dashArray: "4 8",
      fillOpacity: 0,
    }).addTo(map);

    markersLayer = L.layerGroup().addTo(map);
    coverageLayer = L.layerGroup();

    map.on("click", (e) => {
      if (typeof pickCallback === "function") {
        setPickedCoord(e.latlng.lat, e.latlng.lng);
        pickCallback(e.latlng.lat, e.latlng.lng);
      }
    });

    return map;
  }

  function renderPoints(points) {
    allPoints = points || [];
    applyFilter(activeFilter);
  }

  function applyFilter(filter) {
    activeFilter = filter || "ALL";
    if (!markersLayer || !coverageLayer) return;

    markersLayer.clearLayers();
    coverageLayer.clearLayers();
    renderedMarkers = [];

    const L = global.L;
    const strokeColor = getTokenColor("--color-surface", "#FFFFFF");
    const coverageColor = getTokenColor("--color-pin-clue", "#059669");

    allPoints.forEach((pt) => {
      if (!pt.hasCoords) return;

      // Always draw 150m poster coverage circles in coverageLayer for AP_PHICH & TAM_LAC
      if (pt.nhom === "AP_PHICH" || pt.nhom === "TAM_LAC") {
        L.circle([pt.lat, pt.lng], {
          radius: 150,
          color: coverageColor,
          weight: 1.5,
          fillColor: coverageColor,
          fillOpacity: 0.2,
        }).addTo(coverageLayer);
      }

      if (!matchesFilter(pt, activeFilter)) return;

      const meta = getCategoryMeta(pt.nhom);
      let marker;
      if (pt.nhom === "TAM_LAC") {
        const originIcon = L.divIcon({
          className: "tho-origin-pin-wrap",
          html: '<div class="tho-origin-pin" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="6.5" cy="9" r="2.1"/><circle cx="10.2" cy="5.8" r="2.1"/><circle cx="14.5" cy="5.8" r="2.1"/><circle cx="18" cy="9" r="2.1"/><path d="M12 10.5c-3.1 0-5.4 2.2-5.4 4.8 0 1.9 1.3 3.2 2.9 3.2 1 0 1.7-.4 2.5-.4s1.5.4 2.5.4c1.6 0 2.9-1.3 2.9-3.2 0-2.6-2.3-4.8-5.4-4.8Z"/></svg></div>',
          iconSize: [36, 36],
          iconAnchor: [18, 18],
        });
        marker = L.marker([pt.lat, pt.lng], { icon: originIcon });
      } else {
        marker = L.circleMarker([pt.lat, pt.lng], {
          radius: meta.radius,
          color: strokeColor,
          weight: 2,
          fillColor: meta.color,
          fillOpacity: 0.95,
        });
      }

      marker.bindPopup(buildPopupHtml(pt, meta));
      marker.addTo(markersLayer);
      renderedMarkers.push({ pt, marker });
    });
  }

  function focusPointByCoords(lat, lng, zoomLevel = 15) {
    if (!map || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (activeFilter !== "ALL") {
      applyFilter("ALL");
      document.querySelectorAll(".pill[data-filter]").forEach((b) => {
        b.classList.toggle("active", b.dataset.filter === "ALL");
      });
    }
    const mapEl = document.getElementById("map");
    mapEl?.scrollIntoView({ behavior: "smooth", block: "center" });
    map.setView([lat, lng], zoomLevel, { animate: true });
    const target = renderedMarkers.find(
      (entry) =>
        Math.abs(entry.pt.lat - lat) < 0.0012 && Math.abs(entry.pt.lng - lng) < 0.0012
    );
    if (target?.marker) {
      target.marker.openPopup();
    }
  }

  function setPosterCoverageVisible(show) {
    if (!map || !coverageLayer) return;
    if (show) {
      coverageLayer.addTo(map);
    } else {
      map.removeLayer(coverageLayer);
    }
  }

  function enableCoordinatePick(cb) {
    pickCallback = cb;
    if (map) {
      map.getContainer().classList.add("is-picking");
    }
  }

  function disableCoordinatePick() {
    pickCallback = null;
    if (map) {
      map.getContainer().classList.remove("is-picking");
    }
  }

  function setPickedCoord(lat, lng) {
    if (!map) return;
    if (pickerMarker) {
      pickerMarker.setLatLng([lat, lng]);
    } else {
      pickerMarker = global.L.marker([lat, lng]).addTo(map);
    }
    map.panTo([lat, lng]);
  }

  function invalidateSize() {
    if (map) {
      setTimeout(() => map.invalidateSize(), 120);
    }
  }

  global.ThoMap = {
    init,
    renderPoints,
    applyFilter,
    setPosterCoverageVisible,
    enableCoordinatePick,
    disableCoordinatePick,
    setPickedCoord,
    focusPointByCoords,
    invalidateSize,
  };
})(window);
