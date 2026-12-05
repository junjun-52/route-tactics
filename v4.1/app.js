/* ==========================================================================
   1. PWA Manifest & Apple Touch Icon 動的生成
   ========================================================================== */
(function initPwaAssets() {
  const svgIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
    <rect width="512" height="512" rx="112" fill="#0f172a"/>
    <path d="M120 370 L210 150 L295 290 L392 135" fill="none" stroke="#f97316" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="120" cy="370" r="24" fill="#38bdf8"/>
    <circle cx="392" cy="135" r="26" fill="#22c55e"/>
  </svg>`;
  const iconUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgIcon);
  const touchEl = document.getElementById("appleTouchIcon");
  if (touchEl) touchEl.href = iconUrl;

  const manifest = {
    name: "ROUTE TACTICS V4.18",
    short_name: "ROUTE TACTICS",
    start_url: "./",
    display: "standalone",
    background_color: "#0f172a",
    theme_color: "#0f172a",
    icons: [{ src: iconUrl, sizes: "512x512", type: "image/svg+xml" }]
  };
  const manifestUrl = "data:application/manifest+json;charset=utf-8," + encodeURIComponent(JSON.stringify(manifest));
  const manifestEl = document.getElementById("pwaManifest");
  if (manifestEl) manifestEl.href = manifestUrl;
})();

/* ==========================================================================
   2. 状態管理 & localStorage (route_tactics_v413 互換継承)
   ========================================================================== */
const STORAGE_KEY = "route_tactics_v413";
const DEFAULT_SETTINGS = {
  profileName: "JUN",
  fuelEfficiency: 14.0,
  gasPrice: 160,
  splitCount: 1,
  homeAddress: "愛知県稲沢市",
  savedPlaces: ["岩成台2-1-13", "名古屋駅", "mozoワンダーシティ", "", ""],
  savedIcs: ["一宮IC", "一宮西IC", "小牧IC", "土岐IC", "春日井IC"],
  googleApiKey: "",
  tomtomApiKey: ""
};

let appSettings = { ...DEFAULT_SETTINGS };
let waypoints = [];
let legModes = ["hwy"];

let lastResult = null;
let currentDetailTab = "mix";
let currentMapMode = "mix";

let gMap = null;
let trafficLayer = null;
let isTrafficOn = true;
let mapPolylines = [];
let mapMarkers = [];
let mapsScriptLoaded = false;

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show"), 2600);
}

function toggleDrawer(id) {
  document.getElementById(id).classList.toggle("open");
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      appSettings = { ...DEFAULT_SETTINGS, ...parsed };
    }
  } catch (e) {
    console.warn("Settings load error:", e);
  }

  document.getElementById("profileNameDisplay").textContent = appSettings.profileName || "JUN";
  document.getElementById("fuelEfficiency").value = appSettings.fuelEfficiency;
  document.getElementById("gasPrice").value = appSettings.gasPrice;
  document.getElementById("splitCount").value = appSettings.splitCount;
  document.getElementById("homeAddress").value = appSettings.homeAddress || "";
  document.getElementById("googleApiKey").value = appSettings.googleApiKey || "";
  document.getElementById("tomtomApiKey").value = appSettings.tomtomApiKey || "";

  const placesWrap = document.getElementById("savedPlacesInputs");
  placesWrap.innerHTML = "";
  for (let i = 0; i < 5; i++) {
    const val = (appSettings.savedPlaces && appSettings.savedPlaces[i]) || "";
    placesWrap.innerHTML += `
      <div class="field">
        <label>登録地 ${i + 1}</label>
        <input type="text" id="savedPlace_${i}" value="${escapeHtml(val)}" placeholder="例: よく行く店舗・職場など" />
      </div>`;
  }

  const icsWrap = document.getElementById("savedIcsInputs");
  icsWrap.innerHTML = "";
  for (let i = 0; i < 5; i++) {
    const val = (appSettings.savedIcs && appSettings.savedIcs[i]) || "";
    icsWrap.innerHTML += `
      <div class="field">
        <label>よく使うIC ${i + 1}</label>
        <input type="text" id="savedIc_${i}" value="${escapeHtml(val)}" placeholder="例: 一宮IC" />
      </div>`;
  }

  renderEndpointChips();
  renderRouteLegs();
}

function saveSettings() {
  appSettings.fuelEfficiency = parseFloat(document.getElementById("fuelEfficiency").value) || 14.0;
  appSettings.gasPrice = parseInt(document.getElementById("gasPrice").value, 10) || 160;
  appSettings.splitCount = Math.max(1, parseInt(document.getElementById("splitCount").value, 10) || 1);
  appSettings.homeAddress = document.getElementById("homeAddress").value.trim();
  appSettings.googleApiKey = document.getElementById("googleApiKey").value.trim();
  appSettings.tomtomApiKey = document.getElementById("tomtomApiKey").value.trim();

  const places = [];
  for (let i = 0; i < 5; i++) {
    places.push(document.getElementById(`savedPlace_${i}`).value.trim());
  }
  appSettings.savedPlaces = places;

  const ics = [];
  for (let i = 0; i < 5; i++) {
    ics.push(document.getElementById(`savedIc_${i}`).value.trim());
  }
  appSettings.savedIcs = ics;

  localStorage.setItem(STORAGE_KEY, JSON.stringify(appSettings));
  renderEndpointChips();
  syncWaypointsFromDom();
  renderRouteLegs();
  showToast("✅ スマホ内に設定を保存しました");
}

function switchProfile() {
  const next = prompt("表示するドライバー名を入力してください:", appSettings.profileName || "JUN");
  if (next !== null && next.trim() !== "") {
    appSettings.profileName = next.trim();
    document.getElementById("profileNameDisplay").textContent = appSettings.profileName;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appSettings));
    showToast(`👤 表示名を「${appSettings.profileName}」に変更しました`);
  }
}

/* ==========================================================================
   3. 日時・祝日・ETC割引自動判定
   ========================================================================== */
function setNowDateTime() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const min = String(now.getMinutes()).padStart(2, "0");
  document.getElementById("travelDate").value = `${yyyy}-${mm}-${dd}`;
  document.getElementById("travelTime").value = `${hh}:${min}`;
  onDateChanged();
}

function onDateChanged() {
  const dateStr = document.getElementById("travelDate").value;
  if (!dateStr) return;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay();
  let isHoliday = false;
  let holidayName = "";

  if (window.holiday_jp && typeof window.holiday_jp.isHoliday === "function") {
    isHoliday = window.holiday_jp.isHoliday(dt);
    if (isHoliday) {
      const hols = window.holiday_jp.between(dt, dt);
      if (hols && hols.length > 0) holidayName = hols[0].name;
    }
  }

  const isWeekendOrHol = dow === 0 || dow === 6 || isHoliday;
  const badge = document.getElementById("dayTypeBadge");
  const chkHol = document.getElementById("chkHolidayDisc");

  if (isWeekendOrHol) {
    badge.className = "holiday-badge";
    badge.textContent = isHoliday ? `祝日: ${holidayName}（休日割引対象）` : "土日（休日割引対象）";
    chkHol.checked = true;
  } else {
    badge.className = "holiday-badge weekday";
    badge.textContent = "平日（通常料金）";
    chkHol.checked = false;
  }

  const isPeak =
    (m === 4 && d >= 29) ||
    (m === 5 && d <= 5) ||
    (m === 8 && d >= 10 && d <= 16) ||
    (m === 12 && d >= 28) ||
    (m === 1 && d <= 4);

  const alertBox = document.getElementById("peakSeasonAlert");
  if (isPeak && isWeekendOrHol) {
    alertBox.classList.add("show");
  } else {
    alertBox.classList.remove("show");
  }
}

/* ==========================================================================
   4. 出発地・経由地（最大5ヶ所）・目的地 UI描画
   ========================================================================== */
function renderEndpointChips() {
  const originChips = document.getElementById("originChips");
  const destChips = document.getElementById("destChips");

  let oHtml = `<button type="button" class="chip" onclick="fillCurrentLocation('originInput')">📍 現在地</button>`;
  let dHtml = "";

  if (appSettings.homeAddress) {
    oHtml += `<button type="button" class="chip" onclick="setInputValue('originInput', '${escapeJs(appSettings.homeAddress)}')">🏠 自宅</button>`;
    dHtml += `<button type="button" class="chip" onclick="setInputValue('destInput', '${escapeJs(appSettings.homeAddress)}')">🏠 自宅</button>`;
  }

  (appSettings.savedPlaces || []).forEach((p) => {
    if (p) {
      oHtml += `<button type="button" class="chip" onclick="setInputValue('originInput', '${escapeJs(p)}')">${escapeHtml(p)}</button>`;
      dHtml += `<button type="button" class="chip" onclick="setInputValue('destInput', '${escapeJs(p)}')">${escapeHtml(p)}</button>`;
    }
  });

  originChips.innerHTML = oHtml;
  destChips.innerHTML = dHtml;
}

function setInputValue(id, val) {
  const el = document.getElementById(id);
  if (el) el.value = val;
}

function setWpLocation(idx, val) {
  const el = document.getElementById(`wpLoc_${idx}`);
  if (el) el.value = val;
  if (waypoints[idx]) waypoints[idx].location = val;
}

function setWpStay(idx, minVal) {
  const num = Math.max(0, parseInt(minVal, 10) || 0);
  const el = document.getElementById(`wpStay_${idx}`);
  if (el && String(el.value) !== String(num)) {
    el.value = num;
  }
  if (waypoints[idx]) {
    waypoints[idx].stayMin = num;
  }
  updateStayChipHighlight(idx, num);
}

function updateStayChipHighlight(idx, activeVal) {
  [0, 15, 30, 60, 90].forEach((m) => {
    const chipEl = document.getElementById(`stayChip_${idx}_${m}`);
    if (chipEl) {
      chipEl.classList.toggle("active", Number(activeVal) === m);
    }
  });
}

function fillCurrentLocation(targetId) {
  if (!navigator.geolocation) {
    showToast("⚠️ お使いのブラウザは位置情報に対応していません");
    return;
  }
  showToast("📡 現在地を取得中...");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const lat = pos.coords.latitude.toFixed(6);
      const lng = pos.coords.longitude.toFixed(6);
      setInputValue(targetId, `${lat},${lng}`);
      showToast("📍 現在地をセットしました");
    },
    () => {
      showToast("⚠️ 位置情報の取得が許可されませんでした");
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

function addWaypoint() {
  if (waypoints.length >= 5) return;
  syncWaypointsFromDom();
  waypoints.push({ location: "", stayMin: 0 });
  legModes.push("hwy");
  renderRouteLegs();
}

function removeWaypoint(idx) {
  syncWaypointsFromDom();
  waypoints.splice(idx, 1);
  legModes.splice(idx + 1, 1);
  if (legModes.length === 0) legModes = ["hwy"];
  renderRouteLegs();
}

function syncWaypointsFromDom() {
  for (let i = 0; i < waypoints.length; i++) {
    const locEl = document.getElementById(`wpLoc_${i}`);
    const stayEl = document.getElementById(`wpStay_${i}`);
    if (locEl) waypoints[i].location = locEl.value;
    if (stayEl) waypoints[i].stayMin = Math.max(0, parseInt(stayEl.value, 10) || 0);
  }
  const totalLegs = waypoints.length + 1;
  for (let i = 0; i < totalLegs; i++) {
    const modeEl = document.getElementById(`legMode_${i}`);
    if (modeEl) legModes[i] = modeEl.value;
  }
}

function applyIcExitFix(idx) {
  const el = document.getElementById(`wpLoc_${idx}`);
  if (!el || !el.value.trim()) {
    showToast("先にIC名を入力してください");
    return;
  }
  let v = el.value.trim();
  if (!v.includes("出口") && !v.includes("周辺")) {
    v = v.replace(/IC$/i, "IC 出口周辺");
    if (!v.includes("出口")) v += " 出口周辺";
    el.value = v;
    waypoints[idx].location = v;
    showToast("✨ IC出口付近の一般道座標へ補正しました");
  }
}

function onLegModeChange(legIdx) {
  const sel = document.getElementById(`legMode_${legIdx}`);
  const box = document.getElementById(`legBox_${legIdx}`);
  if (!sel || !box) return;
  legModes[legIdx] = sel.value;
  if (sel.value === "local") {
    box.classList.add("local-mode");
  } else {
    box.classList.remove("local-mode");
  }
}

function renderRouteLegs() {
  const container = document.getElementById("routeLegsContainer");
  const totalLegs = waypoints.length + 1;
  while (legModes.length < totalLegs) legModes.push("hwy");

  document.getElementById("wpCountBadge").textContent = `経由地 ${waypoints.length} / 5 ヶ所`;
  document.getElementById("btnAddWaypoint").disabled = waypoints.length >= 5;

  let html = "";
  for (let i = 0; i < totalLegs; i++) {
    const fromLabel = i === 0 ? "出発地" : `経由地${i}`;
    const toLabel = i === waypoints.length ? "目的地" : `経由地${i + 1}`;
    const mode = legModes[i] || "hwy";

    html += `
      <div id="legBox_${i}" class="leg-mode-box ${mode === "local" ? "local-mode" : ""}">
        <div class="leg-mode-label">
          <span>区間${i + 1}：${fromLabel} ➔ ${toLabel} の走行モード</span>
        </div>
        <select id="legMode_${i}" onchange="onLegModeChange(${i})">
          <option value="hwy" ${mode === "hwy" ? "selected" : ""}>【高速】を利用</option>
          <option value="local" ${mode === "local" ? "selected" : ""}>【下道】のみ</option>
        </select>
      </div>
    `;

    if (i < waypoints.length) {
      const wp = waypoints[i];
      const curStay = Math.max(0, Number(wp.stayMin) || 0);
      let icChips = "";
      (appSettings.savedIcs || []).forEach((ic) => {
        if (ic) {
          icChips += `<button type="button" class="chip ic" onclick="setWpLocation(${i}, '${escapeJs(ic)}')">🛣️ ${escapeHtml(ic)}</button>`;
        }
      });
      if (appSettings.homeAddress) {
        icChips += `<button type="button" class="chip" onclick="setWpLocation(${i}, '${escapeJs(appSettings.homeAddress)}')">🏠 自宅</button>`;
      }
      (appSettings.savedPlaces || []).forEach((p) => {
        if (p) {
          icChips += `<button type="button" class="chip" onclick="setWpLocation(${i}, '${escapeJs(p)}')">${escapeHtml(p)}</button>`;
        }
      });

      html += `
        <div class="wp-card">
          <div class="wp-header">
            <span class="wp-title">📍 経由地 ${i + 1} / 乗り降りするIC・立ち寄り先</span>
            <div class="wp-actions">
              <button type="button" class="btn-mini ic-fix" onclick="applyIcExitFix(${i})">✨ IC出口補正</button>
              <button type="button" class="btn-mini danger" onclick="removeWaypoint(${i})">削除</button>
            </div>
          </div>
          <div class="chip-row">${icChips}</div>
          <input type="text" id="wpLoc_${i}" value="${escapeHtml(wp.location)}" oninput="setWpLocation(${i}, this.value)" placeholder="例: 土岐IC / 立ち寄り店舗名" style="margin-bottom:8px;" />

          <div class="field">
            <label>⏱ 経由地${i + 1} での滞在予定時間（分）</label>
            <div class="chip-row">
              ${[0, 15, 30, 60, 90]
                .map(
                  (m) =>
                    `<button type="button" id="stayChip_${i}_${m}" class="chip stay ${curStay === m ? "active" : ""}" onclick="setWpStay(${i}, ${m})">${m}分</button>`
                )
                .join("")}
            </div>
            <input type="number" id="wpStay_${i}" min="0" max="1440" step="5" value="${curStay}" oninput="setWpStay(${i}, this.value)" />
          </div>
        </div>
      `;
    }
  }

  container.innerHTML = html;
}

/* ==========================================================================
   5. Google Routes API v2（高速ステップ実距離抽出）& NEXCO ETC割引エンジン
   ========================================================================== */
async function callRoutesApi(origin, destination, isHighway, apiKey) {
  const url = "https://routes.googleapis.com/directions/v2:computeRoutes";
  const body = {
    origin: buildWaypointPayload(origin),
    destination: buildWaypointPayload(destination),
    travelMode: "DRIVE",
    routingPreference: "TRAFFIC_AWARE",
    routeModifiers: {
      avoidTolls: !isHighway,
      avoidHighways: !isHighway
    },
    languageCode: "ja",
    units: "METRIC"
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask":
        "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.startLocation,routes.legs.endLocation,routes.legs.steps.distanceMeters,routes.legs.steps.navigationInstruction,routes.travelAdvisory.tollInfo"
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Routes API Error (${res.status}): ${errText}`);
  }

  const data = await res.json();
  if (!data.routes || data.routes.length === 0) {
    throw new Error(`ルートが見つかりませんでした: ${origin} → ${destination}`);
  }

  const route = data.routes[0];
  const distMeters = route.distanceMeters || 0;
  const durationSec = parseInt((route.duration || "0s").replace("s", ""), 10) || 0;
  const encodedPolyline = route.polyline ? route.polyline.encodedPolyline : "";
  const leg = route.legs && route.legs[0] ? route.legs[0] : {};
  const startLatLng = leg.startLocation && leg.startLocation.latLng ? leg.startLocation.latLng : null;
  const endLatLng = leg.endLocation && leg.endLocation.latLng ? leg.endLocation.latLng : null;

  // 詳細ステップから「高速道路実距離」「都市高速実距離」を抽出
  const extracted = isHighway
    ? extractHighwayDistancesFromSteps(leg.steps || [], distMeters / 1000)
    : { highwayKm: 0, nexcoKm: 0, urbanHwyKm: 0 };

  let googleToll = 0;
  if (
    route.travelAdvisory &&
    route.travelAdvisory.tollInfo &&
    Array.isArray(route.travelAdvisory.tollInfo.estimatedPrice)
  ) {
    const jpy = route.travelAdvisory.tollInfo.estimatedPrice.find((p) => p.currencyCode === "JPY");
    if (jpy) {
      googleToll = Number(jpy.units || 0) + Math.round((jpy.nanos || 0) / 1e9);
    }
  }

  return {
    distanceKm: distMeters / 1000,
    highwayKm: extracted.highwayKm,
    nexcoKm: extracted.nexcoKm,
    urbanHwyKm: extracted.urbanHwyKm,
    durationMin: Math.max(1, Math.round(durationSec / 60)),
    encodedPolyline,
    startLatLng,
    endLatLng,
    googleToll
  };
}

