// ==========================================
// SECTION 2 - DEKLARASI ELEMEN HTML
// ==========================================

const cityInput = document.getElementById("city");
const searchBtn = document.getElementById("searchBtn");
const message = document.getElementById("message");
const result = document.getElementById("weatherResult");
const searchResults = document.getElementById("searchResults");

let forecastData = [];

// Data untuk analisis dampak hujan
let selectedWilayahData = null;
let floodGeoJSONData = null;
let floodSpatialIndex = null;
let floodSpatialIndexSource = null;
let rainImpactCache = {
  wilayah: null,
  data: null,
  hasil: null,
};

// pengaman permintaan prakiraan
let forecastRequestId = 0;

// ==========================================
// SECTION 2 - PETA LOKASI (LEAFLET)
// ==========================================

// Koordinat awal Bandung, Jawa Barat
const initialLatitude = -6.9175;
const initialLongitude = 107.6191;

let weatherMap = null;
let weatherMarker = null;
let selectedRegionLayer = null;
let searchTimeout = null;
let floodLayer = null;
let floodLoading = false;
let floodLegend = null;
let floodLayerControl = null;

// ==========================================
// LOADING SCREEN SELURUH WEBSITE
// ==========================================

function createMapLoadingScreen() {
  if (document.getElementById("mapLoadingScreen")) return;

  const overlay = document.createElement("div");

  overlay.id = "mapLoadingScreen";
  overlay.innerHTML = `
    <div class="map-loading-card">

      <div class="map-loading-spinner"></div>

      <h2 id="mapLoadingTitle">Menyiapkan Peta...</h2>

      <p id="mapLoadingDescription">
        Sedang memuat data wilayah Jawa Barat.
        Mohon tunggu hingga proses selesai.
      </p>

      <div class="map-loading-list">

        <div class="map-loading-item" id="statusOSM">
          <span class="loading-indicator"></span>
          OpenStreetMap
        </div>

        <div class="map-loading-item" id="statusFlood">
          <span class="loading-indicator"></span>
          Data kerawanan banjir InaRISK
        </div>

        <div class="map-loading-item" id="statusBoundary">
          <span class="loading-indicator"></span>
          Batas kecamatan dan kabupaten/kota
        </div>

      </div>

      <button id="retryMapLoading" type="button" hidden>
        Muat Ulang Halaman
      </button>

    </div>
  `;

  overlay.id = "mapLoadingScreen";
  document.body.appendChild(overlay);

  document.body.style.overflow = "hidden";
}

// Memperbarui status setiap komponen
function updateMapLoadingStatus(elementId, status) {
  const element = document.getElementById(elementId);

  if (!element) return;

  const indicator = element.querySelector(".loading-indicator");

  element.classList.remove("loading", "loaded", "failed");
  element.classList.add(status);

  if (indicator) {
    if (status === "loaded") {
      indicator.textContent = "✓";
    } else if (status === "failed") {
      indicator.textContent = "!";
    } else {
      indicator.innerHTML = "";
    }
  }
}

// Menyelesaikan loading screen
function finishMapLoading(success, errorMessage = "") {
  const title = document.getElementById("mapLoadingTitle");
  const description = document.getElementById("mapLoadingDescription");
  const spinner = document.querySelector(".map-loading-spinner");
  const retryButton = document.getElementById("retryMapLoading");

  if (!title || !description) return;

  if (success) {
    title.textContent = "Peta Siap Digunakan!";
    description.textContent =
      "Seluruh data peta berhasil dimuat. Website sekarang dapat digunakan.";

    spinner.style.display = "none";

    setTimeout(() => {
      const overlay = document.getElementById("mapLoadingScreen");

      if (overlay) {
        overlay.remove();
        document.body.style.overflow = "";
      }
    }, 1200);
  } else {
    title.textContent = "Gagal Memuat Peta";
    description.textContent = errorMessage;

    spinner.style.display = "none";
    retryButton.hidden = false;

    retryButton.onclick = () => {
      window.location.reload();
    };
  }
}

// ==========================================
// STATUS PEMUATAN DATA KERAWANAN
// ==========================================

function setFloodMapStatus(status, message) {
  const mapElement = document.getElementById("weatherMap");
  if (!mapElement) return;

  let overlay = document.getElementById("floodLoadingOverlay");

  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "floodLoadingOverlay";
    overlay.className = "flood-loading-overlay";
    mapElement.appendChild(overlay);
  }

  if (status === "loading") {
    overlay.innerHTML = `
      <div class="flood-status-card">
        <div class="flood-spinner"></div>
        <h3>Memuat Data Kerawanan Banjir</h3>
        <p>${message}</p>
        <small>Mohon jangan mengoperasikan peta dahulu.</small>
      </div>
    `;

    overlay.style.display = "flex";
  }

  if (status === "success") {
    overlay.innerHTML = `
      <div class="flood-status-card success">
        <div class="flood-status-icon">✓</div>
        <h3>Peta Siap Digunakan!</h3>
        <p>${message}</p>
        <small>Anda sekarang dapat mengoperasikan peta.</small>
      </div>
    `;

    setTimeout(() => {
      overlay.style.display = "none";
    }, 4000);
  }

  if (status === "error") {
    overlay.innerHTML = `
      <div class="flood-status-card error">
        <div class="flood-status-icon">!</div>
        <h3>Gagal Memuat Data</h3>
        <p>${message}</p>
        <small>Silakan muat ulang halaman.</small>
      </div>
    `;

    overlay.style.display = "flex";
  }
}

// ==========================================
// MENGUNCI DAN MEMBUKA INTERAKSI PETA
// ==========================================

function setFloodMapInteraction(enabled) {
  if (!weatherMap) return;

  const handlers = [
    "dragging",
    "scrollWheelZoom",
    "doubleClickZoom",
    "touchZoom",
    "boxZoom",
    "keyboard",
  ];

  handlers.forEach((handler) => {
    if (weatherMap[handler]) {
      if (enabled) {
        weatherMap[handler].enable();
      } else {
        weatherMap[handler].disable();
      }
    }
  });

  const mapContainer = weatherMap.getContainer();

  mapContainer.style.pointerEvents = enabled ? "auto" : "none";
}

// Memperbarui posisi peta dan marker berdasarkan wilayah terpilih
function updateWeatherMap(latitude, longitude, placeName) {
  if (!weatherMap) {
    console.error("Peta belum diinisialisasi.");
    return;
  }

  // Memperbarui posisi tampilan peta
  weatherMap.setView([latitude, longitude], 10, {
    animate: true,
  });

  // Memperbarui marker lokasi
  if (weatherMarker) {
    weatherMarker.setLatLng([latitude, longitude]);
    weatherMarker.setPopupContent(placeName);
  } else {
    weatherMarker = L.marker([latitude, longitude]).addTo(weatherMap);
  }

  // Membuka popup marker
  weatherMarker.openPopup();

  // Memastikan ukuran peta diperbarui
  setTimeout(() => {
    weatherMap.invalidateSize();
  }, 300);
}

// ==========================================
// MEMUAT DATA KERAWANAN BANJIR INARISK
// ==========================================

