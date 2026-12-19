/* ==========================================================================
   WisdomCampus · 首页 Hero 招牌交互演示 (hero-demo.js)
   - 4.5 秒自动演示：输入问题 → 答案逐句出现 → 角标 ¹ 亮起 → 连线到官网原文纸片
     → 荧光笔划过关键句 → 右下角盖落朱砂印章「已核验 · jwc.scau.edu.cn」
   - prefers-reduced-motion 下直接渲染最终状态，无闪烁无卡顿
   - 支持点击重播、点击角标切换高亮片段、点击直接实测该问题
   ========================================================================== */

import { bus, esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';
import { prefersReducedMotion } from '../lib/motion.js';
import { renderSeal } from './annotation-ui.js';

const DEMO_QUESTION = '华南农业大学 转专业要什么条件';

const DEMO_CLAIMS = [
  {
    idx: 1,
    text: '大一、大二全日制本科生可在每年春季学期提交转专业申请，原则上在校期间可转一次',
    excerptPrefix: '第三条 申请条件：',
    excerptHighlight: '全日制普通本科一、二年级学生，遵纪守法且未受纪律处分，可在春季学期申请转专业',
    excerptSuffix: '，具体接收名额由各学院按教学资源公布。',
    domain: 'jwc.scau.edu.cn',
    docTitle: '华南农业大学本科生转专业实施办法',
    date: '2025-11'
  },
  {
    idx: 2,
    text: '不设统一的绩点“一刀切”门槛，但需通过转入学院的笔试或面试考核',
    excerptPrefix: '第八条 考核录取：',
    excerptHighlight: '由转入学院成立考核小组组织专业测试或面试，择优公示拟录取名单',
    excerptSuffix: '，经本科生院复核后办理学籍异动。',
    domain: 'jwc.scau.edu.cn',
    docTitle: '本科生院学籍科 · 考核与公示细则',
    date: '2025-11'
  }
];

export function mountHeroDemo(container) {
  if (!container) return () => {};

  let timers = [];
  let activeClaim = 0;
  let disposed = false;

  const clearTimers = () => {
    timers.forEach(t => clearTimeout(t));
    timers = [];
  };
  const later = (fn, ms) => {
    const id = setTimeout(() => {
      if (!disposed) fn();
    }, ms);
    timers.push(id);
  };

  container.innerHTML = `
    <div class="hero-demo-stage" id="heroDemoStage" aria-label="答案追溯官网原文演示">
      <div class="hero-demo-bar">
        <span class="caption-5">示例演示 · 实时溯源</span>
        <div class="row-sm">
          <button type="button" class="btn quiet sm" id="demoReplayBtn" title="重播演示动画">
            ${iconSvg('refresh', 'sm')} 重播
          </button>
          <button type="button" class="btn link caption-4" id="demoTryLiveBtn">
            查这道真题 ${iconSvg('arrow-right', 'sm')}
          </button>
        </div>
      </div>

      <!-- 模拟提问行 -->
      <div class="hero-demo-query">
        ${iconSvg('search', 'sm')}
        <span class="hero-demo-qtext" id="demoQueryText"></span>
        <span class="hero-demo-caret" id="demoCaret" aria-hidden="true"></span>
      </div>

      <!-- 答案主句 + 角标 -->
      <div class="hero-demo-answer" id="demoAnswerBox">
        <div class="caption-5">整理的要点</div>
        <ul class="hero-demo-claims">
          ${DEMO_CLAIMS.map((c, i) => `
            <li class="hero-demo-claim" data-claim-row="${i}">
              <span>${esc(c.text)}</span>
              <button
                type="button"
                class="wc-cite hero-demo-cite"
                data-demo-cite="${i}"
                aria-label="查看第 ${c.idx} 条官网原文出处"
              >${c.idx}</button>
            </li>
          `).join('')}
        </ul>
      </div>

      <!-- 角标到原文纸片的细连接线（由 JS 按实际位置动态绘制） -->
      <div class="hero-demo-connector" id="demoConnector" aria-hidden="true">
        <span class="caption-5 text-accent">对应官网原文</span>
      </div>

      <!-- 官网原文纸片 + 荧光笔高亮 + 朱砂印章 -->
      <div class="surface-paper hero-demo-paper" id="demoPaperCard">
        <div class="row-between">
          <span class="caption-4 text-primary"><strong id="demoDocTitle">${esc(DEMO_CLAIMS[0].docTitle)}</strong></span>
          <span class="caption-5 mono" id="demoDocDomain">${esc(DEMO_CLAIMS[0].domain)}</span>
        </div>
        <p class="body-6 mt-sm hero-demo-quote" id="demoPaperQuote"></p>
        <div class="hero-demo-stamp-slot" id="demoStampSlot"></div>
      </div>

      <!-- 动态连线覆盖层：从当前角标精确连到原文纸片上沿 -->
      <svg class="hero-demo-link-svg" id="demoLinkSvg" aria-hidden="true">
        <path class="svg-trace-path" id="demoLinkPath" d="" stroke="var(--accent)" stroke-width="1.5" fill="none" stroke-linecap="round" />
        <circle id="demoLinkStart" r="3" fill="var(--accent)" />
        <circle id="demoLinkEnd" r="3" fill="var(--accent)" />
      </svg>
    </div>
  `;

  const qTextEl = container.querySelector('#demoQueryText');
  const caretEl = container.querySelector('#demoCaret');
  const connectorEl = container.querySelector('#demoConnector');
  const paperEl = container.querySelector('#demoPaperCard');
  const quoteEl = container.querySelector('#demoPaperQuote');
  const titleEl = container.querySelector('#demoDocTitle');
  const domainEl = container.querySelector('#demoDocDomain');
  const stampEl = container.querySelector('#demoStampSlot');
  const stageEl = container.querySelector('.hero-demo-stage');
  const linkSvg = container.querySelector('#demoLinkSvg');
  const linkPath = container.querySelector('#demoLinkPath');
  const linkStart = container.querySelector('#demoLinkStart');
  const linkEnd = container.querySelector('#demoLinkEnd');

  /* 根据当前激活角标与原文纸片的真实位置绘制曲线箭头，避免固定坐标指到空白 */
  const updateLinkPath = (animate = false) => {
    if (!stageEl || !linkSvg || !linkPath || !paperEl) return;
    const activeCite = container.querySelector(`[data-demo-cite="${activeClaim}"]`);
    if (!activeCite) return;
    const sRect = stageEl.getBoundingClientRect();
    const cRect = activeCite.getBoundingClientRect();
    const pRect = paperEl.getBoundingClientRect();
    if (!sRect.width || !pRect.width || !cRect.width) return;
    const x1 = cRect.left - sRect.left + cRect.width / 2;
    const y1 = cRect.bottom - sRect.top + 3;
    const x2 = Math.min(Math.max(x1 + 52, pRect.left - sRect.left + 28), pRect.right - sRect.left - 28);
    const y2 = pRect.top - sRect.top - 3;
    const bend = Math.max(22, Math.min(84, Math.abs(x2 - x1) * 0.45 + 26));
    const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${(y1 + bend).toFixed(1)}, ${x2.toFixed(1)} ${(y2 - bend).toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    linkPath.setAttribute('d', d);
    linkStart.setAttribute('cx', x1.toFixed(1));
    linkStart.setAttribute('cy', y1.toFixed(1));
    linkEnd.setAttribute('cx', x2.toFixed(1));
    linkEnd.setAttribute('cy', y2.toFixed(1));
    const len = Math.max(48, Math.hypot(x2 - x1, y2 - y1) + bend);
    linkPath.style.strokeDasharray = String(len);
    if (animate) {
      linkPath.style.transition = 'none';
      linkPath.style.strokeDashoffset = String(len);
      requestAnimationFrame(() => {
        linkPath.style.transition = '';
        linkPath.style.strokeDashoffset = '0';
      });
    } else {
      linkPath.style.transition = '';
      linkPath.style.strokeDashoffset = '0';
    }
  };
  const hideLink = () => {
    if (!linkSvg) return;
    linkSvg.classList.remove('is-shown');
    if (linkPath) {
      linkPath.style.transition = 'none';
      linkPath.style.strokeDashoffset = String(linkPath.style.strokeDasharray || 280);
    }
  };

  const renderPaperForClaim = (idx, animateHighlight = true) => {
    activeClaim = idx;
    const c = DEMO_CLAIMS[idx] || DEMO_CLAIMS[0];
    container.querySelectorAll('[data-demo-cite]').forEach((b, i) => {
      b.classList.toggle('is-active', i === idx);
    });
    titleEl.textContent = c.docTitle;
    domainEl.textContent = `${c.domain} · ${c.date}`;
    quoteEl.innerHTML = `
      ${esc(c.excerptPrefix)}<mark class="wc-hl ${animateHighlight ? 'is-sweeping' : ''}" id="demoHlMark">${esc(c.excerptHighlight)}</mark>${esc(c.excerptSuffix)}
    `;
    if (animateHighlight) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          quoteEl.querySelector('#demoHlMark')?.classList.add('is-lit');
        });
      });
    }
    if (linkSvg?.classList.contains('is-shown')) {
      requestAnimationFrame(() => updateLinkPath(false));
    }
  };

  const showFinalStateInstant = () => {
    clearTimers();
    qTextEl.textContent = DEMO_QUESTION;
    caretEl.hidden = true;
    container.querySelectorAll('.hero-demo-claim').forEach(el => el.classList.add('is-shown'));
    container.querySelectorAll('.hero-demo-cite').forEach(el => el.classList.add('is-shown'));
    connectorEl.classList.add('is-line-drawn', 'is-shown');
    paperEl.classList.add('is-shown');
    renderPaperForClaim(0, false);
    stampEl.innerHTML = renderSeal({ text: '已核验', sub: DEMO_CLAIMS[0].date, round: true, stampAnim: false });
    if (linkSvg) {
      linkSvg.classList.add('is-shown');
      requestAnimationFrame(() => updateLinkPath(false));
    }
  };

  const playSequence = () => {
    if (prefersReducedMotion()) {
      showFinalStateInstant();
      return;
    }
    clearTimers();
    // 重置初始态
    qTextEl.textContent = '';
    caretEl.hidden = false;
    container.querySelectorAll('.hero-demo-claim').forEach(el => el.classList.remove('is-shown'));
    container.querySelectorAll('.hero-demo-cite').forEach(el => el.classList.remove('is-shown', 'is-pop', 'is-active'));
    connectorEl.classList.remove('is-line-drawn', 'is-shown');
    hideLink();
    paperEl.classList.remove('is-shown');
    stampEl.innerHTML = '';

    // 1. 0~900ms：打字机输入问题
    const chars = Array.from(DEMO_QUESTION);
    chars.forEach((ch, idx) => {
      later(() => {
        qTextEl.textContent += ch;
      }, 120 + idx * 45);
    });

    // 2. 1100ms：第一条答案与角标 1 出现
    later(() => {
      caretEl.hidden = true;
      const row0 = container.querySelector('[data-claim-row="0"]');
      const cite0 = container.querySelector('[data-demo-cite="0"]');
      row0?.classList.add('is-shown');
      later(() => cite0?.classList.add('is-shown', 'is-pop', 'is-active'), 260);
    }, 1050);

    // 3. 1850ms：第二条答案与角标 2 出现
    later(() => {
      const row1 = container.querySelector('[data-claim-row="1"]');
      const cite1 = container.querySelector('[data-demo-cite="1"]');
      row1?.classList.add('is-shown');
      later(() => cite1?.classList.add('is-shown', 'is-pop'), 260);
    }, 1850);

    // 4. 2450ms：官网原文纸片滑入，等纸片可见后再按真实位置绘制连线
    later(() => {
      paperEl.classList.add('is-shown');
      renderPaperForClaim(0, true);
      connectorEl.classList.add('is-shown');
      later(() => {
        if (linkSvg) linkSvg.classList.add('is-shown');
        updateLinkPath(true);
      }, 320);
      later(() => updateLinkPath(false), 560);
    }, 2450);

    // 5. 3550ms：荧光笔划完后，盖下朱砂圆印
    later(() => {
      stampEl.innerHTML = renderSeal({ text: '已核验', sub: DEMO_CLAIMS[0].date, round: true, stampAnim: true });
    }, 3550);
  };

  container.querySelectorAll('[data-demo-cite]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-demo-cite'));
      renderPaperForClaim(idx, !prefersReducedMotion());
      stampEl.innerHTML = renderSeal({ text: '已核验', sub: DEMO_CLAIMS[idx].date, round: true, stampAnim: false });
    });
  });

  container.querySelector('#demoReplayBtn')?.addEventListener('click', playSequence);
  container.querySelector('#demoTryLiveBtn')?.addEventListener('click', () => {
    bus.emit('home:trigger-ask', DEMO_QUESTION);
  });

  const refreshLink = () => {
    if (!disposed && linkSvg?.classList.contains('is-shown')) updateLinkPath(false);
  };
  window.addEventListener('resize', refreshLink);
  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined' && stageEl) {
    resizeObserver = new ResizeObserver(refreshLink);
    resizeObserver.observe(stageEl);
  }
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    document.fonts.ready.then(refreshLink).catch(() => {});
  }

  playSequence();

  return () => {
    disposed = true;
    clearTimers();
    window.removeEventListener('resize', refreshLink);
    try { resizeObserver?.disconnect(); } catch {}
  };
}
