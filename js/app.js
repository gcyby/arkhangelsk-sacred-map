import {
  STATUS_META,
  TYPE_LABELS,
  CONFESSION_LABELS,
  MATERIAL_LABELS,
  MODEL3D_LABELS,
  escapeHtml,
  pluralObjects,
  getMarkerSymbol,
  getSilhouetteSvg
} from './utils.js?v=20261201-1';
import { Sacred3DViewer } from './viewer3d.js?v=20261201-1';
import {
  CURATED_TOURS,
  optimizeStopsOrder,
  computeRouteGeometry,
  exportRouteGPX,
  openPrintableExcursion,
  formatDuration
} from './router.js?v=20261201-1';

const DATA_VERSION = '20261201-1';
const YEAR_MIN_DEFAULT = 1045;
const YEAR_MAX_DEFAULT = 2026;

const SZFO_BOUNDS = [[54.3, 19.6], [70.0, 66.2]];

const REGION_NAMES = {
  arkhangelsk: 'Архангельская область',
  nao: 'Ненецкий АО',
  karelia: 'Республика Карелия',
  komi: 'Республика Коми',
  vologda: 'Вологодская область',
  murmansk: 'Мурманская область',
  leningrad: 'Ленинградская область',
  spb: 'г. Санкт-Петербург',
  novgorod: 'Новгородская область',
  pskov: 'Псковская область',
  kaliningrad: 'Калининградская область'
};

const state = {
  allObjects: [],
  objectsById: new Map(),
  loadedRegions: new Map(),
  regionLayers: new Map(),
  filtered: [],
  selectedId: null,
  region: 'all',
  status: 'all',
  type: 'all',
  district: 'all',
  material: 'all',
  confession: 'all',
  yearMin: YEAR_MIN_DEFAULT,
  yearMax: YEAR_MAX_DEFAULT,
  search: '',
  onlyPhoto: false,
  only3d: false,
  onlyHeritage: false,
  syncBounds: false,
  sort: 'featured',
  renderedCount: 0,
  pageSize: 40,
  activeTab: 'photo',
  viewer3d: null,
  markersById: new Map(),
  route: {
    stops: [],
    mode: 'foot',
    dwellMin: 20,
    stats: { distanceKm: 0, travelMin: 0, legs: [], isFallback: false },
    sideView: 'catalog'
  }
};

// DOM references
const els = {
  statTotal: document.getElementById('statTotal'),
  statActive: document.getElementById('statActive'),
  statRestoring: document.getElementById('statRestoring'),
  statInactive: document.getElementById('statInactive'),
  statRuins: document.getElementById('statRuins'),
  statLost: document.getElementById('statLost'),
  sidebar: document.getElementById('sidebar'),
  toggleSidebarBtn: document.getElementById('toggleSidebarBtn'),
  searchInput: document.getElementById('searchInput'),
  statusFilterGroup: document.getElementById('statusFilterGroup'),
  regionSelect: document.getElementById('regionSelect'),
  typeSelect: document.getElementById('typeSelect'),
  districtSelect: document.getElementById('districtSelect'),
  materialSelect: document.getElementById('materialSelect'),
  confessionSelect: document.getElementById('confessionSelect'),
  yearMinInput: document.getElementById('yearMinInput'),
  yearMaxInput: document.getElementById('yearMaxInput'),
  yearRangeLabel: document.getElementById('yearRangeLabel'),
  yearRangeFill: document.getElementById('yearRangeFill'),
  onlyPhotoCheck: document.getElementById('onlyPhotoCheck'),
  only3dCheck: document.getElementById('only3dCheck'),
  onlyHeritageCheck: document.getElementById('onlyHeritageCheck'),
  syncBoundsCheck: document.getElementById('syncBoundsCheck'),
  resetFiltersBtn: document.getElementById('resetFiltersBtn'),
  resultsCount: document.getElementById('resultsCount'),
  sortSelect: document.getElementById('sortSelect'),
  objectList: document.getElementById('objectList'),
  listPagination: document.getElementById('listPagination'),
  loadMoreBtn: document.getElementById('loadMoreBtn'),
  basemapSwitcher: document.getElementById('basemapSwitcher'),
  fitBoundsBtn: document.getElementById('fitBoundsBtn'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  themeIconSun: document.getElementById('themeIconSun'),
  themeIconMoon: document.getElementById('themeIconMoon'),
  detailDrawer: document.getElementById('detailDrawer'),
  closeDrawerBtn: document.getElementById('closeDrawerBtn'),
  copyShareBtn: document.getElementById('copyShareBtn'),
  drawerDistrict: document.getElementById('drawerDistrict'),
  mediaTabs: document.getElementById('mediaTabs'),
  detailPhoto: document.getElementById('detailPhoto'),
  photoFallback: document.getElementById('photoFallback'),
  zoomPhotoBtn: document.getElementById('zoomPhotoBtn'),
  photoStatusRibbon: document.getElementById('photoStatusRibbon'),
  galleryStrip: document.getElementById('galleryStrip'),
  photoPanel: document.getElementById('photoPanel'),
  model3dPanel: document.getElementById('model3dPanel'),
  viewer3dCanvas: document.getElementById('viewer3dCanvas'),
  viewer3dCaption: document.getElementById('viewer3dCaption'),
  v3dRotateBtn: document.getElementById('v3dRotateBtn'),
  v3dNightBtn: document.getElementById('v3dNightBtn'),
  v3dResetBtn: document.getElementById('v3dResetBtn'),
  detailBadges: document.getElementById('detailBadges'),
  detailTitle: document.getElementById('detailTitle'),
  detailLocation: document.getElementById('detailLocation'),
  lossCallout: document.getElementById('lossCallout'),
  lossCalloutTitle: document.getElementById('lossCalloutTitle'),
  lossReasonMeta: document.getElementById('lossReasonMeta'),
  lossReasonText: document.getElementById('lossReasonText'),
  detailMetaGrid: document.getElementById('detailMetaGrid'),
  detailHistory: document.getElementById('detailHistory'),
  detailCoordsText: document.getElementById('detailCoordsText'),
  copyCoordsBtn: document.getElementById('copyCoordsBtn'),
  detailExternalLinks: document.getElementById('detailExternalLinks'),
  openStatsBtn: document.getElementById('openStatsBtn'),
  openAboutBtn: document.getElementById('openAboutBtn'),
  statsModal: document.getElementById('statsModal'),
  statsModalBody: document.getElementById('statsModalBody'),
  aboutModal: document.getElementById('aboutModal'),
  lightboxModal: document.getElementById('lightboxModal'),
  lightboxImg: document.getElementById('lightboxImg'),
  lightboxCaption: document.getElementById('lightboxCaption'),
  openRouteBuilderBtn: document.getElementById('openRouteBuilderBtn'),
  topRouteCount: document.getElementById('topRouteCount'),
  sideRouteCount: document.getElementById('sideRouteCount'),
  catalogView: document.getElementById('catalogView'),
  routeView: document.getElementById('routeView'),
  dwellSelect: document.getElementById('dwellSelect'),
  routePlaceSelect: document.getElementById('routePlaceSelect'),
  generatePlaceRouteBtn: document.getElementById('generatePlaceRouteBtn'),
  routeIncludeLost: document.getElementById('routeIncludeLost'),
  routeOnlyFeatured: document.getElementById('routeOnlyFeatured'),
  curatedTourSelect: document.getElementById('curatedTourSelect'),
  loadCuratedTourBtn: document.getElementById('loadCuratedTourBtn'),
  routeSummary: document.getElementById('routeSummary'),
  routeStopTotal: document.getElementById('routeStopTotal'),
  routeDistTotal: document.getElementById('routeDistTotal'),
  routeTravelTotal: document.getElementById('routeTravelTotal'),
  routeFullTimeTotal: document.getElementById('routeFullTimeTotal'),
  routeSourceNote: document.getElementById('routeSourceNote'),
  routeStopsList: document.getElementById('routeStopsList'),
  routeFooter: document.getElementById('routeFooter'),
  optimizeRouteBtn: document.getElementById('optimizeRouteBtn'),
  shareRouteBtn: document.getElementById('shareRouteBtn'),
  clearRouteBtn: document.getElementById('clearRouteBtn'),
  printRouteBtn: document.getElementById('printRouteBtn'),
  exportGpxBtn: document.getElementById('exportGpxBtn'),
  toggleRouteStopBtn: document.getElementById('toggleRouteStopBtn')
};

// Initialize Map (centered on SZFO)
const map = L.map('map', {
  center: [61.5, 37.0],
  zoom: 5,
  minZoom: 4,
  maxZoom: 18,
  zoomControl: true
});

if (map.attributionControl) {
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" title="Leaflet">Leaflet</a>');
}

const baseLayers = {
  osm: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19
  }),
  topo: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenTopoMap (CC-BY-SA)',
    maxZoom: 17
  }),
  sat: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles &copy; Esri',
    maxZoom: 18
  }),
  dark: L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 19
  })
};