function loadFloodData() {
  if (!weatherMap) {
    return Promise.reject(new Error("Peta belum diinisialisasi."));
  }

  if (floodLayer) {
    return Promise.resolve();
  }

  if (floodLoading) {
    return Promise.reject(new Error("Data kerawanan banjir sedang dimuat."));
  }

  floodLoading = true;

  return fetch("/static/Data/kerawanan_banjir_jabar.geojson")
    .then((response) => {
      if (!response.ok) {
        throw new Error("Gagal mengunduh data InaRISK.");
      }

      return response.json();
    })
    .then((data) => {
      if (!data.features || !Array.isArray(data.features)) {
        throw new Error("Format GeoJSON InaRISK tidak valid.");
      }

      // simpan data analisis dampak hujan
      floodGeoJSONData = data;

      const colors = {
        Rendah: "#2EAD72",
        Sedang: "#F2C94C",
        Tinggi: "#E05252",
      };

      floodLayer = L.geoJSON(data, {
        style: (feature) => {
          const color = colors[feature.properties.kelas] || "#64748B";

          return {
            color: color,
            fillColor: color,
            weight: 0.5,
            fillOpacity: 0.45,
          };
        },

        onEachFeature: (feature, layer) => {
          layer.bindPopup(`
            <strong>Kerawanan Banjir</strong><br>
            Kelas: ${feature.properties.kelas}
          `);
        },
      }).addTo(weatherMap);

      floodLayerControl = L.control
        .layers(
          null,
          {
            "Kerawanan Banjir InaRISK": floodLayer,
          },
          {
            collapsed: false,
          },
        )
        .addTo(weatherMap);

      floodLegend = L.control({
        position: "bottomright",
      });

      floodLegend.onAdd = function () {
        const div = L.DomUtil.create("div", "flood-legend");

        div.innerHTML = `
          <strong>Kerawanan Banjir</strong>
          <div><span style="background:#2EAD72"></span> Rendah</div>
          <div><span style="background:#F2C94C"></span> Sedang</div>
          <div><span style="background:#E05252"></span> Tinggi</div>
        `;

        return div;
      };

      floodLegend.addTo(weatherMap);

      console.log(
        "Data InaRISK berhasil dimuat:",
        data.features.length,
        "area",
      );

      updateMapLoadingStatus("statusFlood", "loaded");

      renderRainImpactAnalysis();
    })
    .catch((error) => {
      updateMapLoadingStatus("statusFlood", "failed");
      throw error;
    })
    .finally(() => {
      floodLoading = false;
    });
}
// TOMBOL PEMETAAN BANJIR

function addFloodLoadControl() {
  const floodControl = L.control({
    position: "topright",
  });

  floodControl.onAdd = function () {
    const container = L.DomUtil.create("div", "leaflet-bar");

    const button = L.DomUtil.create("button", "", container);

    button.type = "button";
    button.textContent = "Muat Data Kerawanan Banjir";
    button.style.padding = "8px 12px";
    button.style.border = "none";
    button.style.cursor = "pointer";
    button.style.background = "#ffffff";
    button.style.fontSize = "12px";

    L.DomEvent.disableClickPropagation(container);

    button.addEventListener("click", async () => {
      if (floodLayer || floodLoading) return;

      button.disabled = true;
      button.textContent = "Memuat data banjir...";

      try {
        await loadFloodData();

        button.textContent = "Data Banjir Berhasil Dimuat";
        button.style.cursor = "default";
      } catch (error) {
        console.error("Gagal memuat data banjir:", error);

        button.disabled = false;
        button.textContent = "Coba Muat Data Banjir Lagi";
      }
    });

    return container;
  };

  floodControl.addTo(weatherMap);
}

// ==========================================
// INISIALISASI PETA LEAFLET
// ==========================================

function initializeWeatherMap() {
  const mapElement = document.getElementById("weatherMap");

  if (!mapElement) {
    console.error("Elemen #weatherMap tidak ditemukan.");
    return;
  }

  if (typeof L === "undefined") {
    console.error("Leaflet belum berhasil dimuat.");
    return;
  }

  if (weatherMap) {
    weatherMap.invalidateSize();
    return;
  }

  createMapLoadingScreen();

  weatherMap = L.map("weatherMap", {
    zoomControl: true,
    dragging: false,
    scrollWheelZoom: false,
    doubleClickZoom: false,
    touchZoom: false,
    boxZoom: false,
    keyboard: false,
  }).setView([initialLatitude, initialLongitude], 8);

  // OpenStreetMap
  const osmLayer = L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    },
  );

  const osmReady = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error("OpenStreetMap terlalu lama dimuat."));
    }, 60000);

    osmLayer.once("load", () => {
      clearTimeout(timeout);

      updateMapLoadingStatus("statusOSM", "loaded");
      resolve();
    });

    osmLayer.addTo(weatherMap);
  });

  // Marker awal Bandung
  weatherMarker = L.marker([initialLatitude, initialLongitude])
    .addTo(weatherMap)
    .bindPopup("Wilayah Bandung, Jawa Barat");

  // Tombol untuk memuat data banjir secara manual
  addFloodLoadControl();

  // Batas kecamatan tetap dimuat pada tahap ini
  const boundaryReady = loadBatasKecamatan();

  // Data banjir TIDAK dimuat otomatis lagi
  Promise.all([osmReady, boundaryReady])
    .then(() => {
      console.log("Komponen utama peta berhasil dimuat.");

      setFloodMapInteraction(true);

      weatherMap.invalidateSize();

      finishMapLoading(true);
    })
    .catch((error) => {
      console.error("Proses pemuatan peta gagal:", error);

      setFloodMapInteraction(false);

      finishMapLoading(
        false,
        "Sebagian data peta gagal dimuat. Periksa koneksi internet atau database, kemudian muat ulang halaman.",
      );
    });

  console.log("Proses inisialisasi peta dimulai.");
}

// ==========================================
// MEMUAT BATAS ADMINISTRASI KECAMATAN
// ==========================================

let batasKecamatanLayer = null;

let boundaryRequestTimeout = null;
let boundaryRequestController = null;
let boundaryCache = new Map();
let boundaryMinZoom = 10;

function loadBatasKecamatan() {
  if (!weatherMap) return;

  // Membuat layer kosong untuk batas kecamatan
  if (!batasKecamatanLayer) {
    batasKecamatanLayer = L.geoJSON(null, {
      style: {
        color: "#0E7490",
        weight: 1,
        opacity: 0.8,
        fillColor: "#67E8F9",
        fillOpacity: 0.08,
      },

      onEachFeature: function (feature, layer) {
        const wilayah = feature.properties;

        layer.bindPopup(`
          <strong>${wilayah.nama_kecamatan}</strong><br>
          Kabupaten/Kota: ${wilayah.nama_kabupaten}<br>
          Provinsi: ${wilayah.nama_provinsi}
        `);
      },
    }).addTo(weatherMap);
  }

  async function updateBoundaryLayer() {
    clearTimeout(boundaryRequestTimeout);

    // Sembunyikan batas kecamatan jika zoom terlalu jauh
    if (weatherMap.getZoom() < boundaryMinZoom) {
      if (boundaryRequestController) {
        boundaryRequestController.abort();
        boundaryRequestController = null;
      }

      batasKecamatanLayer.clearLayers();
      return;
    }

    boundaryRequestTimeout = setTimeout(async () => {
      if (boundaryRequestController) {
        boundaryRequestController.abort();
      }

      const controller = new AbortController();
      boundaryRequestController = controller;

      const bounds = weatherMap.getBounds();

      const west = bounds.getWest();
      const south = bounds.getSouth();
      const east = bounds.getEast();
      const north = bounds.getNorth();

      const cacheKey = [
        west.toFixed(3),
        south.toFixed(3),
        east.toFixed(3),
        north.toFixed(3),
      ].join(",");

      try {
        let data = boundaryCache.get(cacheKey);

        if (!data) {
          const params = new URLSearchParams({
            west,
            south,
            east,
            north,
          });

          const response = await fetch(`/api/batas-kecamatan-area?${params}`, {
            signal: controller.signal,
          });

          if (!response.ok) {
            throw new Error("Gagal mengambil batas kecamatan.");
          }

          data = await response.json();

          if (!data.features || !Array.isArray(data.features)) {
            throw new Error("Format data batas kecamatan tidak valid.");
          }

          boundaryCache.set(cacheKey, data);

          // Membatasi jumlah cache maksimal 8 area
          if (boundaryCache.size > 8) {
            const oldestKey = boundaryCache.keys().next().value;
            boundaryCache.delete(oldestKey);
          }
        }

        if (controller.signal.aborted) return;

        batasKecamatanLayer.clearLayers();
        batasKecamatanLayer.addData(data);

        console.log("Batas kecamatan dimuat:", data.features.length, "wilayah");
      } catch (error) {
        if (error.name === "AbortError") return;

        console.error("Gagal memuat batas kecamatan:", error);
      } finally {
        if (boundaryRequestController === controller) {
          boundaryRequestController = null;
        }
      }
    }, 350);
  }

  // Memantau perubahan posisi dan zoom peta
  weatherMap.on("moveend zoomend", updateBoundaryLayer);

  // Memeriksa kondisi peta pertama kali
  updateBoundaryLayer();
}

// ==========================================
// SECTION 2 - DESKRIPSI CUACA
// ==========================================

