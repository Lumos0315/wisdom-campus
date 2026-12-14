/* =====================================================================
   WisdomCampus v6.0 多图上传、校园指路标注画笔 & 原生水晶灯箱引擎
   - 纯前端零依赖：客户端 Canvas 自动压缩为高清晰 WebP/JPEG（≤110KB）；
   - 「校园指路标注台」：支持在实拍图/校园地图上绘制暖橙箭头、放置数字地标点 ①②③、
     画重点框并撤销，一键合成附入帖子或回复；
   - 原生 <dialog closedby="any"> 水晶灯箱：点击任意帖子/回复图片即看大图、左右翻图；
   - 内置 3 张高质量矢量校园指路示例图生成器，确保示范帖开箱即图文并茂。
   ===================================================================== */
(function (root) {
  'use strict';

  const MAX_ATTACHMENTS = 3;
  const MAX_EDGE = 1080;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* 将 File/Blob 或已有 dataUrl 压缩成适配社区传输的高清小图 */
  function compressFile(file, maxEdge = MAX_EDGE, quality = 0.78) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = typeof file === 'string' ? file : URL.createObjectURL(file);
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          const scale = Math.min(1, maxEdge / Math.max(w, h, 1));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(w * scale));
          canvas.height = Math.max(1, Math.round(h * scale));
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          if (typeof file !== 'string') URL.revokeObjectURL(url);
          let out = canvas.toDataURL('image/webp', quality);
          if (!out.startsWith('data:image/webp')) out = canvas.toDataURL('image/jpeg', quality);
          if (out.length > 260000) out = canvas.toDataURL('image/jpeg', 0.62);
          resolve(out);
        } catch (err) {
          if (typeof file !== 'string') URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = () => {
        if (typeof file !== 'string') URL.revokeObjectURL(url);
        reject(new Error('图片读取失败，请换一张 JPG/PNG/WebP 图片'));
      };
      img.src = url;
    });
  }

  function bindLightDismiss(dialog) {
    if (!dialog || ('closedBy' in HTMLDialogElement.prototype)) return;
    const outside = e => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressed = false;
    dialog.addEventListener('pointerdown', e => { pressed = outside(e); });
    dialog.addEventListener('pointerup', e => { if (pressed && outside(e)) dialog.close(); });
  }

  /* ===== 1. 原生 <dialog> 水晶大图灯箱 ===== */
  function openLightbox(images, startIndex = 0, caption = '') {
    const list = (Array.isArray(images) ? images : [images]).filter(Boolean);
    if (!list.length) return;
    let idx = Math.max(0, Math.min(list.length - 1, Number(startIndex) || 0));
    const old = document.querySelector('dialog.wc-lightbox');
    if (old) { try { old.close(); } catch {} old.remove(); }

    const dialog = document.createElement('dialog');
    dialog.className = 'wc-lightbox';
    dialog.setAttribute('closedby', 'any');
    dialog.setAttribute('aria-label', '图片预览');
    dialog.innerHTML = `
      <div class="lb-shell">
        <div class="lb-top">
          <span class="lb-counter" id="lbCounter"></span>
          <span class="lb-cap">${esc(caption)}</span>
          <button class="lb-close" type="button" aria-label="关闭预览">✕</button>
        </div>
        <div class="lb-stage">
          ${list.length > 1 ? '<button class="lb-nav lb-prev" type="button" aria-label="上一张">‹</button>' : ''}
          <img id="lbImg" alt="放大预览图">
          ${list.length > 1 ? '<button class="lb-nav lb-next" type="button" aria-label="下一张">›</button>' : ''}
        </div>
      </div>`;
    document.body.appendChild(dialog);
    bindLightDismiss(dialog);

    const imgEl = dialog.querySelector('#lbImg');
    const counterEl = dialog.querySelector('#lbCounter');
    const render = () => {
      imgEl.src = list[idx];
      counterEl.textContent = list.length > 1 ? `${idx + 1} / ${list.length}` : '高清预览';
    };
    render();

    dialog.querySelector('.lb-close').addEventListener('click', () => dialog.close());
    const prevBtn = dialog.querySelector('.lb-prev');
    const nextBtn = dialog.querySelector('.lb-next');
    if (prevBtn) prevBtn.addEventListener('click', () => { idx = (idx - 1 + list.length) % list.length; render(); });
    if (nextBtn) nextBtn.addEventListener('click', () => { idx = (idx + 1) % list.length; render(); });
    dialog.addEventListener('keydown', e => {
      if (list.length <= 1) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); idx = (idx - 1 + list.length) % list.length; render(); }
      if (e.key === 'ArrowRight') { e.preventDefault(); idx = (idx + 1) % list.length; render(); }
    });
    dialog.addEventListener('close', () => dialog.remove());
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  /* ===== 2. 校园指路标注画笔（箭头 / 数字地标 ①②③ / 框选重点） ===== */
  function openAnnotator(srcDataUrl, onDone) {
    const old = document.querySelector('dialog.wc-annotator');
    if (old) { try { old.close(); } catch {} old.remove(); }

    const dialog = document.createElement('dialog');
    dialog.className = 'wc-annotator';
    dialog.setAttribute('closedby', 'closerequest');
    dialog.setAttribute('aria-labelledby', 'annTitle');
    dialog.innerHTML = `
      <div class="ann-shell">
        <header class="ann-head">
          <div>
            <h1 id="annTitle">🗺️ 校园指路标注台</h1>
            <p class="muted">在实拍图或地图上画箭头、放编号地标或圈重点，帮学弟学妹一眼认路</p>
          </div>
          <button class="xhs-close" type="button" id="annClose" aria-label="关闭标注台">✕</button>
        </header>
        <div class="ann-toolbar" role="toolbar" aria-label="标注工具">
          <button class="chip sm on" type="button" data-tool="arrow">➜ 画指路箭头</button>
          <button class="chip sm" type="button" data-tool="pin">📍 放编号地标 ①②③</button>
          <button class="chip sm" type="button" data-tool="rect">▢ 圈出重点位置</button>
          <input class="field ann-label-input" id="annPinText" placeholder="地标说明（可选，如：东门左转）" maxlength="16">
          <button class="btn ghost sm" type="button" id="annUndo">撤销一步</button>
          <button class="btn ghost sm" type="button" id="annClear">清空标注</button>
        </div>
        <div class="ann-canvas-wrap">
          <canvas id="annCanvas"></canvas>
        </div>
        <footer class="ann-foot">
          <span class="muted">拖拽绘制箭头/方框，点击放置编号地标；合成后直接随帖子或回复发出</span>
          <div class="ann-foot-btns">
            <button class="btn ghost sm" type="button" id="annCancel">取消</button>
            <button class="btn primary sm" type="button" id="annApply">完成并应用标注</button>
          </div>
        </footer>
      </div>`;
    document.body.appendChild(dialog);

    const canvas = dialog.querySelector('#annCanvas');
    const ctx = canvas.getContext('2d');
    const pinInput = dialog.querySelector('#annPinText');
    let tool = 'arrow';
    const ops = [];
    let drawing = null;
    const baseImg = new Image();

    function drawArrow(c, x1, y1, x2, y2, lw) {
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = Math.max(14, lw * 4);
      c.save();
      c.strokeStyle = '#F97316';
      c.fillStyle = '#F97316';
      c.lineWidth = lw;
      c.lineCap = 'round';
      c.shadowColor = 'rgba(0,0,0,0.45)';
      c.shadowBlur = 6;
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2 - Math.cos(angle) * (head * 0.65), y2 - Math.sin(angle) * (head * 0.65));
      c.stroke();
      c.beginPath();
      c.moveTo(x2, y2);
      c.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
      c.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
      c.closePath();
      c.fill();
      c.restore();
    }

    function drawPin(c, x, y, num, label, scale) {
      const r = Math.max(15, 17 * scale);
      c.save();
      c.shadowColor = 'rgba(0,0,0,0.4)';
      c.shadowBlur = 8;
      c.fillStyle = '#EA580C';
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = Math.max(2, 2.5 * scale);
      c.strokeStyle = '#FFFFFF';
      c.stroke();
      c.shadowBlur = 0;
      c.fillStyle = '#FFFFFF';
      c.font = `800 ${Math.round(r * 1.05)}px system-ui,sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(num), x, y + 1);
      if (label) {
        c.font = `700 ${Math.round(13 * scale)}px "PingFang SC","Microsoft YaHei",sans-serif`;
        const padX = 9 * scale;
        const w = c.measureText(label).width + padX * 2;
        const h = 24 * scale;
        const bx = x + r + 6 * scale;
        const by = y - h / 2;
        c.fillStyle = 'rgba(15, 23, 42, 0.88)';
        c.beginPath();
        c.roundRect ? c.roundRect(bx, by, w, h, 8 * scale) : c.rect(bx, by, w, h);
        c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.35)';
        c.lineWidth = 1;
        c.stroke();
        c.fillStyle = '#FFFFFF';
        c.textAlign = 'left';
        c.fillText(label, bx + padX, y + 1);
      }
      c.restore();
    }

    function drawRect(c, x1, y1, x2, y2, lw) {
      c.save();
      c.strokeStyle = '#0EA5E9';
      c.fillStyle = 'rgba(14, 165, 233, 0.14)';
      c.lineWidth = lw;
      const rx = Math.min(x1, x2), ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1), rh = Math.abs(y2 - y1);
      c.fillRect(rx, ry, rw, rh);
      c.strokeRect(rx, ry, rw, rh);
      c.restore();
    }

    function redraw() {
      if (!canvas.width || !canvas.height) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(baseImg, 0, 0, canvas.width, canvas.height);
      const scale = Math.max(0.85, Math.min(1.6, canvas.width / 760));
      const lw = Math.max(3.5, 4.5 * scale);
      let pinNo = 0;
      const all = drawing ? ops.concat(drawing) : ops;
      all.forEach(op => {
        if (op.type === 'arrow') drawArrow(ctx, op.x1, op.y1, op.x2, op.y2, lw);
        else if (op.type === 'rect') drawRect(ctx, op.x1, op.y1, op.x2, op.y2, lw);
        else if (op.type === 'pin') { pinNo++; drawPin(ctx, op.x, op.y, pinNo, op.label, scale); }
      });
    }

    function ptOf(e) {
      const r = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - r.left) * (canvas.width / Math.max(1, r.width)),
        y: (e.clientY - r.top) * (canvas.height / Math.max(1, r.height))
      };
    }

    canvas.addEventListener('pointerdown', e => {
      const p = ptOf(e);
      if (tool === 'pin') {
        const label = (pinInput.value || '').trim();
        ops.push({ type: 'pin', x: p.x, y: p.y, label });
        pinInput.value = '';
        redraw();
        return;
      }
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
      drawing = { type: tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
      redraw();
    });
    canvas.addEventListener('pointermove', e => {
      if (!drawing) return;
      const p = ptOf(e);
      drawing.x2 = p.x;
      drawing.y2 = p.y;
      redraw();
    });
    const finishDraw = () => {
      if (!drawing) return;
      if (Math.hypot(drawing.x2 - drawing.x1, drawing.y2 - drawing.y1) >= 12) ops.push(drawing);
      drawing = null;
      redraw();
    };
    canvas.addEventListener('pointerup', finishDraw);
    canvas.addEventListener('pointercancel', finishDraw);

    dialog.querySelectorAll('[data-tool]').forEach(btn => btn.addEventListener('click', () => {
      tool = btn.dataset.tool;
      dialog.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x === btn));
    }));
    dialog.querySelector('#annUndo').addEventListener('click', () => { ops.pop(); redraw(); });
    dialog.querySelector('#annClear').addEventListener('click', () => { ops.length = 0; redraw(); });
    dialog.querySelector('#annClose').addEventListener('click', () => dialog.close());
    dialog.querySelector('#annCancel').addEventListener('click', () => dialog.close());
    dialog.querySelector('#annApply').addEventListener('click', () => {
      let out = canvas.toDataURL('image/webp', 0.8);
      if (!out.startsWith('data:image/webp')) out = canvas.toDataURL('image/jpeg', 0.8);
      if (out.length > 260000) out = canvas.toDataURL('image/jpeg', 0.65);
      dialog.close();
      if (typeof onDone === 'function') onDone(out);
    });
    dialog.addEventListener('close', () => dialog.remove());

    baseImg.onload = () => {
      const w = baseImg.naturalWidth || baseImg.width || 800;
      const h = baseImg.naturalHeight || baseImg.height || 520;
      const scale = Math.min(1, 960 / Math.max(w, h, 1));
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      redraw();
    };
    baseImg.src = srcDataUrl;

    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  /* ===== 3. 通用多图选择器组件（支持上传 + 标注画笔 + 预览 + 删除） ===== */
  function mountPicker(container, opts = {}) {
    if (!container) return { getImages: () => [], clear: () => {} };
    const max = Math.min(MAX_ATTACHMENTS, Math.max(1, Number(opts.max) || MAX_ATTACHMENTS));
    const images = Array.isArray(opts.initial) ? opts.initial.slice(0, max) : [];
    const uid = 'mp-' + Math.random().toString(36).slice(2, 8);

    container.classList.add('wc-media-picker');
    function render() {
      const thumbs = images.map((src, i) => `
        <div class="mp-thumb" data-idx="${i}">
          <img src="${esc(src)}" alt="已选图片 ${i + 1}" loading="lazy">
          <div class="mp-thumb-bar">
            <button type="button" class="mp-btn" data-ann="${i}" title="在图上画指路箭头或标地标">✏️ 标路线</button>
            <button type="button" class="mp-btn mp-del" data-del="${i}" aria-label="移除图片 ${i + 1}">✕</button>
          </div>
        </div>`).join('');
      const canAdd = images.length < max;
      const addLabel = opts.label || '＋ 附实拍 / 指路图';
      container.innerHTML = `
        <div class="mp-row">
          ${thumbs}
          ${canAdd ? `<label class="mp-add" for="${uid}"><span>${esc(addLabel)}</span><small>${images.length}/${max} · 可标注路线</small><input id="${uid}" type="file" accept="image/*" multiple hidden></label>` : ''}
        </div>`;

      const fileInput = container.querySelector(`#${uid}`);
      if (fileInput) {
        fileInput.addEventListener('change', async e => {
          const files = Array.from(e.target.files || []).slice(0, max - images.length);
          for (const f of files) {
            try {
              const compressed = await compressFile(f);
              images.push(compressed);
            } catch (err) {
              if (typeof root.toast === 'function') root.toast(err.message || '图片处理失败');
            }
          }
          render();
          if (typeof opts.onChange === 'function') opts.onChange(images.slice());
        });
      }
      container.querySelectorAll('[data-del]').forEach(btn => btn.addEventListener('click', () => {
        images.splice(Number(btn.dataset.del), 1);
        render();
        if (typeof opts.onChange === 'function') opts.onChange(images.slice());
      }));
      container.querySelectorAll('[data-ann]').forEach(btn => btn.addEventListener('click', () => {
        const i = Number(btn.dataset.ann);
        openAnnotator(images[i], nextSrc => {
          images[i] = nextSrc;
          render();
          if (typeof opts.onChange === 'function') opts.onChange(images.slice());
          if (typeof root.toast === 'function') root.toast('指路标注已合成到图片');
        });
      }));
      container.querySelectorAll('.mp-thumb img').forEach((imgEl, i) => imgEl.addEventListener('click', () => {
        openLightbox(images, i, opts.caption || '附件预览');
      }));
    }
    render();
    return {
      getImages: () => images.slice(),
      setImages: next => { images.length = 0; (next || []).slice(0, max).forEach(x => images.push(x)); render(); },
      clear: () => { images.length = 0; render(); }
    };
  }

  /* ===== 4. 渲染只读图片网格（帖子正文 / 回复楼层通用，点击灯箱放大） ===== */
  function galleryHtml(urls, caption = '') {
    const list = (Array.isArray(urls) ? urls : []).filter(Boolean).slice(0, MAX_ATTACHMENTS);
    if (!list.length) return '';
    return `<div class="wc-gallery count-${list.length}" data-cap="${esc(caption)}">` +
      list.map((src, i) => `<button type="button" class="wc-gal-item" data-gal-idx="${i}" aria-label="查看大图 ${i + 1}"><img src="${esc(src)}" alt="${esc(caption || '实拍附图')} ${i + 1}" loading="lazy"><span class="wc-gal-zoom">🔍 放大</span></button>`).join('') +
      `</div>`;
  }

  function wireGalleries(scope) {
    if (!scope) return;
    scope.querySelectorAll('.wc-gallery').forEach(gal => {
      if (gal.dataset.wired) return;
      gal.dataset.wired = '1';
      const srcs = Array.from(gal.querySelectorAll('img')).map(img => img.getAttribute('src'));
      const cap = gal.dataset.cap || '';
      gal.querySelectorAll('.wc-gal-item').forEach(btn => btn.addEventListener('click', e => {
        e.stopPropagation();
        openLightbox(srcs, Number(btn.dataset.galIdx) || 0, cap);
      }));
    });
  }

  /* ===== 5. 纯 Canvas 2D 零 SVG 校园指路示范图（按需导出高清 PNG，彻底零 SVG） ===== */
  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else ctx.rect(x, y, w, h);
  }

  function renderCanvasPng(drawFn) {
    if (typeof document === 'undefined') return '';
    try {
      const c = document.createElement('canvas');
      c.width = 880;
      c.height = 500;
      const ctx = c.getContext('2d');
      if (!ctx) return '';
      drawFn(ctx, 880, 500);
      return c.toDataURL('image/png');
    } catch {
      return '';
    }
  }

  function drawAdminRoute(ctx, W, H) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#EBF4FF');
    bg.addColorStop(1, '#F8FAFC');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(148,163,184,0.28)';
    ctx.lineWidth = 1;
    for (let x = 80; x < W; x += 80) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 80; y < H; y += 80) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    // 淡蓝主路带
    ctx.strokeStyle = 'rgba(147,197,253,0.48)';
    ctx.lineWidth = 28;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(90, 405);
    ctx.quadraticCurveTo(300, 382, 420, 290);
    ctx.quadraticCurveTo(535, 200, 680, 165);
    ctx.stroke();

    // 标题胶囊
    roundRectPath(ctx, 28, 24, 415, 44, 12);
    ctx.fillStyle = 'rgba(15,23,42,0.88)';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 16px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('学长手绘指路：行政楼盖学籍章 / 打印最快动线', 46, 52);

    // 节点 1：南大门
    roundRectPath(ctx, 62, 336, 164, 92, 16);
    ctx.fillStyle = '#FFFFFF'; ctx.fill();
    ctx.strokeStyle = '#94A3B8'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#0F172A'; ctx.textAlign = 'center';
    ctx.font = '700 18px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('南大门入口', 144, 378);
    ctx.fillStyle = '#64748B'; ctx.font = '500 13px sans-serif';
    ctx.fillText('进门直行 120 米', 144, 404);

    // 节点 2：中心喷泉
    ctx.beginPath(); ctx.arc(386, 298, 48, 0, Math.PI * 2);
    ctx.fillStyle = '#DBEAFE'; ctx.fill();
    ctx.strokeStyle = '#60A5FA'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#1D4ED8'; ctx.font = '700 15px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('中心喷泉', 386, 304);

    // 节点 3：行政楼大厅
    roundRectPath(ctx, 560, 96, 268, 148, 18);
    ctx.fillStyle = '#FFFFFF'; ctx.fill();
    ctx.strokeStyle = '#0EA5E9'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#0F172A'; ctx.font = '800 19px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('行政楼 · 一站式大厅', 694, 140);
    ctx.fillStyle = '#0369A1'; ctx.font = '600 13.5px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('1楼右侧：自助终端打印在读证明', 694, 170);
    ctx.fillStyle = '#EA580C'; ctx.font = '700 13.5px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('2楼 204 室：教务处学籍章窗口', 694, 196);
    ctx.fillStyle = '#64748B'; ctx.font = '500 12px sans-serif';
    ctx.fillText('08:30–11:45 / 14:30–17:15（示范图）', 694, 222);

    // 暖橙路线箭头
    ctx.strokeStyle = '#F97316'; ctx.lineWidth = 5; ctx.setLineDash([10, 7]);
    ctx.beginPath(); ctx.moveTo(228, 360); ctx.quadraticCurveTo(300, 342, 340, 314); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(432, 274); ctx.quadraticCurveTo(498, 232, 550, 194); ctx.stroke();
    ctx.fillStyle = '#F97316';
    ctx.beginPath(); ctx.moveTo(560, 186); ctx.lineTo(540, 190); ctx.lineTo(549, 206); ctx.closePath(); ctx.fill();

    // 编号圆点 1 2 3（零遮字）
    [[224, 342, '1'], [426, 268, '2'], [564, 98, '3']].forEach(([x, y, num]) => {
      ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2);
      ctx.fillStyle = '#EA580C'; ctx.fill();
      ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#FFFFFF'; ctx.font = '800 15px sans-serif';
      ctx.fillText(num, x, y + 5);
    });
    ctx.textAlign = 'left';
  }

  function drawLibrarySeats(ctx, W, H) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#EEF2FF'); bg.addColorStop(1, '#F0FDF4');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    roundRectPath(ctx, 48, 24, 460, 44, 12);
    ctx.fillStyle = 'rgba(15,23,42,0.88)'; ctx.fill();
    ctx.fillStyle = '#FFFFFF'; ctx.font = '700 16px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('图书馆 3–4 楼自习区插座 & 研讨间实景示意图', 66, 52);

    roundRectPath(ctx, 48, 88, 784, 366, 22);
    ctx.fillStyle = '#FFFFFF'; ctx.fill();
    ctx.strokeStyle = '#CBD5E1'; ctx.lineWidth = 2; ctx.stroke();

    const zones = [
      { x: 78, w: 226, bg: '#ECFDF5', bd: '#10B981', t: '#065F46', title: '西侧靠窗静音区', l1: '每桌 2 个国标插座', l2: '早 7:50 排前 20 位最稳' },
      { x: 328, w: 220, bg: '#EFF6FF', bd: '#3B82F6', t: '#1E40AF', title: '中庭书库检索区', l1: '考研参考书在 B3 架', l2: '插座少，适合纸质背书' },
      { x: 572, w: 230, bg: '#FFF7ED', bd: '#F97316', t: '#9A3412', title: '东侧小组研讨间', l1: '可低声讨论 / 做 PPT', l2: '需提前 1 天预约使用' }
    ];
    ctx.textAlign = 'center';
    zones.forEach(z => {
      roundRectPath(ctx, z.x, 120, z.w, 146, 14);
      ctx.fillStyle = z.bg; ctx.fill();
      ctx.strokeStyle = z.bd; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = z.t; ctx.font = '800 18px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText(z.title, z.x + z.w / 2, 168);
      ctx.font = '600 14px sans-serif';
      ctx.fillText(z.l1, z.x + z.w / 2, 200);
      ctx.fillStyle = '#475569'; ctx.font = '500 13px sans-serif';
      ctx.fillText(z.l2, z.x + z.w / 2, 228);
    });

    roundRectPath(ctx, 78, 300, 724, 118, 14);
    ctx.fillStyle = '#F8FAFC'; ctx.fill();
    ctx.strokeStyle = '#CBD5E1'; ctx.setLineDash([8, 6]); ctx.lineWidth = 2; ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#334155'; ctx.font = '700 16px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('走廊饮水机（东梯口） · 服务台（一楼进门左转，占座按规清理找工作人员）', 440, 350);
    ctx.fillStyle = '#64748B'; ctx.font = '500 13px sans-serif';
    ctx.fillText('通用布局示意图 · 各校图书馆实际布局以现场指示牌为准', 440, 384);
    ctx.textAlign = 'left';
  }

  function drawDormFlow(ctx, W, H) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#FFFBEB'); bg.addColorStop(1, '#F0F9FF');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

    roundRectPath(ctx, 44, 24, 420, 44, 12);
    ctx.fillStyle = 'rgba(15,23,42,0.88)'; ctx.fill();
    ctx.fillStyle = '#FFFFFF'; ctx.font = '700 16px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('新生报到当天“不走回头路”四站顺时针动线', 62, 52);

    const cards = [
      { x: 46, c: '#F59E0B', n: '1', t: '学院迎新点', l1: '核验录取通知书', l2: '领校园卡与钥匙', f: '约 10 分钟' },
      { x: 252, c: '#10B981', n: '2', t: '宿舍宿管处', l1: '先放行李轻装走', l2: '拍水电初始读数', f: '务必拍照留底' },
      { x: 458, c: '#3B82F6', n: '3', t: '绿色通道窗口', l1: '助学贷款回执', l2: '缓交学费先入校', f: '隐私窗口办理' },
      { x: 664, c: '#8B5CF6', n: '4', t: '食堂与生活区', l1: '绑校园卡充值试刷', l2: '拒绝校外推销卡', f: '警惕私收班费' }
    ];
    ctx.textAlign = 'center';
    cards.forEach((d, idx) => {
      roundRectPath(ctx, d.x, 126, 170, 232, 18);
      ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ctx.strokeStyle = d.c; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(d.x + 85, 168, 22, 0, Math.PI * 2);
      ctx.fillStyle = d.c; ctx.fill();
      ctx.fillStyle = '#FFFFFF'; ctx.font = '800 18px sans-serif';
      ctx.fillText(d.n, d.x + 85, 175);
      ctx.fillStyle = '#0F172A'; ctx.font = '800 17px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText(d.t, d.x + 85, 220);
      ctx.fillStyle = '#475569'; ctx.font = '500 13px sans-serif';
      ctx.fillText(d.l1, d.x + 85, 254);
      ctx.fillText(d.l2, d.x + 85, 280);
      ctx.fillStyle = d.c; ctx.font = '700 12.5px sans-serif';
      ctx.fillText(d.f, d.x + 85, 326);
      if (idx < 3) {
        ctx.strokeStyle = '#F97316'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(d.x + 174, 242); ctx.lineTo(d.x + 202, 242); ctx.stroke();
      }
    });
    ctx.fillStyle = '#64748B'; ctx.font = '500 12.5px sans-serif';
    ctx.fillText('通用报到动线示意图 · 各校迎新点分布请以本校报到须知为准', 440, 420);
    ctx.textAlign = 'left';
  }

  const sampleCache = {};
  const SAMPLE_MAPS = {
    get adminRoute() { return sampleCache.adminRoute || (sampleCache.adminRoute = renderCanvasPng(drawAdminRoute)); },
    get librarySeats() { return sampleCache.librarySeats || (sampleCache.librarySeats = renderCanvasPng(drawLibrarySeats)); },
    get dormFlow() { return sampleCache.dormFlow || (sampleCache.dormFlow = renderCanvasPng(drawDormFlow)); }
  };

  /* ===== 6. WP9 附图优先上传 Supabase Storage（campus-media bucket），未开通/离线无损回退 DataURL ===== */
  async function uploadToStorageIfAvailable(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return dataUrl;
    try {
      const cfg = root.WC_COMMUNITY_CONFIG || {};
      const sbUrl = String(cfg.url || '').replace(/\/$/, '');
      const sbKey = String(cfg.anonKey || '');
      const token = (root.WCCommunity && root.WCCommunity.getAccessToken) ? root.WCCommunity.getAccessToken() : '';
      if (!sbUrl || !sbKey || !token || root.WC_COMMUNITY_MODE === 'demo') return dataUrl;
      const blob = await (await fetch(dataUrl)).blob();
      const ext = blob.type === 'image/webp' ? 'webp' : (blob.type === 'image/png' ? 'png' : 'jpg');
      const path = `uploads/${new Date().toISOString().slice(0, 10)}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const res = await fetch(`${sbUrl}/storage/v1/object/campus-media/${path}`, {
        method: 'POST',
        headers: {
          apikey: sbKey,
          Authorization: `Bearer ${token}`,
          'Content-Type': blob.type || 'image/webp',
          'x-upsert': 'false'
        },
        body: blob
      });
      if (!res.ok) return dataUrl;
      return `${sbUrl}/storage/v1/object/public/campus-media/${path}`;
    } catch {
      return dataUrl;
    }
  }

  async function resolveMediaUrls(list) {
    const arr = (Array.isArray(list) ? list : []).filter(Boolean).slice(0, MAX_ATTACHMENTS);
    return Promise.all(arr.map(uploadToStorageIfAvailable));
  }

  root.WCMedia = {
    MAX_ATTACHMENTS,
    compressFile,
    openLightbox,
    openAnnotator,
    mountPicker,
    galleryHtml,
    wireGalleries,
    uploadToStorageIfAvailable,
    resolveMediaUrls,
    SAMPLE_MAPS
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