let currentBaseLayer = baseLayers.osm.addTo(map);

const clusterGroup = L.markerClusterGroup({
  chunkedLoading: true,
  maxClusterRadius: 48,
  spiderfyOnMaxZoom: true,
  showCoverageOnHover: false,
  disableClusteringAtZoom: 14
});
map.addLayer(clusterGroup);

const routeLayerGroup = L.layerGroup().addTo(map);

let boundaryLayer = null;

async function ensureRegionDetails(regionSlug) {
  if (!regionSlug) return;
  if (state.loadedRegions.has(regionSlug)) {
    return state.loadedRegions.get(regionSlug);
  }
  const p = fetch(`./data/regions/${regionSlug}.json?v=${DATA_VERSION}`)
    .then(r => (r.ok ? r.json() : []))
    .then(details => {
      details.forEach(d => {
        const target = state.objectsById.get(d.id);
        if (target) {
          Object.assign(target, d, { _detailed: true });
        }
      });
    })
    .catch(() => {});
  state.loadedRegions.set(regionSlug, p);
  return p;
}

async function init() {
  initEvents();
  initTheme();

  try {
    let idxRes = await fetch(`./data/index.json?v=${DATA_VERSION}`);
    if (!idxRes.ok) {
      idxRes = await fetch(`./data/index.json?v=${DATA_VERSION}&t=${Date.now()}`, { cache: 'reload' });
    }
    const bndRes = await fetch(`./data/szfo_boundaries.geojson?v=${DATA_VERSION}`)
      .then(r => (r.ok ? r : fetch(`./data/szfo_boundaries.geojson?v=${DATA_VERSION}&t=${Date.now()}`, { cache: 'reload' })))
      .catch(() => null);

    if (!idxRes.ok) throw new Error('Не удалось загрузить базу объектов');
    state.allObjects = await idxRes.json();
    state.allObjects.forEach(o => {
      if (!o.region) o.region = 'arkhangelsk';
      state.objectsById.set(o.id, o);
    });

    if (bndRes && bndRes.ok) {
      const geojson = await bndRes.json();
      boundaryLayer = L.geoJSON(geojson, {
        style: {
          color: '#1d4e6b',
          weight: 1.6,
          dashArray: '5 4',
          fillColor: '#1d4e6b',
          fillOpacity: 0.03
        },
        onEachFeature: (feat, layer) => {
          if (feat.properties?.slug) {
            state.regionLayers.set(feat.properties.slug, layer);
          }
        },
        interactive: false
      }).addTo(map);
    }

    populateRegions();
    populateDistricts();
    populateRouteSelectors();
    updateTopStats();
    applyFilters();
    restoreRouteFromUrlOrStorage();

    // Open deep-linked object if present in URL hash
    const hashMatch = window.location.hash.match(/object=([^&]+)/);
    if (hashMatch) {
      const targetId = decodeURIComponent(hashMatch[1]);
      const found = state.objectsById.get(targetId);
      if (found) selectObject(found, true);
    }
  } catch (err) {
    console.error(err);
    els.objectList.innerHTML = `<div class="loading-skeleton">Ошибка загрузки данных: ${escapeHtml(err.message)}</div>`;
  }
}

function populateRegions() {
  const counts = {};
  state.allObjects.forEach(o => {
    const r = o.region || 'arkhangelsk';
    counts[r] = (counts[r] || 0) + 1;
  });
  Object.entries(counts)
    .sort((a, b) => (REGION_NAMES[a[0]] || a[0]).localeCompare(REGION_NAMES[b[0]] || b[0], 'ru'))
    .forEach(([slug, cnt]) => {
      const opt = document.createElement('option');
      opt.value = slug;
      opt.textContent = `${REGION_NAMES[slug] || slug} (${cnt})`;
      els.regionSelect.appendChild(opt);
    });
}

function populateDistricts() {
  const cur = els.districtSelect.value;
  els.districtSelect.innerHTML = '<option value="all">Все районы и города</option>';
  const counts = {};
  state.allObjects.forEach(o => {
    if (state.region !== 'all' && o.region !== state.region) return;
    const d = o.district || 'Прочие районы';
    counts[d] = (counts[d] || 0) + 1;
  });
  Object.keys(counts).sort((a, b) => a.localeCompare(b, 'ru')).forEach(d => {
    const opt = document.createElement('option');
    opt.value = d;
    opt.textContent = `${d} (${counts[d]})`;
    els.districtSelect.appendChild(opt);
  });
  if (counts[cur]) {
    els.districtSelect.value = cur;
  } else {
    state.district = 'all';
    els.districtSelect.value = 'all';
  }
}

function updateTopStats() {
  const total = state.allObjects.length;
  const active = state.allObjects.filter(o => o.status === 'active').length;
  const restoring = state.allObjects.filter(o => o.status === 'restoring').length;
  const inactive = state.allObjects.filter(o => o.status === 'inactive').length;
  const ruins = state.allObjects.filter(o => o.status === 'ruins').length;
  const lost = state.allObjects.filter(o => o.status === 'lost').length;
  els.statTotal.textContent = total;
  els.statActive.textContent = active;
  if (els.statRestoring) els.statRestoring.textContent = restoring;
  els.statInactive.textContent = inactive;
  if (els.statRuins) els.statRuins.textContent = ruins;
  els.statLost.textContent = lost;
}

