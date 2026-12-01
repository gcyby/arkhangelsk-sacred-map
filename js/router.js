import { escapeHtml, STATUS_META, TYPE_LABELS } from './utils.js?v=20261201-1';

export function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function formatDuration(minutes) {
  const m = Math.round(minutes);
  if (m < 60) return `${m} мин`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h} ч ${rem} мин` : `${h} ч`;
}

// Nearest-neighbor + 2-opt route ordering (keeps first stop fixed)
export function optimizeStopsOrder(stops) {
  if (stops.length <= 2) return [...stops];
  const remaining = stops.slice(1);
  const ordered = [stops[0]];
  while (remaining.length) {
    const last = ordered[ordered.length - 1];
    let bestIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineKm(last.lat, last.lon, remaining[i].lat, remaining[i].lon);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }
  // 2-opt pass
  let improved = true;
  let iter = 0;
  while (improved && iter < 40) {
    improved = false;
    iter++;
    for (let i = 1; i < ordered.length - 2; i++) {
      for (let j = i + 1; j < ordered.length - 1; j++) {
        const d1 = haversineKm(ordered[i - 1].lat, ordered[i - 1].lon, ordered[i].lat, ordered[i].lon) +
                   haversineKm(ordered[j].lat, ordered[j].lon, ordered[j + 1].lat, ordered[j + 1].lon);
        const d2 = haversineKm(ordered[i - 1].lat, ordered[i - 1].lon, ordered[j].lat, ordered[j].lon) +
                   haversineKm(ordered[i].lat, ordered[i].lon, ordered[j + 1].lat, ordered[j + 1].lon);
        if (d2 + 0.01 < d1) {
          const rev = ordered.slice(i, j + 1).reverse();
          ordered.splice(i, j - i + 1, ...rev);
          improved = true;
        }
      }
    }
  }
  return ordered;
}

// Fetch real road/foot route via public OSRM with straight-line fallback & sanity checks
export async function computeRouteGeometry(stops, mode) {
  if (stops.length < 2) {
    return { coordinates: stops.map(s => [s.lat, s.lon]), distanceKm: 0, travelMin: 0, legs: [], isFallback: false };
  }

  // Straight-line baseline & fallback calculation
  const factor = mode === 'foot' ? 1.22 : 1.32;
  const speedKmh = mode === 'foot' ? 4.5 : 50.0;
  const fallbackLegs = [];
  let straightTotalKm = 0;
  let fbDist = 0;
  for (let i = 0; i < stops.length - 1; i++) {
    const rawKm = haversineKm(stops[i].lat, stops[i].lon, stops[i + 1].lat, stops[i + 1].lon);
    straightTotalKm += rawKm;
    const km = rawKm * factor;
    const min = (km / speedKmh) * 60;
    fbDist += km;
    fallbackLegs.push({ distanceKm: km, durationMin: min });
  }
  const fallbackResult = {
    coordinates: stops.map(s => [s.lat, s.lon]),
    distanceKm: fbDist,
    travelMin: (fbDist / speedKmh) * 60,
    legs: fallbackLegs,
    isFallback: true
  };

  // Skip OSRM when too many points or all points are within < 0.25 km of each other
  if (stops.length > 25 || straightTotalKm < 0.25) return fallbackResult;

  try {
    const profile = mode === 'foot' ? 'foot' : 'driving';
    const coordsStr = stops.map(s => `${s.lon},${s.lat}`).join(';');
    const url = `https://router.project-osrm.org/route/v1/${profile}/${coordsStr}?overview=full&geometries=geojson`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return fallbackResult;

    const data = await res.json();
    const route = data.routes?.[0];
    if (!route || !route.geometry?.coordinates?.length) return fallbackResult;

    const distKm = route.distance / 1000;
    // Sanity check: reject OSRM routes that detour across White Sea ferries or mainland loops
    // (e.g. 668 km loop through Karelia for a 1.5 km Solovki island walk)
    if (distKm > Math.max(straightTotalKm * 3.2, straightTotalKm + 20)) {
      return fallbackResult;
    }

    const rawLegs = route.legs || [];
    for (let i = 0; i < rawLegs.length; i++) {
      const legKm = rawLegs[i].distance / 1000;
      const rawKm = haversineKm(stops[i].lat, stops[i].lon, stops[i + 1].lat, stops[i + 1].lon);
      if (legKm > Math.max(rawKm * 4.0, rawKm + 15)) {
        return fallbackResult;
      }
    }

    const legs = rawLegs.map((leg, i) => {
      const lKm = leg.distance / 1000;
      const lMin = mode === 'foot' ? (lKm / 4.5) * 60 : Math.max(leg.duration / 60, (lKm / 65) * 60);
      return { distanceKm: lKm, durationMin: lMin || fallbackLegs[i]?.durationMin || 0 };
    });
    const travelMin = legs.reduce((acc, l) => acc + l.durationMin, 0);

    return {
      coordinates: route.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
      distanceKm: distKm,
      travelMin,
      legs,
      isFallback: false
    };
  } catch {
    return fallbackResult;
  }
}