/**
 * steps配列から高速道路・都市高速の走行距離を抽出する
 */
function extractHighwayDistancesFromSteps(steps, totalKm) {
  if (!Array.isArray(steps) || steps.length === 0) {
    return { highwayKm: totalKm, nexcoKm: totalKm, urbanHwyKm: 0 };
  }

  const urbanRegex = /(名古屋高速|首都高速|阪神高速|福岡高速|北九州高速|広島高速|都市高速)/;
  const hwyRegex = /(高速|自動車道|有料道路|新東名|新名神|東名|名神|中央道|北陸道|東海北陸|伊勢湾岸|名二環|圏央道|外環|京葉道路|第三京浜|横浜新道|関越道|東北道|常磐道|上信越|長野道|山陽道|中国道|九州道|沖縄道)/;
  const enterRegex = /(に入る|合流|ランプ|入口|料金所)/;
  const exitRegex = /(出口|を降り|一般道)/;

  let onHighway = false;
  let onUrban = false;
  let nexcoMeters = 0;
  let urbanMeters = 0;

  for (const step of steps) {
    const m = step.distanceMeters || 0;
    const inst = (step.navigationInstruction && step.navigationInstruction.instructions) || "";

    const mentionsUrban = urbanRegex.test(inst);
    const mentionsHwy = hwyRegex.test(inst);
    const mentionsExit = exitRegex.test(inst) && !mentionsHwy && !mentionsUrban;

    if (mentionsUrban) {
      onHighway = true;
      onUrban = true;
    } else if (mentionsHwy) {
      onHighway = true;
      if (!enterRegex.test(inst)) {
        onUrban = false;
      }
    } else if (mentionsExit) {
      onHighway = false;
      onUrban = false;
    }

    if (onHighway) {
      if (onUrban) {
        urbanMeters += m;
      } else {
        nexcoMeters += m;
      }
    }
  }

  const nexcoKm = Math.round((nexcoMeters / 1000) * 10) / 10;
  const urbanHwyKm = Math.round((urbanMeters / 1000) * 10) / 10;
  const highwayKm = Math.round((nexcoKm + urbanHwyKm) * 10) / 10;

  // 万一ステップ文言から高速区間が0kmと判定された場合は総距離の80%をフォールバック
  if (highwayKm <= 0.5 && totalKm > 2) {
    const fallbackKm = Math.round(totalKm * 0.8 * 10) / 10;
    return { highwayKm: fallbackKm, nexcoKm: fallbackKm, urbanHwyKm: 0 };
  }

  return { highwayKm, nexcoKm, urbanHwyKm };
}