function getWeatherDescription(code) {
  if (code === 0) return ["Cerah", "☀️"];

  if ([1, 2].includes(code)) {
    return ["Cerah berawan", "🌤️"];
  }

  if (code === 3) return ["Berawan", "☁️"];

  if ([45, 48].includes(code)) {
    return ["Berkabut", "🌫️"];
  }

  if ([51, 53, 55, 56, 57].includes(code)) {
    return ["Gerimis", "🌦️"];
  }

  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
    return ["Hujan", "🌧️"];
  }

  if ([71, 73, 75, 77, 85, 86].includes(code)) {
    return ["Salju", "❄️"];
  }

  if ([95, 96, 99].includes(code)) {
    return ["Badai petir", "⛈️"];
  }

  return ["Kondisi tidak diketahui", "🌥️"];
}

// ==========================================
// SECTION 2 - REKOMENDASI CUACA SAAT INI
// ==========================================

function getRecommendation(rain, code) {
  if ([95, 96, 99].includes(code)) {
    return "Waspadai petir dan cuaca buruk. Cari tempat berlindung yang aman dan ikuti peringatan resmi.";
  }

  if (rain >= 20) {
    return "Curah hujan terukur cukup tinggi. Pantau peringatan resmi, hindari daerah rawan banjir, dan siapkan langkah keselamatan.";
  }

  if (rain >= 5) {
    return "Hujan perlu diantisipasi. Periksa kondisi lingkungan dan pantau perubahan cuaca.";
  }

  if (rain > 0) {
    return "Ada hujan ringan. Bawa perlengkapan hujan dan berhati-hati saat bepergian.";
  }

  return "Curah hujan pada waktu data ini rendah. Kondisi tetap dapat berubah, jadi periksa prakiraan dan peringatan resmi.";
}

// ==========================================
// PENCARIAN KABUPATEN/KOTA DAN KECAMATAN
// ==========================================

// Mengambil hasil pencarian dari database

let searchRequestId = 0;

// Mengambil hasil pencarian dari database
async function searchWilayah(keyword) {
  const requestId = ++searchRequestId;

  if (!keyword || keyword.length < 2) {
    searchResults.hidden = true;
    searchResults.replaceChildren();
    return;
  }

  try {
    const response = await fetch(
      `/api/search-wilayah?q=${encodeURIComponent(keyword)}`,
    );

    if (!response.ok) {
      throw new Error("Gagal mengambil data wilayah.");
    }

    const data = await response.json();

    // Mengabaikan respons pencarian yang sudah kedaluwarsa
    if (requestId !== searchRequestId) return;

    displaySearchResults(data.results || []);
  } catch (error) {
    // Abaikan error dari permintaan pencarian lama
    if (requestId !== searchRequestId) return;

    console.error("Kesalahan pencarian wilayah:", error);

    searchResults.replaceChildren();

    const item = document.createElement("div");
    item.className = "search-result-item";
    item.textContent = "Gagal mengambil data wilayah.";

    searchResults.appendChild(item);
    searchResults.hidden = false;
  }
}

// Menampilkan daftar hasil pencarian
function displaySearchResults(wilayahList) {
  searchResults.replaceChildren();

  if (wilayahList.length === 0) {
    const item = document.createElement("div");
    item.className = "search-result-item";
    item.textContent = "Wilayah tidak ditemukan.";

    searchResults.appendChild(item);
    searchResults.hidden = false;
    return;
  }

  wilayahList.forEach((wilayah) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "search-result-item";

    const title = document.createElement("strong");
    const description = document.createElement("span");

    title.textContent = wilayah.nama;

    if (wilayah.tipe === "kecamatan") {
      description.textContent = `Kecamatan · ${wilayah.nama_kabupaten}, Jawa Barat`;
    } else {
      description.textContent = "Kabupaten/Kota · Jawa Barat";
    }

    button.appendChild(title);
    button.appendChild(description);

    button.addEventListener("click", () => {
      selectWilayah(wilayah);
    });

    searchResults.appendChild(button);
  });

  searchResults.hidden = false;
}

// Memilih wilayah dari daftar hasil pencarian
async function selectWilayah(wilayah) {
  searchResults.hidden = true;

  cityInput.value =
    wilayah.tipe === "kecamatan"
      ? `${wilayah.nama}, ${wilayah.nama_kabupaten}`
      : wilayah.nama;

  message.textContent = "Wilayah dipilih. Sedang mengambil data cuaca...";
  result.hidden = true;

  const latitude = Number(wilayah.latitude);
  const longitude = Number(wilayah.longitude);

  // Simpan wilayah dan koordinat yang sedang dipilih
  selectedWilayahData = {
    ...wilayah,
    latitude,
    longitude,
  };

  renderRainImpactAnalysis();

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    message.textContent = "Koordinat wilayah tidak tersedia.";
    return;
  }

  // Reset data prakiraan dari wilayah sebelumnya
  forecastData = [];

  const forecastChart = document.getElementById("forecastChart");

  if (forecastChart) {
    forecastChart.innerHTML = "<p>Sedang memuat prakiraan hujan...</p>";
  }

  // Simpan wilayah yang sedang dipilih
  selectedWilayahData = {
    ...wilayah,
    latitude,
    longitude,
  };

  renderRainImpactAnalysis();

  // Memperbarui tampilan peta
  updateWeatherMap(latitude, longitude, cityInput.value);

  // Menampilkan batas wilayah yang dipilih
  if (selectedRegionLayer) {
    weatherMap.removeLayer(selectedRegionLayer);
  }

  if (wilayah.geometry) {
    selectedRegionLayer = L.geoJSON(
      {
        type: "Feature",
        geometry: wilayah.geometry,
        properties: {},
      },
      {
        style: {
          color: "#F59E0B",
          weight: 3,
          fillColor: "#FBBF24",
          fillOpacity: 0.15,
        },
      },
    ).addTo(weatherMap);

    const bounds = selectedRegionLayer.getBounds();

    if (bounds.isValid()) {
      weatherMap.fitBounds(bounds, {
        padding: [20, 20],
        maxZoom: 12,
      });
    }
  }

  // Mengambil data cuaca berdasarkan koordinat wilayah
  await getWeatherByCoordinates(latitude, longitude, cityInput.value);
}

// ==========================================
// MENGAMBIL DATA CUACA BERDASARKAN KOORDINAT
// ==========================================

async function getWeatherByCoordinates(latitude, longitude, placeName) {
  searchBtn.disabled = true;

  try {
    const weatherUrl =
      "https://api.open-meteo.com/v1/forecast?" +
      new URLSearchParams({
        latitude: latitude,
        longitude: longitude,
        current:
          "temperature_2m,precipitation,rain,weather_code,wind_speed_10m",
        forecast_days: "1",
        timezone: "Asia/Jakarta",
      });

    const response = await fetch(weatherUrl);

    if (!response.ok) {
      throw new Error("Gagal mengambil data cuaca.");
    }

    const weatherData = await response.json();
    const current = weatherData.current;

    if (!current) {
      throw new Error("Data cuaca tidak tersedia.");
    }

    const [description, icon] = getWeatherDescription(current.weather_code);

    const rain = current.precipitation ?? 0;

    document.getElementById("cityName").textContent = placeName;

    document.getElementById("weatherDescription").textContent = description;

    document.getElementById("weatherIcon").textContent = icon;

    document.getElementById("rain").textContent = `${rain} mm`;

    document.getElementById("temperature").textContent =
      `${current.temperature_2m} °C`;

    document.getElementById("wind").textContent =
      `${current.wind_speed_10m} km/jam`;

    document.getElementById("recommendationText").textContent =
      getRecommendation(rain, current.weather_code);

    document.getElementById("dataTime").textContent =
      `Waktu data: ${current.time} (${weatherData.timezone}). Data cuaca dari Open-Meteo.`;

    message.textContent = "Data cuaca berhasil diambil.";
    result.hidden = false;

    // Mengambil prakiraan hujan 7 hari
    await getRainForecast(latitude, longitude);

    setTimeout(() => {
      if (weatherMap) {
        weatherMap.invalidateSize();
      }
    }, 300);
  } catch (error) {
    console.error("Kesalahan mengambil data cuaca:", error);

    message.textContent =
      error.message || "Terjadi kesalahan saat mengambil data cuaca.";

    result.hidden = true;
  } finally {
    searchBtn.disabled = false;
  }
}