function applyFilters() {
  const q = state.search.trim().toLowerCase();
  const bounds = state.syncBounds ? map.getBounds() : null;
  const isYearFiltered = state.yearMin > YEAR_MIN_DEFAULT || state.yearMax < YEAR_MAX_DEFAULT;

  let list = state.allObjects.filter(o => {
    if (state.region !== 'all' && o.region !== state.region) return false;
    if (state.status !== 'all' && o.status !== state.status) return false;
    if (state.type !== 'all' && o.type !== state.type) return false;
    if (state.district !== 'all' && o.district !== state.district) return false;
    if (state.material !== 'all' && o.material !== state.material) return false;
    if (state.confession !== 'all' && o.confession !== state.confession) return false;
    if (isYearFiltered && (!o.year_num || o.year_num < state.yearMin || o.year_num > state.yearMax)) return false;
    if (state.onlyPhoto && !o.image) return false;
    if (state.only3d && !o.model3d) return false;
    if (state.onlyHeritage && !o.heritage_rank) return false;
    if (bounds && !bounds.contains([o.lat, o.lon])) return false;

    if (q) {
      const hay = `${o.name} ${o.settlement || ''} ${o.district || ''} ${REGION_NAMES[o.region] || ''} ${o.history || ''} ${o.loss_reason || ''} ${o.loss_category || ''} ${o.altars || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (state.sort === 'name') {
    list.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  } else if (state.sort === 'year_asc') {
    list.sort((a, b) => (a.year_num || 9999) - (b.year_num || 9999));
  } else if (state.sort === 'heritage_first') {
    list.sort((a, b) => ((b.heritage_rank || 0) - (a.heritage_rank || 0)) || ((b.featured ? 1 : 0) - (a.featured ? 1 : 0)) || ((b.model3d ? 1 : 0) - (a.model3d ? 1 : 0)) || a.name.localeCompare(b.name, 'ru'));
  } else if (state.sort === 'lost_first') {
    const order = { lost: 0, ruins: 1, restoring: 2, inactive: 3, active: 4 };
    list.sort((a, b) => (order[a.status] - order[b.status]) || ((b.featured ? 1 : 0) - (a.featured ? 1 : 0)));
  } else {
    list.sort((a, b) => ((b.model3d ? 1 : 0) - (a.model3d ? 1 : 0)) || ((b.featured ? 1 : 0) - (a.featured ? 1 : 0)) || ((b.image ? 1 : 0) - (a.image ? 1 : 0)) || ((b.history?.length || 0) - (a.history?.length || 0)));
  }

  state.filtered = list;
  els.resultsCount.textContent = `Найдено: ${pluralObjects(list.length)}`;
  renderMarkers();
  renderList(true);
}

function makeMarkerIcon(obj, isSelected) {
  const isOtherFaith = obj.confession && obj.confession !== 'orthodox';
  const cls = [
    'sacred-marker',
    `status-${obj.status}`,
    isOtherFaith ? 'is-faith' : '',
    isSelected ? 'is-selected' : ''
  ].filter(Boolean).join(' ');
  const symbol = getMarkerSymbol(obj);
  return L.divIcon({
    className: '',
    html: `<div class="${cls}">${symbol}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13]
  });
}

function renderMarkers() {
  clusterGroup.clearLayers();
  state.markersById.clear();

  const markers = state.filtered.map(obj => {
    const marker = L.marker([obj.lat, obj.lon], {
      icon: makeMarkerIcon(obj, obj.id === state.selectedId)
    });
    const statusLabel = STATUS_META[obj.status]?.label || '';
    const yearTag = obj.year ? ` · ${obj.year}` : '';
    marker.bindTooltip(
      `<strong>${escapeHtml(obj.name)}</strong><br><span style="opacity:.8">${escapeHtml(statusLabel)}${escapeHtml(yearTag)}</span>`,
      { direction: 'top', offset: [0, -10] }
    );
    marker.on('click', () => selectObject(obj, false));
    state.markersById.set(obj.id, marker);
    return marker;
  });

  clusterGroup.addLayers(markers);
}

function renderList(reset = false) {
  if (reset) {
    state.renderedCount = 0;
    els.objectList.innerHTML = '';
  }

  if (state.filtered.length === 0) {
    els.objectList.innerHTML = `<div class="loading-skeleton">По заданным фильтрам ничего не найдено. Попробуйте сбросить ограничения.</div>`;
    els.listPagination.classList.add('hidden');
    return;
  }

  const nextBatch = state.filtered.slice(state.renderedCount, state.renderedCount + state.pageSize);
  const frag = document.createDocumentFragment();

  nextBatch.forEach(obj => {
    const card = document.createElement('article');
    card.className = `obj-card${obj.id === state.selectedId ? ' selected' : ''}`;
    card.dataset.id = obj.id;

    const st = STATUS_META[obj.status] || STATUS_META.active;
    const thumbHtml = obj.image
      ? `<img src="${escapeHtml(obj.image)}" alt="" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='grid';" /><div style="display:none">${getSilhouetteSvg(obj)}</div>`
      : getSilhouetteSvg(obj);

    const subParts = [obj.settlement || obj.district, obj.year ? `${obj.year}` : null].filter(Boolean);

    const inRoute = state.route.stops.some(s => s.id === obj.id);
    const routeBtnHtml = obj.restricted
      ? `<span class="badge badge-restricted" title="${escapeHtml(obj.restricted_note || 'Закрытая территория')}">🔒 Завод</span>`
      : `<button class="card-route-btn${inRoute ? ' in-route' : ''}" data-route-add="${escapeHtml(obj.id)}" title="Добавить или убрать из маршрута">${inRoute ? '✓ В маршруте' : '+ Маршрут'}</button>`;
    card.innerHTML = `
      <div class="obj-thumb">${thumbHtml}</div>
      <div class="obj-info">
        <div class="obj-card-top">
          <span class="badge ${st.badge}">${escapeHtml(st.label)}</span>
          ${obj.heritage ? `<span class="badge badge-heritage" title="Объект культурного наследия">${escapeHtml(obj.heritage)}</span>` : ''}
          ${obj.confession !== 'orthodox' ? `<span class="badge badge-faith">${escapeHtml(CONFESSION_LABELS[obj.confession] || obj.confession)}</span>` : ''}
          ${obj.model3d ? '<span class="badge badge-3d">3D</span>' : ''}
          ${routeBtnHtml}
        </div>
        <h3 class="obj-title">${escapeHtml(obj.name)}</h3>
        <div class="obj-sub">${escapeHtml(subParts.join(' · '))}</div>
      </div>
    `;
    const rBtn = card.querySelector('.card-route-btn');
    if (rBtn) {
      rBtn.addEventListener('click', e => {
        e.stopPropagation();
        toggleRouteStop(obj);
      });
    }
    card.addEventListener('click', () => selectObject(obj, true));
    frag.appendChild(card);
  });

  els.objectList.appendChild(frag);
  state.renderedCount += nextBatch.length;

  if (state.renderedCount < state.filtered.length) {
    els.listPagination.classList.remove('hidden');
    els.loadMoreBtn.textContent = `Показать ещё (${state.filtered.length - state.renderedCount} осталось)`;
  } else {
    els.listPagination.classList.add('hidden');
  }
}

async function selectObject(obj, flyTo = true) {
  const prevId = state.selectedId;
  state.selectedId = obj.id;

  if (prevId && state.markersById.has(prevId)) {
    const prevObj = state.objectsById.get(prevId);
    if (prevObj) state.markersById.get(prevId).setIcon(makeMarkerIcon(prevObj, false));
  }
  if (state.markersById.has(obj.id)) {
    state.markersById.get(obj.id).setIcon(makeMarkerIcon(obj, true));
  }

  document.querySelectorAll('.obj-card.selected').forEach(el => el.classList.remove('selected'));
  const cardEl = els.objectList.querySelector(`[data-id="${CSS.escape(obj.id)}"]`);
  if (cardEl) cardEl.classList.add('selected');

  if (flyTo) {
    map.flyTo([obj.lat, obj.lon], Math.max(map.getZoom(), 13), { duration: 0.7 });
  }

  window.history.replaceState(null, '', `#object=${encodeURIComponent(obj.id)}`);
  openDetailDrawer(obj);

  // Close mobile sidebar on selection
  if (window.innerWidth <= 768) {
    els.sidebar.classList.remove('open');
  }

  if (!obj._detailed && obj.region) {
    await ensureRegionDetails(obj.region);
    if (state.selectedId === obj.id) {
      openDetailDrawer(obj);
    }
  }
}

