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
} from './utils.js';
import { Sacred3DViewer } from './viewer3d.js';

const ARK_BOUNDS = [[60.4, 35.4], [66.5, 50.2]];

const state = {
  allObjects: [],
  filtered: [],
  selectedId: null,
  status: 'all',
  type: 'all',
  district: 'all',
  material: 'all',
  confession: 'all',
  search: '',
  onlyPhoto: false,
  syncBounds: false,
  sort: 'featured',
  renderedCount: 0,
  pageSize: 40,
  activeTab: 'photo',
  viewer3d: null,
  markersById: new Map()
};

// DOM references
const els = {
  statTotal: document.getElementById('statTotal'),
  statActive: document.getElementById('statActive'),
  statInactive: document.getElementById('statInactive'),
  statLost: document.getElementById('statLost'),
  sidebar: document.getElementById('sidebar'),
  toggleSidebarBtn: document.getElementById('toggleSidebarBtn'),
  searchInput: document.getElementById('searchInput'),
  statusFilterGroup: document.getElementById('statusFilterGroup'),
  typeSelect: document.getElementById('typeSelect'),
  districtSelect: document.getElementById('districtSelect'),
  materialSelect: document.getElementById('materialSelect'),
  confessionSelect: document.getElementById('confessionSelect'),
  onlyPhotoCheck: document.getElementById('onlyPhotoCheck'),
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
  lightboxCaption: document.getElementById('lightboxCaption')
};

// Initialize Map
const map = L.map('map', {
  center: [63.4, 41.8],
  zoom: 6,
  minZoom: 5,
  maxZoom: 18,
  zoomControl: true
});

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

let boundaryLayer = null;

async function init() {
  initEvents();
  initTheme();

  try {
    const [objRes, bndRes] = await Promise.all([
      fetch('./data/objects.json'),
      fetch('./data/boundary.geojson').catch(() => null)
    ]);

    if (!objRes.ok) throw new Error('Не удалось загрузить базу объектов');
    state.allObjects = await objRes.json();

    if (bndRes && bndRes.ok) {
      const geojson = await bndRes.json();
      boundaryLayer = L.geoJSON(geojson, {
        style: {
          color: '#1d4e6b',
          weight: 2,
          dashArray: '6 4',
          fillColor: '#1d4e6b',
          fillOpacity: 0.04
        },
        interactive: false
      }).addTo(map);
    }

    populateDistricts();
    updateTopStats();
    applyFilters();

    // Open deep-linked object if present in URL hash
    const hashMatch = window.location.hash.match(/object=([^&]+)/);
    if (hashMatch) {
      const targetId = decodeURIComponent(hashMatch[1]);
      const found = state.allObjects.find(o => o.id === targetId);
      if (found) selectObject(found, true);
    }
  } catch (err) {
    console.error(err);
    els.objectList.innerHTML = `<div class="loading-skeleton">Ошибка загрузки данных: ${escapeHtml(err.message)}</div>`;
  }
}

function populateDistricts() {
  const counts = {};
  state.allObjects.forEach(o => {
    const d = o.district || 'Прочие районы';
    counts[d] = (counts[d] || 0) + 1;
  });
  Object.keys(counts).sort((a, b) => a.localeCompare(b, 'ru')).forEach(d => {
    const opt = document.createElement('option');
    opt.value = d;
    opt.textContent = `${d} (${counts[d]})`;
    els.districtSelect.appendChild(opt);
  });
}

function updateTopStats() {
  const total = state.allObjects.length;
  const active = state.allObjects.filter(o => o.status === 'active').length;
  const inactive = state.allObjects.filter(o => o.status === 'inactive').length;
  const lost = state.allObjects.filter(o => o.status === 'lost').length;
  els.statTotal.textContent = total;
  els.statActive.textContent = active;
  els.statInactive.textContent = inactive;
  els.statLost.textContent = lost;
}