// ==========================================
// SECTION 2 - PRAKIRAAN HUJAN 7 HARI
// ==========================================

async function getRainForecast(latitude, longitude) {
  const requestId = ++forecastRequestId;
  const url =
    "https://api.open-meteo.com/v1/forecast?" +
    new URLSearchParams({
      latitude: latitude,
      longitude: longitude,
      daily: "precipitation_sum",
      forecast_days: "7",
      timezone: "Asia/Jakarta",
    });

  const chart = document.getElementById("forecastChart");

  try {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error("Gagal mengambil data prakiraan.");
    }

    const data = await response.json();

    if (!data.daily || !data.daily.time) {
      throw new Error("Data prakiraan tidak tersedia.");
    }

    forecastData = data.daily.time.map((date, index) => ({
      date: date,
      rainfall: data.daily.precipitation_sum[index],
    }));

    displayRainForecast();
    renderRainImpactAnalysis();
  } catch (error) {
    console.error("Kesalahan prakiraan hujan:", error);

    if (chart) {
      chart.textContent = "Data prakiraan hujan belum dapat dimuat.";
    }
  }
}

// ==========================================
// ANALISIS DAMPAK HUJAN
// ==========================================

// Memeriksa apakah titik berada di dalam satu ring poligon
function isPointInRing(point, ring) {
  const [longitude, latitude] = point;
  let inside = false;

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];

    const intersects =
      yi > latitude !== yj > latitude &&
      longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi;

    if (intersects) {
      inside = !inside;
    }
  }

  return inside;
}

// Memeriksa titik di dalam Polygon, termasuk lubang poligon
function isPointInPolygon(point, polygon) {
  if (!polygon || polygon.length === 0) return false;

  const outerRing = polygon[0];

  if (!isPointInRing(point, outerRing)) {
    return false;
  }

  // Titik di dalam lubang poligon dianggap berada di luar
  for (let i = 1; i < polygon.length; i++) {
    if (isPointInRing(point, polygon[i])) {
      return false;
    }
  }

  return true;
}

// Memeriksa Polygon maupun MultiPolygon
function isPointInGeometry(point, geometry) {
  if (!geometry) return false;

  if (geometry.type === "Polygon") {
    return isPointInPolygon(point, geometry.coordinates);
  }

  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.some((polygon) =>
      isPointInPolygon(point, polygon),
    );
  }

  return false;
}

// Membuat bounding box dari koordinat GeoJSON
function getGeometryBounds(geometry) {
  const bounds = {
    minLng: Infinity,
    minLat: Infinity,
    maxLng: -Infinity,
    maxLat: -Infinity,
  };

  function scanCoordinates(coordinates) {
    if (!Array.isArray(coordinates)) return;

    if (
      coordinates.length >= 2 &&
      typeof coordinates[0] === "number" &&
      typeof coordinates[1] === "number"
    ) {
      const [lng, lat] = coordinates;

      bounds.minLng = Math.min(bounds.minLng, lng);
      bounds.maxLng = Math.max(bounds.maxLng, lng);
      bounds.minLat = Math.min(bounds.minLat, lat);
      bounds.maxLat = Math.max(bounds.maxLat, lat);

      return;
    }

    coordinates.forEach(scanCoordinates);
  }

  scanCoordinates(geometry.coordinates);

  return bounds;
}

// Memeriksa apakah titik berada dalam bounding box
function isPointInBounds(point, bounds) {
  const [lng, lat] = point;

  return (
    lng >= bounds.minLng &&
    lng <= bounds.maxLng &&
    lat >= bounds.minLat &&
    lat <= bounds.maxLat
  );
}

// Menghitung distribusi kelas kerawanan berdasarkan luas irisan

function findFloodClass() {
  if (
    typeof turf === "undefined" ||
    typeof RBush === "undefined" ||
    !floodGeoJSONData?.features ||
    !selectedWilayahData?.geometry
  ) {
    return null;
  }

  // 1. Membuat spatial index hanya ketika sumber data berubah
  if (floodSpatialIndexSource !== floodGeoJSONData) {
    const tree = new RBush();

    const items = [];

    floodGeoJSONData.features.forEach((feature) => {
      if (
        !feature.geometry ||
        !["Rendah", "Sedang", "Tinggi"].includes(feature.properties?.kelas)
      ) {
        return;
      }

      try {
        const bounds = turf.bbox(feature);

        items.push({
          minX: bounds[0],
          minY: bounds[1],
          maxX: bounds[2],
          maxY: bounds[3],
          feature,
        });
      } catch (error) {
        console.warn("Gagal membuat indeks poligon:", error);
      }
    });

    tree.load(items);

    floodSpatialIndex = tree;
    floodSpatialIndexSource = floodGeoJSONData;
  }

  // 2. Menghitung luas kecamatan
  const wilayah = turf.feature(selectedWilayahData.geometry);
  const wilayahBounds = turf.bbox(wilayah);
  const totalLuas = turf.area(wilayah);

  if (!Number.isFinite(totalLuas) || totalLuas <= 0) {
    return null;
  }

  const kelasArea = {
    Rendah: 0,
    Sedang: 0,
    Tinggi: 0,
  };

  let jumlahIrisan = 0;

  // 3. Mengambil kandidat melalui spatial index
  const kandidat = floodSpatialIndex.search({
    minX: wilayahBounds[0],
    minY: wilayahBounds[1],
    maxX: wilayahBounds[2],
    maxY: wilayahBounds[3],
  });

  // 4. Menghitung irisan poligon
  kandidat.forEach((item) => {
    const kelas = item.feature.properties.kelas;

    try {
      const intersection = turf.intersect(
        turf.featureCollection([wilayah, item.feature]),
      );

      if (!intersection) return;

      const luasIrisan = turf.area(intersection);

      if (Number.isFinite(luasIrisan) && luasIrisan > 0) {
        kelasArea[kelas] += luasIrisan;
        jumlahIrisan++;
      }
    } catch (error) {
      console.warn("Gagal menghitung irisan poligon:", error);
    }
  });

  // 5. Menghitung luas total terpetakan
  const luasTerpetakan = Object.values(kelasArea).reduce(
    (total, luas) => total + luas,
    0,
  );

  const persentase = {
    Rendah: 0,
    Sedang: 0,
    Tinggi: 0,
  };

  if (luasTerpetakan <= 0) {
    return {
      tersedia: false,
      totalLuas,
      luasTerpetakan: 0,
      cakupan: 0,
      jumlahIrisan: 0,
      luasKelas: kelasArea,
      persentase,
      kelasDominan: null,
    };
  }

  Object.entries(kelasArea).forEach(([kelas, luas]) => {
    persentase[kelas] = (luas / luasTerpetakan) * 100;
  });

  const kelasDominan = Object.entries(kelasArea).sort(
    (a, b) => b[1] - a[1],
  )[0][0];

  return {
    tersedia: true,
    totalLuas,
    luasTerpetakan,

    // Membatasi nilai tampilan agar tidak melebihi 100%
    cakupan: Math.min(100, (luasTerpetakan / totalLuas) * 100),

    jumlahIrisan,
    luasKelas: kelasArea,
    persentase,
    kelasDominan,
  };
}

// ==========================================
// MENAMPILKAN GRAFIK PRAKIRAAN 7 HARI
// ==========================================

function displayRainForecast() {
  const chart = document.getElementById("forecastChart");

  if (!chart || forecastData.length === 0) return;

  const maxRain = Math.max(
    ...forecastData.map((item) => item.rainfall ?? 0),
    1,
  );

  chart.innerHTML = forecastData
    .map((item, index) => {
      const rainfall = item.rainfall ?? 0;
      const height = (rainfall / maxRain) * 100;

      const date = new Date(item.date + "T00:00:00");

      const dayName = date.toLocaleDateString("id-ID", {
        weekday: "short",
      });

      return `
        <div class="forecast-day"
             onclick="selectForecast(${index})">

          <div class="forecast-bar-wrapper">
            <div class="forecast-bar"
                 style="height: ${height}%">
            </div>
          </div>

          <strong>${dayName}</strong>
          <span>${rainfall} mm</span>

        </div>
      `;
    })
    .join("");

  selectForecast(0);
}

// ==========================================
// MEMPERBARUI ANALISIS DAMPAK HUJAN
// ==========================================