function openDetailDrawer(obj) {
  els.detailDrawer.classList.remove('hidden');
  const regLabel = REGION_NAMES[obj.region] || '';
  els.drawerDistrict.textContent = [regLabel, obj.district].filter(Boolean).join(' · ') || 'СЗФО';
  updateDrawerRouteBtn(obj.id);

  // Status ribbon & badges
  const st = STATUS_META[obj.status] || STATUS_META.active;
  els.photoStatusRibbon.textContent = st.label + (obj.year_lost ? ` (${obj.year_lost})` : '');
  els.photoStatusRibbon.className = `photo-ribbon ${st.ribbon}`;

  const badges = [
    `<span class="badge ${st.badge}">${escapeHtml(st.label)}</span>`,
    `<span class="badge badge-neutral">${escapeHtml(TYPE_LABELS[obj.type] || 'Храм')}</span>`
  ];
  if (obj.confession) {
    const cls = obj.confession === 'orthodox' ? 'badge-neutral' : 'badge-faith';
    badges.push(`<span class="badge ${cls}">${escapeHtml(CONFESSION_LABELS[obj.confession] || obj.confession)}</span>`);
  }
  if (obj.material && MATERIAL_LABELS[obj.material]) {
    badges.push(`<span class="badge badge-neutral">${escapeHtml(MATERIAL_LABELS[obj.material])}</span>`);
  }
  if (obj.heritage) {
    badges.push(`<span class="badge badge-heritage">${escapeHtml(obj.heritage)}</span>`);
  }
  els.detailBadges.innerHTML = badges.join('');

  els.detailTitle.textContent = obj.name;
  els.detailLocation.textContent = [obj.settlement, obj.district, REGION_NAMES[obj.region], obj.address].filter(Boolean).join(' · ');

  // Photo & gallery
  const photos = (obj.photos && obj.photos.length) ? obj.photos : (obj.image ? [obj.image] : []);
  setHeroPhoto(photos[0] || '', obj);

  if (photos.length > 1) {
    els.galleryStrip.classList.remove('hidden');
    els.galleryStrip.innerHTML = photos.map((src, i) =>
      `<img src="${escapeHtml(src)}" class="gallery-thumb${i === 0 ? ' active' : ''}" alt="Фото ${i + 1}" loading="lazy" />`
    ).join('');
    els.galleryStrip.querySelectorAll('.gallery-thumb').forEach((img, idx) => {
      img.addEventListener('click', () => {
        els.galleryStrip.querySelectorAll('.gallery-thumb').forEach(x => x.classList.remove('active'));
        img.classList.add('active');
        setHeroPhoto(photos[idx], obj);
      });
    });
  } else {
    els.galleryStrip.classList.add('hidden');
    els.galleryStrip.innerHTML = '';
  }

  // Loss / Status Reason Callout
  if (obj.status !== 'active') {
    const hasReason = obj.loss_reason || obj.year_lost || obj.status === 'lost' || obj.status === 'ruins' || obj.status === 'restoring';
    if (hasReason) {
      els.lossCallout.classList.remove('hidden', 'is-restoring', 'is-inactive', 'is-ruins');
      if (obj.status === 'restoring') els.lossCallout.classList.add('is-restoring');
      else if (obj.status === 'ruins') els.lossCallout.classList.add('is-ruins');
      else if (obj.status === 'inactive') els.lossCallout.classList.add('is-inactive');

      if (els.lossCalloutTitle) {
        els.lossCalloutTitle.textContent =
          obj.status === 'lost' ? 'Почему объект утрачен'
            : obj.status === 'ruins' ? 'Состояние: руины'
              : obj.status === 'restoring' ? 'Статус: восстанавливается'
                : 'Почему объект не действует';
      }
      const metaParts = [];
      if (obj.year_lost) metaParts.push(`Время утраты / закрытия: ${obj.year_lost}`);
      if (obj.loss_category) metaParts.push(`Причина: ${obj.loss_category}`);
      els.lossReasonMeta.textContent = metaParts.join(' · ');
      const defaultTexts = {
        lost: 'Храм не сохранился до наших дней (утрачен в XX веке в ходе антирелигиозной кампании или в результате пожара/ветхости; точные архивные детали уточняются).',
        ruins: 'Объект сохранился частично или находится в руинированном/аварийном состоянии.',
        restoring: 'Ведутся работы по сохранению, консервации или восстановлению памятника.',
        inactive: 'Объект сохранился, однако в настоящее время не действует (закрыт или используется не по назначению).'
      };
      els.lossReasonText.textContent = obj.loss_reason || defaultTexts[obj.status] || defaultTexts.inactive;
    } else {
      els.lossCallout.classList.add('hidden');
    }
  } else {
    els.lossCallout.classList.add('hidden');
  }

  // Metadata grid
  const metaItems = [];
  if (obj.year) metaItems.push(['Год постройки', obj.year]);
  if (obj.heritage_full || obj.heritage) metaItems.push(['Охранный статус', obj.heritage_full || obj.heritage, true]);
  if (obj.style) metaItems.push(['Архитектурный стиль', obj.style]);
  if (obj.architect) metaItems.push(['Архитектор', obj.architect]);
  if (obj.altars) metaItems.push(['Престолы', obj.altars, true]);
  if (obj.address) metaItems.push(['Адрес / местонахождение', obj.address, true]);
  els.detailMetaGrid.innerHTML = metaItems.map(([k, v, full]) =>
    `<div class="meta-item${full ? ' full' : ''}"><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`
  ).join('');
  els.detailMetaGrid.classList.toggle('hidden', metaItems.length === 0);

  // History
  const histText = obj.history || 'Историческая справка уточняется по архивным и краеведческим источникам.';
  const paragraphs = histText.split(/\n+/).filter(Boolean);
  els.detailHistory.innerHTML = paragraphs.map(p => `<p>${escapeHtml(p)}</p>`).join('');

  // Coordinates & Links
  const coordsStr = `${obj.lat.toFixed(5)}, ${obj.lon.toFixed(5)}`;
  els.detailCoordsText.textContent = `Координаты: ${coordsStr}`;

  const links = [];
  if (obj.wikipedia_url) links.push(`<a class="ext-link" href="${escapeHtml(obj.wikipedia_url)}" target="_blank" rel="noopener">Википедия ↗</a>`);
  if (obj.wikidata_id) links.push(`<a class="ext-link" href="https://www.wikidata.org/wiki/${escapeHtml(obj.wikidata_id)}" target="_blank" rel="noopener">Wikidata ↗</a>`);
  if (obj.sobory_url) links.push(`<a class="ext-link" href="${escapeHtml(obj.sobory_url)}" target="_blank" rel="noopener">Sobory.ru ↗</a>`);
  links.push(`<a class="ext-link" href="https://yandex.ru/maps/?pt=${obj.lon},${obj.lat}&z=16&l=map" target="_blank" rel="noopener">Яндекс.Карты ↗</a>`);
  els.detailExternalLinks.innerHTML = links.join('');

  // Update 3D Viewer (show tab only when an individualized 3D model exists)
  const has3d = Boolean(obj.model3d);
  els.mediaTabs.classList.toggle('hidden', !has3d);
  if (!has3d) {
    switchMediaTab('photo');
  } else {
    els.viewer3dCaption.textContent = obj.model3d_desc
      ? `3D-реконструкция: ${obj.model3d_desc}.`
      : `3D-реконструкция: ${MODEL3D_LABELS[obj.model3d] || 'Архитектурная модель'}.`;
    if (state.activeTab === 'model3d') {
      ensure3DViewer(obj);
    }
  }
}

function setHeroPhoto(src, obj) {
  if (!src) {
    els.detailPhoto.classList.add('hidden');
    els.zoomPhotoBtn.classList.add('hidden');
    els.photoFallback.classList.remove('hidden');
    const extraHint = obj.model3d
      ? '<br>Откройте вкладку «3D-модель» для объёмной реконструкции.'
      : '';
    els.photoFallback.innerHTML = `${getSilhouetteSvg(obj)}<span>Архивное или современное фото пока отсутствует в открытом каталоге.${extraHint}</span>`;
    return;
  }

  els.photoFallback.classList.add('hidden');
  els.detailPhoto.classList.remove('hidden');
  els.zoomPhotoBtn.classList.remove('hidden');
  els.detailPhoto.src = src;
  els.detailPhoto.alt = obj.name;
  els.detailPhoto.onerror = () => {
    setHeroPhoto('', obj);
  };
}

