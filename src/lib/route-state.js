const VALID_VIEWS = new Set(['ask', 'discover', 'handbook', 'forum', 'plaza', 'timetable', 'me']);
const KNOWN_PATHS = new Set(['/', '/index.html', '/eval', '/eval/index.html', '/transparency', '/transparency/index.html']);

export function parseRouteFromLocation(loc = {}) {
  const searchStr = String(loc.search || '');
  const hashRaw = String(loc.hash || '').replace(/^#\/?/, '').trim();
  const [hashViewRaw = '', hashQuery = ''] = hashRaw.split('?');
  const searchParams = new URLSearchParams(searchStr);
  const hashParams = new URLSearchParams(hashQuery);

  const pick = (key) => hashParams.get(key) || searchParams.get(key) || '';
  const qRaw = pick('q');
  const archiveId = pick('archive') || (qRaw.startsWith('pa-') ? qRaw : '');
  const viewParam = searchParams.get('view') || hashViewRaw || '';
  const tab = pick('tab');
  const subTab = pick('subTab');
  const schoolA = pick('schoolA');
  const schoolB = pick('schoolB');
  const category = pick('category');
  const query = pick('query');
  const qNoRaw = pick('questionNo');
  const qNoNum = Number(qNoRaw);
  const questionNo = qNoRaw && Number.isInteger(qNoNum) && qNoNum > 0 ? qNoNum : 0;
  const schoolsRaw = pick('schools');
  const schools = schoolsRaw
    ? schoolsRaw.split(',').map(s => s.trim()).filter(Boolean).slice(0, 3)
    : [];

  const pathname = String(loc.pathname || '/').replace(/\/+$/, '') || '/';
  const isKnownPath = KNOWN_PATHS.has(pathname);

  if (!viewParam && !qRaw && !archiveId && !isKnownPath) {
    return { view: '404' };
  }

  const extras = {
    ...(tab ? { tab } : {}),
    ...(subTab ? { subTab } : {}),
    ...(schoolA ? { schoolA } : {}),
    ...(schoolB ? { schoolB } : {}),
    ...(questionNo > 0 ? { questionNo } : {}),
    ...(schools.length ? { schools } : {}),
    ...(category ? { category } : {}),
    ...(query ? { query } : {})
  };

  if (!viewParam) {
    return { view: 'ask', q: archiveId ? '' : qRaw, archiveId, ...extras };
  }
  if (viewParam === 'toolbox') {
    return { view: 'handbook', q: qRaw, ...extras };
  }
  if (VALID_VIEWS.has(viewParam)) {
    return { view: viewParam, q: archiveId ? '' : qRaw, archiveId, ...extras };
  }
  return { view: '404' };
}

export function buildRouteHash(params = {}) {
  const view = String(params.view || 'ask').trim() || 'ask';
  if (view === '404') return '';
  if (view === 'ask') {
    if (params.archiveId) return `#ask?q=${encodeURIComponent(params.archiveId)}`;
    if (params.q) return `#ask?q=${encodeURIComponent(params.q)}`;
    return '';
  }

  const qs = new URLSearchParams();
  if (view === 'discover') {
    if (params.tab && params.tab !== 'map') qs.set('tab', params.tab);
    else if (params.tab === 'map' && (params.query || params.questionNo || params.school)) qs.set('tab', 'map');
    if (params.schoolA) qs.set('schoolA', params.schoolA);
    if (params.schoolB) qs.set('schoolB', params.schoolB);
    if (params.questionNo && Number(params.questionNo) > 0) qs.set('questionNo', String(params.questionNo));
    if (Array.isArray(params.schools) && params.schools.length) qs.set('schools', params.schools.slice(0, 3).join(','));
    if (params.query && String(params.query) !== '44') qs.set('query', String(params.query));
  } else if (view === 'handbook') {
    if (params.subTab && params.subTab !== 'answers') qs.set('subTab', params.subTab);
    if (params.category && params.category !== 'ALL') qs.set('category', params.category);
    if (params.q) qs.set('q', params.q);
  } else if (params.tab) {
    qs.set('tab', params.tab);
  }

  const str = qs.toString();
  return str ? `#${view}?${str}` : `#${view}`;
}

export function syncRouteHash(params = {}) {
  if (typeof window === 'undefined' || typeof history === 'undefined') return '';
  const target = buildRouteHash(params);
  try {
    const cur = window.location.hash || '';
    if (cur !== target) {
      history.replaceState(null, '', target || (window.location.pathname + window.location.search));
    }
  } catch {}
  return target;
}
