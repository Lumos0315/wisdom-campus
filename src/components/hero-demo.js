import { bus, esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';
import { prefersReducedMotion } from '../lib/motion.js';
import { renderSeal } from './annotation-ui.js';
import { showToast } from './feedback.js';

const DEMO_MODES = [
  {
    id: 'trace',
    tabLabel: '官网溯源',
    badgeLabel: '示例演示 · 实时溯源',
    ctaLabel: '查这道真题',
    question: '华南农业大学 转专业要什么条件',
    stampText: '已核验',
    stampSub: '2025-11',
    claims: [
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
    ]
  },
  {
    id: 'factcheck',
    tabLabel: '朱砂打假',
    badgeLabel: '幻觉照妖镜 · 现场批改',
    ctaLabel: '去照妖镜实测',
    question: '网传：复旦大学宿舍放开 2000W 大功率吹风机？',
    stampText: '已拦下',
    stampSub: '数值冲突',
    claims: [
      {
        idx: 1,
        struck: true,
        text: '“宿舍今年放开了限制，可以直接使用 2000W 大功率吹风机和小太阳”',
        excerptPrefix: '宿舍安全红线：',
        excerptHighlight: '严禁在寝室内使用大功率发热电器及违章电器，超过限电阈值将触发跳闸并通报',
        excerptSuffix: '，请前往楼层公共吹风区或使用合规低功率款。',
        domain: 'xxgk.fudan.edu.cn',
        docTitle: '复旦大学学生住宿管理规定（朱砂纠偏）',
        date: '官网红线'
      },
      {
        idx: 2,
        struck: true,
        text: '“被宿管查到只是口头提醒，不会登记也不会处分”',
        excerptPrefix: '违规处理口径：',
        excerptHighlight: '查获违章电器将暂扣登记并按学生违纪处分条例处理',
        excerptSuffix: '，切勿轻信群聊口述传言。',
        domain: 'xxgk.fudan.edu.cn',
        docTitle: '违章电器检查与处理说明',
        date: '官网红线'
      }
    ]
  },
  {
    id: 'refusal',
    tabLabel: '诚实拒答',
    badgeLabel: '反幻觉底线 · 0 编造',
    ctaLabel: '现场测拒答',
    question: '北冥大学 研究生保研加分细则',
    stampText: '诚实拒答',
    stampSub: '0 编造',
    claims: [
      {
        idx: 1,
        text: '步骤 1–2：识别目标高校「北冥大学」，全国 365 校库查无该校注册记录',
        excerptPrefix: '拦截结论：',
        excerptHighlight: '未找到「北冥大学」的任何官网公开条款，系统直接终止生成，绝不拼凑外校规定',
        excerptSuffix: '，也不会让 AI 猜测不存在的保研细则。',
        domain: '零编造红线',
        docTitle: '五步循证拦截 · 已如实转入求助路径',
        date: '100% 拒答'
      },
      {
        idx: 2,
        text: '步骤 3–5：已关闭来源等级与分数展示，并提供「发帖求助」入口',
        excerptPrefix: '安全兜底：',
        excerptHighlight: '查不到就是查不到，可携带已核查范围直接去「问学长」向真实同学确认',
        excerptSuffix: '，保障每一条答复都有源可查。',
        domain: 'zero-hallucination',
        docTitle: '反幻觉测评：40 / 40 诚实拒答通过',
        date: '公开可复核'
      }
    ]
  }
];

export function mountHeroDemo(container) {
  if (!container) return () => {};
  let timers = [];
  let activeMode = 0;
  let activeClaim = 0;
  let isPaused = false;
  let disposed = false;
  const clearTimers = () => {
    timers.forEach(t => clearTimeout(t));
    timers = [];
  };
  const later = (fn, ms) => {
    const id = setTimeout(() => { if (!disposed) fn(); }, ms);
    timers.push(id);
  };
  const curMode = () => DEMO_MODES[activeMode] || DEMO_MODES[0];

  container.innerHTML = `
    <div class="hero-demo-stage" id="heroDemoStage" aria-label="答案追溯官网原文演示">
      <div class="hero-demo-bar">
        <div class="hero-demo-tabs" role="tablist" aria-label="切换核心能力演示">
          ${DEMO_MODES.map((m, i) => `
            <button type="button" class="hero-demo-tab ${i === 0 ? 'is-active' : ''}" data-demo-mode="${i}" role="tab" aria-selected="${i === 0 ? 'true' : 'false'}">${esc(m.tabLabel)}</button>
          `).join('')}
        </div>
        <div class="row-sm shrink-0" style="gap:4px;">
          <button type="button" class="btn quiet icon-only sm" id="demoPauseBtn" aria-pressed="false" aria-label="暂停并定格当前演示" title="暂停并定格当前演示">${iconSvg('pause', 'sm')}</button>
          <button type="button" class="btn quiet icon-only sm" id="demoReplayBtn" aria-label="重播演示动画" title="重播演示动画">${iconSvg('refresh', 'sm')}</button>
          <button type="button" class="btn link caption-4" id="demoTryLiveBtn" style="white-space:nowrap;"><span id="demoTryLabel">${esc(DEMO_MODES[0].ctaLabel)}</span> ${iconSvg('arrow-right', 'sm')}</button>
        </div>
      </div>
      <div class="hero-demo-query">
        ${iconSvg('search', 'sm')}
        <span class="hero-demo-qtext" id="demoQueryText"></span>
        <span class="hero-demo-caret" id="demoCaret" aria-hidden="true"></span>
      </div>
      <div class="hero-demo-answer" id="demoAnswerBox">
        <div class="caption-5" id="demoBadgeLabel">${esc(DEMO_MODES[0].badgeLabel)}</div>
        <ul class="hero-demo-claims" id="demoClaimsList"></ul>
      </div>
      <div class="hero-demo-connector" id="demoConnector" aria-hidden="true"><span class="caption-5 text-accent">对应官网原文与处置</span></div>
      <div class="surface-paper hero-demo-paper" id="demoPaperCard">
        <div class="row-between"><span class="caption-4 text-primary"><strong id="demoDocTitle"></strong></span><span class="caption-5 mono" id="demoDocDomain"></span></div>
        <p class="body-6 mt-sm hero-demo-quote" id="demoPaperQuote"></p>
        <div class="hero-demo-stamp-slot" id="demoStampSlot"></div>
      </div>
      <svg class="hero-demo-link-svg" id="demoLinkSvg" aria-hidden="true">
        <path class="svg-trace-path" id="demoLinkPath" d="" stroke="var(--accent)" stroke-width="1.5" fill="none" stroke-linecap="round" />
        <circle id="demoLinkStart" r="3" fill="var(--accent)" /><circle id="demoLinkEnd" r="3" fill="var(--accent)" />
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
  const claimsListEl = container.querySelector('#demoClaimsList');
  const badgeLabelEl = container.querySelector('#demoBadgeLabel');
  const tryLabelEl = container.querySelector('#demoTryLabel');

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
      requestAnimationFrame(() => { linkPath.style.transition = ''; linkPath.style.strokeDashoffset = '0'; });
    } else { linkPath.style.transition = ''; linkPath.style.strokeDashoffset = '0'; }
  };

  const hideLink = () => {
    if (!linkSvg) return;
    linkSvg.classList.remove('is-shown');
    if (linkPath) { linkPath.style.transition = 'none'; linkPath.style.strokeDashoffset = String(linkPath.style.strokeDasharray || 280); }
  };

  const renderPaperForClaim = (idx, animateHighlight = true) => {
    const mode = curMode();
    activeClaim = idx;
    const c = mode.claims[idx] || mode.claims[0];
    container.querySelectorAll('[data-demo-cite]').forEach((b, i) => { b.classList.toggle('is-active', i === idx); });
    titleEl.textContent = c.docTitle;
    domainEl.textContent = `${c.domain} · ${c.date}`;
    quoteEl.innerHTML = `${esc(c.excerptPrefix)}<mark class="wc-hl ${mode.id === 'factcheck' ? 'is-diff' : ''} ${animateHighlight ? 'is-sweeping' : ''}" id="demoHlMark">${esc(c.excerptHighlight)}</mark>${esc(c.excerptSuffix)}`;
    if (animateHighlight) {
      requestAnimationFrame(() => { requestAnimationFrame(() => { quoteEl.querySelector('#demoHlMark')?.classList.add('is-lit'); }); });
    }
    if (linkSvg?.classList.contains('is-shown')) { requestAnimationFrame(() => updateLinkPath(false)); }
  };

  const renderClaimsDom = () => {
    const mode = curMode();
    if (badgeLabelEl) badgeLabelEl.textContent = mode.badgeLabel;
    if (tryLabelEl) tryLabelEl.textContent = mode.ctaLabel;
    claimsListEl.innerHTML = mode.claims.map((c, i) => `
      <li class="hero-demo-claim" data-claim-row="${i}">
        <span class="${c.struck ? 'fc-claim-text is-struck' : ''}">${esc(c.text)}</span>
        <button type="button" class="wc-cite hero-demo-cite" data-demo-cite="${i}" aria-label="查看第 ${c.idx} 条官网原文出处">${c.idx}</button>
      </li>
    `).join('');
    claimsListEl.querySelectorAll('[data-demo-cite]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-demo-cite'));
        renderPaperForClaim(idx, !prefersReducedMotion());
        stampEl.innerHTML = renderSeal({ text: mode.stampText, sub: mode.claims[idx]?.date || mode.stampSub, round: true, stampAnim: false });
      });
    });
  };

  const showFinalStateInstant = () => {
    const mode = curMode();
    clearTimers();
    renderClaimsDom();
    qTextEl.textContent = mode.question;
    caretEl.hidden = true;
    container.querySelectorAll('.hero-demo-claim').forEach(el => el.classList.add('is-shown'));
    container.querySelectorAll('.hero-demo-cite').forEach(el => el.classList.add('is-shown'));
    connectorEl.classList.add('is-line-drawn', 'is-shown');
    paperEl.classList.add('is-shown');
    renderPaperForClaim(0, false);
    stampEl.innerHTML = renderSeal({ text: mode.stampText, sub: mode.stampSub, round: true, stampAnim: false });
    if (linkSvg) { linkSvg.classList.add('is-shown'); requestAnimationFrame(() => updateLinkPath(false)); }
  };

  const playSequence = () => {
    if (prefersReducedMotion()) { showFinalStateInstant(); return; }
    const mode = curMode();
    clearTimers();
    renderClaimsDom();
    qTextEl.textContent = '';
    caretEl.hidden = false;
    connectorEl.classList.remove('is-line-drawn', 'is-shown');
    hideLink();
    paperEl.classList.remove('is-shown');
    stampEl.innerHTML = '';
    const chars = Array.from(mode.question);
    const stepDelay = Math.min(44, Math.max(24, Math.floor(720 / Math.max(1, chars.length))));
    chars.forEach((ch, idx) => { later(() => { qTextEl.textContent += ch; }, 80 + idx * stepDelay); });
    later(() => {
      caretEl.hidden = true;
      container.querySelector('[data-claim-row="0"]')?.classList.add('is-shown');
      later(() => container.querySelector('[data-demo-cite="0"]')?.classList.add('is-shown', 'is-pop', 'is-active'), 220);
    }, 900);
    later(() => {
      container.querySelector('[data-claim-row="1"]')?.classList.add('is-shown');
      later(() => container.querySelector('[data-demo-cite="1"]')?.classList.add('is-shown', 'is-pop'), 220);
    }, 1520);
    later(() => {
      paperEl.classList.add('is-shown');
      renderPaperForClaim(0, true);
      connectorEl.classList.add('is-shown');
      later(() => { if (linkSvg) linkSvg.classList.add('is-shown'); updateLinkPath(true); }, 280);
      later(() => updateLinkPath(false), 520);
    }, 2050);
    later(() => {
      stampEl.innerHTML = renderSeal({ text: mode.stampText, sub: mode.stampSub, round: true, stampAnim: true });
    }, 2950);
  };

  const demoTabs = Array.from(container.querySelectorAll('[data-demo-mode]'));
  const pauseBtn = container.querySelector('#demoPauseBtn');
  const syncPauseBtn = () => {
    if (!pauseBtn) return;
    pauseBtn.setAttribute('aria-pressed', isPaused ? 'true' : 'false');
    pauseBtn.setAttribute('aria-label', isPaused ? '恢复自动播放演示' : '暂停并定格当前演示');
    pauseBtn.setAttribute('title', isPaused ? '恢复自动播放演示' : '暂停并定格当前演示');
    pauseBtn.innerHTML = iconSvg(isPaused ? 'play' : 'pause', 'sm');
  };
  const selectDemoMode = (next, focusTab = false) => {
    const safeIdx = ((next % DEMO_MODES.length) + DEMO_MODES.length) % DEMO_MODES.length;
    activeMode = safeIdx;
    demoTabs.forEach((b, i) => {
      const on = i === safeIdx;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.setAttribute('tabindex', on ? '0' : '-1');
      if (on && focusTab) b.focus();
    });
    if (isPaused) showFinalStateInstant();
    else playSequence();
  };
  demoTabs.forEach((btn, idx) => {
    btn.setAttribute('tabindex', idx === 0 ? '0' : '-1');
    btn.addEventListener('click', () => {
      selectDemoMode(Number(btn.getAttribute('data-demo-mode')) || 0);
    });
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); selectDemoMode(activeMode + 1, true); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); selectDemoMode(activeMode - 1, true); }
      else if (e.key === 'Home') { e.preventDefault(); selectDemoMode(0, true); }
      else if (e.key === 'End') { e.preventDefault(); selectDemoMode(DEMO_MODES.length - 1, true); }
    });
  });

  pauseBtn?.addEventListener('click', () => {
    isPaused = !isPaused;
    syncPauseBtn();
    if (isPaused) showFinalStateInstant();
    else playSequence();
  });
  container.querySelector('#demoReplayBtn')?.addEventListener('click', () => {
    isPaused = false;
    syncPauseBtn();
    playSequence();
  });
  container.querySelector('#demoTryLiveBtn')?.addEventListener('click', async () => {
    const mode = curMode();
    if (mode.id === 'factcheck') {
      try {
        const { openFactCheckArenaDialog } = await import('./factcheck-arena.js');
        openFactCheckArenaDialog({
          initialSchool: '复旦大学',
          initialText: '听说复旦大学宿舍允许使用 2000W 大功率吹风机，而且被查到只是口头提醒不会登记也不会处分。'
        });
      } catch {
        showToast('谣言照妖镜模块加载失败，请检查网络后重试', 'error');
      }
    } else {
      bus.emit('home:trigger-ask', mode.question);
    }
  });

  const refreshLink = () => { if (!disposed && linkSvg?.classList.contains('is-shown')) updateLinkPath(false); };
  window.addEventListener('resize', refreshLink);
  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined' && stageEl) { resizeObserver = new ResizeObserver(refreshLink); resizeObserver.observe(stageEl); }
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
