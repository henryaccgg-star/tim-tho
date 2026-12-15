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

  const CATEGORY_META = {
    TAM_LAC: { label: "Tâm lạc", color: "#D93829", radius: 10 },
    AP_PHICH: { label: "Áp phích", color: "#F06418", radius: 8 },
    DIEM_BAN: { label: "Nơi bán / Thú y", color: "#7C3AED", radius: 8 },
    THU_Y: { label: "Phòng khám Thú y", color: "#7C3AED", radius: 8 },
    CHO_PHIEN: { label: "Chợ phiên Âm lịch", color: "#9333EA", radius: 8 },
    TRUC_RA: { label: "Trục đã rà", color: "#2563EB", radius: 7 },
    MANH_MOI: { label: "Manh mối xác minh", color: "#059669", radius: 8 },
  };

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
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
    const L = global.L;
    map = L.map(containerId, { zoomControl: true }).setView([centerLat, centerLng], 13);

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);

    // Search priority radius circles (1.5km & 3km)
    L.circle([centerLat, centerLng], {
      radius: 1500,
      color: "#F06418",
      weight: 2,
      dashArray: "6 6",
      fillColor: "#F06418",
      fillOpacity: 0.06,
    }).addTo(map);

    L.circle([centerLat, centerLng], {
      radius: 3000,
      color: "#2563EB",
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
    allPoints.forEach((pt) => {
      if (!pt.hasCoords) return;

      // Always draw 150m poster coverage circles in coverageLayer for AP_PHICH
      if (pt.nhom === "AP_PHICH" || pt.nhom === "TAM_LAC") {
        L.circle([pt.lat, pt.lng], {
          radius: 150,
          color: "#16A34A",
          weight: 1.5,
          fillColor: "#22C55E",
          fillOpacity: 0.22,
        }).addTo(coverageLayer);
      }

      if (!matchesFilter(pt, activeFilter)) return;

      const meta = CATEGORY_META[pt.nhom] || CATEGORY_META.TRUC_RA;
      const marker = L.circleMarker([pt.lat, pt.lng], {
        radius: meta.radius,
        color: "#FFFFFF",
        weight: 2,
        fillColor: meta.color,
        fillOpacity: 0.95,
      });

      const gmapsUrl = `https://www.google.com/maps?q=${pt.lat},${pt.lng}`;
      const qtyHtml =
        pt.nhom === "AP_PHICH" && pt.soLuong > 1
          ? `<div><strong>Số lượng:</strong> ${pt.soLuong} tờ</div>`
          : "";

      const html = `
        <div style="min-width:210px;font-family:sans-serif;line-height:1.45;">
          <div style="font-size:11px;font-weight:800;color:${meta.color};text-transform:uppercase;">${escapeHtml(meta.label)}</div>
          <div style="font-weight:800;font-size:14px;color:#13294B;margin:2px 0 4px;">${escapeHtml(pt.tieuDe)}</div>
          <div style="font-size:12px;color:#4B5563;">📍 ${escapeHtml(pt.diaChi)}</div>
          <div style="font-size:12px;color:#4B5563;">🕒 ${escapeHtml(pt.thoiGian)} • <strong>${escapeHtml(pt.trangThai)}</strong></div>
          ${qtyHtml}
          <div style="font-size:12px;color:#374151;margin-top:4px;">${escapeHtml(pt.ghiChu)}</div>
          <a class="popup-btn" href="${gmapsUrl}" target="_blank" rel="noopener noreferrer">Mở Google Maps →</a>
        </div>
      `;

      marker.bindPopup(html);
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
  }

  function disableCoordinatePick() {
    pickCallback = null;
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