function ensure3DViewer(obj) {
  if (!state.viewer3d) {
    state.viewer3d = new Sacred3DViewer(els.viewer3dCanvas);
  }
  const defaultMode = 'historical';
  state.viewer3d.setMode(defaultMode);
  document.querySelectorAll('.v3d-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === defaultMode));
  state.viewer3d.loadObject(obj, true);
  state.viewer3d.resume();
}

function switchMediaTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.media-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  els.photoPanel.classList.toggle('hidden', tab !== 'photo');
  els.model3dPanel.classList.toggle('hidden', tab !== 'model3d');

  if (tab === 'model3d' && state.selectedId) {
    const obj = state.allObjects.find(o => o.id === state.selectedId);
    if (obj && obj.model3d) ensure3DViewer(obj);
  } else if (state.viewer3d) {
    state.viewer3d.pause();
  }
}

function openStatsModal() {
  const total = state.allObjects.length;
  const active = state.allObjects.filter(o => o.status === 'active').length;
  const restoring = state.allObjects.filter(o => o.status === 'restoring').length;
  const inactive = state.allObjects.filter(o => o.status === 'inactive').length;
  const ruins = state.allObjects.filter(o => o.status === 'ruins').length;
  const lost = state.allObjects.filter(o => o.status === 'lost').length;
  const heritage = state.allObjects.filter(o => (o.heritage_rank || 0) > 0).length;
  const wood = state.allObjects.filter(o => o.material === 'wood').length;
  const stone = state.allObjects.filter(o => o.material === 'stone').length;

  const byRegion = {};
  const lossCauses = {};
  state.allObjects.forEach(o => {
    const reg = REGION_NAMES[o.region] || o.region || 'Прочие';
    if (!byRegion[reg]) byRegion[reg] = { total: 0, lost: 0 };
    byRegion[reg].total++;
    if (o.status === 'lost') byRegion[reg].lost++;

    if (o.status === 'lost') {
      const c = o.loss_category || 'Причина уточняется';
      lossCauses[c] = (lossCauses[c] || 0) + 1;
    }
  });

  const topRegions = Object.entries(byRegion).sort((a, b) => b[1].total - a[1].total);
  const maxD = topRegions[0]?.[1].total || 1;
  const topCauses = Object.entries(lossCauses).sort((a, b) => b[1] - a[1]);
  const maxC = topCauses[0]?.[1] || 1;

  els.statsModalBody.innerHTML = `
    <div class="stats-grid">
      <div class="stat-box"><div class="stat-box-val">${total}</div><div class="stat-box-lbl">Всего объектов</div></div>
      <div class="stat-box"><div class="stat-box-val" style="color:var(--active)">${active}</div><div class="stat-box-lbl">Действующих</div></div>
      <div class="stat-box"><div class="stat-box-val" style="color:var(--restoring)">${restoring}</div><div class="stat-box-lbl">Восстанавливаются</div></div>
      <div class="stat-box"><div class="stat-box-val" style="color:var(--inactive)">${inactive}</div><div class="stat-box-lbl">Не действуют</div></div>
      <div class="stat-box"><div class="stat-box-val" style="color:var(--ruins)">${ruins}</div><div class="stat-box-lbl">Руины</div></div>
      <div class="stat-box"><div class="stat-box-val" style="color:var(--lost)">${lost}</div><div class="stat-box-lbl">Утраченных памятников</div></div>
      <div class="stat-box"><div class="stat-box-val" style="color:#6d4c00">${heritage}</div><div class="stat-box-lbl">Культурное наследие (ОКН)</div></div>
      <div class="stat-box"><div class="stat-box-val">${wood}</div><div class="stat-box-lbl">Деревянное зодчество</div></div>
      <div class="stat-box"><div class="stat-box-val">${stone}</div><div class="stat-box-lbl">Камень и кирпич</div></div>
    </div>

    <h3>Причины утраты памятников</h3>
    <div class="bar-chart">
      ${topCauses.map(([lbl, val]) => `
        <div class="bar-row">
          <span>${escapeHtml(lbl)}</span>
          <div class="bar-track"><div class="bar-fill lost" style="width:${(val / maxC * 100).toFixed(1)}%"></div></div>
          <strong>${val}</strong>
        </div>
      `).join('')}
    </div>

    <h3>По субъектам СЗФО (в скобках — утрачено)</h3>
    <div class="bar-chart">
      ${topRegions.map(([d, st]) => `
        <div class="bar-row">
          <span>${escapeHtml(d)}</span>
          <div class="bar-track" title="Всего: ${st.total}, утрачено: ${st.lost}">
            <div class="bar-fill" style="width:${(st.total / maxD * 100).toFixed(1)}%"></div>
          </div>
          <strong>${st.total} <small style="color:var(--lost)">(${st.lost})</small></strong>
        </div>
      `).join('')}
    </div>
  `;
  els.statsModal.classList.remove('hidden');
}

function initTheme() {
  const saved = localStorage.getItem('ark_theme') || 'light';
  setTheme(saved);
}

function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('ark_theme', theme);
  els.themeIconSun.classList.toggle('hidden', theme === 'dark');
  els.themeIconMoon.classList.toggle('hidden', theme !== 'dark');
}