function renderRainImpactAnalysis() {
  const floodClassElement = document.getElementById("impactFloodClass");
  const floodDescriptionElement = document.getElementById(
    "impactFloodDescription",
  );
  const maxRainElement = document.getElementById("impactMaxRain");
  const maxRainDateElement = document.getElementById("impactMaxRainDate");
  const interpretationElement = document.getElementById("impactInterpretation");

  // Pastikan seluruh elemen HTML tersedia
  if (
    !floodClassElement ||
    !floodDescriptionElement ||
    !maxRainElement ||
    !maxRainDateElement ||
    !interpretationElement
  ) {
    console.warn("Elemen analisis dampak hujan tidak ditemukan.");
    return;
  }

  // ======================================
  // A. ANALISIS PRAKIRAAN HUJAN
  // ======================================

  const validForecast = Array.isArray(forecastData)
    ? forecastData.filter(
        (item) =>
          item.rainfall !== null && Number.isFinite(Number(item.rainfall)),
      )
    : [];

  if (validForecast.length > 0) {
    const highestForecast = validForecast.reduce((highest, item) =>
      Number(item.rainfall) > Number(highest.rainfall) ? item : highest,
    );

    const maxRain = Number(highestForecast.rainfall);

    maxRainElement.textContent = `${maxRain.toFixed(1)} mm`;

    maxRainDateElement.textContent = `Diperkirakan pada ${new Date(
      highestForecast.date + "T00:00:00",
    ).toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
    })}`;
  } else {
    maxRainElement.textContent = "-";
    maxRainDateElement.textContent = "Data prakiraan hujan belum tersedia.";
  }

  // ======================================
  // B. MEMERIKSA WILAYAH TERPILIH
  // ======================================

  if (!selectedWilayahData?.geometry) {
    floodClassElement.textContent = "Belum tersedia";

    floodDescriptionElement.textContent =
      "Pilih wilayah terlebih dahulu untuk melihat kerawanan banjir.";

    interpretationElement.textContent =
      "Pilih wilayah untuk menampilkan analisis dampak hujan.";

    return;
  }

  // ======================================
  // C. MEMERIKSA DATA INARISK
  // ======================================

  if (!floodGeoJSONData?.features) {
    floodClassElement.textContent = "Belum dimuat";

    floodDescriptionElement.textContent =
      "Data kerawanan banjir InaRISK belum dimuat.";

    interpretationElement.textContent =
      "Prakiraan hujan tersedia, tetapi analisis kerawanan banjir belum dapat dilakukan.";

    return;
  }

  // ======================================
  // D. MENGAMBIL HASIL ANALISIS
  // ======================================

  let hasilAnalisis;

  const cacheValid =
    rainImpactCache.wilayah === selectedWilayahData &&
    rainImpactCache.data === floodGeoJSONData;

  if (cacheValid) {
    hasilAnalisis = rainImpactCache.hasil;
  } else {
    hasilAnalisis = findFloodClass();

    rainImpactCache = {
      wilayah: selectedWilayahData,
      data: floodGeoJSONData,
      hasil: hasilAnalisis,
    };
  }

  // ======================================
  // E. MEMERIKSA HASIL ANALISIS
  // ======================================

  if (!hasilAnalisis || !hasilAnalisis.tersedia) {
    floodClassElement.textContent = "Tidak tersedia";

    floodDescriptionElement.textContent =
      "Tidak ditemukan area InaRISK yang beririsan dengan wilayah terpilih.";

    interpretationElement.textContent =
      "Data kerawanan banjir belum tersedia untuk wilayah ini. Kondisi tersebut tidak berarti wilayah bebas dari risiko banjir.";

    return;
  }

  const { kelasDominan, cakupan, persentase } = hasilAnalisis;

  const cakupanAman = Math.max(0, Math.min(100, cakupan));

  // ======================================
  // F. MENAMPILKAN KELAS KERAWANAN
  // ======================================

  if (cakupanAman < 10) {
    floodClassElement.textContent = "Data terbatas";

    floodDescriptionElement.textContent =
      `Cakupan data InaRISK hanya ${cakupanAman.toFixed(2)}%. ` +
      `Kelas dominan pada area yang terpetakan adalah ${kelasDominan}. ` +
      "Hasil ini belum mewakili keseluruhan wilayah.";
  } else {
    floodClassElement.textContent = kelasDominan;

    floodDescriptionElement.textContent =
      `Distribusi pada area terpetakan: ` +
      `Rendah ${persentase.Rendah.toFixed(2)}%, ` +
      `Sedang ${persentase.Sedang.toFixed(2)}%, ` +
      `Tinggi ${persentase.Tinggi.toFixed(2)}%.`;
  }

  // ======================================
  // G. INFORMASI CAKUPAN DATA
  // ======================================

  if (cakupanAman < 90) {
    floodDescriptionElement.textContent +=
      ` Cakupan pemetaan ${cakupanAman.toFixed(2)}%; ` +
      "sebagian wilayah belum terpetakan.";
  } else {
    floodDescriptionElement.textContent += ` Cakupan pemetaan ${cakupanAman.toFixed(2)}%.`;
  }

  // ======================================
  // H. INTERPRETASI DAMPAK HUJAN
  // ======================================

  const namaWilayah =
    selectedWilayahData.nama ||
    selectedWilayahData.nama_kecamatan ||
    "wilayah terpilih";

  let interpretasi =
    `Analisis untuk ${namaWilayah} menunjukkan kelas dominan ` +
    `${kelasDominan} pada area yang berhasil dipetakan. `;

  if (cakupanAman < 10) {
    interpretasi +=
      "Namun, cakupan data terlalu rendah untuk mewakili kondisi seluruh wilayah. ";
  } else if (cakupanAman < 90) {
    interpretasi +=
      "Hasil perlu ditafsirkan dengan memperhatikan area yang belum terpetakan. ";
  } else {
    interpretasi +=
      "Cakupan data tergolong tinggi, tetapi belum sepenuhnya mencakup wilayah. ";
  }

  if (validForecast.length > 0) {
    interpretasi +=
      `Prakiraan curah hujan harian tertinggi dalam tujuh hari ke depan ` +
      `adalah ${Number(
        validForecast.reduce((highest, item) =>
          Number(item.rainfall) > Number(highest.rainfall) ? item : highest,
        ).rainfall,
      ).toFixed(1)} mm.`;
  } else {
    interpretasi +=
      "Data prakiraan hujan belum tersedia untuk mendukung analisis.";
  }

  interpretationElement.textContent = interpretasi;
}

// ==========================================
// REKOMENDASI KESIAPSIAGAAN PRAKIRAAN
// ==========================================

function getForecastRecommendation(rainfall) {
  if (rainfall === null || rainfall === undefined) {
    return "Data curah hujan tidak tersedia.";
  }

  if (rainfall === 0) {
    return "Tidak ada hujan yang diperkirakan. Tetap perhatikan perubahan cuaca.";
  }

  if (rainfall < 5) {
    return "Potensi hujan relatif rendah. Siapkan perlengkapan hujan jika beraktivitas di luar.";
  }

  if (rainfall < 20) {
    return "Curah hujan mulai meningkat. Periksa kondisi saluran air dan waspadai genangan.";
  }

  if (rainfall < 50) {
    return "Curah hujan cukup tinggi. Periksa drainase dan tingkatkan kewaspadaan terhadap genangan.";
  }

  return "Akumulasi hujan diperkirakan sangat tinggi. Tingkatkan kewaspadaan terhadap potensi banjir dan pantau informasi resmi.";
}

// ==========================================
// DETAIL PRAKIRAAN BERDASARKAN HARI
// ==========================================

function selectForecast(index) {
  const item = forecastData[index];

  if (!item) return;

  const date = new Date(item.date + "T00:00:00");

  const formattedDate = date.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const rainfall = item.rainfall;

  document.getElementById("forecastDetail").innerHTML = `
    <h4>${formattedDate}</h4>
    <p>Perkiraan akumulasi curah hujan:</p>
    <strong>${rainfall ?? "Tidak tersedia"} mm/hari</strong>
  `;

  document.getElementById("forecastRecommendation").textContent =
    getForecastRecommendation(rainfall);

  document.querySelectorAll(".forecast-day").forEach((day, i) => {
    day.classList.toggle("active", i === index);
  });
}

