/**
 * Leaflet Map controller: OSM tiles, category filters, radius circles,
 * 150m poster blank-zone overlay (?mode=team), and click-to-pick GPS helper.
 */
(function (global) {
  let map = null;
  let markersLayer = null;
  let coverageLayer = null;
  let pickerMarker = null;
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

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);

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
      const marker = L.circleMarker([pt.lat, pt.lng], {
        radius: meta.radius,
        color: strokeColor,
        weight: 2,
        fillColor: meta.color,
        fillOpacity: 0.95,
      });

      marker.bindPopup(buildPopupHtml(pt, meta));
      marker.addTo(markersLayer);
    });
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
    invalidateSize,
  };
})(window);