function initEvents() {
  els.toggleSidebarBtn.addEventListener('click', () => {
    els.sidebar.classList.toggle('open');
  });

  let searchTimer = null;
  els.searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.search = els.searchInput.value;
      applyFilters();
    }, 180);
  });

  els.statusFilterGroup.querySelectorAll('.pill').forEach(btn => {
    btn.addEventListener('click', () => {
      els.statusFilterGroup.querySelectorAll('.pill').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.status = btn.dataset.status;
      applyFilters();
    });
  });

  els.regionSelect.addEventListener('change', () => {
    state.region = els.regionSelect.value;
    populateDistricts();
    applyFilters();
    if (state.region !== 'all' && state.regionLayers.has(state.region)) {
      map.fitBounds(state.regionLayers.get(state.region).getBounds(), { padding: [24, 24] });
    } else if (state.region === 'all' && boundaryLayer) {
      map.fitBounds(boundaryLayer.getBounds(), { padding: [20, 20] });
    }
  });
  els.typeSelect.addEventListener('change', () => { state.type = els.typeSelect.value; applyFilters(); });
  els.districtSelect.addEventListener('change', () => { state.district = els.districtSelect.value; applyFilters(); });
  els.materialSelect.addEventListener('change', () => { state.material = els.materialSelect.value; applyFilters(); });
  els.confessionSelect.addEventListener('change', () => { state.confession = els.confessionSelect.value; applyFilters(); });

  const syncYearRangeUI = () => {
    if (!els.yearMinInput || !els.yearMaxInput) return;
    const span = YEAR_MAX_DEFAULT - YEAR_MIN_DEFAULT;
    const leftPct = ((state.yearMin - YEAR_MIN_DEFAULT) / span) * 100;
    const rightPct = ((state.yearMax - YEAR_MIN_DEFAULT) / span) * 100;
    if (els.yearRangeFill) {
      els.yearRangeFill.style.left = `${leftPct}%`;
      els.yearRangeFill.style.width = `${Math.max(0, rightPct - leftPct)}%`;
    }
    if (els.yearRangeLabel) {
      els.yearRangeLabel.textContent = (state.yearMin === YEAR_MIN_DEFAULT && state.yearMax === YEAR_MAX_DEFAULT)
        ? `Все годы (${YEAR_MIN_DEFAULT}–${YEAR_MAX_DEFAULT})`
        : `${state.yearMin} – ${state.yearMax} гг.`;
    }
    document.querySelectorAll('.year-preset-btn').forEach(btn => {
      const bMin = Number(btn.dataset.ymin);
      const bMax = Number(btn.dataset.ymax);
      btn.classList.toggle('active', state.yearMin === bMin && state.yearMax === bMax);
    });
  };
  let yearFilterTimer = null;
  const scheduleYearFilter = () => {
    syncYearRangeUI();
    clearTimeout(yearFilterTimer);
    yearFilterTimer = setTimeout(applyFilters, 70);
  };
  if (els.yearMinInput && els.yearMaxInput) {
    els.yearMinInput.addEventListener('input', () => {
      const val = Math.min(Number(els.yearMinInput.value), state.yearMax);
      state.yearMin = val;
      els.yearMinInput.value = String(val);
      els.yearMinInput.style.zIndex = '3';
      els.yearMaxInput.style.zIndex = '2';
      scheduleYearFilter();
    });
    els.yearMaxInput.addEventListener('input', () => {
      const val = Math.max(Number(els.yearMaxInput.value), state.yearMin);
      state.yearMax = val;
      els.yearMaxInput.value = String(val);
      els.yearMaxInput.style.zIndex = '3';
      els.yearMinInput.style.zIndex = '2';
      scheduleYearFilter();
    });
    document.querySelectorAll('.year-preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const bMin = Number(btn.dataset.ymin);
        const bMax = Number(btn.dataset.ymax);
        if (state.yearMin === bMin && state.yearMax === bMax) {
          state.yearMin = YEAR_MIN_DEFAULT;
          state.yearMax = YEAR_MAX_DEFAULT;
        } else {
          state.yearMin = bMin;
          state.yearMax = bMax;
        }
        els.yearMinInput.value = String(state.yearMin);
        els.yearMaxInput.value = String(state.yearMax);
        syncYearRangeUI();
        applyFilters();
      });
    });
    syncYearRangeUI();
  }

  els.onlyPhotoCheck.addEventListener('change', () => { state.onlyPhoto = els.onlyPhotoCheck.checked; applyFilters(); });
  els.only3dCheck.addEventListener('change', () => { state.only3d = els.only3dCheck.checked; applyFilters(); });
  if (els.onlyHeritageCheck) {
    els.onlyHeritageCheck.addEventListener('change', () => { state.onlyHeritage = els.onlyHeritageCheck.checked; applyFilters(); });
  }
  els.syncBoundsCheck.addEventListener('change', () => { state.syncBounds = els.syncBoundsCheck.checked; applyFilters(); });
  els.sortSelect.addEventListener('change', () => { state.sort = els.sortSelect.value; applyFilters(); });

  window.addEventListener('hashchange', () => {
    const hm = window.location.hash.match(/object=([^&]+)/);
    if (hm) {
      const found = state.allObjects.find(o => o.id === decodeURIComponent(hm[1]));
      if (found) selectObject(found, true);
    }
  });

  map.on('moveend', () => {
    if (state.syncBounds) applyFilters();
  });

  els.resetFiltersBtn.addEventListener('click', () => {
    state.region = 'all';
    state.status = 'all';
    state.type = 'all';
    state.district = 'all';
    state.material = 'all';
    state.confession = 'all';
    state.yearMin = YEAR_MIN_DEFAULT;
    state.yearMax = YEAR_MAX_DEFAULT;
    state.search = '';
    state.onlyPhoto = false;
    state.only3d = false;
    state.onlyHeritage = false;
    state.syncBounds = false;
    els.regionSelect.value = 'all';
    populateDistricts();
    els.searchInput.value = '';
    els.typeSelect.value = 'all';
    els.districtSelect.value = 'all';
    els.materialSelect.value = 'all';
    els.confessionSelect.value = 'all';
    if (els.yearMinInput && els.yearMaxInput) {
      els.yearMinInput.value = String(YEAR_MIN_DEFAULT);
      els.yearMaxInput.value = String(YEAR_MAX_DEFAULT);
      syncYearRangeUI();
    }
    els.onlyPhotoCheck.checked = false;
    els.only3dCheck.checked = false;
    if (els.onlyHeritageCheck) els.onlyHeritageCheck.checked = false;
    els.syncBoundsCheck.checked = false;
    els.statusFilterGroup.querySelectorAll('.pill').forEach(b => b.classList.toggle('active', b.dataset.status === 'all'));
    applyFilters();
  });

  els.loadMoreBtn.addEventListener('click', () => renderList(false));

  els.basemapSwitcher.querySelectorAll('.basemap-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      els.basemapSwitcher.querySelectorAll('.basemap-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      if (currentBaseLayer) map.removeLayer(currentBaseLayer);
      currentBaseLayer = baseLayers[btn.dataset.layer].addTo(map);
    });
  });

  els.fitBoundsBtn.addEventListener('click', () => {
    if (boundaryLayer) {
      map.fitBounds(boundaryLayer.getBounds(), { padding: [20, 20] });
    } else {
      map.fitBounds(SZFO_BOUNDS);
    }
  });

  els.themeToggleBtn.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    setTheme(cur === 'dark' ? 'light' : 'dark');
  });

  els.closeDrawerBtn.addEventListener('click', () => {
    els.detailDrawer.classList.add('hidden');
    if (state.viewer3d) state.viewer3d.pause();
    window.history.replaceState(null, '', '#');
  });

  document.querySelectorAll('.media-tab').forEach(tab => {
    tab.addEventListener('click', () => switchMediaTab(tab.dataset.tab));
  });

  // 3D Viewer Toolbar
  document.querySelectorAll('.v3d-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.v3d-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      if (state.viewer3d) state.viewer3d.setMode(btn.dataset.mode);
    });
  });

  els.v3dRotateBtn.addEventListener('click', () => {
    els.v3dRotateBtn.classList.toggle('active');
    if (state.viewer3d) state.viewer3d.setAutoRotate(els.v3dRotateBtn.classList.contains('active'));
  });

  els.v3dNightBtn.addEventListener('click', () => {
    els.v3dNightBtn.classList.toggle('active');
    if (state.viewer3d) state.viewer3d.setNight(els.v3dNightBtn.classList.contains('active'));
  });

  els.v3dResetBtn.addEventListener('click', () => {
    if (state.viewer3d) state.viewer3d.resetCamera();
  });

  els.copyCoordsBtn.addEventListener('click', () => {
    const obj = state.allObjects.find(o => o.id === state.selectedId);
    if (!obj) return;
    navigator.clipboard?.writeText(`${obj.lat.toFixed(6)}, ${obj.lon.toFixed(6)}`);
    els.copyCoordsBtn.textContent = 'Скопировано!';
    setTimeout(() => { els.copyCoordsBtn.textContent = 'Копировать'; }, 1400);
  });

  els.copyShareBtn.addEventListener('click', () => {
    navigator.clipboard?.writeText(window.location.href);
    els.copyShareBtn.title = 'Ссылка скопирована!';
  });

  els.zoomPhotoBtn.addEventListener('click', () => {
    if (!els.detailPhoto.src) return;
    els.lightboxImg.src = els.detailPhoto.src;
    els.lightboxCaption.textContent = els.detailTitle.textContent;
    els.lightboxModal.classList.remove('hidden');
  });

  els.openStatsBtn.addEventListener('click', openStatsModal);
  els.openAboutBtn.addEventListener('click', () => els.aboutModal.classList.remove('hidden'));

  document.querySelectorAll('.modal-close').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.close).classList.add('hidden');
    });
  });

  [els.statsModal, els.aboutModal, els.lightboxModal].forEach(modal => {
    modal.addEventListener('click', e => {
      if (e.target === modal) modal.classList.add('hidden');
    });
  });

  // Route Builder Events
  els.openRouteBuilderBtn.addEventListener('click', () => {
    switchSidebarView('route');
    els.sidebar.classList.add('open');
  });

  document.querySelectorAll('.sidebar-mode-tab').forEach(btn => {
    btn.addEventListener('click', () => switchSidebarView(btn.dataset.sideview));
  });

  document.querySelectorAll('.route-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.route-mode-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.route.mode = btn.dataset.rmode;
      rebuildRoute(false);
    });
  });

  els.dwellSelect.addEventListener('change', () => {
    state.route.dwellMin = Number(els.dwellSelect.value) || 20;
    renderRouteSummary();
    saveRouteToStorage();
  });

  els.toggleRouteStopBtn.addEventListener('click', () => {
    const obj = state.allObjects.find(o => o.id === state.selectedId);
    if (obj) toggleRouteStop(obj);
  });

  els.generatePlaceRouteBtn.addEventListener('click', generatePlaceRoute);

  els.loadCuratedTourBtn.addEventListener('click', () => {
    const tid = els.curatedTourSelect.value;
    const tour = CURATED_TOURS.find(t => t.id === tid);
    if (!tour) return;
    const stops = tour.ids.map(id => state.allObjects.find(o => o.id === id)).filter(Boolean);
    if (!stops.length) return;
    state.route.mode = tour.mode;
    document.querySelectorAll('.route-mode-btn').forEach(b => b.classList.toggle('active', b.dataset.rmode === tour.mode));
    state.route.stops = stops;
    rebuildRoute(true);
  });

  els.optimizeRouteBtn.addEventListener('click', () => {
    if (state.route.stops.length < 3) return;
    state.route.stops = optimizeStopsOrder(state.route.stops);
    rebuildRoute(false);
  });

  els.clearRouteBtn.addEventListener('click', () => {
    state.route.stops = [];
    rebuildRoute(false);
  });

  els.shareRouteBtn.addEventListener('click', () => {
    if (!state.route.stops.length) return;
    const ids = state.route.stops.map(s => s.id).join(',');
    const url = `${window.location.origin}${window.location.pathname}#route=${state.route.mode}:${encodeURIComponent(ids)}`;
    window.history.replaceState(null, '', `#route=${state.route.mode}:${encodeURIComponent(ids)}`);
    navigator.clipboard?.writeText(url);
    els.shareRouteBtn.textContent = '✓ Скопировано';
    setTimeout(() => { els.shareRouteBtn.textContent = '🔗 Ссылка'; }, 1500);
  });

  els.printRouteBtn.addEventListener('click', async () => {
    if (!state.route.stops.length) return;
    const regions = [...new Set(state.route.stops.map(s => s.region).filter(Boolean))];
    await Promise.all(regions.map(ensureRegionDetails));
    openPrintableExcursion(state.route.stops, state.route.mode, state.route.dwellMin, state.route.stats);
  });

  els.exportGpxBtn.addEventListener('click', () => {
    if (!state.route.stops.length) return;
    exportRouteGPX(state.route.stops, state.route.mode, 'Экскурсия по Северо-Западу России');
  });
}