function applyFilters() {
  const q = state.search.trim().toLowerCase();
  const bounds = state.syncBounds ? map.getBounds() : null;

  let list = state.allObjects.filter(o => {
    if (state.status !== 'all' && o.status !== state.status) return false;
    if (state.type !== 'all' && o.type !== state.type) return false;
    if (state.district !== 'all' && o.district !== state.district) return false;
    if (state.material !== 'all' && o.material !== state.material) return false;
    if (state.confession !== 'all' && o.confession !== state.confession) return false;
    if (state.onlyPhoto && !o.image) return false;
    if (bounds && !bounds.contains([o.lat, o.lon])) return false;

    if (q) {
      const hay = `${o.name} ${o.settlement || ''} ${o.district || ''} ${o.history || ''} ${o.loss_reason || ''} ${o.altars || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (state.sort === 'name') {
    list.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  } else if (state.sort === 'year_asc') {
    list.sort((a, b) => (a.year_num || 9999) - (b.year_num || 9999));
  } else if (state.sort === 'lost_first') {
    const order = { lost: 0, inactive: 1, active: 2 };
    list.sort((a, b) => (order[a.status] - order[b.status]) || ((b.featured ? 1 : 0) - (a.featured ? 1 : 0)));
  } else {
    list.sort((a, b) => ((b.featured ? 1 : 0) - (a.featured ? 1 : 0)) || ((b.image ? 1 : 0) - (a.image ? 1 : 0)) || ((b.history?.length || 0) - (a.history?.length || 0)));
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

    card.innerHTML = `
      <div class="obj-thumb">${thumbHtml}</div>
      <div class="obj-info">
        <div class="obj-card-top">
          <span class="badge ${st.badge}">${escapeHtml(st.label)}</span>
          ${obj.confession !== 'orthodox' ? `<span class="badge badge-faith">${escapeHtml(CONFESSION_LABELS[obj.confession] || obj.confession)}</span>` : ''}
          <span class="badge badge-3d">3D</span>
        </div>
        <h3 class="obj-title">${escapeHtml(obj.name)}</h3>
        <div class="obj-sub">${escapeHtml(subParts.join(' · '))}</div>
      </div>
    `;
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

function selectObject(obj, flyTo = true) {
  const prevId = state.selectedId;
  state.selectedId = obj.id;

  if (prevId && state.markersById.has(prevId)) {
    const prevObj = state.allObjects.find(x => x.id === prevId);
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
}

function openDetailDrawer(obj) {
  els.detailDrawer.classList.remove('hidden');
  els.drawerDistrict.textContent = obj.district || 'Архангельская область';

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
  els.detailBadges.innerHTML = badges.join('');

  els.detailTitle.textContent = obj.name;
  els.detailLocation.textContent = [obj.settlement, obj.district, obj.address].filter(Boolean).join(' · ');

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

  // Loss Reason Callout
  if (obj.status === 'lost' || obj.status === 'inactive') {
    const hasReason = obj.loss_reason || obj.year_lost || obj.status === 'lost';
    if (hasReason) {
      els.lossCallout.classList.remove('hidden');
      els.lossCallout.classList.toggle('is-inactive', obj.status === 'inactive');
      const metaParts = [];
      if (obj.year_lost) metaParts.push(`Время утраты / закрытия: ${obj.year_lost}`);
      if (obj.loss_category) metaParts.push(`Причина: ${obj.loss_category}`);
      els.lossReasonMeta.textContent = metaParts.join(' · ');
      els.lossReasonText.textContent = obj.loss_reason || (
        obj.status === 'lost'
          ? 'Храм не сохранился до наших дней (утрачен в XX веке в ходе антирелигиозной кампании или в результате пожара/ветхости; точные архивные детали уточняются).'
          : 'Объект в настоящее время не действует (закрыт, нуждается в реставрации или используется не по назначению).'
      );
    } else {
      els.lossCallout.classList.add('hidden');
    }
  } else {
    els.lossCallout.classList.add('hidden');
  }

  // Metadata grid
  const metaItems = [];
  if (obj.year) metaItems.push(['Год постройки', obj.year]);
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

  // Update 3D Viewer
  els.viewer3dCaption.textContent = `3D-реконструкция: ${MODEL3D_LABELS[obj.model3d] || 'Северный храм'}. Вращайте мышью или пальцем.`;
  if (state.activeTab === 'model3d') {
    ensure3DViewer(obj);
  }
}

function setHeroPhoto(src, obj) {
  if (!src) {
    els.detailPhoto.classList.add('hidden');
    els.zoomPhotoBtn.classList.add('hidden');
    els.photoFallback.classList.remove('hidden');
    els.photoFallback.innerHTML = `${getSilhouetteSvg(obj)}<span>Архивное или современное фото пока отсутствует в открытом каталоге.<br>Откройте вкладку «3D-модель» для объёмной реконструкции.</span>`;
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
  const defaultMode = obj.status === 'lost' ? 'historical' : 'historical';
  state.viewer3d.setMode(defaultMode);
  document.querySelectorAll('.v3d-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === defaultMode));
  state.viewer3d.loadObject(obj, true);
  requestAnimationFrame(() => state.viewer3d.resize());
}

function switchMediaTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.media-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  els.photoPanel.classList.toggle('hidden', tab !== 'photo');
  els.model3dPanel.classList.toggle('hidden', tab !== 'model3d');

  if (tab === 'model3d' && state.selectedId) {
    const obj = state.allObjects.find(o => o.id === state.selectedId);
    if (obj) ensure3DViewer(obj);
  }
}

function openStatsModal() {
  const total = state.allObjects.length;
  const active = state.allObjects.filter(o => o.status === 'active').length;
  const inactive = state.allObjects.filter(o => o.status === 'inactive').length;
  const lost = state.allObjects.filter(o => o.status === 'lost').length;
  const wood = state.allObjects.filter(o => o.material === 'wood').length;
  const stone = state.allObjects.filter(o => o.material === 'stone').length;

  const byDistrict = {};
  const lossCauses = {};
  state.allObjects.forEach(o => {
    const d = o.district || 'Прочие';
    if (!byDistrict[d]) byDistrict[d] = { total: 0, lost: 0 };
    byDistrict[d].total++;
    if (o.status === 'lost') byDistrict[d].lost++;

    if (o.status === 'lost') {
      const c = o.loss_category || 'Причина уточняется';
      lossCauses[c] = (lossCauses[c] || 0) + 1;
    }
  });

  const topDistricts = Object.entries(byDistrict).sort((a, b) => b[1].total - a[1].total).slice(0, 10);
  const maxD = topDistricts[0]?.[1].total || 1;
  const topCauses = Object.entries(lossCauses).sort((a, b) => b[1] - a[1]);
  const maxC = topCauses[0]?.[1] || 1;

  els.statsModalBody.innerHTML = `
    <div class="stats-grid">
      <div class="stat-box"><div class="stat-box-val">${total}</div><div class="stat-box-lbl">Всего объектов</div></div>
      <div class="stat-box"><div class="stat-box-val" style="color:var(--active)">${active}</div><div class="stat-box-lbl">Действующих</div></div>
      <div class="stat-box"><div class="stat-box-val" style="color:var(--inactive)">${inactive}</div><div class="stat-box-lbl">Недействующих / руин</div></div>
      <div class="stat-box"><div class="stat-box-val" style="color:var(--lost)">${lost}</div><div class="stat-box-lbl">Утраченных памятников</div></div>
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

    <h3>Топ-10 районов и городов по числу объектов (красным — утрачено)</h3>
    <div class="bar-chart">
      ${topDistricts.map(([d, st]) => `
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

  els.typeSelect.addEventListener('change', () => { state.type = els.typeSelect.value; applyFilters(); });
  els.districtSelect.addEventListener('change', () => { state.district = els.districtSelect.value; applyFilters(); });
  els.materialSelect.addEventListener('change', () => { state.material = els.materialSelect.value; applyFilters(); });
  els.confessionSelect.addEventListener('change', () => { state.confession = els.confessionSelect.value; applyFilters(); });
  els.onlyPhotoCheck.addEventListener('change', () => { state.onlyPhoto = els.onlyPhotoCheck.checked; applyFilters(); });
  els.syncBoundsCheck.addEventListener('change', () => { state.syncBounds = els.syncBoundsCheck.checked; applyFilters(); });
  els.sortSelect.addEventListener('change', () => { state.sort = els.sortSelect.value; applyFilters(); });

  map.on('moveend', () => {
    if (state.syncBounds) applyFilters();
  });

  els.resetFiltersBtn.addEventListener('click', () => {
    state.status = 'all';
    state.type = 'all';
    state.district = 'all';
    state.material = 'all';
    state.confession = 'all';
    state.search = '';
    state.onlyPhoto = false;
    state.syncBounds = false;
    els.searchInput.value = '';
    els.typeSelect.value = 'all';
    els.districtSelect.value = 'all';
    els.materialSelect.value = 'all';
    els.confessionSelect.value = 'all';
    els.onlyPhotoCheck.checked = false;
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
      map.fitBounds(ARK_BOUNDS);
    }
  });

  els.themeToggleBtn.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    setTheme(cur === 'dark' ? 'light' : 'dark');
  });

  els.closeDrawerBtn.addEventListener('click', () => {
    els.detailDrawer.classList.add('hidden');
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
}

init();
