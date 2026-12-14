/* ==========================================================================
   WisdomCampus v9.1.0 · 全站统一 5 步证据链视觉组件 (evidence-chain.js)
   - I-8 单一真源：首页叙事、结果页过程条、PDF 导出第 2 页共用完全一致的 5 步名称、顺序与色彩
   - 五步固定：1.锁定学校 → 2.锁定议题 → 3.查找出处（展示官网域名与发布日期）→ 4.核对时效和等级 → 5.给出答案或说明查不到
   ========================================================================== */

import { esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';

export const EVIDENCE_CHAIN_STEPS = [
  { num: 1, id: 'school', title: '锁定学校', desc: '优先从问题中识别校名，不再错用顶栏已选学校' },
  { num: 2, id: 'topic', title: '锁定议题', desc: '按校园议题词典匹配准确主题，过滤无关高频词' },
  { num: 3, id: 'source', title: '查找出处', desc: '定位高校官网原文域名与发布日期，杜绝短链和编造来源' },
  { num: 4, id: 'verify', title: '核对时效和等级', desc: '校验 A/B/C/D 可信等级与政策保鲜期，D 级不进入主回答' },
  { num: 5, id: 'answer', title: '给出答案或说明查不到', desc: '有可靠出处再作答；查不到或证据不足直接如实拒答' }
];

export const EVIDENCE_CHAIN_COLORS = {
  done: '#15803D',
  active: '#1A47E5',
  pending: '#6B6A63',
  warn: '#B45309'
};

/**
 * 渲染统一 5 步证据链 HTML
 * @param {object} opts
 * @param {Array<{status:'done'|'active'|'pending'|'warn', detail?:string, domain?:string, date?:string}>} [opts.stepStates]
 * @param {boolean} [opts.collapsible=false] 结果页默认折叠为单行，点击展开
 * @param {boolean} [opts.expanded=false]
 * @param {string} [opts.summaryLabel]
 * @param {string} [opts.idPrefix='evc']
 */
export function renderEvidenceChainHtml(opts = {}) {
  const {
    stepStates = [],
    collapsible = false,
    expanded = !collapsible,
    summaryLabel = '',
    idPrefix = 'evc'
  } = opts;

  const states = EVIDENCE_CHAIN_STEPS.map((step, idx) => {
    const custom = stepStates[idx] || {};
    return {
      ...step,
      status: custom.status || 'pending',
      detail: custom.detail || step.desc,
      domain: custom.domain || '',
      date: custom.date || ''
    };
  });

  const activeIdx = Math.max(
    0,
    states.findIndex(s => s.status === 'active') !== -1
      ? states.findIndex(s => s.status === 'active')
      : states.reduce((acc, s, i) => (s.status === 'done' || s.status === 'warn' ? i : acc), 0)
  );
  const currentStep = states[activeIdx] || states[0];
  const headerText = summaryLabel || `${currentStep.num}. ${currentStep.title}`;
  const sourceStep = states[2];
  const sourceMini = sourceStep && (sourceStep.domain || sourceStep.date)
    ? `<span class="evc-summary-meta mono">${esc([sourceStep.domain, sourceStep.date].filter(Boolean).join(' · '))}</span>`
    : '';

  const dotsHtml = states.map(s => `
    <span class="evc-mini-dot is-${s.status}" title="${s.num}. ${esc(s.title)}" aria-hidden="true"></span>
  `).join('');

  const nodesHtml = states.map((s, idx) => `
    <li class="evc-node is-${s.status}" data-evc-step="${s.num}">
      <div class="evc-node-rail">
        <span class="evc-node-num mono" aria-hidden="true">${s.status === 'done' ? '✓' : s.num}</span>
        ${idx < states.length - 1 ? '<span class="evc-node-line" aria-hidden="true"></span>' : ''}
      </div>
      <div class="evc-node-body">
        <div class="evc-node-head">
          <span class="evc-node-title">${s.num}. ${esc(s.title)}</span>
          <span class="evc-node-state">${s.status === 'done' ? '已完成' : s.status === 'active' ? '当前步骤' : s.status === 'warn' ? '查无可靠出处' : '等待中'}</span>
        </div>
        <p class="evc-node-detail">${esc(s.detail)}</p>
        ${s.id === 'source' && (s.domain || s.date) ? `
          <div class="evc-source-proof">
            ${s.domain ? `<span class="evc-proof-chip mono">${iconSvg('globe', 'sm')} ${esc(s.domain)}</span>` : ''}
            ${s.date ? `<span class="evc-proof-chip mono">${iconSvg('clock', 'sm')} ${esc(s.date)}</span>` : ''}
          </div>
        ` : ''}
      </div>
    </li>
  `).join('');

  if (!collapsible) {
    return `
      <div class="evc-chain is-expanded" data-evc-root="${esc(idPrefix)}">
        <ol class="evc-list" aria-label="五步循证查找过程">${nodesHtml}</ol>
      </div>
    `;
  }

  return `
    <div class="evc-chain ${expanded ? 'is-expanded' : 'is-collapsed'}" data-evc-root="${esc(idPrefix)}">
      <button type="button" class="evc-toggle-bar" data-evc-toggle aria-expanded="${expanded ? 'true' : 'false'}" aria-controls="${esc(idPrefix)}-list">
        <span class="evc-toggle-left">
          <span class="evc-mini-dots">${dotsHtml}</span>
          <span class="evc-summary-title">${esc(headerText)}</span>
          ${sourceMini}
        </span>
        <span class="evc-toggle-cta">
          <span data-evc-toggle-label>${expanded ? '收起过程' : '展开查看过程'}</span>
          ${iconSvg('chevron-right', 'sm')}
        </span>
      </button>
      <ol class="evc-list" id="${esc(idPrefix)}-list" ${expanded ? '' : 'hidden'} aria-label="五步循证查找过程">${nodesHtml}</ol>
    </div>
  `;
}

export function wireEvidenceChainToggle(container) {
  if (!container) return;
  container.querySelectorAll('[data-evc-root]').forEach(root => {
    const btn = root.querySelector('[data-evc-toggle]');
    const list = root.querySelector('.evc-list');
    const label = root.querySelector('[data-evc-toggle-label]');
    if (!btn || !list) return;
    btn.addEventListener('click', () => {
      const next = list.hidden;
      list.hidden = !next;
      root.classList.toggle('is-expanded', next);
      root.classList.toggle('is-collapsed', !next);
      btn.setAttribute('aria-expanded', next ? 'true' : 'false');
      if (label) label.textContent = next ? '收起过程' : '展开查看过程';
    });
  });
}

/**
 * 在导出 PDF 的 Canvas 第 2 页绘制与全站完全一致的 5 步证据链（I-8）
 */
export function drawEvidenceChainOnCanvas(ctx, opts = {}) {
  const {
    pad = 100,
    contentW = 1040,
    startY = 176,
    font = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
    monoFont = '"JetBrains Mono", "Consolas", monospace',
    school = '',
    sampleDomain = 'edu.cn',
    sampleDate = '',
    wrapFn
  } = opts;

  const details = [
    school ? `已锁定目标高校：${school}，仅汇总该校有效公开条目。` : EVIDENCE_CHAIN_STEPS[0].desc,
    '按真实校园高频议题分组整理，避免无关条目混入。',
    `官方出处域名：${sampleDomain || '高校官网'}   |   最新收录日期：${sampleDate || '近期核验'}`,
    '剔除 D 级不可信与过期废止条目，保留 A/B 级官方核验记录。',
    '有官网出处才写入指南；未核实或查不到的问题在站内直接如实说明。'
  ];

  let y = startY;
  const rowGap = 24;

  EVIDENCE_CHAIN_STEPS.forEach((step, idx) => {
    const isSource = step.id === 'source';
    const cardH = isSource ? 196 : 162;

    // 卡片外框（1px 风格在 2x 画布为 2px）
    ctx.fillStyle = isSource ? '#F1F4FC' : '#FFFFFF';
    ctx.strokeStyle = isSource ? EVIDENCE_CHAIN_COLORS.active : '#E2E2DA';
    ctx.lineWidth = 2;
    ctx.fillRect(pad, y, contentW, cardH);
    ctx.strokeRect(pad, y, contentW, cardH);

    // 左侧编号圆点
    const cx = pad + 44;
    const cy = y + 52;
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.fillStyle = isSource ? EVIDENCE_CHAIN_COLORS.active : EVIDENCE_CHAIN_COLORS.done;
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 22px ${monoFont}`;
    const numStr = String(step.num);
    const numW = ctx.measureText(numStr).width;
    ctx.fillText(numStr, cx - numW / 2, cy + 8);

    // 节点间纵向连接线
    if (idx < EVIDENCE_CHAIN_STEPS.length - 1) {
      ctx.strokeStyle = '#C9C7BE';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 26);
      ctx.lineTo(cx, y + cardH + rowGap + 26);
      ctx.stroke();
    }

    // 步骤标题
    ctx.fillStyle = '#141413';
    ctx.font = `600 28px ${font}`;
    ctx.fillText(`${step.num}. ${step.title}`, pad + 88, y + 60);

    // 状态文字（右对齐，绝不越界）
    const statusText = isSource ? '核心核验环节' : '已完成';
    ctx.fillStyle = isSource ? EVIDENCE_CHAIN_COLORS.active : EVIDENCE_CHAIN_COLORS.done;
    ctx.font = `500 22px ${font}`;
    const sw = ctx.measureText(statusText).width;
    ctx.fillText(statusText, pad + contentW - 28 - sw, y + 58);

    // 步骤说明
    ctx.fillStyle = '#57554E';
    ctx.font = `400 23px ${font}`;
    const lines = typeof wrapFn === 'function'
      ? wrapFn(ctx, details[idx], contentW - 116)
      : [details[idx]];
    let ly = y + 104;
    lines.slice(0, 2).forEach(line => {
      ctx.fillText(line, pad + 88, ly);
      ly += 34;
    });

    // 第 3 步重点凸显域名和发布日期徽标
    if (isSource) {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#B8C6F8';
      ctx.lineWidth = 2;
      ctx.fillRect(pad + 88, y + 132, contentW - 116, 42);
      ctx.strokeRect(pad + 88, y + 132, contentW - 116, 42);

      ctx.fillStyle = EVIDENCE_CHAIN_COLORS.active;
      ctx.font = `500 21px ${monoFont}`;
      const proofTxt = `官网域名：${sampleDomain || '高校官网'}   ·   发布/收录日期：${sampleDate || '近期核验'}`;
      const proofLines = typeof wrapFn === 'function' ? wrapFn(ctx, proofTxt, contentW - 144) : [proofTxt];
      ctx.fillText(proofLines[0] || proofTxt, pad + 102, y + 160);
    }

    y += cardH + rowGap;
  });

  return y;
}