function populateRouteSelectors() {
  // Cities / settlements (>= 2 objects) + Districts
  const cityCounts = {};
  const distCounts = {};
  state.allObjects.forEach(o => {
    if (o.settlement) {
      const cleanS = o.settlement.split('(')[0].trim();
      if (cleanS && cleanS !== 'Монастырь' && !cleanS.startsWith('Неизвест')) {
        cityCounts[cleanS] = (cityCounts[cleanS] || 0) + 1;
      }
    }
    if (o.district) {
      distCounts[o.district] = (distCounts[o.district] || 0) + 1;
    }
  });

  const topCities = Object.entries(cityCounts)
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 120);

  const ogCity = document.createElement('optgroup');
  ogCity.label = 'Города и сёла';
  topCities.forEach(([name, c]) => {
    const opt = document.createElement('option');
    opt.value = `city:${name}`;
    opt.textContent = `${name} (${c})`;
    ogCity.appendChild(opt);
  });
  els.routePlaceSelect.appendChild(ogCity);

  const ogDist = document.createElement('optgroup');
  ogDist.label = 'Районы целиком (автобусные)';
  Object.entries(distCounts).sort((a, b) => a[0].localeCompare(b[0], 'ru')).forEach(([name, c]) => {
    const opt = document.createElement('option');
    opt.value = `dist:${name}`;
    opt.textContent = `${name} (${c})`;
    ogDist.appendChild(opt);
  });
  els.routePlaceSelect.appendChild(ogDist);

  CURATED_TOURS.forEach(t => {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = t.title;
    els.curatedTourSelect.appendChild(opt);
  });
}

function switchSidebarView(view) {
  state.route.sideView = view;
  document.querySelectorAll('.sidebar-mode-tab').forEach(b => b.classList.toggle('active', b.dataset.sideview === view));
  els.catalogView.classList.toggle('hidden', view !== 'catalog');
  els.routeView.classList.toggle('hidden', view !== 'route');
}

function updateRouteBadges() {
  const n = state.route.stops.length;
  els.topRouteCount.textContent = n;
  els.sideRouteCount.textContent = n;
  document.querySelectorAll('.card-route-btn').forEach(btn => {
    const inR = state.route.stops.some(s => s.id === btn.dataset.routeAdd);
    btn.classList.toggle('in-route', inR);
    btn.textContent = inR ? '✓ В маршруте' : '+ Маршрут';
  });
  if (state.selectedId) updateDrawerRouteBtn(state.selectedId);
}

function updateDrawerRouteBtn(id) {
  const obj = state.allObjects.find(o => o.id === id);
  if (obj?.restricted) {
    els.toggleRouteStopBtn.disabled = true;
    els.toggleRouteStopBtn.classList.remove('in-route');
    els.toggleRouteStopBtn.textContent = '🔒 Режимная территория';
    els.toggleRouteStopBtn.title = obj.restricted_note || 'Объект на закрытой территории завода, недоступен для маршрутов';
    return;
  }
  els.toggleRouteStopBtn.disabled = false;
  els.toggleRouteStopBtn.title = 'Добавить или убрать объект из экскурсионного маршрута';
  const inR = state.route.stops.some(s => s.id === id);
  els.toggleRouteStopBtn.classList.toggle('in-route', inR);
  els.toggleRouteStopBtn.textContent = inR ? '✓ В маршруте' : '+ В маршрут';
}

function toggleRouteStop(obj) {
  if (obj.restricted) return;
  const idx = state.route.stops.findIndex(s => s.id === obj.id);
  if (idx >= 0) {
    state.route.stops.splice(idx, 1);
  } else {
    state.route.stops.push(obj);
  }
  rebuildRoute(false);
}

function generatePlaceRoute() {
  const val = els.routePlaceSelect.value;
  if (!val) return;
  const includeLost = els.routeIncludeLost.checked;
  const onlyFeatured = els.routeOnlyFeatured.checked;

  let candidates = state.allObjects.filter(o => {
    if (o.restricted) return false;
    if (!includeLost && o.status === 'lost') return false;
    if (onlyFeatured && !o.featured) return false;
    if (val.startsWith('city:')) {
      const target = val.slice(5);
      return (o.settlement || '').split('(')[0].trim() === target;
    }
    return o.district === val.slice(5);
  });

  // Sort by significance & cap at 12 stops so route stays practical
  candidates.sort((a, b) =>
    ((b.model3d ? 1 : 0) - (a.model3d ? 1 : 0)) ||
    ((b.featured ? 1 : 0) - (a.featured ? 1 : 0)) ||
    ((b.image ? 1 : 0) - (a.image ? 1 : 0)) ||
    ((b.history?.length || 0) - (a.history?.length || 0))
  );

  const maxStops = state.route.mode === 'foot' ? 10 : 12;
  const picked = candidates.slice(0, maxStops);
  if (!picked.length) {
    alert('Для выбранных условий не найдено подходящих объектов. Попробуйте снять галочку «Только знаковые» или включить утраченные.');
    return;
  }
  state.route.stops = optimizeStopsOrder(picked);
  rebuildRoute(true);
}