function buildWaypointPayload(text) {
  const m = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (m) {
    return {
      location: {
        latLng: {
          latitude: parseFloat(m[1]),
          longitude: parseFloat(m[2])
        }
      }
    };
  }
  return { address: text };
}

/**
 * 高速実距離ベースのNEXCO普通車料金＋区間走行時刻連動ETC割引算出
 */
function calculateLegToll(legData, isHighway, depDateObj, arrDateObj, opts) {
  if (!isHighway) {
    return { normalToll: 0, finalToll: 0, discountLabel: "" };
  }

  const hwyKm = legData.highwayKm > 0 ? legData.highwayKm : legData.distanceKm;
  const nexcoKm = legData.nexcoKm;
  const urbanKm = legData.urbanHwyKm;

  let nexcoNormal = 0;
  let urbanNormal = 0;

  // 都市高速区間がある場合は均一・距離相当額を分離
  if (urbanKm > 0) {
    urbanNormal = Math.min(1320, Math.max(400, Math.round((350 + urbanKm * 32) / 10) * 10));
  }

  // NEXCO区間の通常料金（ターミナルチャージ150円 + 24.6円/km × 1.10消費税）
  if (nexcoKm > 0) {
    const rawNexco = (150 + nexcoKm * 24.6) * 1.1;
    nexcoNormal = Math.max(300, Math.round(rawNexco / 10) * 10);
  } else if (urbanKm <= 0) {
    const rawFallback = (150 + hwyKm * 24.6) * 1.1;
    nexcoNormal = Math.max(300, Math.round(rawFallback / 10) * 10);
  }

  let baseNormal = nexcoNormal + urbanNormal;

  // Google公式料金が妥当な範囲で取得できており、補完OFFの場合はGoogle値を優先
  if (!opts.useNexcoFallback && legData.googleToll > 0) {
    baseNormal = legData.googleToll;
    if (urbanKm > 0 && hwyKm > 0) {
      urbanNormal = Math.round((baseNormal * (urbanKm / hwyKm)) / 10) * 10;
      nexcoNormal = Math.max(0, baseNormal - urbanNormal);
    } else {
      nexcoNormal = baseNormal;
      urbanNormal = 0;
    }
  }

  // 深夜割引判定（走行時間帯が 0:00〜4:00 にかかるか）
  let isMidnight = false;
  if (opts.useMidnight) {
    isMidnight = checkMidnightOverlap(depDateObj, arrDateObj);
  }

  const isHoliday = opts.useHoliday;
  let discountLabel = "";
  let finalToll = baseNormal;

  if (isHoliday || isMidnight) {
    let discountablePart = nexcoNormal;
    let nonDiscountablePart = urbanNormal;

    // 「都市高速の割引対象外を考慮」がOFFなら全額を割引対象にする
    if (!opts.excludeUrban) {
      discountablePart = baseNormal;
      nonDiscountablePart = 0;
    }

    const discounted = discountablePart * 0.7 + nonDiscountablePart;
    finalToll = Math.round(discounted / 10) * 10;

    if (isHoliday && isMidnight) {
      discountLabel = "休日・深夜割引適用";
    } else if (isHoliday) {
      discountLabel = "休日割引適用";
    } else {
      discountLabel = "深夜割引適用";
    }
  }

  return {
    normalToll: baseNormal,
    finalToll,
    discountLabel
  };
}

