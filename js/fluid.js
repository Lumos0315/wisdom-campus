/* ============================================================
   WisdomCampus v7.0 液态极光流体交互背景（WebGL Stable Fluids + 磁性按钮）
   - 完整保留并升级鼠标滑动搅动真实涡旋流体：速度场 + 双色染料场半拉格朗日对流；
   - 晴空浅色（冰蓝/淡紫/暖珀水彩涡旋）与深空暗色（璀璨暖金/星蓝流光）双主题自适应；
   - 穿透透明水晶窗体全屏响应鼠标滑动，支持静谧模式（WCAG 2.2.2）、reduced-motion 与无头降级；
   - WebGL 不可用时无缝回退 Canvas 2D 双主题丝滑流体拖尾。
   ============================================================ */
(function () {
  'use strict';
  const RM = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const isQuiet = () => !!(window.WCQuietMotion && window.WCQuietMotion.isQuiet()) || document.documentElement.classList.contains('quiet-motion');
  const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';
  const isHeadless = () => !!(navigator.webdriver);

  if (RM()) return;

  const host = document.querySelector('.crystal-window') || document.body;
  const canvas = document.createElement('canvas');
  canvas.className = 'fluid-trail wc-fluid-stage';
  canvas.setAttribute('aria-hidden', 'true');
  host.prepend(canvas);

  function glSupport(ctx) {
    if (!ctx) return false;
    if (typeof WebGL2RenderingContext !== 'undefined' && ctx instanceof WebGL2RenderingContext) {
      return !!ctx.getExtension('EXT_color_buffer_float');
    }
    const half = ctx.getExtension('OES_texture_half_float');
    const linear = ctx.getExtension('OES_texture_half_float_linear');
    const colorable = ctx.getExtension('EXT_color_buffer_half_float');
    return !!(half && linear && colorable);
  }

  let gl = null;
  if (!isHeadless()) {
    gl = canvas.getContext('webgl2', { alpha: true, depth: false, stencil: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
    if (!glSupport(gl)) gl = canvas.getContext('webgl', { alpha: true, depth: false, stencil: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
    if (!glSupport(gl)) gl = null;
  }

  const VERT = `
    precision highp float;
    attribute vec2 aPos;
    varying vec2 vUv;
    void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const FRAG_SPLAT = `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uTarget;
    uniform float aspect;
    uniform vec3 point;
    uniform vec3 value;
    void main(){
      vec2 p = vUv - point.xy;
      p.x *= aspect;
      vec3 base = texture2D(uTarget, vUv).xyz;
      float g = exp(-dot(p, p) / point.z);
      gl_FragColor = vec4(base + value * g, 1.0);
    }`;

  const FRAG_ADVECT = `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uVelocity;
    uniform sampler2D uSource;
    uniform vec2 texel;
    uniform float dt;
    uniform float decay;
    void main(){
      vec2 v = texture2D(uVelocity, vUv).xy;
      vec2 back = vUv - v * dt * texel * 240.0;
      vec3 s = texture2D(uSource, back).xyz;
      gl_FragColor = vec4(s * decay, 1.0);
    }`;

  const FRAG_DISPLAY = `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uDye;
    uniform float uDark;
    void main(){
      vec3 d = texture2D(uDye, vUv).xyz;
      float warm = max(d.x, 0.0);
      float cool = max(d.y, 0.0);
      float density = max(d.z, warm + cool);
      if (uDark > 0.5) {
        vec3 cWarm = vec3(0.98, 0.65, 0.16) * warm * 0.72 + vec3(1.0, 0.86, 0.54) * smoothstep(0.32, 1.15, warm) * 0.65;
        vec3 cCool = vec3(0.22, 0.74, 0.97) * cool * 0.62 + vec3(0.65, 0.55, 0.98) * smoothstep(0.3, 1.1, cool) * 0.35;
        float a = clamp(density * 0.76, 0.0, 0.86);
        gl_FragColor = vec4(cWarm + cCool, a);
      } else {
        vec3 cSky = vec3(0.14, 0.62, 0.94) * cool * 0.62 + vec3(0.55, 0.48, 0.96) * smoothstep(0.25, 1.05, cool) * 0.42;
        vec3 cAmber = vec3(0.96, 0.56, 0.10) * warm * 0.58 + vec3(0.99, 0.74, 0.32) * smoothstep(0.30, 1.15, warm) * 0.36;
        float a = clamp(density * 0.36, 0.0, 0.48);
        gl_FragColor = vec4(cSky + cAmber, a);
      }
    }`;

  function initGL() {
    function compile(type, src) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    function program(vs, fs) {
      const p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return p;
    }
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const progs = {
      splat: program(VERT, FRAG_SPLAT),
      advect: program(VERT, FRAG_ADVECT),
      display: program(VERT, FRAG_DISPLAY)
    };
    function attr(p) {
      const loc = gl.getAttribLocation(p, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    }

    const isGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    const HALF = isGL2 ? gl.HALF_FLOAT : (gl.HALF_FLOAT_OES || gl.HALF_FLOAT);
    function makeFBO(w, h) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (isGL2) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, HALF, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, HALF, null);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('FBO incomplete');
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      return { tex, fbo, w, h };
    }

    let W = 2, H = 2, velA, velB, dyeA, dyeB;
    function resize() {
      const r = host.getBoundingClientRect();
      const cw = Math.max(2, Math.round(r.width || window.innerWidth));
      const ch = Math.max(2, Math.round(r.height || window.innerHeight));
      canvas.width = cw; canvas.height = ch;
      W = Math.max(2, Math.round(cw / 2)); H = Math.max(2, Math.round(ch / 2));
      velA = makeFBO(W, H); velB = makeFBO(W, H);
      dyeA = makeFBO(W, H); dyeB = makeFBO(W, H);
    }
    resize();
    window.addEventListener('resize', resize);

    function use(p, target) {
      gl.useProgram(p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
      if (target) gl.viewport(0, 0, target.w, target.h);
      else gl.viewport(0, 0, canvas.width, canvas.height);
      attr(p);
    }
    function bindTex(p, name, tex, unit) {
      const loc = gl.getUniformLocation(p, name);
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(loc, unit);
    }

    let colorPhase = 0;
    function splat(x, y, dx, dy, dyeAmt) {
      if (isQuiet() || RM()) return;
      const px = x, py = 1 - y;
      use(progs.splat, velB);
      bindTex(progs.splat, 'uTarget', velA.tex, 0);
      gl.uniform1f(gl.getUniformLocation(progs.splat, 'aspect'), W / H);
      gl.uniform3f(gl.getUniformLocation(progs.splat, 'point'), px, py, 0.0036);
      gl.uniform3f(gl.getUniformLocation(progs.splat, 'value'), dx, -dy, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      [velA, velB] = [velB, velA];

      colorPhase += 0.08;
      const mix = 0.5 + 0.5 * Math.sin(colorPhase);
      const warmAmt = dyeAmt * (0.35 + 0.65 * mix);
      const coolAmt = dyeAmt * (0.35 + 0.65 * (1 - mix));

      use(progs.splat, dyeB);
      bindTex(progs.splat, 'uTarget', dyeA.tex, 0);
      gl.uniform1f(gl.getUniformLocation(progs.splat, 'aspect'), W / H);
      gl.uniform3f(gl.getUniformLocation(progs.splat, 'point'), px, py, 0.0028);
      gl.uniform3f(gl.getUniformLocation(progs.splat, 'value'), warmAmt, coolAmt, dyeAmt);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      [dyeA, dyeB] = [dyeB, dyeA];
      render();
    }

    function render() {
      use(progs.display, null);
      bindTex(progs.display, 'uDye', dyeA.tex, 0);
      gl.uniform1f(gl.getUniformLocation(progs.display, 'uDark'), isDark() ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    let raf = 0, last = performance.now(), activeFrames = 0;
    function frame(now) {
      raf = 0;
      if (document.hidden || isQuiet() || RM()) return;
      const dt = Math.min(0.033, (now - last) / 1000); last = now;
      use(progs.advect, velB);
      bindTex(progs.advect, 'uVelocity', velA.tex, 0);
      bindTex(progs.advect, 'uSource', velA.tex, 1);
      gl.uniform2f(gl.getUniformLocation(progs.advect, 'texel'), 1 / W, 1 / H);
      gl.uniform1f(gl.getUniformLocation(progs.advect, 'dt'), dt);
      gl.uniform1f(gl.getUniformLocation(progs.advect, 'decay'), 0.982);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      [velA, velB] = [velB, velA];

      use(progs.advect, dyeB);
      bindTex(progs.advect, 'uVelocity', velA.tex, 0);
      bindTex(progs.advect, 'uSource', dyeA.tex, 1);
      gl.uniform2f(gl.getUniformLocation(progs.advect, 'texel'), 1 / W, 1 / H);
      gl.uniform1f(gl.getUniformLocation(progs.advect, 'dt'), dt);
      gl.uniform1f(gl.getUniformLocation(progs.advect, 'decay'), 0.968);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      [dyeA, dyeB] = [dyeB, dyeA];

      render();
      if (activeFrames > 0) {
        activeFrames -= 1;
        raf = requestAnimationFrame(frame);
      }
    }

    function wake(frames = 140) {
      activeFrames = Math.max(activeFrames, frames);
      if (!raf && !document.hidden && !isQuiet() && !RM()) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    }

    let lastX = null, lastY = null, lastT = 0;
    window.addEventListener('pointermove', e => {
      if (isQuiet() || RM()) return;
      const r = host.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      if (x < 0 || x > 1 || y < 0 || y > 1) return;
      const now = performance.now();
      if (lastX !== null) {
        const dt = Math.max(8, now - lastT);
        const dx = x - lastX, dy = y - lastY;
        const speed = Math.hypot(dx, dy) / dt;
        const dye = Math.min(1.45, 0.30 + speed * 2.4);
        splat(x, y, dx * 96, dy * 96, dye);
        wake(150);
      }
      lastX = x; lastY = y; lastT = now;
    }, { passive: true });
    window.addEventListener('pointerleave', () => { lastX = null; lastY = null; });
    window.addEventListener('wc-quiet-change', () => {
      if (isQuiet()) {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
    });
    window.addEventListener('wc-theme-change', () => { if (!isQuiet()) render(); });

    // 入场轻拂一道流体波纹，让用户第一时间感知到丝滑液态交互
    setTimeout(() => {
      if (!isQuiet() && !RM()) {
        splat(0.32, 0.34, 6, -3, 0.55);
        splat(0.68, 0.62, -5, 4, 0.5);
        wake(110);
      }
    }, 280);
    return true;
  }

  /* ---------- 降级：Canvas 2D 双主题丝滑流体拖尾 ---------- */
  function initParticles() {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let W = 0, H = 0, dpr = 1;
    function resize() {
      const r = host.getBoundingClientRect();
      W = Math.max(1, r.width || window.innerWidth);
      H = Math.max(1, r.height || window.innerHeight);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    const MAX = 160, pool = [];
    let lastX = null, lastY = null, lastT = 0, raf = 0, phase = 0;

    function spawn(x, y, vx, vy, speed) {
      if (isQuiet() || RM()) return;
      if (pool.length >= MAX) pool.shift();
      phase += 0.14;
      const warm = Math.sin(phase) >= 0;
      const fast = speed > 0.85;
      pool.push({
        x, y,
        vx: vx * (fast ? 0.18 : 0.08) + (Math.random() - 0.5) * 0.45,
        vy: vy * (fast ? 0.18 : 0.08) + (Math.random() - 0.5) * 0.45 - 0.08,
        life: 1,
        decay: fast ? 0.024 : 0.015,
        size: fast ? 28 + Math.random() * 20 : 54 + Math.random() * 38,
        warm
      });
      if (!raf) raf = requestAnimationFrame(frame);
    }

    function frame() {
      raf = 0;
      ctx.clearRect(0, 0, W, H);
      if (isQuiet() || RM() || !pool.length) { pool.length = 0; return; }
      const dark = isDark();
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      for (let i = pool.length - 1; i >= 0; i--) {
        const p = pool[i];
        p.life -= p.decay;
        if (p.life <= 0) { pool.splice(i, 1); continue; }
        p.x += p.vx; p.y += p.vy; p.vx *= 0.96; p.vy *= 0.96; p.size *= 1.012;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
        const alpha = p.life * p.life * (dark ? 0.42 : 0.24);
        if (p.warm) {
          g.addColorStop(0, `rgba(245, 158, 11, ${alpha.toFixed(3)})`);
          g.addColorStop(1, 'rgba(245, 158, 11, 0)');
        } else {
          g.addColorStop(0, `rgba(56, 189, 248, ${alpha.toFixed(3)})`);
          g.addColorStop(1, 'rgba(56, 189, 248, 0)');
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      if (pool.length) raf = requestAnimationFrame(frame);
    }

    window.addEventListener('pointermove', e => {
      if (isQuiet() || RM()) return;
      const r = host.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      if (x < 0 || y < 0 || x > r.width || y > r.height) return;
      const now = performance.now();
      if (lastX !== null) {
        const dt = Math.max(8, now - lastT);
        const dx = x - lastX, dy = y - lastY;
        const speed = Math.hypot(dx, dy) / dt;
        const n = Math.min(4, Math.ceil(speed * 3) + 1);
        for (let i = 0; i < n; i++) {
          const t = i / n;
          spawn(lastX + dx * t, lastY + dy * t, (dx / dt) * 14, (dy / dt) * 14, speed);
        }
      }
      lastX = x; lastY = y; lastT = now;
    }, { passive: true });
    window.addEventListener('wc-quiet-change', () => {
      if (isQuiet()) { pool.length = 0; ctx.clearRect(0, 0, W, H); }
    });
  }

  let ok = false;
  if (gl) {
    try { ok = initGL(); } catch { ok = false; }
  }
  if (!ok) initParticles();
})();

/* ============================================================
   磁性主按钮 Magnetic Buttons（微交互保留，静谧/减动效下自动跳过）
   ============================================================ */
(function () {
  'use strict';
  const RM = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const isQuiet = () => document.documentElement.classList.contains('quiet-motion');
  if (RM() || navigator.webdriver) return;
  function magnetize(el) {
    if (el.dataset.magnet) return;
    el.dataset.magnet = '1';
    el.addEventListener('mousemove', e => {
      if (isQuiet()) return;
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      el.style.transform = `translate(${(dx * 0.14).toFixed(1)}px,${(dy * 0.24).toFixed(1)}px)`;
    }, { passive: true });
    el.addEventListener('mouseleave', () => { el.style.transform = ''; });
  }
  function scan() {
    document.querySelectorAll('.send, #feedNew, #forumQuickNew, .btn.primary:not([data-magnet-skip])').forEach(magnetize);
  }
  scan();
  if ('MutationObserver' in window) {
    new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  }
})();