async function rebuildRoute(fitMap = false) {
  updateRouteBadges();
  saveRouteToStorage();
  renderRouteStops();

  const stops = state.route.stops;
  if (stops.length === 0) {
    state.route.stats = { distanceKm: 0, travelMin: 0, legs: [], isFallback: false };
    els.routeSummary.classList.add('hidden');
    els.routeFooter.classList.add('hidden');
    routeLayerGroup.clearLayers();
    return;
  }

  els.routeSummary.classList.remove('hidden');
  els.routeFooter.classList.remove('hidden');

  const stats = await computeRouteGeometry(stops, state.route.mode);
  // Guard against race if stops changed while awaiting OSRM
  if (state.route.stops !== stops && state.route.stops.length !== stops.length) return;

  state.route.stats = stats;
  renderRouteSummary();
  renderRouteStops();
  drawRouteOnMap(stops, stats.coordinates, fitMap);
}

function renderRouteSummary() {
  const stops = state.route.stops;
  const stats = state.route.stats;
  const fullMin = stats.travelMin + stops.length * state.route.dwellMin;
  els.routeStopTotal.textContent = stops.length;
  els.routeDistTotal.textContent = `${stats.distanceKm.toFixed(1)} км`;
  els.routeTravelTotal.textContent = formatDuration(stats.travelMin);
  els.routeFullTimeTotal.textContent = formatDuration(fullMin);
  els.routeSourceNote.textContent = stops.length < 2
    ? 'Добавьте ещё хотя бы 1 точку для расчёта пути'
    : (stats.isFallback ? 'Оценка по прямой с дорожным коэффициентом' : 'Маршрут построен по дорогам OpenStreetMap (OSRM)');
}

function renderRouteStops() {
  const stops = state.route.stops;
  if (!stops.length) {
    els.routeStopsList.innerHTML = `<div class="loading-skeleton">Маршрут пока пуст.<br /><br />Нажмите <strong>«+ В маршрут»</strong> в карточке любого объекта или выберите город / село выше, чтобы составить пешую или автобусную экскурсию.</div>`;
    return;
  }

  const legs = state.route.stats.legs || [];
  const frag = document.createDocumentFragment();

  stops.forEach((s, idx) => {
    const item = document.createElement('div');
    item.className = 'route-stop-card';
    const st = STATUS_META[s.status]?.label || '';
    item.innerHTML = `
      <span class="route-stop-num">${idx + 1}</span>
      <div class="route-stop-info">
        <div class="route-stop-title">${escapeHtml(s.name)}</div>
        <div class="route-stop-sub">${escapeHtml([st, s.settlement || s.district, s.year].filter(Boolean).join(' · '))}</div>
      </div>
      <div class="route-stop-actions">
        <button data-act="up" title="Выше" ${idx === 0 ? 'disabled' : ''}>↑</button>
        <button data-act="down" title="Ниже" ${idx === stops.length - 1 ? 'disabled' : ''}>↓</button>
        <button data-act="del" title="Удалить">✕</button>
      </div>
    `;
    item.addEventListener('click', e => {
      const act = e.target.dataset?.act;
      if (act === 'up' && idx > 0) {
        [stops[idx - 1], stops[idx]] = [stops[idx], stops[idx - 1]];
        rebuildRoute(false);
        return;
      }
      if (act === 'down' && idx < stops.length - 1) {
        [stops[idx + 1], stops[idx]] = [stops[idx], stops[idx + 1]];
        rebuildRoute(false);
        return;
      }
      if (act === 'del') {
        stops.splice(idx, 1);
        rebuildRoute(false);
        return;
      }
      selectObject(s, true);
    });
    frag.appendChild(item);

    if (idx < stops.length - 1 && legs[idx]) {
      const legEl = document.createElement('div');
      legEl.className = 'route-leg-pill';
      const dKm = legs[idx].distanceKm;
      const distTxt = dKm < 0.2 ? `${Math.max(10, Math.round(dKm * 1000))} м` : `${dKm.toFixed(1)} км`;
      legEl.textContent = `${state.route.mode === 'foot' ? '🚶' : '🚌'} ${distTxt} · ${formatDuration(Math.max(1, legs[idx].durationMin))}`;
      frag.appendChild(legEl);
    }
  });

  els.routeStopsList.innerHTML = '';
  els.routeStopsList.appendChild(frag);
}

function drawRouteOnMap(stops, coords, fitMap) {
  routeLayerGroup.clearLayers();
  if (!stops.length) return;

  if (coords.length >= 2) {
    const isFoot = state.route.mode === 'foot';
    L.polyline(coords, {
      color: isFoot ? '#0f766e' : '#1d4ed8',
      weight: isFoot ? 4 : 5,
      opacity: 0.88,
      dashArray: isFoot ? '7 7' : null
    }).addTo(routeLayerGroup);
  }

  stops.forEach((s, idx) => {
    const m = L.marker([s.lat, s.lon], {
      icon: L.divIcon({
        className: '',
        html: `<div class="route-map-pin">${idx + 1}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      }),
      zIndexOffset: 1000
    });
    m.bindTooltip(`<strong>${idx + 1}. ${escapeHtml(s.name)}</strong>`, { direction: 'top', offset: [0, -10] });
    m.on('click', () => selectObject(s, false));
    m.addTo(routeLayerGroup);
  });

  if (fitMap) {
    const bounds = L.latLngBounds(stops.map(s => [s.lat, s.lon]));
    map.fitBounds(bounds, { padding: [55, 55], maxZoom: 16 });
  }
}

function saveRouteToStorage() {
  try {
    localStorage.setItem('ark_route_v1', JSON.stringify({
      mode: state.route.mode,
      dwellMin: state.route.dwellMin,
      ids: state.route.stops.map(s => s.id)
    }));
  } catch { /* ignore */ }
}

function restoreRouteFromUrlOrStorage() {
  const routeHash = window.location.hash.match(/route=(foot|bus):([^&]+)/);
  if (routeHash) {
    const mode = routeHash[1];
    const ids = decodeURIComponent(routeHash[2]).split(',').filter(Boolean);
    const stops = ids.map(id => state.allObjects.find(o => o.id === id)).filter(o => o && !o.restricted);
    if (stops.length) {
      state.route.mode = mode;
      document.querySelectorAll('.route-mode-btn').forEach(b => b.classList.toggle('active', b.dataset.rmode === mode));
      state.route.stops = stops;
      switchSidebarView('route');
      rebuildRoute(true);
      return;
    }
  }
  try {
    const raw = localStorage.getItem('ark_route_v1');
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved.mode) {
      state.route.mode = saved.mode;
      document.querySelectorAll('.route-mode-btn').forEach(b => b.classList.toggle('active', b.dataset.rmode === saved.mode));
    }
    if (saved.dwellMin) {
      state.route.dwellMin = saved.dwellMin;
      els.dwellSelect.value = String(saved.dwellMin);
    }
    if (Array.isArray(saved.ids) && saved.ids.length) {
      state.route.stops = saved.ids.map(id => state.allObjects.find(o => o.id === id)).filter(o => o && !o.restricted);
      rebuildRoute(false);
    }
  } catch { /* ignore */ }
}

init();