function checkMidnightOverlap(startDt, endDt) {
  const stepMs = 10 * 60 * 1000;
  for (let t = startDt.getTime(); t <= endDt.getTime(); t += stepMs) {
    const h = new Date(t).getHours();
    if (h >= 0 && h < 4) return true;
  }
  return false;
}

/* ==========================================================================
   6. タイムスケジュール組み立て（出発指定 / 到着逆算 対応）
   ========================================================================== */
function buildScheduleForStrategy(points, rawLegs, modes, stayMins, baseDateObj, timeMode, opts) {
  const n = rawLegs.length;
  const totalMoveMin = rawLegs.reduce((acc, l) => acc + l.durationMin, 0);
  const totalStayMin = stayMins.reduce((acc, s) => acc + s, 0);
  const totalAllMin = totalMoveMin + totalStayMin;

  let cursorMs = baseDateObj.getTime();
  if (timeMode === "arrive") {
    cursorMs = baseDateObj.getTime() - totalAllMin * 60 * 1000;
  }

  const startTime = new Date(cursorMs);
  const scheduledLegs = [];
  let totalDistKm = 0;
  let totalHwyKm = 0;
  let totalNormalToll = 0;
  let totalFinalToll = 0;

  for (let i = 0; i < n; i++) {
    const leg = rawLegs[i];
    const isHwy = modes[i] === "hwy";
    const dep = new Date(cursorMs);
    const arr = new Date(cursorMs + leg.durationMin * 60 * 1000);

    const isLastLeg = i === n - 1;
    const stay = !isLastLeg && i < stayMins.length ? Math.max(0, Number(stayMins[i]) || 0) : 0;
    const nextDep = new Date(arr.getTime() + stay * 60 * 1000);

    const tollInfo = calculateLegToll(leg, isHwy, dep, arr, opts);

    totalDistKm += leg.distanceKm;
    if (isHwy) totalHwyKm += leg.highwayKm;
    totalNormalToll += tollInfo.normalToll;
    totalFinalToll += tollInfo.finalToll;

    scheduledLegs.push({
      index: i + 1,
      from: points[i],
      to: points[i + 1],
      toWaypointNumber: isLastLeg ? null : i + 1,
      isHwy,
      distanceKm: leg.distanceKm,
      highwayKm: isHwy ? leg.highwayKm : 0,
      urbanHwyKm: isHwy ? leg.urbanHwyKm : 0,
      durationMin: leg.durationMin,
      depTime: dep,
      arrTime: arr,
      stayMin: stay,
      nextDepTime: nextDep,
      normalToll: tollInfo.normalToll,
      finalToll: tollInfo.finalToll,
      discountLabel: tollInfo.discountLabel,
      encodedPolyline: leg.encodedPolyline,
      startLatLng: leg.startLatLng,
      endLatLng: leg.endLatLng,
      weather: null
    });

    cursorMs = nextDep.getTime();
  }

  const endTime = new Date(cursorMs);
  const fuelCost = Math.round((totalDistKm / opts.fuelEfficiency) * opts.gasPrice);
  const totalCost = fuelCost + totalFinalToll;

  return {
    startTime,
    endTime,
    totalDistKm,
    totalHwyKm,
    totalMoveMin,
    totalStayMin,
    fuelCost,
    totalNormalToll,
    totalFinalToll,
    totalCost,
    legs: scheduledLegs
  };
}

