export const STATUS_META = {
  active: { label: 'Действующий', ribbon: 'ribbon-active', badge: 'badge-active', dot: 'dot-active' },
  restoring: { label: 'Восстанавливается', ribbon: 'ribbon-restoring', badge: 'badge-restoring', dot: 'dot-restoring' },
  inactive: { label: 'Не действует', ribbon: 'ribbon-inactive', badge: 'badge-inactive', dot: 'dot-inactive' },
  ruins: { label: 'Руины', ribbon: 'ribbon-ruins', badge: 'badge-ruins', dot: 'dot-ruins' },
  lost: { label: 'Утрачен', ribbon: 'ribbon-lost', badge: 'badge-lost', dot: 'dot-lost' }
};

export const TYPE_LABELS = {
  church: 'Церковь',
  cathedral: 'Собор',
  chapel: 'Часовня',
  monastery: 'Монастырь / скит',
  belltower: 'Колокольня',
  mosque: 'Мечеть',
  lutheran_catholic: 'Кирха / Костёл',
  synagogue: 'Синагога',
  other_faith: 'Религиозный центр'
};

export const CONFESSION_LABELS = {
  orthodox: 'Православие',
  old_believer: 'Старообрядчество',
  islam: 'Ислам',
  lutheran: 'Лютеранство',
  catholic: 'Католицизм',
  judaism: 'Иудаизм',
  buddhism: 'Буддизм'
};

export const MATERIAL_LABELS = {
  wood: 'Дерево',
  stone: 'Камень / кирпич',
  mixed: 'Смешанный'
};

export const MODEL3D_LABELS = {
  wooden_tent: 'Шатровый деревянный храм («восьмерик на четверике» с шатром)',
  wooden_cube: 'Кубоватый деревянный храм (традиция Поонежья и Подвинья)',
  wooden_kletsky: 'Клетский деревянный храм / северная часовня',
  wooden_multi_tier: 'Ярусный деревянный храм с многоярусным завершением',
  wooden_belltower: 'Шатровая деревянная колокольня Русского Севера',
  troinik_ensemble: 'Северный «тройник» (летний и зимний храмы с колокольней)',
  stone_cathedral_5dome: 'Каменный пятиглавый собор с барабанами и апсидами',
  stone_baroque: 'Каменный храм с ярусной колокольней (барокко / классицизм)',
  stone_tent_church: 'Каменный шатровый храм / колокольня',
  monastery_ensemble: 'Монастырский ансамбль с крепостными стенами и башнями',
  mosque: 'Северная мечеть с минаретом и полумесяцем',
  lutheran_kirk: 'Лютеранская кирха со шпилем и стрельчатыми окнами',
  catholic_church: 'Католический храм с неоготическим фасадом',
  synagogue: 'Синагога / общинный центр со звездой Давида',
  kizhi_transfiguration: 'Преображенская церковь на острове Кижи (22-главый ярусный деревянный храм)',
  spb_isaac: 'Исаакиевский собор (классицизм с 4 портиками, колоннадой барабана и золотым куполом)',
  spb_spas_krovi: 'Спас на Крови (русский стиль с высоким шатром, многоцветными главами и колокольней)',
  spb_mosque: 'Санкт-Петербургская соборная мечеть (бирюзовый ребристый купол, портал и 2 минарета)',
  spb_datsan: 'Дацан Гунзэчойнэй (тибетский буддийский храм со ступенчатой золотой кровлей)',
  kaliningrad_cathedral: 'Кафедральный собор на острове Канта (балтийская кирпичная готика с 2 башнями)',
  novgorod_sofia: 'Софийский собор в Великом Новгороде (древнерусский 5-главый собор со шлемовидными куполами)',
  kronstadt_naval: 'Морской Никольский собор в Кронштадте (неовизантийский купольный собор)'
};

export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function pluralObjects(n) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} объект`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return `${n} объекта`;
  return `${n} объектов`;
}

export function getMarkerSymbol(obj) {
  if (obj.confession === 'islam') return '☪';
  if (obj.confession === 'judaism') return '✡';
  if (obj.confession === 'buddhism') return '☸';
  if (obj.confession === 'lutheran' || obj.confession === 'catholic') return '✝';
  if (obj.type === 'monastery') return '❖';
  if (obj.type === 'cathedral') return '✦';
  if (obj.type === 'chapel') return '△';
  return '✚';
}

export function getSilhouetteSvg(obj) {
  const isWood = obj.material === 'wood';
  const stroke = obj.status === 'lost'
    ? '#b91c1c'
    : obj.status === 'ruins'
      ? '#57534e'
      : obj.status === 'restoring'
        ? '#0284c7'
        : (isWood ? '#8b5e34' : '#1d4e6b');
  const fill = obj.status === 'lost'
    ? 'rgba(185,28,28,0.08)'
    : obj.status === 'restoring'
      ? 'rgba(2,132,199,0.08)'
      : 'rgba(29,78,107,0.08)';
  if (obj.model3d === 'mosque') {
    return `<svg viewBox="0 0 120 90" width="96" height="72" fill="none" stroke="${stroke}" stroke-width="2">
      <path d="M22 76V46H78V76M22 46C22 36 38 28 50 28C62 28 78 36 78 46" fill="${fill}"/>
      <rect x="82" y="24" width="12" height="52" fill="${fill}"/><path d="M82 24L88 10L94 24Z" fill="${fill}"/>
      <path d="M50 18A5 5 0 1 0 54 24" stroke-linecap="round"/>
    </svg>`;
  }
  if (obj.type === 'chapel' || obj.model3d === 'wooden_kletsky') {
    return `<svg viewBox="0 0 120 90" width="96" height="72" fill="none" stroke="${stroke}" stroke-width="2">
      <path d="M60 12V22M56 16H64" stroke-linecap="round"/>
      <path d="M53 26C53 21 60 19 60 19C60 19 67 21 67 26C67 30 64 32 64 32H56C56 32 53 30 53 26Z" fill="${fill}"/>
      <path d="M30 46L60 32L90 46H30Z" fill="${fill}"/>
      <rect x="34" y="46" width="52" height="30" fill="${fill}"/>
      <path d="M53 76V58C53 54 67 54 67 58V76"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 120 90" width="96" height="72" fill="none" stroke="${stroke}" stroke-width="2">
    <path d="M60 8V18M56 12H64" stroke-linecap="round"/>
    <path d="M54 22C54 18 60 16 60 16C60 16 66 18 66 22C66 25 63 27 63 27H57C57 27 54 25 54 22Z" fill="${fill}"/>
    <path d="M44 46L60 27L76 46H44Z" fill="${fill}"/>
    <rect x="34" y="46" width="52" height="30" fill="${fill}"/>
    <rect x="22" y="54" width="12" height="22" fill="${fill}"/>
    <rect x="86" y="54" width="12" height="22" fill="${fill}"/>
    <path d="M54 76V60C54 56 66 56 66 60V76"/>
  </svg>`;
}
