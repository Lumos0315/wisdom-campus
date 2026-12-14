/* ============================================================
   交互控制层（v6.0 · 透明磨砂水晶双主题 + 静谧模式 + 快捷面板）
   ============================================================ */
(function () {
  const QUIET_KEY = 'wc-quiet-motion-v1';
  const THEME_KEY = 'wc-theme-v6';
  const prefersReduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ---- 1. 静谧模式（WCAG 2.2.2 暂停循环光效） ---- */
  function readQuiet() {
    try {
      const saved = localStorage.getItem(QUIET_KEY);
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {}
    return prefersReduced();
  }

  function applyQuiet(quiet, announce) {
    document.documentElement.classList.toggle('quiet-motion', !!quiet);
    const btn = document.getElementById('quietToggle');
    if (btn) {
      btn.setAttribute('aria-pressed', quiet ? 'true' : 'false');
      btn.textContent = quiet ? '恢复流体' : '静谧';
    }
    try { localStorage.setItem(QUIET_KEY, quiet ? '1' : '0'); } catch {}
    window.dispatchEvent(new CustomEvent('wc-quiet-change', { detail: { quiet: !!quiet } }));
    if (announce && typeof window.toast === 'function') {
      window.toast(quiet ? '已进入静谧模式，鼠标流体与动态光效已暂停' : '已恢复液态流体与极光交互');
    }
  }

  /* ---- 2. 双主题（浅色默认 / 深色切换） ---- */
  function readTheme() {
    const cur = document.documentElement.getAttribute('data-theme');
    if (cur === 'dark' || cur === 'light') return cur;
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {}
    return 'light';
  }

  function applyTheme(theme, announce) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#080D1A' : '#E8F1FC');
    const btn = document.getElementById('themeToggle');
    if (btn) {
      btn.setAttribute('aria-pressed', t === 'dark' ? 'true' : 'false');
      btn.textContent = t === 'dark' ? '浅色主题' : '深色主题';
    }
    try { localStorage.setItem(THEME_KEY, t); } catch {}
    window.dispatchEvent(new CustomEvent('wc-theme-change', { detail: { theme: t } }));
    if (announce && typeof window.toast === 'function') {
      window.toast(t === 'dark' ? '已切换至深色主题' : '已切换至浅色主题');
    }
  }

  window.WCQuietMotion = {
    isQuiet: () => document.documentElement.classList.contains('quiet-motion'),
    setQuiet: v => applyQuiet(v, true)
  };
  window.WCTheme = {
    get: readTheme,
    set: t => applyTheme(t, true),
    toggle: () => applyTheme(readTheme() === 'dark' ? 'light' : 'dark', true)
  };

  applyQuiet(readQuiet(), false);
  applyTheme(readTheme(), false);

  const quietBtn = document.getElementById('quietToggle');
  if (quietBtn) quietBtn.addEventListener('click', () => applyQuiet(!window.WCQuietMotion.isQuiet(), true));

  const themeBtn = document.getElementById('themeToggle');
  if (themeBtn) themeBtn.addEventListener('click', () => window.WCTheme.toggle());

  const cmdBtn = document.getElementById('cmdPaletteBtn');
  if (cmdBtn) cmdBtn.addEventListener('click', () => {
    if (window.WCCommand && typeof window.WCCommand.open === 'function') window.WCCommand.open();
  });

  const dmBtn = document.getElementById('dmToggleBtn');
  if (dmBtn) dmBtn.addEventListener('click', () => {
    if (window.WCDM && typeof window.WCDM.toggle === 'function') window.WCDM.toggle();
  });

  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (window.WCCommand && typeof window.WCCommand.open === 'function') window.WCCommand.open();
    }
  });
})();
