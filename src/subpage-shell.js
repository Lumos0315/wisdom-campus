import './styles/tokens.css';
import './styles/reset.css';
import './styles/base.css';
import './styles/motion.css';
import './styles/layout.css';
import './styles/components.css';
import { APP_VERSION, fmtCount, getMetrics, setMetricsFromQuickStats } from './data/metrics.js';
import { esc } from './lib/bus.js';
import { readLS, writeLS } from './lib/format-utils.js';
import { applyThemePreference, getThemePreference, initThemeSync } from './lib/master-ux.js';
import { getSupabaseHeaders, getSupabaseUrl } from './lib/supabase-config.js';
const SUBPAGE_QUICK_CACHE_KEY = 'wc-subpage-quick-v1';
const SUBPAGE_QUICK_CACHE_TTL = 10 * 60e3;
function readSubpageQuickCache() {
  const raw = readLS(SUBPAGE_QUICK_CACHE_KEY, null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !raw.quick || typeof raw.quick !== 'object' || Date.now() - Number(raw.savedAt || 0) > SUBPAGE_QUICK_CACHE_TTL) return false;
  if (Number(raw.quick.answers) > 0) { setMetricsFromQuickStats(raw.quick); return true; }
  return false;
}
function writeSubpageQuickCache(quick) {
  writeLS(SUBPAGE_QUICK_CACHE_KEY, { savedAt: Date.now(), quick });
}
export async function fetchSubpageQuickStats() {
  const sbUrl = getSupabaseUrl();
  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ac ? setTimeout(() => ac.abort(), 10000) : null;
  try {
    const res = await fetch(`${sbUrl}/rest/v1/rpc/handbook_quick_stats`, {
      method: 'POST',
      headers: getSupabaseHeaders({ 'Content-Type': 'application/json' }),
      body: '{}',
      ...(ac ? { signal: ac.signal } : {})
    });
    if (res.ok) {
      const data = await res.json();
      if (data && Number(data.answers) > 0) { writeSubpageQuickCache(data); return setMetricsFromQuickStats(data); }
    }
  } catch {} finally {
    if (timer) clearTimeout(timer);
  }
  return getMetrics();
}
export function mountSubpageChrome({ active = 'transparency' } = {}) {
  document.documentElement.classList.add('js-ready');
  applyThemePreference(getThemePreference(), { persist: false });
  initThemeSync();
  const navHost = document.getElementById('wcSubNav');
  const footerHost = document.getElementById('wcSubFooter');
  const renderNav = () => {
    if (!navHost) return;
    navHost.innerHTML = `
      <div class="wc-nav-capsule"><a href="../" class="wc-brand" aria-label="返回 WisdomCampus 首页"><span class="wc-brand-mark" aria-hidden="true">知<sup class="wc-brand-sup">1</sup></span> <span class="wc-brand-name">WisdomCampus</span> </a> <nav class="wc-nav-links" aria-label="站点导航"><a class="wc-nav-link" href="../">查政策</a>
          <a class="wc-nav-link" href="../#discover">比学校</a> <a class="wc-nav-link" href="../#forum">问学长</a> <a class="wc-nav-link ${active === 'transparency' ? 'is-active' : ''}" href="../transparency/" ${active === 'transparency' ? 'aria-current="page"' : ''}>透明账本</a>
          <a class="wc-nav-link ${active === 'eval' ? 'is-active' : ''}" href="../eval/" ${active === 'eval' ? 'aria-current="page"' : ''}>评测报告</a> </nav><div class="wc-nav-actions"><a class="btn primary sm" href="../">回到首页</a> </div></div>
    `;
  };
  const renderFooter = () => {
    if (!footerHost) return;
    const m = getMetrics();
    const liveText = (m.totalSchools && m.totalAnswers)
      ? `已同步 ${fmtCount(m.totalSchools)} 所高校 · ${fmtCount(m.totalAnswers)} 条公开规定`
      : '正在同步全国高校公开规定…';
    footerHost.innerHTML = `
      <div class="wc-container"><div class="wc-footer-top"><div class="wc-footer-brand"><span class="wc-brand-mark" aria-hidden="true">知<sup class="wc-brand-sup">1</sup></span> <span class="wc-footer-wordmark">WisdomCampus</span> <span class="caption-4" id="subFooterMeta">${esc(liveText)}</span> </div><nav class="wc-footer-links" aria-label="底部快捷入口">
            <a href="../">查政策</a> <a href="../#discover">比学校</a> <a href="../#handbook">政策手册</a> <a href="../#forum">问学长</a> <a href="../#me">我的</a> </nav></div><div class="wc-footer-bottom"><div class="wc-footer-legal"><a href="../transparency/">公开透明账本</a> <a href="../eval/">回答评测报告</a> <a href="../transparency/#data-manifest">隐私与数据清单</a> </div>
          <span class="caption-5">WisdomCampus <span class="mono">v${esc(APP_VERSION)}</span> · 断网时只显示已缓存的内容</span> </div></div>
    `;
  };
  renderNav();
  if (readSubpageQuickCache()) {
    renderFooter();
    fetchSubpageQuickStats().then(() => renderFooter()).catch(() => {});
    return Promise.resolve(getMetrics());
  }
  renderFooter();
  return fetchSubpageQuickStats().then((m) => { renderFooter(); return m; });
}