/* ==========================================================================
   7. メイン実行フロー
   ========================================================================== */
async function executeRouteCalculation() {
  syncWaypointsFromDom();

  const apiKey = document.getElementById("googleApiKey").value.trim() || appSettings.googleApiKey;
  if (!apiKey) {
    alert("「01 / VEHICLE & PLACES」の「APIキー設定」から Google Maps API Key を入力・保存してください。");
    document.getElementById("drawerApi").classList.add("open");
    return;
  }

  const origin = document.getElementById("originInput").value.trim();
  const dest = document.getElementById("destInput").value.trim();
  if (!origin || !dest) {
    alert("出発地と目的地を入力してください。");
    return;
  }

  for (let i = 0; i < waypoints.length; i++) {
    if (!waypoints[i].location.trim()) {
      alert(`経由地 ${i + 1} の場所が未入力です。入力するか「削除」してください。`);
      return;
    }
  }

  const dateStr = document.getElementById("travelDate").value;
  const timeStr = document.getElementById("travelTime").value;
  if (!dateStr || !timeStr) {
    alert("走行日と時刻を指定してください。");
    return;
  }

  const [yy, mm, dd] = dateStr.split("-").map(Number);
  const [hh, min] = timeStr.split(":").map(Number);
  const baseDateObj = new Date(yy, mm - 1, dd, hh, min, 0);
  const timeMode = document.getElementById("timeMode").value;

  const opts = {
    fuelEfficiency: parseFloat(document.getElementById("fuelEfficiency").value) || 14.0,
    gasPrice: parseInt(document.getElementById("gasPrice").value, 10) || 160,
    splitCount: Math.max(1, parseInt(document.getElementById("splitCount").value, 10) || 1),
    useHoliday: document.getElementById("chkHolidayDisc").checked,
    useMidnight: document.getElementById("chkMidnightDisc").checked,
    excludeUrban: document.getElementById("chkUrbanExclude").checked,
    useNexcoFallback: document.getElementById("chkNexcoFallback").checked
  };

  const points = [origin, ...waypoints.map((w) => w.location.trim()), dest];
  const stayMins = waypoints.map((w) => Math.max(0, Number(w.stayMin) || 0));
  const mixModes = legModes.slice(0, points.length - 1);
  const hwyModes = new Array(points.length - 1).fill("hwy");
  const localModes = new Array(points.length - 1).fill("local");

  const btn = document.getElementById("btnExecute");
  btn.disabled = true;
  btn.textContent = "⏳ 高速区間抽出・ETC料金・各地の天気を計算中...";

  try {
    const legCount = points.length - 1;
    const hwyPromises = [];
    const localPromises = [];

    for (let i = 0; i < legCount; i++) {
      hwyPromises.push(callRoutesApi(points[i], points[i + 1], true, apiKey));
      localPromises.push(callRoutesApi(points[i], points[i + 1], false, apiKey));
    }

    const [hwyRawLegs, localRawLegs] = await Promise.all([
      Promise.all(hwyPromises),
      Promise.all(localPromises)
    ]);

    const mixRawLegs = mixModes.map((m, idx) => (m === "hwy" ? hwyRawLegs[idx] : localRawLegs[idx]));

    const hwyStrat = buildScheduleForStrategy(points, hwyRawLegs, hwyModes, stayMins, baseDateObj, timeMode, opts);
    const mixStrat = buildScheduleForStrategy(points, mixRawLegs, mixModes, stayMins, baseDateObj, timeMode, opts);
    const localStrat = buildScheduleForStrategy(points, localRawLegs, localModes, stayMins, baseDateObj, timeMode, opts);

    lastResult = {
      points,
      stayMins,
      mixModes,
      opts,
      hwy: hwyStrat,
      mix: mixStrat,
      local: localStrat
    };

    await fetchAllLegWeathers(lastResult, apiKey);

    document.getElementById("resultsWrapper").style.display = "flex";
    renderStrategyComparison(lastResult);
    renderDetailSection(lastResult, currentDetailTab);

    const lastLeg = mixStrat.legs[mixStrat.legs.length - 1];
    updateDestinationWeatherBanner(dest, mixStrat.endTime, lastLeg ? lastLeg.weather : null);

    await ensureGoogleMapsLoaded(apiKey);
    renderMapRoutes(lastResult, currentMapMode);

    document.getElementById("resultsWrapper").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    console.error(err);
    alert("ルート計算中にエラーが発生しました:\n" + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "🚀 ルート・滞在時間・天気・コスト比較を実行";
  }
}

/* ==========================================================================
   8. Open-Meteo ピンポイント天気予報（最終目的地 ＋ 各区間到着地）
   ========================================================================== */
const weatherCache = new Map();

async function resolveLatLngForPlace(placeName, fallbackLatLng, apiKey) {
  if (fallbackLatLng && typeof fallbackLatLng.latitude === "number") {
    return { lat: fallbackLatLng.latitude, lng: fallbackLatLng.longitude };
  }
  const m = placeName.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (m) {
    return { lat: parseFloat(m[1]), lng: parseFloat(m[2]) };
  }
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(placeName)}&language=ja&key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = await res.json();
  if (data.results && data.results[0]) {
    const loc = data.results[0].geometry.location;
    return { lat: loc.lat, lng: loc.lng };
  }
  return null;
}

