/* ==========================================================================
   WisdomCampus v9.1.0 · 第 2 幕：全站统一 5 步证据链叙事舞台
   - I-8：直接使用 src/components/evidence-chain.js，确保首页、结果页、PDF 第 2 页
     步骤数量、名称、顺序、颜色 100% 一致
   - 第 3 步「查找出处」重点呈现学校官网域名与发布日期
   ========================================================================== */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { bus, esc } from '../lib/bus.js';
import { prefersReducedMotion } from '../lib/motion.js';
import { EVIDENCE_CHAIN_STEPS, renderEvidenceChainHtml } from './evidence-chain.js';

gsap.registerPlugin(ScrollTrigger);

const STAGE_DEMOS = [
  {
    stepNum: 1,
    detail: '用户问「华南农业大学 转专业要什么条件」，系统直接锁定「华南农业大学」，不再错用顶栏之前选过的学校。',
    ctaLabel: '试问：华南农业大学 转专业要什么条件',
    ctaAction: () => bus.emit('home:trigger-ask', '华南农业大学 转专业要什么条件')
  },
  {
    stepNum: 2,
    detail: '按校园议题词典锁定「转专业」具体事项，并严格过滤「转学」「宿舍报修」等高频无关词条。',
    ctaLabel: '试问：浙江大学 转专业要什么条件',
    ctaAction: () => bus.emit('home:trigger-ask', '浙江大学 转专业要什么条件')
  },
  {
    stepNum: 3,
    detail: '定位华南农业大学官网公开页面，直接核对 .edu.cn 官方域名与原文发布日期，自动剔除短链与非官方来源。',
    domain: 'jwc.scau.edu.cn',
    date: '2025-11-12',
    ctaLabel: '查看多校条款差异地图',
    ctaAction: () => bus.emit('navigate', { view: 'discover', tab: 'map', query: '14' })
  },
  {
    stepNum: 4,
    detail: '按官网权威度与政策保鲜期计算 A/B/C/D 可信等级，D 级无可靠出处条目绝不进入主回答。',
    ctaLabel: '查看真实政策年份轴',
    ctaAction: () => bus.emit('navigate', { view: 'discover', tab: 'timeline', questionNo: 44 })
  },
  {
    stepNum: 5,
    detail: '查得到可靠出处就给出可直达官网原文的答案；若校内未公开相关规定（如宿舍养宠物），直接如实说明并提供发帖求助入口。',
    ctaLabel: '试问：四六级怎么报名',
    ctaAction: () => bus.emit('home:trigger-ask', '四六级怎么报名')
  }
];

function buildStepStates(activeIdx) {
  return EVIDENCE_CHAIN_STEPS.map((step, idx) => {
    const demo = STAGE_DEMOS[idx] || {};
    const status = idx < activeIdx ? 'done' : (idx === activeIdx ? 'active' : 'pending');
    return {
      status,
      detail: demo.detail || step.desc,
      domain: idx === 2 ? 'jwc.scau.edu.cn' : '',
      date: idx === 2 ? '2025-11-12' : ''
    };
  });
}

export function mountScrollChoreography(container) {
  if (!container) return () => {};
  let activeIdx = 2; // 默认聚焦最核心的第 3 步「查找出处」展示域名和发布日期
  const triggers = [];

  container.innerHTML = `
    <div class="wc-container">
      <div class="wc-section-head">
        <div>
          <span class="editorial-kicker"><span class="editorial-kicker-dot"></span>全站统一五步循证链</span>
          <h2 class="heading-2" style="margin-top:8px;">每一条答案，如何追到学校官网原文</h2>
        </div>
        <span class="caption-3">首页、结果页与导出 PDF 严格执行同一套 5 步核验标准</span>
      </div>

      <div class="choreo-grid">
        <div class="choreo-sticky-wrap">
          <div class="choreo-stage-card" id="choreoStageBox">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <span class="badge accent">全站统一 5 步证据链</span>
              <span class="caption-4 mono" id="choreoCounter">步骤 0${activeIdx + 1} / 05</span>
            </div>
            <div id="choreoVisualSlot">
              ${renderEvidenceChainHtml({ stepStates: buildStepStates(activeIdx), collapsible: false, idPrefix: 'home-evc' })}
            </div>
            <div style="padding-top:12px;border-top:1px solid var(--hairline);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
              <span class="caption-4">点击右侧任一步骤可切换当前检验焦点</span>
              <button type="button" class="btn ghost sm" id="choreoStageActionBtn">${esc(STAGE_DEMOS[activeIdx].ctaLabel)}</button>
            </div>
          </div>
        </div>

        <div class="choreo-steps" id="choreoStepsCol">
          ${EVIDENCE_CHAIN_STEPS.map((st, idx) => `
            <article class="choreo-step-item ${idx === activeIdx ? 'is-active' : ''}" data-choreo-idx="${idx}" tabindex="0">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
                <span class="choreo-step-idx mono">0${st.num} / 05</span>
                <span class="caption-4">${idx === 2 ? '核心核验' : '循证步骤'}</span>
              </div>
              <h3 class="heading-5">${st.num}. ${esc(st.title)}</h3>
              <p class="body-6 muted" style="margin-top:8px;">${esc(STAGE_DEMOS[idx].detail)}</p>
            </article>
          `).join('')}
        </div>
      </div>
    </div>
  `;

  const visualSlot = container.querySelector('#choreoVisualSlot');
  const counterEl = container.querySelector('#choreoCounter');
  const actionBtn = container.querySelector('#choreoStageActionBtn');
  const stepEls = Array.from(container.querySelectorAll('[data-choreo-idx]'));

  const setActive = (idx) => {
    if (idx < 0 || idx >= EVIDENCE_CHAIN_STEPS.length || idx === activeIdx) return;
    activeIdx = idx;
    stepEls.forEach((el, i) => el.classList.toggle('is-active', i === idx));
    if (counterEl) counterEl.textContent = `步骤 0${idx + 1} / 05`;
    if (visualSlot) {
      visualSlot.innerHTML = renderEvidenceChainHtml({
        stepStates: buildStepStates(idx),
        collapsible: false,
        idPrefix: 'home-evc'
      });
    }
    if (actionBtn) actionBtn.textContent = STAGE_DEMOS[idx].ctaLabel;
  };

  stepEls.forEach((el, idx) => {
    el.addEventListener('click', () => setActive(idx));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setActive(idx);
      }
    });
  });

  actionBtn?.addEventListener('click', () => {
    STAGE_DEMOS[activeIdx]?.ctaAction?.();
  });

  if (!prefersReducedMotion() && typeof window !== 'undefined' && window.innerWidth > 1080) {
    stepEls.forEach((el, idx) => {
      const trig = ScrollTrigger.create({
        trigger: el,
        start: 'top 58%',
        end: 'bottom 42%',
        onEnter: () => setActive(idx),
        onEnterBack: () => setActive(idx)
      });
      triggers.push(trig);
    });
  }

  return () => {
    triggers.forEach(t => { try { t.kill(); } catch {} });
  };
}