// ==========================================
// EVENT LISTENER PENCARIAN WILAYAH
// ==========================================

// Pencarian otomatis ketika pengguna mengetik
cityInput.addEventListener("input", () => {
  clearTimeout(searchTimeout);

  const keyword = cityInput.value.trim();

  searchTimeout = setTimeout(() => {
    searchWilayah(keyword);
  }, 400);
});

// Tombol Cari Lokasi
searchBtn.addEventListener("click", () => {
  const keyword = cityInput.value.trim();

  if (!keyword) {
    message.textContent = "Masukkan nama wilayah terlebih dahulu.";
    return;
  }

  searchWilayah(keyword);
});

// Menekan Enter untuk mencari
cityInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();

    const firstResult = searchResults.querySelector(".search-result-item");

    if (!searchResults.hidden && firstResult) {
      firstResult.click();
    } else {
      searchWilayah(cityInput.value.trim());
    }
  }

  if (event.key === "Escape") {
    searchResults.hidden = true;
  }
});

// Menutup daftar hasil ketika klik di luar pencarian
document.addEventListener("click", (event) => {
  if (!event.target.closest(".search-box")) {
    searchResults.hidden = true;
  }
});

// ==========================================
// MENJALANKAN PETA SAAT HALAMAN DIBUKA
// ==========================================

initializeWeatherMap();

// ==========================================
// KALKULATOR PEMANFAATAN AIR HUJAN
// ==========================================

const rainfallInput = document.getElementById("rainfallInput");
const roofInput = document.getElementById("roofInput");
const peopleInput = document.getElementById("peopleInput");
const reserveInput = document.getElementById("reserveInput");

let roofCoefficient = 0.9;

// Format angka Indonesia
function formatNumber(number) {
  return Math.round(number).toLocaleString("id-ID");
}

// Menghitung seluruh hasil kalkulator
function calculateRainwater() {
  if (!rainfallInput || !roofInput || !peopleInput || !reserveInput) return;

  const rainfall = Number(rainfallInput.value);
  const roofArea = Number(roofInput.value);
  const people = Number(peopleInput.value);
  const reserveDays = Number(reserveInput.value);

  // Menghitung kebutuhan air per orang per hari
  const selectedUsage = document.querySelectorAll(".water-usage:checked");

  let dailyUsagePerPerson = 0;

  selectedUsage.forEach((item) => {
    dailyUsagePerPerson += Number(item.value);
  });

  // Estimasi air hujan tertampung
  const monthlyWater = rainfall * roofArea * roofCoefficient;

  // Kebutuhan air seluruh penghuni
  const dailyDemand = dailyUsagePerPerson * people;

  const monthlyDemand = dailyDemand * 30;

  // Persentase pemenuhan kebutuhan
  const coverage =
    monthlyDemand > 0 ? Math.min((monthlyWater / monthlyDemand) * 100, 100) : 0;

  // Rekomendasi kapasitas tangki
  const requiredTank = dailyDemand * reserveDays;

  const recommendedTank =
    requiredTank > 0 ? Math.ceil(requiredTank / 500) * 500 : 0;

  // Menghitung kelebihan air
  const excessWater = Math.max(monthlyWater - monthlyDemand, 0);

  // Memperbarui nilai input
  document.getElementById("rainValue").textContent = `${rainfall} mm`;

  document.getElementById("roofValue").textContent = `${roofArea} m²`;

  document.getElementById("peopleValue").textContent = `${people} orang`;

  document.getElementById("reserveValue").textContent = `${reserveDays} hari`;

  document.getElementById("dailyUsage").textContent =
    `${dailyUsagePerPerson} L per orang per hari`;

  // Memperbarui hasil
  document.getElementById("waterVolume").textContent =
    formatNumber(monthlyWater);

  document.getElementById("coverageValue").textContent =
    `${Math.round(coverage)}%`;

  document.getElementById("tankVolume").textContent =
    formatNumber(recommendedTank);

  document.getElementById("tankCubic").textContent =
    `${(recommendedTank / 1000).toLocaleString("id-ID")} m³`;

  document.getElementById("tankDrum").textContent = `${(
    recommendedTank / 200
  ).toLocaleString("id-ID", {
    maximumFractionDigits: 1,
  })} drum`;

  // Deskripsi pemenuhan kebutuhan
  let coverageDescription = "";

  if (monthlyDemand === 0) {
    coverageDescription =
      "Pilih setidaknya satu jenis pemakaian air untuk menghitung kebutuhan.";
  } else if (coverage >= 100) {
    coverageDescription =
      "Estimasi air hujan mencukupi kebutuhan nonkonsumsi bulanan berdasarkan pilihan Anda.";
  } else {
    coverageDescription = `Estimasi air hujan dapat memenuhi sekitar ${Math.round(coverage)}% kebutuhan nonkonsumsi bulanan.`;
  }

  document.getElementById("coverageDescription").textContent =
    coverageDescription;

  // Deskripsi kapasitas tangki
  document.getElementById("tankDescription").textContent =
    `Kapasitas dihitung untuk ${people} orang dengan kebutuhan ${dailyUsagePerPerson} liter per orang per hari selama ${reserveDays} hari.`;

  // Rekomendasi kelebihan air
  const overflowNote = document.getElementById("overflowNote");

  if (excessWater > 0) {
    overflowNote.textContent =
      "Estimasi pasokan bulanan melebihi kebutuhan yang dipilih. Sediakan saluran luapan dari tangki menuju sumur resapan atau area biopori.";
  } else {
    overflowNote.textContent =
      "Pasokan air hujan diperkirakan belum memenuhi seluruh kebutuhan. Gunakan sumber air alternatif dan tetap sediakan saluran luapan tangki.";
  }
}

// ==========================================
// PILIHAN CURAH HUJAN
// ==========================================

document.querySelectorAll("#rainOptions button").forEach((button) => {
  button.addEventListener("click", () => {
    document
      .querySelectorAll("#rainOptions button")
      .forEach((item) => item.classList.remove("selected"));

    button.classList.add("selected");

    rainfallInput.value = button.dataset.rain;

    calculateRainwater();
  });
});

// ==========================================
// PILIHAN BAHAN ATAP
// ==========================================

document.querySelectorAll("#roofOptions button").forEach((button) => {
  button.addEventListener("click", () => {
    document
      .querySelectorAll("#roofOptions button")
      .forEach((item) => item.classList.remove("selected"));

    button.classList.add("selected");

    roofCoefficient = Number(button.dataset.coefficient);

    calculateRainwater();
  });
});

// ==========================================
// EVENT INPUT SLIDER
// ==========================================

[rainfallInput, roofInput, peopleInput, reserveInput].forEach((input) => {
  input.addEventListener("input", () => {
    // Jika curah hujan digeser manual,
    // hapus status pilihan kategori.
    if (input === rainfallInput) {
      document
        .querySelectorAll("#rainOptions button")
        .forEach((button) => button.classList.remove("selected"));
    }

    calculateRainwater();
  });
});

// ==========================================
// EVENT CHECKBOX PEMAKAIAN AIR
// ==========================================

document.querySelectorAll(".water-usage").forEach((checkbox) => {
  checkbox.addEventListener("change", calculateRainwater);
});

// ==========================================
// PERHITUNGAN AWAL
// ==========================================

calculateRainwater();

// ==========================================
// EDUKASI - INTERAKSI 4 TAHAPAN
// ==========================================