async function fetchHourlyWeatherAt(lat, lng, targetDateObj) {
  const yyyy = targetDateObj.getFullYear();
  const mm = String(targetDateObj.getMonth() + 1).padStart(2, "0");
  const dd = String(targetDateObj.getDate()).padStart(2, "0");
  const dateKey = `${yyyy}-${mm}-${dd}`;
  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}_${dateKey}`;

  let hourlyData = weatherCache.get(cacheKey);
  if (!hourlyData) {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,precipitation_probability,weather_code&timezone=Asia%2FTokyo&start_date=${dateKey}&end_date=${dateKey}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    if (!json.hourly || !Array.isArray(json.hourly.time)) return null;
    hourlyData = json.hourly;
    weatherCache.set(cacheKey, hourlyData);
  }

  let targetHour = targetDateObj.getHours();
  if (targetDateObj.getMinutes() >= 30 && targetHour < 23) {
    targetHour += 1;
  }
  const targetIsoPrefix = `${dateKey}T${String(targetHour).padStart(2, "0")}:00`;
  const idx = hourlyData.time.indexOf(targetIsoPrefix);
  if (idx === -1) return null;

  const code = hourlyData.weather_code[idx];
  const temp = hourlyData.temperature_2m[idx];
  const pop = hourlyData.precipitation_probability ? hourlyData.precipitation_probability[idx] : null;
  const decoded = decodeWmoWeather(code);

  return {
    icon: decoded.icon,
    text: decoded.text,
    temp: typeof temp === "number" ? temp.toFixed(1) : "--",
    pop: typeof pop === "number" ? pop : "--"
  };
}

async function fetchAllLegWeathers(result, apiKey) {
  const tasks = [];
  for (const stratKey of ["mix", "hwy"]) {
    const strat = result[stratKey];
    for (const leg of strat.legs) {
      tasks.push(
        (async () => {
          try {
            const coords = await resolveLatLngForPlace(leg.to, leg.endLatLng, apiKey);
            if (!coords) return;
            const w = await fetchHourlyWeatherAt(coords.lat, coords.lng, leg.arrTime);
            leg.weather = w;
          } catch (e) {
            console.warn("Leg weather fetch skipped:", leg.to, e);
          }
        })()
      );
    }
  }
  await Promise.all(tasks);
}

function updateDestinationWeatherBanner(destName, arrTimeObj, weatherObj) {
  const banner = document.getElementById("weatherBanner");
  const m = arrTimeObj.getMonth() + 1;
  const d = arrTimeObj.getDate();
  const timeStr = formatTime(arrTimeObj);

  document.getElementById("weatherTitle").textContent = `${destName} 最終到着予定（${m}/${d} ${timeStr}頃）の天気予報`;

  if (weatherObj) {
    document.getElementById("weatherIcon").textContent = weatherObj.icon;
    document.getElementById("weatherDesc").textContent = `${weatherObj.text}（現地ピンポイント予報）`;
    document.getElementById("weatherTemp").textContent = `気温 ${weatherObj.temp}℃`;
    document.getElementById("weatherPop").textContent = `降水確率 ${weatherObj.pop}%`;
    banner.classList.add("show");
  } else {
    document.getElementById("weatherIcon").textContent = "📅";
    document.getElementById("weatherDesc").textContent = "予報対象期間外（過去日時または16日以上先）";
    document.getElementById("weatherTemp").textContent = "気温 --℃";
    document.getElementById("weatherPop").textContent = "降水確率 --%";
    banner.classList.add("show");
  }
}

function decodeWmoWeather(code) {
  if (code === 0) return { icon: "☀️", text: "快晴" };
  if (code === 1) return { icon: "🌤️", text: "晴れ" };
  if (code === 2) return { icon: "⛅", text: "晴れ時々曇り" };
  if (code === 3) return { icon: "☁️", text: "曇り" };
  if (code === 45 || code === 48) return { icon: "🌫️", text: "霧" };
  if (code >= 51 && code <= 57) return { icon: "🌦️", text: "霧雨" };
  if (code >= 61 && code <= 67) return { icon: "☔", text: "雨" };
  if (code >= 71 && code <= 77) return { icon: "❄️", text: "雪" };
  if (code >= 80 && code <= 82) return { icon: "🌧️", text: "にわか雨" };
  if (code >= 85 && code <= 86) return { icon: "🌨️", text: "にわか雪" };
  if (code >= 95) return { icon: "⛈️", text: "雷雨" };
  return { icon: "⛅", text: "晴れ時々曇り" };
}

/* ==========================================================================
   9. 3ルート戦略比較カード描画（下道比 ＋ 全高速比 / ミックス比 対応）
   ========================================================================== */
function formatSignedDiff(val, unit) {
  if (val === 0) return `±0${unit}`;
  return `${val > 0 ? "+" : "-"}${Math.abs(val).toLocaleString()}${unit}`;
}

function renderStrategyComparison(res) {
  const wpCount = res.stayMins.length;
  const legCount = res.mix.legs.length;
  const totalStay = res.mix.totalStayMin;

  document.getElementById("compareHeaderTitle").textContent =
    `3ルート戦略比較（経由地${wpCount}ヶ所 / 全${legCount}区間 / 滞在計${formatDuration(totalStay)}）`;

  const localBase = res.local;
  const hwyBase = res.hwy;
  const mixBase = res.mix;

  const candidates = [
    { key: "hwy", title: "全高速", data: res.hwy },
    {
      key: "mix",
      title: `ミックス (${res.mixModes.map((m) => (m === "hwy" ? "高速" : "下道")).join("➔")})`,
      data: res.mix
    },
    { key: "local", title: "全下道", data: res.local }
  ];

  candidates.forEach((c) => {
    if (c.key === "local") {
      c.savedMin = 0;
      c.extraCost = 0;
      c.cospaPerHour = Infinity;
    } else {
      c.savedMin = localBase.totalMoveMin - c.data.totalMoveMin;
      c.extraCost = c.data.totalCost - localBase.totalCost;
      c.cospaPerHour = c.savedMin > 0 ? Math.round(c.extraCost / (c.savedMin / 60)) : Infinity;
    }
  });

  let bestKey = null;
  let bestScore = Infinity;
  candidates.forEach((c) => {
    if (c.key !== "local" && c.savedMin >= 15 && c.cospaPerHour < bestScore) {
      bestScore = c.cospaPerHour;
      bestKey = c.key;
    }
  });

  const split = res.opts.splitCount;
  const grid = document.getElementById("strategyCards");
  grid.innerHTML = candidates
    .map((c) => {
      const d = c.data;
      const isBest = c.key === bestKey;
      const hasDisc = d.totalNormalToll > d.totalFinalToll;
      const tagText =
        c.key === "local"
          ? "一般道優先"
          : hasDisc
          ? "ETC割引 (-30%反映)"
          : "ETC通常料金";

      const localDiffText =
        c.key === "local"
          ? "基準ルート"
          : `${c.savedMin >= 0 ? "-" + c.savedMin : "+" + Math.abs(c.savedMin)}分 (${c.extraCost >= 0 ? "+" : ""}${c.extraCost.toLocaleString()}円)`;

      let crossCompareRow = "";
      if (c.key === "mix") {
        const diffMinVsHwy = mixBase.totalMoveMin - hwyBase.totalMoveMin;
        const diffEtcVsHwy = mixBase.totalFinalToll - hwyBase.totalFinalToll;
        const diffTotalVsHwy = mixBase.totalCost - hwyBase.totalCost;
        const etcColor = diffEtcVsHwy <= 0 ? "var(--success)" : "var(--danger)";
        crossCompareRow = `
          <tr>
            <td>全高速比</td>
            <td style="color:${etcColor};">${formatSignedDiff(diffMinVsHwy, "分")} / ETC ${formatSignedDiff(diffEtcVsHwy, "円")}（総額 ${formatSignedDiff(diffTotalVsHwy, "円")}）</td>
          </tr>`;
      } else if (c.key === "hwy") {
        const diffMinVsMix = hwyBase.totalMoveMin - mixBase.totalMoveMin;
        const diffEtcVsMix = hwyBase.totalFinalToll - mixBase.totalFinalToll;
        const diffTotalVsMix = hwyBase.totalCost - mixBase.totalCost;
        crossCompareRow = `
          <tr>
            <td>ミックス比</td>
            <td>${formatSignedDiff(diffMinVsMix, "分")} / ETC ${formatSignedDiff(diffEtcVsMix, "円")}（総額 ${formatSignedDiff(diffTotalVsMix, "円")}）</td>
          </tr>`;
      }

      const distDisplay =
        c.key === "local"
          ? `${d.totalDistKm.toFixed(1)} km`
          : `${d.totalDistKm.toFixed(1)} km（高速${d.totalHwyKm.toFixed(1)}km）`;

      const cospaText =
        c.key === "local"
          ? "コスト最安"
          : c.savedMin > 0
          ? `${c.cospaPerHour.toLocaleString()}円 / 1h短縮`
          : "時間短縮なし";

      const perPersonHtml =
        split > 1
          ? `<div style="font-size:12px; font-weight:800; color:#fde047;">1人あたり ${Math.round(d.totalCost / split).toLocaleString()}円（${split}人割）</div>`
          : "";

      return `
        <div class="strat-card ${isBest ? "best" : ""}">
          ${isBest ? `<div class="best-badge">🏆 時間コスパ最良</div>` : ""}
          <div>
            <div class="strat-name">${escapeHtml(c.title)}</div>
            <div class="strat-time-range">${formatTime(d.startTime)}発 ➔ ${formatTime(d.endTime)}最終着</div>
            <div class="strat-tag">${tagText}</div>

            <table class="strat-table">
              <tr><td>距離</td><td>${distDisplay}</td></tr>
              <tr><td>所要時間</td><td>走行${formatDuration(d.totalMoveMin)}＋滞在${formatDuration(d.totalStayMin)}</td></tr>
              <tr><td>燃料費</td><td>約${d.fuelCost.toLocaleString()}円</td></tr>
              <tr><td>高速代</td><td>${d.totalFinalToll.toLocaleString()}円</td></tr>
              <tr><td>下道比</td><td>${localDiffText}</td></tr>
              ${crossCompareRow}
              <tr><td>時間コスパ</td><td>${cospaText}</td></tr>
            </table>
          </div>

          <div class="strat-total-box">
            <div>
              <div class="strat-total-price">計 ${d.totalCost.toLocaleString()}円</div>
              ${perPersonHtml}
            </div>
            <div class="strat-total-sub">燃料費 ＋ ETC料金</div>
          </div>
        </div>
      `;
    })
    .join("");
}

/* ==========================================================================
   10. 区間別タイムスケジュール（到着地天気バッジ付）・ETC割引内訳＆ナビ連携
   ========================================================================== */
function switchDetailTab(tab) {
  currentDetailTab = tab;
  document.getElementById("tabMixDetail").classList.toggle("active", tab === "mix");
  document.getElementById("tabHwyDetail").classList.toggle("active", tab === "hwy");
  if (lastResult) {
    renderDetailSection(lastResult, tab);
  }
}

function renderDetailSection(res, tab) {
  const hwy = res.hwy;
  const mix = res.mix;
  const target = tab === "mix" ? mix : hwy;
  const labelName = tab === "mix" ? "ミックスルート" : "全高速ルート";

  const etcDiff = mix.totalFinalToll - hwy.totalFinalToll;
  const timeDiff = mix.totalMoveMin - hwy.totalMoveMin;
  const diffBadgeHtml = `<span class="etc-disc">（全高速比：時間 ${formatSignedDiff(timeDiff, "分")} / ETC ${formatSignedDiff(etcDiff, "円")}）</span>`;

  document.getElementById("tollSummaryBox").innerHTML = `
    <div>【全高速ルート】 走行${formatDuration(hwy.totalMoveMin)}（高速実距離${hwy.totalHwyKm.toFixed(1)}km） / 通常ETC: ${hwy.totalNormalToll.toLocaleString()}円 ➔ <span class="etc-disc">適用後: ${hwy.totalFinalToll.toLocaleString()}円</span></div>
    <div>【ミックスルート（全${mix.legs.length}区間 / 走行${formatDuration(mix.totalMoveMin)}＋滞在${formatDuration(mix.totalStayMin)}）】 通常ETC: ${mix.totalNormalToll.toLocaleString()}円 ➔ <span class="etc-disc">適用後: ${mix.totalFinalToll.toLocaleString()}円</span> ${diffBadgeHtml}</div>
  `;

  document.getElementById("legDetailTitle").textContent =
    `▼ ${labelName} 区間別タイムテーブル＆適用ETC明細（到着時刻の現地天気付）`;

  const listEl = document.getElementById("legTimelineList");
  listEl.innerHTML = target.legs
    .map((leg) => {
      let etcHtml = "ETC 0円";
      let hwyDistTag = "";
      if (leg.isHwy) {
        hwyDistTag = `うち高速${leg.highwayKm.toFixed(1)}km / `;
        if (leg.normalToll > leg.finalToll) {
          etcHtml = `<span class="etc-disc">${leg.discountLabel} ETC ${leg.finalToll.toLocaleString()}円</span> <span class="etc-orig">(通常${leg.normalToll.toLocaleString()}円)</span>`;
        } else {
          etcHtml = `ETC ${leg.finalToll.toLocaleString()}円`;
        }
      }

      const wpTag = leg.toWaypointNumber
        ? `経由地${leg.toWaypointNumber}（${escapeHtml(leg.to)}）`
        : escapeHtml(leg.to);
      const stayHtml =
        leg.stayMin > 0
          ? `<span class="stay-pill">⏱ ${wpTag} 滞在${leg.stayMin}分 ➔ ${formatTime(leg.nextDepTime)}発</span>`
          : "";

      const weatherHtml = leg.weather
        ? `<span class="leg-weather-pill">${leg.weather.icon} ${escapeHtml(leg.to)}到着時: ${leg.weather.text} ${leg.weather.temp}℃ / 降水${leg.weather.pop}%</span>`
        : "";

      const badgesRow =
        stayHtml || weatherHtml
          ? `<div class="leg-badges-row">${stayHtml}${weatherHtml}</div>`
          : "";

      return `
        <li class="leg-item">
          <div class="leg-top">
            <span class="time-pill">${formatTime(leg.depTime)}発 ➔ ${formatTime(leg.arrTime)}着</span>
            <span class="mode-pill ${leg.isHwy ? "" : "local"}">区間${leg.index}（${leg.isHwy ? "高速" : "下道"}）</span>
            <strong>${escapeHtml(leg.from)} ➔ ${escapeHtml(leg.to)}</strong>
          </div>
          <div style="color:var(--text-muted); font-size:12px; font-weight:700;">
            （総${leg.distanceKm.toFixed(1)}km / ${hwyDistTag}移動${formatDuration(leg.durationMin)} / ${etcHtml}）
          </div>
          ${badgesRow}
        </li>
      `;
    })
    .join("");

  document.getElementById("naviSectionTitle").textContent =
    `▼ ${labelName} 区間別ナビ開始（全${target.legs.length}区間）`;

  const legNaviEl = document.getElementById("legNaviGrid");
  let naviHtml = target.legs
    .map((leg) => {
      const url = buildGoogleMapsDirUrl(leg.from, leg.to, [], !leg.isHwy);
      return `<a class="btn-navi" href="${url}" target="_blank" rel="noopener">区間${leg.index} を開始（${escapeHtml(leg.from)} ➔ ${escapeHtml(leg.to)}）</a>`;
    })
    .join("");

  const allWaypoints = res.points.slice(1, -1);
  const bulkMixUrl = buildGoogleMapsDirUrl(res.points[0], res.points[res.points.length - 1], allWaypoints, false);
  naviHtml += `<a class="btn-navi full" href="${bulkMixUrl}" target="_blank" rel="noopener">全経由地まとめてGoogleマップで開く</a>`;
  legNaviEl.innerHTML = naviHtml;

  const bulkHwyUrl = buildGoogleMapsDirUrl(res.points[0], res.points[res.points.length - 1], allWaypoints, false);
  const bulkLocalUrl = buildGoogleMapsDirUrl(res.points[0], res.points[res.points.length - 1], allWaypoints, true);
  document.getElementById("bulkNaviGrid").innerHTML = `
    <a class="btn-navi dark" href="${bulkHwyUrl}" target="_blank" rel="noopener">全高速優先（経由地含む）でナビ開始</a>
    <a class="btn-navi dark" href="${bulkLocalUrl}" target="_blank" rel="noopener">全下道優先（経由地含む）でナビ開始</a>
  `;
}

function buildGoogleMapsDirUrl(origin, destination, waypointsArr, avoidHighways) {
  const params = new URLSearchParams();
  params.set("api", "1");
  params.set("origin", origin);
  params.set("destination", destination);
  params.set("travelmode", "driving");
  if (waypointsArr && waypointsArr.length > 0) {
    params.set("waypoints", waypointsArr.join("|"));
  }
  if (avoidHighways) {
    params.set("avoid", "highways,tolls");
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/* ==========================================================================
   11. Google Maps JS API & ポリライン・ピン・渋滞レイヤー描画
   ========================================================================== */
function ensureGoogleMapsLoaded(apiKey) {
  if (window.google && window.google.maps && window.google.maps.geometry) {
    return Promise.resolve();
  }
  if (mapsScriptLoaded) {
    return new Promise((resolve) => {
      const timer = setInterval(() => {
        if (window.google && window.google.maps && window.google.maps.geometry) {
          clearInterval(timer);
          resolve();
        }
      }, 100);
    });
  }
  mapsScriptLoaded = true;
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=geometry&language=ja`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Google Maps JavaScript API の読み込みに失敗しました"));
    document.head.appendChild(script);
  });
}

