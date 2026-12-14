/* 知识星轨 Search Orbit · 把「先查再问」的检索过程变成看得见的动画。
 * 每颗星 = 一条校园手册；提问后探照光束扫过星带，命中的星点亮、弹起、
 * 飞入候选卡（标题 + 真实证据分）；AI 回帖时被引用的卡发光脉冲；
 * 结束后舞台收缩成一行摘要，不占对话流。
 * 依赖：无。数据全部由调用方（ask.js）传入：rows = 手册全量，cands = collectCandidates 的真实结果。
 * 降级：prefers-reduced-motion 直接渲染静态候选卡；手册不可用时星带按 total 数量画暗星。
 */
(function (root) {
  const RM = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const clamp01 = v => Math.max(0, Math.min(1, v));

  function mount(bodyEl, opts) {
    opts = opts || {};
    const rows = opts.rows || [];
    const total = Math.max(1, opts.total || rows.length || 247);
    const onAsk = typeof opts.onAsk === 'function' ? opts.onAsk : null;

    const el = document.createElement('div');
    el.className = 'orbit';
    el.innerHTML =
      '<div class="orbit-head"><span class="orbit-eye" aria-hidden="true"></span>' +
      '<span class="orbit-note">正在比对 ' + total + ' 条手册和广场里的已有经验…</span></div>' +
      '<div class="orbit-stage"><canvas class="orbit-canvas" aria-hidden="true"></canvas></div>' +
      '<div class="orbit-cands" hidden></div>' +
      '<div class="orbit-sum" hidden></div>';
    bodyEl.append(el);

    const stageBox = el.querySelector('.orbit-stage');
    const canvas = el.querySelector('.orbit-canvas');
    const noteEl = el.querySelector('.orbit-note');
    const candsBox = el.querySelector('.orbit-cands');
    const sumEl = el.querySelector('.orbit-sum');
    const ctx = canvas.getContext('2d');
    const H = (root.innerWidth || 1024) <= 720 ? 96 : 144; // 移动端更矮
    let W = 0, dpr = 1;

    // ===== 星星 =====
    const stars = [];
    const byTitle = new Map();
    // 伪随机（固定种子）：同一批手册每次刷新星图一致，避免闪烁跳变
    let seed = 20261205;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    (rows.length ? rows : Array.from({ length: total }, () => null)).forEach((row, i, arr) => {
      const n = arr.length;
      const star = {
        title: row ? String(row.title || '') : '',
        bx: (i + .5) / n,            // 归一化基准 x
        by: gauss() * .3,            // 归一化 y 偏移（创建时固定，resize 不跳变）
        x: 0, y: 0, r: .8 + rnd() * 1.5,
        base: .22 + rnd() * .5,      // 基础亮度
        ph: rnd() * Math.PI * 2,     // 呼吸相位
        sp: .5 + rnd() * .8,         // 呼吸速度
        state: 'dim',               // dim | hit | fly | slot
        glow: 0, fx: 0, fy: 0,      // fly/slot 时的当前坐标（归一化）
        tx: 0, ty: 0                 // 目标坐标
      };
      stars.push(star);
      if (star.title && !byTitle.has(star.title)) byTitle.set(star.title, star);
    });

    function resize() {
      W = stageBox.clientWidth || 600;
      dpr = Math.min(2, root.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars.forEach(s => { s.x = s.bx * W; s.y = H * .5 + s.by * H; });
    }
    function gauss() { // 近似高斯 [-1,1]
      let v = 0;
      for (let i = 0; i < 3; i++) v += rnd();
      return (v / 3 - .5) * 2;
    }

    // ===== 动画状态机 =====
    let mode = 'flow';            // flow | scan | gather | done
    let beam = -0.15;             // 探照位置（归一化）
    let t0 = performance.now();
    let raf = 0, visible = true, last = 0;

    function draw(now) {
      raf = 0;
      if (!visible) return;
      const t = (now - t0) / 1000;
      ctx.clearRect(0, 0, W, H);

      if (mode === 'scan' || mode === 'gather') {
        // 探照光束：竖向渐变亮带
        const bx = beam * W;
        const g = ctx.createLinearGradient(bx - 46, 0, bx + 46, 0);
        g.addColorStop(0, 'rgba(245,165,36,0)');
        g.addColorStop(.5, 'rgba(245,165,36,.16)');
        g.addColorStop(1, 'rgba(245,165,36,0)');
        ctx.fillStyle = g;
        ctx.fillRect(bx - 46, 0, 92, H);
        ctx.fillStyle = 'rgba(255,214,140,.5)';
        ctx.fillRect(bx - .7, 0, 1.4, H);
      }

      stars.forEach(s => {
        let x = s.x, y = s.y, r = s.r, a = s.base * (.7 + .3 * Math.sin(t * s.sp + s.ph));
        if (mode === 'scan' && s.state === 'dim' && beam >= s.bx && s.glow < 1) s.glow = 1;
        if (s.state === 'hit') {
          const k = clamp01((beam - s.bx) * 6);          // 光束扫过后渐亮
          const pop = Math.sin(Math.min(1, k) * Math.PI) * 6; // 弹起
          a = .35 + .65 * k; r = s.r + 1.6 * k; y -= pop * k;
          if (k >= 1) { s.state = 'hitSet'; s.glow = 1; }
        } else if (s.state === 'hitSet') {
          a = 1; r = s.r + 1.6; y -= 6;
        } else if (s.state === 'fly' || s.state === 'slot') {
          x = s.fx * W; y = s.fy * H; a = 1; r = s.r + 1.8;
        }
        // 光束经过的普通星短暂增亮
        const near = Math.max(0, 1 - Math.abs(s.bx - beam) * 10);
        if (mode === 'scan' && s.state === 'dim') a += near * .25;

        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = s.state === 'dim'
          ? 'rgba(174,184,209,' + clamp01(a).toFixed(3) + ')'
          : 'rgba(255,196,110,' + clamp01(a).toFixed(3) + ')';
        ctx.fill();
        if (s.state !== 'dim') { // 命中光晕
          ctx.beginPath();
          ctx.arc(x, y, r + 5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(245,165,36,' + (.22 * clamp01(a)).toFixed(3) + ')';
          ctx.fill();
        }
      });
      if (mode !== 'done') raf = requestAnimationFrame(draw);
    }

    // 视口外暂停，省电省帧（修正此前局部变量遮蔽 window 导致 observer 失效的问题）
    if ('IntersectionObserver' in root) {
      new root.IntersectionObserver(es => {
        visible = es[0].isIntersecting;
        if (visible && !raf && mode !== 'done') raf = requestAnimationFrame(draw);
      }, { threshold: .05 }).observe(el);
    }

    function start() {
      resize();
      if (!raf) raf = requestAnimationFrame(draw);
    }

    // ===== 扫描：用真实候选驱动点亮与飞入 =====
    function scan(cands) {
      cands = (cands || []).slice(0, 8);
      const hits = cands.map(c => byTitle.get(String(c.title || ''))).filter(Boolean);
      hits.forEach(s => { s.state = 'hit'; });
      if (RM()) { renderCands(cands, true); return Promise.resolve(); }
      start();
      mode = 'scan';
      noteEl.textContent = '正在给 ' + hits.length + ' 条相关经验打分…';
      return new Promise(resolve => {
        const t1 = performance.now();
        const D1 = 1500, D2 = 620; // 扫描 / 飞行
        (function tick(now) {
          const el = now - t1;
          if (el <= D1) {
            beam = easeInOut(el / D1) * 1.12 - .06;
          } else if (mode !== 'gather') {
            mode = 'gather';
            beam = 1.2;
            // 命中的星飞向顶部槽位
            hits.forEach((s, i) => {
              s.state = 'fly';
              s.fx = s.bx; s.fy = (s.y / H);
              s.tx = (i + .5) / Math.max(1, hits.length);
              s.ty = .16;
              const t2 = performance.now();
              (function fly() {
                const k = clamp01((performance.now() - t2) / D2);
                const e = easeOut(k);
                s.fx = s.bx + (s.tx - s.bx) * e;
                s.fy = (s.y / H) + (.16 - s.y / H) * e;
                if (k < 1) requestAnimationFrame(fly); else s.state = 'slot';
              })();
            });
          }
          if (el >= D1 + D2 + 80) {
            mode = 'done';
            renderCands(cands, false);
            resolve();
          } else requestAnimationFrame(tick);
        })(performance.now());
      });
    }

    // ===== 候选卡（DOM，可点击追问） =====
    function renderCands(cands, instant) {
      candsBox.innerHTML = '';
      cands.forEach((c, i) => {
        const score = Math.round(clamp01(Number(c.score) || 0) * 100);
        const kind = c.plaza ? '广场' : c.guide ? '指引' : '手册';
        const d = document.createElement('button');
        d.type = 'button';
        d.className = 'orbit-cand' + (instant ? '' : ' pop');
        d.style.animationDelay = instant ? '0ms' : (i * 70) + 'ms';
        d.innerHTML =
          '<span class="oc-kind">' + kind + '</span>' +
          '<span class="oc-title">' + esc(c.title || '') + '</span>' +
          '<span class="oc-score"><i style="width:' + score + '%"></i></span>' +
          '<span class="oc-hits">' + (c.hits || 0) + ' 处证据</span>';
        d.addEventListener('click', () => { if (onAsk) onAsk(String(c.title || '')); });
        candsBox.append(d);
      });
      candsBox.hidden = !cands.length;
      if (cands.length) noteEl.textContent = '保留 ' + cands.length + ' 条最相关的经验，已按证据分排序';
    }

    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

    // ===== 引用脉冲：AI 回帖时被引用的候选发光 =====
    function setCited(titles) {
      const set = new Set(titles || []);
      candsBox.querySelectorAll('.orbit-cand').forEach(d => {
        d.classList.toggle('cited', set.has(d.querySelector('.oc-title').textContent));
      });
    }

    // ===== 收缩：舞台折叠成一行摘要（支持点击展开核对候选依据） =====
    function settle(stats) {
      mode = 'done';
      stats = stats || {};
      sumEl.innerHTML = '<b>已比对 ' + (stats.total || total) + ' 条</b>' +
        '<span>命中 ' + (stats.hits || 0) + ' 条</span>' +
        '<span>引用 ' + (stats.cited || 0) + ' 条</span>' +
        (stats.ms ? '<span class="oc-ms">' + stats.ms + '</span>' : '') +
        (candsBox.childElementCount ? '<button class="oc-toggle" type="button" aria-expanded="false">展开候选</button>' : '');
      const toggle = sumEl.querySelector('.oc-toggle');
      if (toggle) {
        toggle.addEventListener('click', () => {
          const open = el.classList.toggle('show-cands');
          toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
          toggle.textContent = open ? '收起候选' : '展开候选';
        });
      }
      sumEl.hidden = false;
      el.classList.add('settle');
      candsBox.querySelectorAll('.orbit-cand').forEach((d, i) => { d.style.animationDelay = (i * 40) + 'ms'; });
    }

    function fail(msg) {
      mode = 'done';
      noteEl.textContent = msg || '手册暂时没连上，已用本地规则回答';
      el.classList.add('settle');
    }

    start();
    return { scan, setCited, settle, fail, root: el };
  }

  root.WCOrbit = { mount };
})(window);
