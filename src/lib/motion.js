export function prefersReducedMotion() {
  return typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
export function animateCounter(el, target, opts = {}) {
  if (!el) return;
  const finalNum = Number(target) || 0;
  const decimals = opts.decimals || 0;
  const suffix = opts.suffix || '';
  const fmt = n => {
    const fixed = decimals > 0 ? n.toFixed(decimals) : Math.round(n).toLocaleString('zh-CN');
    return fixed + suffix;
  };
  if (prefersReducedMotion()) { el.textContent = fmt(finalNum); return; }
  const duration = opts.duration || 900;
  const start = performance.now();
  const from = 0;
  function tick(now) {
    if (!el.isConnected) return;
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3.6);
    el.textContent = fmt(from + (finalNum - from) * eased);
    if (t < 1) requestAnimationFrame(tick);
    else el.textContent = fmt(finalNum);
  }
  requestAnimationFrame(tick);
}
let revealObserver = null;
export function observeReveals(root = document) {
  const nodes = root.querySelectorAll('.reveal-block:not(.is-visible)');
  if (!nodes.length) return;
  if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
    nodes.forEach(n => n.classList.add('is-visible'));
    return;
  }
  if (!revealObserver) {
    revealObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) { entry.target.classList.add('is-visible'); revealObserver.unobserve(entry.target); }
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  }
  nodes.forEach(n => revealObserver.observe(n));
}
let taglineCleanup = null;
export function wireTaglineReveal(sectionEl) {
  if (taglineCleanup) { taglineCleanup(); taglineCleanup = null; }
  if (!sectionEl) return;
  const words = Array.from(sectionEl.querySelectorAll('.tagline-word'));
  if (!words.length) return;
  if (prefersReducedMotion()) {
    words.forEach(w => w.classList.add('lit'));
    return;
  }
  let rafId = 0;
  const update = () => {
    rafId = 0;
    const rect = sectionEl.getBoundingClientRect();
    const vh = window.innerHeight || 900;
    const startY = vh * 0.86;
    const endY = vh * 0.24;
    const progress = Math.max(0, Math.min(1, (startY - rect.top) / Math.max(120, startY - endY + rect.height * 0.45)));
    const litCount = Math.round(progress * words.length);
    words.forEach((w, idx) => {
      if (idx < litCount) w.classList.add('lit');
      else w.classList.remove('lit');
    });
  };
  const onScroll = () => { if (!rafId) rafId = requestAnimationFrame(update); };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  update();
  taglineCleanup = () => {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
    if (rafId) cancelAnimationFrame(rafId);
  };
}
export function staggerCards(container, selector = '.wc-card') {
  if (!container || prefersReducedMotion()) return;
  const items = Array.from(container.querySelectorAll(selector)).slice(0, 12);
  if (!items.length) return;
  items.forEach((el, idx) => {
    if (typeof el.animate !== 'function') return;
    try {
      el.animate(
        [
          { opacity: 0, transform: 'translate3d(0, 18px, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' }
        ],
        {
          duration: 460,
          delay: idx * 45,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards'
        }
      );
    } catch {}
  });
}