function toggleTrafficLayer() {
  isTrafficOn = !isTrafficOn;
  const btn = document.getElementById("btnTrafficToggle");
  btn.textContent = `🚦 渋滞線：${isTrafficOn ? "ON" : "OFF"}`;
  btn.classList.toggle("active", isTrafficOn);
  if (trafficLayer && gMap) {
    trafficLayer.setMap(isTrafficOn ? gMap : null);
  }
}

function switchMapRoute(mode) {
  currentMapMode = mode;
  document.getElementById("btnMapMix").classList.toggle("active", mode === "mix");
  document.getElementById("btnMapHwy").classList.toggle("active", mode === "hwy");
  document.getElementById("btnMapLocal").classList.toggle("active", mode === "local");
  if (lastResult) {
    renderMapRoutes(lastResult, mode);
  }
}

function renderMapRoutes(res, mode) {
  const mapEl = document.getElementById("map");
  if (!gMap) {
    gMap = new google.maps.Map(mapEl, {
      center: { lat: 35.248, lng: 136.78 },
      zoom: 10,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: true
    });
    trafficLayer = new google.maps.TrafficLayer();
  }

  trafficLayer.setMap(isTrafficOn ? gMap : null);

  mapPolylines.forEach((p) => p.setMap(null));
  mapPolylines = [];
  mapMarkers.forEach((m) => m.setMap(null));
  mapMarkers = [];

  const strat = res[mode];
  const bounds = new google.maps.LatLngBounds();

  strat.legs.forEach((leg, idx) => {
    if (leg.encodedPolyline && google.maps.geometry && google.maps.geometry.encoding) {
      const path = google.maps.geometry.encoding.decodePath(leg.encodedPolyline);
      path.forEach((pt) => bounds.extend(pt));

      const strokeColor = leg.isHwy ? "#2563eb" : "#f97316";
      const poly = new google.maps.Polyline({
        path,
        geodesic: true,
        strokeColor,
        strokeOpacity: 0.9,
        strokeWeight: 6,
        map: gMap
      });
      mapPolylines.push(poly);

      if (idx === 0 && path.length > 0) {
        addPinMarker(path[0], "S", "#16a34a", `出発: ${leg.from}`);
      }
      if (path.length > 0) {
        const isLast = idx === strat.legs.length - 1;
        const label = isLast ? "G" : String(idx + 1);
        const color = isLast ? "#dc2626" : "#0f172a";
        addPinMarker(path[path.length - 1], label, color, `${isLast ? "目的地" : "経由地" + (idx + 1)}: ${leg.to}`);
      }
    }
  });

  if (!bounds.isEmpty()) {
    gMap.fitBounds(bounds);
  }
}