const educationContent = [
  {
    title: "Tips langkah tangkap",
    tips: [
      "Pastikan atap tidak mengandung bahan berbahaya.",
      "Bersihkan talang secara berkala dari daun dan kotoran.",
      "Periksa kemiringan talang agar air mengalir menuju penampungan.",
    ],
    warning:
      "Talang yang tersumbat atau atap yang kotor dapat membawa sampah dan kontaminan ke dalam air tampungan.",
  },
  {
    title: "Tips langkah saring",
    tips: [
      "Pasang saringan untuk menahan daun dan kotoran berukuran besar.",
      "Buang aliran air hujan pertama setelah periode kering (first flush).",
      "Bersihkan saringan secara berkala agar aliran air tidak terhambat.",
    ],
    warning:
      "Saringan daun saja tidak cukup untuk menjadikan air hujan aman diminum. Kontaminan mikroorganisme dan zat kimia masih mungkin ada.",
  },
  {
    title: "Tips langkah simpan",
    tips: [
      "Gunakan tangki yang tertutup dan tidak tembus cahaya.",
      "Pastikan lubang masuk dan ventilasi terlindungi dari nyamuk.",
      "Bersihkan tangki dan periksa kondisinya secara berkala.",
    ],
    warning:
      "Tangki yang terbuka atau jarang dibersihkan dapat menjadi tempat berkembangnya nyamuk dan menyebabkan kualitas air menurun.",
  },
  {
    title: "Tips langkah gunakan",
    tips: [
      "Dahulukan pemakaian air hujan lama sebelum menambah yang baru.",
      "Beri tanda pada keran bahwa air ini bukan air minum.",
      "Alirkan luapan ke sumur resapan atau biopori.",
    ],
    warning:
      "Meminum air hujan tampungan tanpa pengolahan dan pengujian kualitas yang sesuai dapat membahayakan kesehatan.",
  },
];

const educationSteps = document.querySelectorAll(".education-step");

educationSteps.forEach((step) => {
  step.addEventListener("click", () => {
    const index = Number(step.dataset.step);
    const content = educationContent[index];

    if (!content) return;

    // Mengubah kartu aktif
    educationSteps.forEach((item) => {
      item.classList.remove("active");
    });

    step.classList.add("active");

    // Mengubah judul tips
    document.getElementById("educationTipsTitle").textContent = content.title;

    // Mengubah daftar tips
    const tipsList = document.getElementById("educationTips");

    tipsList.innerHTML = content.tips.map((tip) => `<li>${tip}</li>`).join("");

    // Mengubah peringatan
    document.getElementById("educationWarning").textContent = content.warning;
  });
});

// ==========================================
// KUALITAS AIR - PILIHAN PENGGUNAAN
// ==========================================

const waterTreatmentData = [
  {
    title: "Untuk: Siram tanaman dan cuci lantai",
    steps: [
      {
        name: "First flush diverter",
        description: "Membuang aliran air hujan pertama yang membilas atap.",
      },
      {
        name: "Saringan kasar",
        description: "Menahan daun, ranting, dan kotoran berukuran besar.",
      },
    ],
    warning:
      "Pastikan air tidak tercampur bahan kimia atau limbah. Kebutuhan tertentu seperti tanaman pangan perlu memperhatikan kualitas air.",
  },
  {
    title: "Untuk: Toilet dan cuci pakaian",
    steps: [
      {
        name: "First flush diverter",
        description: "Membuang aliran air hujan pertama dari atap.",
      },
      {
        name: "Saringan kasar",
        description: "Menahan daun dan kotoran berukuran besar.",
      },
      {
        name: "Pengendapan",
        description: "Mengurangi partikel tersuspensi yang terbawa air.",
      },
      {
        name: "Filter pasir",
        description:
          "Membantu mengurangi partikel halus agar air lebih jernih.",
      },
    ],
    warning:
      "Air untuk toilet dan mencuci tetap perlu dijaga kualitasnya. Pisahkan jaringan air hujan dari jaringan air minum.",
  },
  {
    title: "Untuk: Mandi",
    steps: [
      {
        name: "First flush diverter",
        description: "Membuang aliran air hujan pertama dari atap.",
      },
      {
        name: "Saringan kasar",
        description: "Menahan daun, ranting, dan kotoran.",
      },
      {
        name: "Pengendapan dan filtrasi",
        description: "Mengurangi partikel dan kotoran dalam air.",
      },
      {
        name: "Disinfeksi",
        description:
          "Mengendalikan mikroorganisme menggunakan metode yang sesuai.",
      },
    ],
    warning:
      "Air untuk mandi harus memenuhi persyaratan kualitas yang sesuai. Filtrasi dan disinfeksi perlu dirancang serta dipantau dengan benar.",
  },
  {
    title: "Untuk: Minum dan memasak",
    steps: [
      {
        name: "First flush diverter",
        description: "Membuang aliran air hujan pertama yang membilas atap.",
      },
      {
        name: "Saringan kasar",
        description: "Menahan daun, ranting, dan kotoran berukuran besar.",
      },
      {
        name: "Pengendapan",
        description: "Mengurangi partikel yang mengendap di dasar wadah.",
      },
      {
        name: "Filter pasir dan karbon aktif",
        description: "Membantu mengurangi partikel, bau, dan zat tertentu.",
      },
      {
        name: "Disinfeksi",
        description:
          "Mengendalikan mikroorganisme melalui metode pengolahan yang sesuai.",
      },
    ],
    warning:
      "Air untuk konsumsi wajib memenuhi standar air minum dan diuji kualitasnya. Konsultasikan pengolahan dengan pihak kesehatan atau laboratorium yang berwenang.",
  },
];

// Mengambil elemen HTML
const waterPurposeButtons = document.querySelectorAll(".water-purpose");
const treatmentSubtitle = document.getElementById("treatmentSubtitle");
const treatmentList = document.getElementById("treatmentList");
const treatmentWarning = document.getElementById("treatmentWarning");

// Mengubah tampilan pengolahan air
function selectWaterPurpose(index) {
  const selected = waterTreatmentData[index];

  if (!selected) return;

  // Mengubah kartu aktif
  waterPurposeButtons.forEach((button) => {
    button.classList.remove("active");
  });

  waterPurposeButtons[index].classList.add("active");

  // Mengubah judul
  treatmentSubtitle.textContent = selected.title;

  // Menampilkan tahapan pengolahan
  treatmentList.innerHTML = selected.steps
    .map(
      (step, i) => `
        <div class="treatment-item">
          <span>${i + 1}</span>
          <div>
            <strong>${step.name}</strong>
            <p>${step.description}</p>
          </div>
        </div>
      `,
    )
    .join("");

  // Mengubah catatan keselamatan
  treatmentWarning.textContent = selected.warning;
}

// Event listener pilihan penggunaan
waterPurposeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const index = Number(button.dataset.purpose);
    selectWaterPurpose(index);
  });
});

// Pilihan awal: Minum dan memasak
selectWaterPurpose(3);

// ==========================================
// SECTION - REKOMENDASI LOKASI RESAPAN
// ==========================================

const resapanLuas = document.getElementById("resapanLuas");
const resapanTanah = document.getElementById("resapanTanah");
const resapanSubmit = document.getElementById("resapanSubmit");

