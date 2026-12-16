/* ==========================================================================
   WisdomCampus · 批注本证据卡片 (evidence-card.js)
   - 单卡徽章严格 <= 2，元信息进顶部细行与底部来源行
   - 标题行高统一对齐，自然句读截断不切括号，零内联 style
   ========================================================================== */

import { bus, esc } from '../lib/bus.js';
import { normalizeGrade, sourceGradeTitle } from '../lib/grading.js';
import { iconSvg } from '../lib/icons.js';
import { getVerificationInfo, isCloudSyncEnabled, submitVerification } from '../lib/supabase-extra.js';
import { describeSourceLink, describeSourceUnit, extractDomain, renderHighlightText, smartExcerpt } from './annotation-ui.js';
import { openEvidenceTraceModal } from './evidence-animation.js';
import { showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-drawer.js';
import { renderLifespanNote, renderTrafficLight } from './traffic-light.js';
import { openCorrectionDialog } from './verify-crowd.js';

const GRADE_SR_LABELS = {
  A: 'A 级，高可信官方出处',
  B: 'B 级，官方或机构出处',
  C: 'C 级，参考出处，建议核对最新通知',
  D: 'D 级，没有可靠出处'
};

export function renderEvidenceCardHtml(row, opts = {}) {
  const grade = normalizeGrade(row.effectiveGrade);
  const gradeSr = GRADE_SR_LABELS[grade] || `来源 ${grade} 级`;
  const gradeTitle = `${sourceGradeTitle(grade)}（与可信度分不是同一维度）`;
  const verif = getVerificationInfo(row);
  const compact = !!opts.compact;
  const domain = extractDomain(row.source_url) || row.source_type || '学校公开渠道';
  const unit = describeSourceUnit(row.source_url, row.school) || domain;
  const srcLink = describeSourceLink(row);
  const bareLowTrust = Boolean(row.sourceIsBareHomepage) && (grade === 'C' || grade === 'D');
  const bodyHtml = compact
    ? renderHighlightText(smartExcerpt(row.answer, 150))
    : renderHighlightText(row.answer);

  return `
    <article class="ev-card" data-ev-card="${esc(row.id)}">
      <header class="ev-card-top">
        <div class="meta-line min-w-0">
          <span class="badge">${esc(row.school || '通用目录')}</span>
          ${row.category ? `<span class="caption-5 truncate">${esc(row.category)}</span>` : ''}
        </div>
        <div class="row-sm shrink-0">
          ${renderTrafficLight(row.trafficLight)}
          <span class="caption-5" aria-label="${esc(gradeSr)}" title="${esc(gradeTitle)}">来源 ${grade} 级</span>
        </div>
      </header>

      <h3 class="ev-card-title title-2">${esc(row.title)}</h3>

      <div class="ev-card-body">${bodyHtml}</div>

      ${row.caveat ? `<div class="ev-card-caveat"><strong>适用范围：</strong>${esc(row.caveat)}</div>` : ''}

      <div class="ev-card-meta">
        <div class="meta-line min-w-0">
          <span class="mono truncate" title="${esc(domain)}">${esc(unit)}</span>
          <span class="meta-sep" aria-hidden="true">·</span>
          <span class="mono shrink-0">${esc(row.source_date || '近期核验')}</span>
          ${renderLifespanNote(row.lifespan)}
        </div>
        <div class="row-sm shrink-0">
          <button type="button" class="btn link caption-4" data-open-inspector="${esc(row.id)}">全文与对照</button>
          ${srcLink ? `
            <a class="btn link caption-4" href="${esc(srcLink.href)}" target="_blank" rel="noopener noreferrer" title="${esc(srcLink.title)}">
              ${esc(bareLowTrust ? srcLink.short : srcLink.label)} ${iconSvg('arrow-up-right', 'sm')}
            </a>
          ` : ''}
        </div>
      </div>
      ${bareLowTrust ? `<div class="caption-5 text-muted">参考经验 · 暂无本校直达条款页，官网首页链接仅供自查</div>` : ''}

      <footer class="ev-card-actions row-between">
        <div class="row-sm">
          <button type="button" class="btn quiet sm ${verif.myVote === 1 ? 'text-accent' : ''}" data-vote-up="${esc(row.id)}">
            ${iconSvg('thumbs-up', 'sm')}
            <span>核对准确 (${verif.up})</span>
          </button>
          <button type="button" class="btn quiet sm" data-vote-down="${esc(row.id)}">
            ${iconSvg('thumbs-down', 'sm')}
            <span>有变动 (${verif.down})</span>
          </button>
          <span class="caption-5">${isCloudSyncEnabled() ? '' : '仅本机'}</span>
        </div>
        <div class="row-sm">
          <button type="button" class="btn quiet sm" data-open-timeline="${esc(row.question_no)}" data-timeline-school="${esc(row.school || '')}">
            ${iconSvg('git-commit', 'sm')} 历年变化
          </button>
          <button type="button" class="btn quiet sm" data-open-corr="${esc(row.id)}">
            ${iconSvg('flag', 'sm')} 纠错
          </button>
        </div>
      </footer>
    </article>
  `;
}

export function wireEvidenceCards(container, rowsList) {
  if (!container || !Array.isArray(rowsList)) return;
  const byId = new Map(rowsList.map(r => [String(r.id), r]));

  container.querySelectorAll('[data-open-inspector]').forEach(btn => {
    btn.addEventListener('click', () => {
      const row = byId.get(btn.getAttribute('data-open-inspector'));
      if (row) openEvidenceInspector(row);
    });
  });

  container.querySelectorAll('[data-open-trace]').forEach(btn => {
    btn.addEventListener('click', () => {
      const row = byId.get(btn.getAttribute('data-open-trace'));
      if (row) openEvidenceTraceModal(row);
    });
  });

  container.querySelectorAll('[data-open-corr]').forEach(btn => {
    btn.addEventListener('click', () => {
      const row = byId.get(btn.getAttribute('data-open-corr'));
      if (row) openCorrectionDialog(row);
    });
  });

  container.querySelectorAll('[data-open-timeline]').forEach(btn => {
    btn.addEventListener('click', () => {
      const qNo = Number(btn.getAttribute('data-open-timeline'));
      const school = btn.getAttribute('data-timeline-school') || '';
      bus.emit('navigate', { view: 'discover', tab: 'timeline', questionNo: qNo, school });
    });
  });

  const handleVote = async (btn, voteVal) => {
    const id = btn.getAttribute(voteVal === 1 ? 'data-vote-up' : 'data-vote-down');
    const row = byId.get(id);
    if (!row) return;
    const res = await submitVerification(row, voteVal);
    showToast(res.message, res.changed ? 'success' : 'info');
    const cardEl = btn.closest('[data-ev-card]');
    if (cardEl) {
      const wrapper = document.createElement('div');
      wrapper.innerHTML = renderEvidenceCardHtml(row);
      const freshCard = wrapper.firstElementChild;
      cardEl.replaceWith(freshCard);
      wireEvidenceCards(freshCard.parentElement, rowsList);
    }
  };

  container.querySelectorAll('[data-vote-up]').forEach(btn => btn.addEventListener('click', () => handleVote(btn, 1)));
  container.querySelectorAll('[data-vote-down]').forEach(btn => btn.addEventListener('click', () => handleVote(btn, -1)));
}
