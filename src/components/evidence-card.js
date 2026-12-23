import { formatAnswerCitationMarkdown } from '../lib/answer-helpers.js';
import { isBookmarked, toggleBookmark } from '../lib/bookmarks.js';
import { bus, esc } from '../lib/bus.js';
import { describeGradeBadge, normalizeGrade } from '../lib/grading.js';
import { iconSvg } from '../lib/icons.js';
import { getVerificationInfo, isCloudSyncEnabled, submitVerification } from '../lib/supabase-extra.js';
import { describeSourceLink, describeSourceUnit, extractDomain, renderHighlightText, smartExcerpt } from './annotation-ui.js';
import { copyTextWithToast, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
import { renderLifespanNote, renderTrafficLight } from './traffic-light.js';
export function renderEvidenceCardHtml(row, opts = {}) {
  const grade = normalizeGrade(row.effectiveGrade);
  const gradeBadge = describeGradeBadge(row);
  const verif = getVerificationInfo(row);
  const saved = isBookmarked(row.id);
  const compact = !!opts.compact;
  const domain = extractDomain(row.source_url) || row.source_type || '学校公开渠道';
  const unit = describeSourceUnit(row.source_url, row.school) || domain;
  const srcLink = describeSourceLink(row);
  const bareLowTrust = Boolean(row.sourceIsBareHomepage) && (grade === 'C' || grade === 'D');
  const bodyHtml = compact
    ? renderHighlightText(smartExcerpt(row.answer, 150))
    : renderHighlightText(row.answer);
  return `
    <article class="ev-card" data-ev-card="${esc(row.id)}" data-ev-compact="${compact ? '1' : '0'}"><header class="ev-card-top"><div class="meta-line min-w-0"><span class="badge">${esc(row.school || '通用目录')}</span>
          ${row.category ? `<span class="caption-5 truncate">${esc(row.category)}</span>` : ''}
        </div><div class="row-sm shrink-0">
          ${gradeBadge.historical ? '' : renderTrafficLight(row.trafficLight)}
          <span class="caption-5 grade-badge ${gradeBadge.cls}" aria-label="${esc(gradeBadge.text)}" title="${esc(gradeBadge.title)}">${esc(gradeBadge.text)}</span> </div></header><h3 class="ev-card-title title-2">${esc(row.title)}</h3><div class="ev-card-body">${bodyHtml}</div>
      ${row.caveat ? `<div class="ev-card-caveat"><strong>适用范围：</strong>${esc(row.caveat)}</div>` : ''}
      <div class="ev-card-meta"><div class="meta-line min-w-0"><span class="mono truncate" title="${esc(domain)}">${esc(unit)}</span> <span class="meta-sep" aria-hidden="true">·</span> <span class="mono shrink-0">${esc(row.source_date || '近期核验')}</span>
          ${renderLifespanNote(row.lifespan)}
        </div><div class="row-sm shrink-0"><button type="button" class="btn link caption-4" data-open-inspector="${esc(row.id)}">全文与对照</button>
          ${srcLink ? `
            <a class="btn link caption-4" href="${esc(srcLink.href)}" target="_blank" rel="noopener noreferrer" title="${esc(srcLink.title)}">
              ${esc(bareLowTrust ? srcLink.short : srcLink.label)} ${iconSvg('arrow-up-right', 'sm')}
            </a>
          ` : ''}
        </div></div>
      ${bareLowTrust ? `<div class="caption-5 text-muted">参考经验 · 暂无本校直达条款页，官网首页链接仅供自查</div>` : ''}
      <footer class="ev-card-actions row-between"><div class="row-sm"><button type="button" class="btn quiet sm ${verif.myVote === 1 ? 'text-accent' : ''}" data-vote-up="${esc(row.id)}" aria-pressed="${verif.myVote === 1 ? 'true' : 'false'}">
            ${iconSvg('thumbs-up', 'sm')}
            <span>核对准确 (${verif.up})</span> </button> <button type="button" class="btn quiet sm ${verif.myVote === -1 ? 'text-danger' : ''}" data-vote-down="${esc(row.id)}" aria-pressed="${verif.myVote === -1 ? 'true' : 'false'}">
            ${iconSvg('thumbs-down', 'sm')}
            <span>有变动 (${verif.down})</span> </button> <span class="caption-5">${isCloudSyncEnabled() ? '' : '仅本机'}</span> </div><div class="row-sm"><button type="button" class="btn quiet sm" data-open-timeline="${esc(row.question_no)}" data-timeline-school="${esc(row.school || '')}">
            ${iconSvg('git-commit', 'sm')} 历年变化
          </button> <button type="button" class="btn quiet sm" data-copy-cite="${esc(row.id)}" title="复制带官网出处与核验日期的 Markdown 引用">
            ${iconSvg('copy', 'sm')} <span>引用</span>
          </button> <button type="button" class="btn quiet sm ${saved ? 'text-accent' : ''}" data-bookmark-row="${esc(row.id)}" aria-pressed="${saved ? 'true' : 'false'}" title="${saved ? '取消收藏' : '收藏到批注笔记本'}">
            ${iconSvg('bookmark', 'sm')} <span>${saved ? '已收藏' : '收藏'}</span>
          </button> <button type="button" class="btn quiet sm" data-open-corr="${esc(row.id)}">
            ${iconSvg('flag', 'sm')} 纠错
          </button> </div></footer></article>
  `;
}
function wireCardEvents(scope, byId, compact = false) {
  if (!scope) return;
  scope.querySelectorAll('[data-open-inspector]').forEach(btn => {
    btn.addEventListener('click', () => { const row = byId.get(btn.getAttribute('data-open-inspector')); if (row) openEvidenceInspector(row); });
  });
  scope.querySelectorAll('[data-open-trace]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const row = byId.get(btn.getAttribute('data-open-trace'));
      if (!row) return;
      try {
        const { openEvidenceTraceModal } = await import('./evidence-animation.js');
        openEvidenceTraceModal(row);
      } catch { showToast('溯源动画模块加载失败（可能处于离线状态）', 'error'); }
    });
  });
  scope.querySelectorAll('[data-copy-cite]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const row = byId.get(btn.getAttribute('data-copy-cite'));
      if (!row) return;
      const md = formatAnswerCitationMarkdown({
        query: row.title || '校规条款',
        school: row.school || '',
        topicLabel: row.category || row.title || '',
        leadText: smartExcerpt(row.answer, 240),
        evidenceList: [row]
      });
      await copyTextWithToast(md, '已复制带官网出处的 Markdown 引用');
    });
  });
  scope.querySelectorAll('[data-bookmark-row]').forEach(btn => {
    btn.addEventListener('click', () => {
      const row = byId.get(btn.getAttribute('data-bookmark-row'));
      if (!row) return;
      const res = toggleBookmark(row);
      btn.classList.toggle('text-accent', res.saved);
      btn.setAttribute('aria-pressed', res.saved ? 'true' : 'false');
      btn.setAttribute('title', res.saved ? '取消收藏' : '收藏到批注笔记本');
      const lbl = btn.querySelector('span');
      if (lbl) lbl.textContent = res.saved ? '已收藏' : '收藏';
      showToast(res.saved ? '已收藏到「我的 · 校规批注笔记本」' : '已取消收藏', res.saved ? 'success' : 'info', 2200);
    });
  });
  scope.querySelectorAll('[data-open-corr]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const row = byId.get(btn.getAttribute('data-open-corr'));
      if (!row) return;
      try {
        const { openCorrectionDialog } = await import('./verify-crowd.js');
        openCorrectionDialog(row);
      } catch { showToast('众包纠错模块加载失败（可能处于离线状态）', 'error'); }
    });
  });
  scope.querySelectorAll('[data-open-timeline]').forEach(btn => {
    btn.addEventListener('click', () => {
      const qNo = Number(btn.getAttribute('data-open-timeline'));
      const school = btn.getAttribute('data-timeline-school') || '';
      bus.emit('navigate', { view: 'discover', tab: 'timeline', questionNo: qNo, school });
    });
  });
  const handleVote = async (btn, voteVal) => {
    if (btn.disabled) return;
    const id = btn.getAttribute(voteVal === 1 ? 'data-vote-up' : 'data-vote-down');
    const row = byId.get(id);
    if (!row) return;
    btn.disabled = true;
    try {
      const res = await submitVerification(row, voteVal);
      showToast(res.message, res.changed ? 'success' : 'info');
      const cardEl = btn.closest('[data-ev-card]');
      if (cardEl && cardEl.isConnected) {
        const isCompact = cardEl.getAttribute('data-ev-compact') === '1' || compact;
        const wrapper = document.createElement('div');
        wrapper.innerHTML = renderEvidenceCardHtml(row, { compact: isCompact });
        const freshCard = wrapper.firstElementChild;
        if (freshCard) {
          cardEl.replaceWith(freshCard);
          wireCardEvents(freshCard, byId, isCompact);
        }
      }
    } catch {
      showToast('提交核验状态失败，请稍后重试', 'error');
      if (btn.isConnected) btn.disabled = false;
    }
  };
  scope.querySelectorAll('[data-vote-up]').forEach(btn => btn.addEventListener('click', () => handleVote(btn, 1)));
  scope.querySelectorAll('[data-vote-down]').forEach(btn => btn.addEventListener('click', () => handleVote(btn, -1)));
}
export function wireEvidenceCards(container, rowsList, opts = {}) {
  if (!container || !Array.isArray(rowsList)) return;
  const byId = new Map(rowsList.map(r => [String(r.id), r]));
  wireCardEvents(container, byId, Boolean(opts.compact));
}
