/* ============================================================
   WisdomCampus 原创背景场（浅色/深色双主题版）
   - 100% 原创 Canvas 2D 实现，轻量低功耗；
   - 自动感知浅色（light）与深色（dark）双主题配色；
   - 仅在 #view-ask 可见时渲染；支持静谧模式（WCAG 2.2.2）与 reduced-motion。
   ============================================================ */
(function () {
  const zone = document.querySelector('#view-ask');
  if (!zone) return;

  const RM = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const isQuiet = () => !!(window.WCQuietMotion && window.WCQuietMotion.isQuiet()) || document.documentElement.classList.contains('quiet-motion');
  const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';

  const canvas = document.createElement('canvas');
  canvas.className = 'textsea ambient-constellation';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let W = 0, H = 0, dpr = 1;
  let nodes = [];
  let visible = true;
  let rafId = 0;
  let lastFrame = 0;
  const pointer = { x: -9999, y: -9999, active: false };

  function seedNodes() {
    const count = Math.max(24, Math.min(48, Math.round((W * H) / 34000)));
    nodes = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.2,
      vy: (Math.random() - 0.5) * 0.2,
      r: 1.3 + (i % 4) * 0.55,
      warm: i % 3 === 0,
      phase: Math.random() * Math.PI * 2
    }));
  }

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seedNodes();
    draw(performance.now(), false);
  }

  function draw(now, advance) {
    ctx.clearRect(0, 0, W, H);
    const dark = isDark();
    const linkDist = Math.min(140, Math.max(92, W * 0.1));
    const t = now * 0.001;

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (advance) {
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < -10) n.x = W + 10;
        if (n.x > W + 10) n.x = -10;
        if (n.y < -10) n.y = H + 10;
        if (n.y > H + 10) n.y = -10;
      }
      const pulse = 0.52 + 0.48 * Math.sin(t * 1.15 + n.phase);
      const alpha = (dark ? 0.22 : 0.28) + pulse * (dark ? 0.28 : 0.26);
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fillStyle = n.warm
        ? (dark ? `rgba(255, 204, 112, ${alpha.toFixed(3)})` : `rgba(234, 88, 12, ${alpha.toFixed(3)})`)
        : (dark ? `rgba(147, 197, 253, ${(alpha * 0.85).toFixed(3)})` : `rgba(2, 132, 199, ${(alpha * 0.78).toFixed(3)})`);
      ctx.fill();
    }

    ctx.lineWidth = 0.9;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dx = a.x - b.x, dy = a.y - b.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < linkDist * linkDist) {
          const ratio = 1 - Math.sqrt(d2) / linkDist;
          ctx.strokeStyle = dark
            ? `rgba(148, 163, 204, ${(ratio * 0.14).toFixed(3)})`
            : `rgba(59, 130, 246, ${(ratio * 0.14).toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      if (pointer.active) {
        const pdx = a.x - pointer.x, pdy = a.y - pointer.y;
        const pd = Math.hypot(pdx, pdy);
        if (pd < 155) {
          const ratio = 1 - pd / 155;
          ctx.strokeStyle = dark
            ? `rgba(245, 165, 36, ${(ratio * 0.34).toFixed(3)})`
            : `rgba(234, 88, 12, ${(ratio * 0.26).toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(pointer.x, pointer.y);
          ctx.stroke();
        }
      }
    }
  }

  function step(now) {
    rafId = 0;
    if (!visible || document.hidden || RM() || isQuiet()) return;
    if (now - lastFrame >= 32) {
      lastFrame = now;
      draw(now, true);
    }
    rafId = requestAnimationFrame(step);
  }

  function start() {
    if (rafId || !visible || document.hidden || RM() || isQuiet()) return;
    rafId = requestAnimationFrame(step);
  }

  function stop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  function syncVisible() {
    visible = !zone.hidden;
    canvas.style.display = visible ? '' : 'none';
    if (visible && !RM() && !isQuiet()) start();
    else stop();
  }

  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', e => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.active = true; }, { passive: true });
  window.addEventListener('pointerleave', () => { pointer.active = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else syncVisible(); });
  window.addEventListener('wc-quiet-change', () => { if (isQuiet()) { stop(); draw(performance.now(), false); } else syncVisible(); });
  window.addEventListener('wc-theme-change', () => { draw(performance.now(), false); });

  new MutationObserver(syncVisible).observe(zone, { attributes: true, attributeFilter: ['hidden'] });
  resize();
  syncVisible();
})();