export function exportRouteGPX(stops, mode, routeName = 'Экскурсионный маршрут') {
  const now = new Date().toISOString();
  const wpts = stops.map((s, i) => `
  <wpt lat="${s.lat}" lon="${s.lon}">
    <name>${escapeHtml(`${i + 1}. ${s.name}`)}</name>
    <desc>${escapeHtml([STATUS_META[s.status]?.label, s.settlement, s.year].filter(Boolean).join(' · '))}</desc>
  </wpt>`).join('');

  const trkpts = stops.map(s => `      <trkpt lat="${s.lat}" lon="${s.lon}"><name>${escapeHtml(s.name)}</name></trkpt>`).join('\n');
  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="ArkhangelskSacredMap" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeHtml(routeName)} (${mode === 'foot' ? 'Пеший' : 'Автобусный'})</name>
    <time>${now}</time>
  </metadata>${wpts}
  <trk>
    <name>${escapeHtml(routeName)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;

  const blob = new Blob([gpx], { type: 'application/gpx+xml;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `arkhangelsk-route-${mode}.gpx`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function openPrintableExcursion(stops, mode, dwellMin, routeStats) {
  const win = window.open('', '_blank', 'width=900,height=750');
  if (!win) {
    alert('Разрешите всплывающие окна в браузере, чтобы открыть печатную версию маршрута.');
    return;
  }
  const modeLabel = mode === 'foot' ? 'Пешеходная экскурсия' : 'Автобусная экскурсия';
  const totalExcursionMin = routeStats.travelMin + stops.length * dwellMin;

  const cardsHtml = stops.map((s, idx) => {
    const leg = routeStats.legs[idx];
    const legHtml = leg
      ? `<div class="leg-note">↓ Переход / переезд к следующей точке: ~${leg.distanceKm.toFixed(1)} км (${formatDuration(leg.durationMin)})</div>`
      : '';
    const st = STATUS_META[s.status]?.label || '';
    return `
      <div class="stop-card">
        <div class="stop-head">
          <span class="stop-num">${idx + 1}</span>
          <div>
            <h2>${escapeHtml(s.name)}</h2>
            <div class="stop-meta">${escapeHtml([st, TYPE_LABELS[s.type], s.year, s.settlement, s.address].filter(Boolean).join(' · '))}</div>
          </div>
        </div>
        ${s.loss_reason ? `<div class="loss-box"><strong>Утрата / статус:</strong> ${escapeHtml(s.loss_reason)}</div>` : ''}
        <p class="history">${escapeHtml((s.history || '').slice(0, 900))}${(s.history || '').length > 900 ? '…' : ''}</p>
        <div class="coords">Координаты: ${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}</div>
      </div>
      ${legHtml}
    `;
  }).join('');

  win.document.write(`<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(modeLabel)} — Маршрутный лист экскурсовода</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1c242b; margin: 28px; line-height: 1.48; }
    h1 { margin: 0 0 6px; font-size: 22px; }
    .summary { background: #f3f1eb; border: 1px solid #d9d3c4; border-radius: 8px; padding: 12px 16px; margin-bottom: 18px; display: flex; gap: 20px; flex-wrap: wrap; font-size: 14px; }
    .stop-card { border: 1px solid #d5dbe0; border-radius: 8px; padding: 12px 14px; break-inside: avoid; }
    .stop-head { display: flex; gap: 12px; align-items: flex-start; margin-bottom: 6px; }
    .stop-num { width: 28px; height: 28px; border-radius: 50%; background: #1d4e6b; color: #fff; font-weight: 700; display: grid; place-items: center; flex-shrink: 0; }
    h2 { margin: 0; font-size: 16px; }
    .stop-meta { font-size: 12px; color: #5b6570; margin-top: 2px; }
    .loss-box { background: #fef2f2; border-left: 3px solid #b91c1c; padding: 6px 10px; font-size: 13px; margin: 8px 0; }
    .history { font-size: 13px; margin: 6px 0; }
    .coords { font-size: 11px; color: #64748b; font-family: monospace; }
    .leg-note { margin: 6px 0 10px 14px; font-size: 12px; color: #1d4e6b; font-weight: 600; }
    .print-bar { margin-bottom: 16px; }
    @media print { .print-bar { display: none; } body { margin: 12mm; } }
  </style>
</head>
<body>
  <div class="print-bar"><button onclick="window.print()" style="padding:8px 16px;font-size:14px;cursor:pointer;">🖨 Печать / Сохранить в PDF</button></div>
  <h1>${escapeHtml(modeLabel)} по Архангельской области</h1>
  <div class="summary">
    <span><strong>Точек:</strong> ${stops.length}</span>
    <span><strong>Протяжённость:</strong> ${routeStats.distanceKm.toFixed(1)} км</span>
    <span><strong>В пути:</strong> ~${formatDuration(routeStats.travelMin)}</span>
    <span><strong>Всего с осмотром (${dwellMin} мин/точка):</strong> ~${formatDuration(totalExcursionMin)}</span>
  </div>
  ${cardsHtml}
</body>
</html>`);
  win.document.close();
}

export const CURATED_TOURS = [
  {
    id: 'tour-ark-walk',
    title: 'Архангельск: утраченные соборы и конфессии (пешая)',
    mode: 'foot',
    ids: ['sobory-28912', 'curated-ark-kirk', 'curated-ark-catholic-lost', 'curated-ark-mosque', 'sobory-08762', 'sobory-08655', 'sobory-21041']
  },
  {
    id: 'tour-spb-walk',
    title: 'Санкт-Петербург: соборы и конфессии (пешая)',
    mode: 'foot',
    ids: ['sobory-01555', 'curated-spb-kazansky', 'curated-spb-petrikirche', 'curated-spb-catholic', 'curated-spb-spas-krovi', 'curated-spb-mosque']
  },
  {
    id: 'tour-novgorod-walk',
    title: 'Великий Новгород: Кремль, София и Юрьев монастырь',
    mode: 'bus',
    ids: ['curated-nov-sofia', 'sobory-00429', 'sobory-00164']
  },
  {
    id: 'tour-pskov-bus',
    title: 'Древний Псков и Псково-Печерская обитель (автобусная)',
    mode: 'bus',
    ids: ['sobory-00256', 'sobory-00282']
  },
  {
    id: 'tour-kaliningrad-walk',
    title: 'Калининград: остров Канта, Новая синагога и кирхи (пешая)',
    mode: 'foot',
    ids: ['curated-kld-cathedral', 'curated-kld-synagogue']
  },
  {
    id: 'tour-vologda-bus',
    title: 'Вологда — Кирилло-Белозерский — Ферапонтово (автобусная)',
    mode: 'bus',
    ids: ['sobory-00233', 'sobory-05139', 'sobory-00501']
  },
  {
    id: 'tour-kargopol-walk',
    title: 'Храмы Каргополя (пешая)',
    mode: 'foot',
    ids: ['sobory-00299', 'sobory-00300', 'sobory-07316', 'sobory-00301', 'sobory-07415', 'sobory-00303']
  },
  {
    id: 'tour-solvychegodsk-walk',
    title: 'Сольвычегодск Строгановых (пешая)',
    mode: 'foot',
    ids: ['sobory-06438', 'sobory-24692', 'sobory-06445', 'sobory-06446', 'sobory-39064']
  },
  {
    id: 'tour-solovki-walk',
    title: 'Соловецкий кремль и скиты (пешая)',
    mode: 'foot',
    ids: ['sobory-05746', 'sobory-05747', 'sobory-06782', 'sobory-37728', 'sobory-05748']
  },
  {
    id: 'tour-pomor-bus',
    title: 'Деревянное Поморье: Лявля — Архангельск — Нёнокса (автобусная)',
    mode: 'bus',
    ids: ['sobory-08891', 'sobory-21041', 'sobory-16203']
  }
];