function addPinMarker(position, labelText, bgColor, titleText) {
  const svgPin = `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="42" viewBox="0 0 34 42">
    <path d="M17 0C7.6 0 0 7.6 0 17c0 12.7 17 25 17 25s17-12.3 17-25C34 7.6 26.4 0 17 0z" fill="${bgColor}"/>
    <circle cx="17" cy="16" r="11" fill="#ffffff"/>
    <text x="17" y="21" text-anchor="middle" font-size="13" font-weight="bold" font-family="sans-serif" fill="${bgColor}">${labelText}</text>
  </svg>`;

  const marker = new google.maps.Marker({
    position,
    map: gMap,
    title: titleText,
    icon: {
      url: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgPin),
      scaledSize: new google.maps.Size(34, 42),
      anchor: new google.maps.Point(17, 42)
    }
  });
  mapMarkers.push(marker);
}

/* ==========================================================================
   12. ユーティリティ
   ========================================================================== */
function formatTime(dt) {
  const hh = String(dt.getHours()).padStart(2, "0");
  const mm = String(dt.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function formatDuration(totalMin) {
  const m = Math.max(0, Math.round(totalMin));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h > 0 && rem > 0) return `${h}時間${rem}分`;
  if (h > 0) return `${h}時間`;
  return `${rem}分`;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeJs(str) {
  return String(str || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

// 初期化実行
window.addEventListener("DOMContentLoaded", () => {
  loadSettings();
  setNowDateTime();
});