if (resapanLuas && resapanTanah && resapanSubmit) {
  let luasTerpilih = "sempit";
  let tanahTerpilih = "gembur";

  // ======================================
  // DATA REKOMENDASI
  // ======================================

  const dataResapan = {
    sempit: {
      gembur: {
        judul: "Lubang biopori dan area hijau",
        deskripsi:
          "Lahan terbatas dengan tanah relatif mudah meresapkan air dapat memanfaatkan lubang biopori dan area hijau kecil.",

        cards: [1, 2],

        zona: "Titik biopori disarankan",
        area: "Area bangunan",

        catatan: [
          "Manfaatkan titik lahan yang tidak mengganggu aktivitas.",
          "Periksa kondisi tanah dan kedalaman air tanah.",
          "Jauhkan dari septic tank dan sumber pencemaran.",
        ],
      },

      lempung: {
        judul: "Tampungan air dan saluran drainase",
        deskripsi:
          "Tanah lempung cenderung memiliki infiltrasi lebih rendah. Penampungan sementara dan pengelolaan aliran air dapat dipertimbangkan.",

        cards: [0, 1],

        zona: "Area tampungan",
        area: "Area bangunan",

        catatan: [
          "Pertimbangkan penampungan sementara.",
          "Perhatikan kemampuan tanah meloloskan air.",
          "Evaluasi kondisi tanah sebelum membuat fasilitas resapan.",
        ],
      },
    },

    sedang: {
      gembur: {
        judul: "Sumur resapan dan area hijau",
        deskripsi:
          "Lahan sedang dengan tanah relatif mudah meresapkan air dapat mempertimbangkan sumur resapan dan area hijau.",

        cards: [0, 2],

        zona: "Zona resapan disarankan",
        area: "Area bangunan",

        catatan: [
          "Periksa daya resap tanah terlebih dahulu.",
          "Pilih lokasi yang aman dari pondasi bangunan.",
          "Jauhkan dari septic tank dan sumber pencemaran.",
        ],
      },

      lempung: {
        judul: "Kolam tampungan dan taman hijau",
        deskripsi:
          "Kombinasi penampungan air dan area vegetasi dapat dipertimbangkan untuk mengurangi limpasan permukaan.",

        cards: [0, 2],

        zona: "Zona tampungan",
        area: "Area bangunan",

        catatan: [
          "Sediakan area untuk menampung limpasan.",
          "Gunakan vegetasi yang sesuai kondisi lingkungan.",
          "Jangan mengandalkan infiltrasi tanpa pengujian tanah.",
        ],
      },
    },

    luas: {
      gembur: {
        judul: "Kolam retensi dan ruang terbuka hijau",
        deskripsi:
          "Lahan luas dapat dimanfaatkan untuk menampung limpasan air hujan dan menyediakan area terbuka hijau.",

        cards: [0, 2],

        zona: "Zona kolam retensi",
        area: "Area bangunan",

        catatan: [
          "Pilih area penampungan yang aman.",
          "Perhatikan arah aliran air di sekitar lahan.",
          "Sediakan saluran limpasan yang terkendali.",
        ],
      },

      lempung: {
        judul: "Kolam retensi atau embung",
        deskripsi:
          "Penampungan sementara dapat dipertimbangkan pada lahan luas dengan tanah yang memiliki kemampuan infiltrasi rendah.",

        cards: [0],

        zona: "Zona kolam retensi",
        area: "Area bangunan",

        catatan: [
          "Pertimbangkan kapasitas penampungan air.",
          "Perhatikan kestabilan tanah dan kondisi lereng.",
          "Rencanakan saluran keluar air yang aman.",
        ],
      },
    },
  };

  // ======================================
  // PILIHAN LUAS LAHAN DAN JENIS TANAH
  // ======================================

  function aturPilihan(container, callback) {
    const buttons = container.querySelectorAll(".resapan-option");

    buttons.forEach((button) => {
      button.addEventListener("click", () => {
        buttons.forEach((item) => {
          item.classList.remove("active");
        });

        button.classList.add("active");

        callback(button.dataset.value);
      });
    });
  }

  aturPilihan(resapanLuas, (value) => {
    luasTerpilih = value;
  });

  aturPilihan(resapanTanah, (value) => {
    tanahTerpilih = value;
  });

  // ======================================
  // MENAMPILKAN HASIL REKOMENDASI
  // ======================================

  function tampilkanResapan() {
    const hasil = dataResapan[luasTerpilih][tanahTerpilih];

    // Judul dan deskripsi
    document.getElementById("resapanResultTitle").textContent = hasil.judul;

    document.getElementById("resapanResultDescription").textContent =
      hasil.deskripsi;

    // Menandai kartu yang sesuai
    const cards = document.querySelectorAll(".resapan-card");

    cards.forEach((card, index) => {
      card.classList.toggle("active", hasil.cards.includes(index));
    });

    // Memperbarui denah
    document.querySelector(".resapan-zone").textContent = hasil.zona;

    document.querySelector(".resapan-warning").textContent = hasil.area;

    // Memperbarui catatan
    const notes = document.getElementById("resapanNotes");

    notes.innerHTML = "";

    hasil.catatan.forEach((catatan) => {
      const li = document.createElement("li");

      li.textContent = catatan;

      notes.appendChild(li);
    });
  }

  // ======================================
  // TOMBOL LIHAT REKOMENDASI
  // ======================================

  resapanSubmit.addEventListener("click", tampilkanResapan);

  // Menampilkan rekomendasi awal
  tampilkanResapan();
}

/* ==========================================
   NAVBAR ACTIVE SECTION & URL HASH
========================================== */

document.addEventListener("DOMContentLoaded", () => {
  const navbar = document.querySelector(".navbar");
  const navLinks = document.querySelectorAll('.navbar nav a[href^="#"]');

  if (!navbar || navLinks.length === 0) return;

  // Mengambil section berdasarkan href navbar
  const sections = Array.from(navLinks)
    .map((link) => {
      const id = link.getAttribute("href").slice(1);
      const section = document.getElementById(id);

      return section ? { id, section, link } : null;
    })
    .filter(Boolean);

  if (sections.length === 0) return;

  // Perpindahan section dengan durasi terkontrol
  navLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      const targetId = link.getAttribute("href");
      const target = document.querySelector(targetId);

      if (!target) return;

      event.preventDefault();

      const navbarHeight = navbar.offsetHeight;

      const targetPosition =
        target.getBoundingClientRect().top + window.scrollY - navbarHeight;

      const startPosition = window.scrollY;
      const distance = targetPosition - startPosition;

      const duration = Math.min(1000, Math.max(450, Math.abs(distance) * 0.45));

      let startTime = null;

      function animateScroll(currentTime) {
        if (startTime === null) startTime = currentTime;

        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);

        // Ease-in-out cubic
        const easing =
          progress < 0.5
            ? 4 * progress * progress * progress
            : 1 - Math.pow(-2 * progress + 2, 3) / 2;

        window.scrollTo(0, startPosition + distance * easing);

        if (progress < 1) {
          requestAnimationFrame(animateScroll);
        } else {
          history.replaceState(
            history.state,
            "",
            window.location.pathname + window.location.search + targetId,
          );
        }
      }

      requestAnimationFrame(animateScroll);
    });
  });

  // Setiap halaman dimuat ulang, kembali ke Beranda
  if ("scrollRestoration" in history) {
    history.scrollRestoration = "manual";
  }

  history.replaceState(
    history.state,
    "",
    window.location.pathname + window.location.search + "#beranda",
  );

  window.scrollTo(0, 0);

  // Memperbarui navbar dan URL berdasarkan section aktif
  function updateActiveSection() {
    const navbarHeight = navbar.offsetHeight;
    const currentPosition = window.scrollY + navbarHeight + 100;

    let activeSection = sections[0];

    sections.forEach((item) => {
      if (item.section.offsetTop <= currentPosition) {
        activeSection = item;
      }
    });

    let scrollAnimationId = null;

    navLinks.forEach((link) => {
      link.addEventListener("click", (event) => {
        const targetId = link.getAttribute("href");
        const target = document.querySelector(targetId);

        if (!target) return;

        event.preventDefault();

        // Hentikan animasi sebelumnya jika masih berjalan
        if (scrollAnimationId !== null) {
          cancelAnimationFrame(scrollAnimationId);
          scrollAnimationId = null;
        }

        const navbarHeight = navbar.offsetHeight;
        const targetPosition =
          target.getBoundingClientRect().top + window.scrollY - navbarHeight;

        const startPosition = window.scrollY;
        const distance = targetPosition - startPosition;

        const duration = Math.min(
          1000,
          Math.max(450, Math.abs(distance) * 0.45),
        );

        let startTime = null;

        function animateScroll(currentTime) {
          if (startTime === null) startTime = currentTime;

          const elapsed = currentTime - startTime;
          const progress = Math.min(elapsed / duration, 1);

          const easing =
            progress < 0.5
              ? 4 * progress * progress * progress
              : 1 - Math.pow(-2 * progress + 2, 3) / 2;

          window.scrollTo(0, startPosition + distance * easing);

          if (progress < 1) {
            scrollAnimationId = requestAnimationFrame(animateScroll);
          } else {
            scrollAnimationId = null;

            history.replaceState(
              history.state,
              "",
              window.location.pathname + window.location.search + targetId,
            );

            updateActiveSection();
          }
        }

        scrollAnimationId = requestAnimationFrame(animateScroll);
      });
    });

    // Mengubah hash tanpa menambah riwayat browser
    const newHash = "#" + activeSection.id;

    if (window.location.hash !== newHash) {
      history.replaceState(
        history.state,
        "",
        window.location.pathname + window.location.search + newHash,
      );
    }
  }

  // Memperbarui ketika halaman digulir
  let scrollScheduled = false;

  window.addEventListener(
    "scroll",
    () => {
      if (scrollScheduled) return;

      scrollScheduled = true;

      requestAnimationFrame(() => {
        updateActiveSection();
        scrollScheduled = false;
      });
    },
    { passive: true },
  );

  // Memperbarui saat ukuran layar berubah
  window.addEventListener("resize", updateActiveSection);

  // Status awal
  updateActiveSection();
});
