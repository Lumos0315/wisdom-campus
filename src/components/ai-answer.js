import { maskSensitiveInput } from '../lib/text-signals.js';
import { appState, bus, esc, setGlobalSchool } from '../lib/bus.js';
import { describeGradeBadge, normalizeGrade } from '../lib/grading.js';
import { fetchTopicSliceFast, getSchoolPickerList, loadAllHandbookAnswers, searchHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { classifyIntent } from '../lib/intent.js';
import { buildClarifiedQuery, matchReverseAsk } from '../lib/reverse-ask.js';
import { detectSchools } from '../lib/school-mention.js';
import { detectTopics } from '../lib/topic-dictionary.js';
import { extractDomain, isSafeHttpUrl, renderAnnotatedSkeleton, renderCitationMarker, renderHighlightText, renderMarginNote, renderSeal, wireCitationHovercards } from './annotation-ui.js';
import { findDemoSnapshot } from '../data/demo-snapshots.js';
import { renderEvidenceCardHtml, wireEvidenceCards } from './evidence-card.js';
import { renderEvidenceChainHtml, wireEvidenceChainToggle } from './evidence-chain.js';
import { copyTextWithToast, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
import { openSchoolSwitcherDialog } from './school-switcher-opener.js';
import { renderTrafficLight } from './traffic-light.js';
import { formatDateTime } from '../lib/format-utils.js';
import {
  buildEvidenceVerificationMeta,
  buildGroundedDraft,
  buildRefusalHelpDraft,
  buildRelatedFollowUpQuestions,
  buildResultEvidenceChainStates,
  cleanAiLeadText,
  extractAnswerKeyBadges,
  formatAiEnhancementError,
  formatAnswerCitationMarkdown,
  formatMultiSchoolCompareMarkdown,
  inferSimulatorScenario,
  parseAiEnhancementPayload,
  renderQuerySchoolText,
  renderSampleSchoolNotice,
  renderScheduleHitBox,
  resolveCompareTopic,
  summarizeMultiSchoolConsensus,
  validateAiEnhancementAgainstEvidence
} from '../lib/answer-helpers.js';

const FILTER_CHIPS = [['officialOnly', '仅官网来源'], ['semesterOnly', '仅本学期'], ['hasLinkOnly', '仅带原文链接'], ['gradeABOnly', '仅高可信']];
const HOT_SCHOOLS = ['清华大学', '北京大学', '华南农业大学', '浙江大学', '湖南文理学院', '复旦大学', '武汉大学', '中山大学'];

function buildStepsDisclosureHtml(steps, _primaryRow, isMobile) {
  const list = Array.isArray(steps) ? steps : [];
  if (!list.length) return '';
  return `<details class="ai-steps-disclosure article-steps-disclosure" id="aiStepsDisclosure" ${isMobile ? '' : 'open'}><summary class="ai-steps-summary"><span class="ai-steps-summary-left"><span>按这 <span class="tabular">${list.length}</span> 步办</span> </span> <span class="ai-steps-summary-hint"><span class="ai-steps-hint-closed">展开步骤</span> <span class="ai-steps-hint-open">收起</span> </span> </summary><div class="ai-steps-body"><ol class="article-step-list">${list.map((st, idx) => `<li class="article-step-row"><span class="article-step-num">0${idx + 1}</span> <div class="stack-xs min-w-0">${st.title ? `<strong class="title-3">${esc(st.title)}</strong>` : ''}<p class="body-6 muted">${renderHighlightText(st.detail)}</p></div></li>`).join('')}</ol></div></details>`;
}
function setArchiveHash(archiveId = '') {
  if (typeof history === 'undefined') return;
  try {
    if (archiveId) {
      const nextHash = `#ask?q=${encodeURIComponent(archiveId)}`;
      if (window.location.hash !== nextHash) history.replaceState(null, '', nextHash);
    } else if (window.location.hash.startsWith('#ask?')) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  } catch {}
}
function saveArchiveRecord(q, summary, payload) {
  const safeQ = maskSensitiveInput(String(q || ''));
  const safeSummary = maskSensitiveInput(String(summary || ''));
  const saved = window.WCLiving?.recordProblem ? window.WCLiving.recordProblem(safeQ, safeSummary, payload) : null;
  if (saved?.id) setArchiveHash(saved.id);
  return saved;
}
function renderRefusalCardHtml({ query, school, fromQuerySchool, topicLabel, isOffline, hasActiveFilters = false, archiveMeta = null }) {
  const scopeText = school || '全部高校';
  const topicText = topicLabel || (query ? String(query).slice(0, 30) : '这个问题');
  const chainHtml = renderEvidenceChainHtml({
    stepStates: buildResultEvidenceChainStates({ school, fromQuerySchool, topicLabel, refused: true }),
    collapsible: true,
    expanded: false,
    summaryLabel: '核查过程（未找到可核验的公开原文）',
    idPrefix: 'refusal-evc'
  });
  return `
    <div class="wc-workspace-panel" id="askResultPanel" data-refusal="true" data-school="${esc(school || '')}"><section class="article-refusal surface-paper" id="askRefusalCard"><div class="row-between"><div class="meta-line">
            ${renderQuerySchoolText(school, appState.school)}
            ${topicLabel ? `<span class="meta-sep">·</span><span>${esc(topicLabel)}</span>` : ''}
            <span class="meta-sep">·</span> <span>${hasActiveFilters && !isOffline ? '当前筛选条件下无匹配' : '暂未查到公开规定'}</span> </div><button type="button" class="btn quiet sm" id="askClearBtn">换个问题</button> </div><h2 class="heading-3 mt-sm">${esc(query)}</h2>
        ${archiveMeta ? `<div class="caption-4 text-accent">历史记录 · 保存于 <span class="mono">${esc(formatDateTime(archiveMeta.createdAt))}</span></div>` : ''}
        <p class="body-2 muted mt-sm">
          ${isOffline
            ? `当前处于离线状态，无法联网核对「${esc(scopeText)}」关于「${esc(topicText)}」的公开规定。恢复网络后可再查一次。`
            : (hasActiveFilters
              ? `当前已开启来源/时效筛选条件，筛后暂无「${esc(scopeText)}」关于「${esc(topicText)}」的命中条款；你可以一键清除筛选后重新核对全部公开规定。`
              : `我们查遍了「${esc(scopeText)}」目前收录的公开条款，没有找到关于「${esc(topicText)}」的官网明文规定。为了不误导你，这里不会拼凑其他学校的说法，也不会让 AI 猜。`)}
        </p><div class="row-wrap mt-md">
          ${isOffline ? `<button type="button" class="btn primary" id="askRetryDbBtn">重新连接</button>` : ''}
          ${hasActiveFilters && !isOffline ? `<button type="button" class="btn primary" id="askResetFiltersBtn">清除筛选重查</button>` : ''}
          <button type="button" class="btn ${hasActiveFilters && !isOffline ? 'ghost' : 'primary'}" id="askSettleForumBtn">${iconSvg('chat', 'sm')} 发帖求助：把已核查范围告诉同学</button>
          <button type="button" class="btn ghost" id="askRefusalNoticeBtn">${iconSvg('bell', 'sm')} 贴群通知核验</button>
          ${archiveMeta ? `<button type="button" class="btn ghost" id="askRequeryLiveBtn">重新查一次</button>` : ''}
          <button type="button" class="btn ghost" id="askOpenMapBtn">${iconSvg('map', 'sm')} 看看其他学校怎么规定</button> </div><div class="refusal-tips mt-md pt-sm border-t"><div class="caption-3 text-primary">你还可以这样确认：</div><ol class="refusal-tip-list"><li>在 <strong>${esc(school || '本校')}</strong> 教务处或学生处官网搜索「${esc(topicLabel || '关键词')} + 最新通知」。</li>
            <li>直接问学院辅导员、楼栋宿管或教务办老师，拿当前学期的书面口径。</li></ol></div><div id="askRefusalChainSlot" class="mt-sm">${chainHtml}</div></section></div>`;
}

export function mountAskWorkspace(container) {
  if (!container) return { ask: () => {}, replayArchive: () => false };
  let lastQuestion = '';
  let lastOpts = {};
  let activeRequestSeq = 0;
  let activeAiCtrl = null;
  let slowTimer = null;
  const clearSlowTimer = () => {
    if (slowTimer) { clearTimeout(slowTimer); slowTimer = null; }
  };
  const abortActiveAi = () => {
    if (activeAiCtrl) { try { activeAiCtrl.abort(); } catch {} activeAiCtrl = null; }
  };
  const onClick = (id, fn) => container.querySelector(`#${id}`)?.addEventListener('click', fn);
  const bindClearBtn = ({ resetLast = true, clearHash = true } = {}) => {
    onClick('askClearBtn', () => {
      activeRequestSeq += 1;
      clearSlowTimer();
      abortActiveAi();
      container.innerHTML = '';
      if (resetLast) lastQuestion = '';
      if (clearHash) setArchiveHash('');
      bus.emit('search:focus');
    });
  };
  const mountRefusalView = ({ query, school, fromQuerySchool, topicLabel, isOffline = false, hasActiveFilters = false, archiveMeta = null, intentLabel = '', onRequery = null, onRetryDb = null, onResetFilters = null }) => {
    container.innerHTML = renderRefusalCardHtml({ query, school, fromQuerySchool, topicLabel, isOffline, hasActiveFilters, archiveMeta });
    wireEvidenceChainToggle(container.querySelector('#askRefusalChainSlot'));
    bindClearBtn();
    if (typeof onRequery === 'function') onClick('askRequeryLiveBtn', onRequery);
    if (typeof onRetryDb === 'function') onClick('askRetryDbBtn', onRetryDb);
    if (typeof onResetFilters === 'function') onClick('askResetFiltersBtn', onResetFilters);
    onClick('askRefusalNoticeBtn', async () => {
      const clickSeq = activeRequestSeq;
      try {
        const { openNoticeAuditorDialog } = await import('./notice-auditor.js');
        if (clickSeq !== activeRequestSeq || !container.isConnected) return;
        openNoticeAuditorDialog({ initialSchool: school || appState.school || '' });
      } catch { showToast('群通知核验模块加载失败，请检查网络后重试', 'error'); }
    });
    onClick('askSettleForumBtn', () => {
      bus.emit('navigate', {
        view: 'forum',
        draftTitle: maskSensitiveInput(query),
        draftBody: buildRefusalHelpDraft({ school, topicLabel, query, intentLabel, isArchive: Boolean(archiveMeta) }),
        draftSchool: school || appState.school || '',
        draftSchoolFromQuery: Boolean(school && fromQuerySchool),
        draftType: 'help'
      });
      if (!archiveMeta) showToast('已把核查范围带到「问学长」发帖窗口', 'success');
    });
    onClick('askOpenMapBtn', () => bus.emit('navigate', { view: 'discover', tab: 'map', query: '44' }));
  };
  const renderSafetyShield = (_query, intent) => {
    setArchiveHash('');
    container.innerHTML = `
      <div class="wc-workspace-panel" id="askResultPanel" data-route="safety"><section class="surface-paper stack-md"><div class="meta-line"><span class="badge grade-d">${iconSvg('lifebuoy', 'sm')} ${esc(intent.label)}</span> <span>仅在本机显示，绝不上传公开社区</span> </div><h2 class="heading-3">你现在并不孤单，先让专业的人陪你度过这一刻</h2>
          <p class="body-2 muted">如果你正承受很大的痛苦或身体不适，请直接拨打 24 小时免费心理援助热线，或联系身边信任的人、辅导员与校心理中心。</p><div class="two-col-split"><div class="wc-card stack-xs"><span class="caption-4">全国统一心理援助热线</span> <strong class="heading-3 mono text-accent">12356</strong> <span class="caption-5">免费 · 24 小时专业接线</span> </div><div class="wc-card stack-xs">
              <span class="caption-4">希望 24 热线 / 紧急救助</span> <strong class="heading-4 mono">400-161-9995 · 110 / 120</strong> <span class="caption-5">如处于紧急危险请立即拨打 120 / 110</span> </div></div></section></div>`;
  };
  const renderEmotionCare = (_query, intent) => {
    setArchiveHash('');
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 760;
    const steps = [
      { title: '先做 3 分钟 4-7-8 放慢呼吸', detail: '吸气 4 秒、屏息 7 秒、缓缓呼气 8 秒，让紧绷的身体先缓下来。' },
      { title: '把脑子里打转的事写下 1 件最小行动', detail: '今晚不必解决明天的全部难题，写下明早起床后最先做的 1 件小事即可合眼。' },
      { title: '预约校心理中心（严格保密、不记入个人学籍档案）', detail: '点击下方可直接查看本校心理中心预约方式，或拨打全国公益热线 12356。' }
    ];
    container.innerHTML = `
      <div class="wc-workspace-panel" id="askResultPanel" data-route="emotion"><section class="article-sheet stack-md" id="askEmotionCard"><div class="row-between"><span class="caption-3 text-accent">${iconSvg('sparkles', 'sm')} ${esc(intent.label)} · 仅本机可见</span> <button type="button" class="btn quiet sm" id="askClearBtn">返回</button> </div>
          <h2 class="heading-3">先慢下来喘口气，焦虑和失眠不需要硬扛</h2><p class="body-2 muted">这段记录只留在你的浏览器里，不会发到任何公开页面。如果压力已经持续超过两周或明显影响睡眠，约一次校心理中心一对一咨询往往比自己硬熬更有帮助。</p>
          ${buildStepsDisclosureHtml(steps, null, isMobile)}
          <div class="row-wrap pt-sm border-t"><button type="button" class="btn primary sm" id="emoCheckCenterBtn">查看本校心理中心预约方式</button> <button type="button" class="btn ghost sm" id="emoPrivacyBtn">心理咨询会记入档案吗</button> </div></section></div>`;
    bindClearBtn({ resetLast: false, clearHash: false });
    onClick('emoCheckCenterBtn', () => executeAnswer('心理中心怎么预约', { skipReverse: true }));
    onClick('emoPrivacyBtn', () => executeAnswer('心理咨询会被记入档案吗', { skipReverse: true }));
  };
  const renderMultiSchoolCompare = async (query, schools, topicRes, mySeq) => {
    setArchiveHash('');
    const { topicNo: targetTopicNo, topicLabel } = resolveCompareTopic(query, topicRes);
    const pickedSchools = schools.slice(0, 3);
    const headerBar = (suffix = '') => `<div class="article-meta-bar"><div class="meta-line"><span class="text-accent">${iconSvg('arrows-left-right', 'sm')} <strong>跨校并排批注对照</strong></span> <span class="meta-sep">·</span> <span>${esc(pickedSchools.join(' vs '))}</span> <span class="meta-sep">·</span> <span>${esc(topicLabel)}${suffix}</span> </div><button type="button" class="btn quiet sm" id="askClearBtn">换个问题</button> </div><h2 class="heading-2">${esc(query)}</h2>`;
    container.innerHTML = `<div class="wc-workspace-panel" id="askResultPanel" data-route="compare"><section class="article-sheet stack-md" id="askCompareCard">${headerBar()}<p class="caption-3">正在核对 ${esc(pickedSchools.join('、'))} 的官网公开原文…</p></section></div>`;
    bindClearBtn({ resetLast: false, clearHash: false });
    let sliceRows = [];
    try { sliceRows = await fetchTopicSliceFast(targetTopicNo); } catch {}
    if (mySeq !== activeRequestSeq || !container.isConnected) return;
    const validSlice = (Array.isArray(sliceRows) ? sliceRows : []).filter(r => r && !r.superseded_by && String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D');
    const items = pickedSchools.map(sch => ({ school: sch, row: validSlice.find(r => r.school === sch) || null }));
    const matchedCount = items.filter(x => x.row).length;
    const consensus = summarizeMultiSchoolConsensus(items);
    container.innerHTML = `
      <div class="wc-workspace-panel" id="askResultPanel" data-route="compare"><section class="article-sheet stack-md" id="askCompareCard">${headerBar(`（已命中 ${matchedCount}/${pickedSchools.length} 校）`)}
          ${consensus.summaryText ? `<div class="surface-paper caption-3" id="askCompareConsensusBar"><strong>跨校核验速览：</strong>${esc(consensus.summaryText)}</div>` : ''}
          <div class="inline-compare-grid" style="--cmp-cols:${Math.max(2, items.length)};">
            ${items.map((it, idx) => {
              const r = it.row;
              if (!r) return `<article class="inline-compare-col is-missing"><div class="row-between"><strong class="title-3">${idx + 1}. ${esc(it.school)}</strong> <span class="badge">暂未收录</span> </div><p class="body-6 muted">公开条款库暂未收录「${esc(it.school)}」关于「${esc(topicLabel)}」的官方原文，这里不混入外校条款。</p></article>`;
              const grade = normalizeGrade(r.effectiveGrade || r.grade);
              const gb = describeGradeBadge(r);
              const dom = extractDomain(r.source_url) || r.source_type || '学校官网';
              return `<article class="inline-compare-col"><div class="row-between"><strong class="title-3">${idx + 1}. ${esc(it.school)}</strong> <span class="badge ${gb.cls || (grade === 'A' ? 'grade-a' : 'grade-b')}" title="${esc(gb.title)}">${esc(gb.text)}</span> </div>
                  <p class="body-6">${esc(String(r.answer || '').slice(0, 240))}${String(r.answer || '').length > 240 ? '…' : ''}</p><div class="row-between pt-sm border-t">
                    <span class="caption-5 mono truncate">${esc(dom)}${r.source_date ? ` · ${esc(String(r.source_date).slice(0, 10))}` : ''}</span>
                    <div class="row-sm shrink-0"><button type="button" class="btn link caption-4" data-cmp-open="${idx}">全文</button>
                      ${isSafeHttpUrl(r.source_url) ? `<a class="btn link caption-4" href="${esc(String(r.source_url).trim())}" target="_blank" rel="noopener noreferrer">官网原文 ${iconSvg('arrow-up-right', 'xs')}</a>` : ''}
                    </div></div></article>`;
            }).join('')}
          </div><footer class="article-foot"><span class="caption-5">各校原文独立核对，绝不交叉混写</span> <div class="row-wrap"><button type="button" class="btn ghost sm" id="cmpCopyMdBtn">${iconSvg('file-text', 'sm')} 复制跨校对比摘要</button> <button type="button" class="btn ghost sm" id="cmpShareCardBtn">${iconSvg('download', 'sm')} 生成对比批注图</button> <button type="button" class="btn primary sm" id="cmpGoPassportPkBtn">${iconSvg('sparkles', 'sm')} 8 维护照 PK</button> <button type="button" class="btn ghost sm" id="cmpGoRadarBtn">${iconSvg('compass', 'sm')} 六维全景雷达</button> <button type="button" class="btn ghost sm" id="cmpGoDiffBtn">${iconSvg('layers', 'sm')} 看全部 114 题逐条对比</button>
              <button type="button" class="btn ghost sm" id="cmpGoMapBtn">${iconSvg('map', 'sm')} 在全国地图上看差异</button> </div></footer></section></div>`;
    bindClearBtn({ resetLast: false, clearHash: false });
    container.querySelectorAll('[data-cmp-open]').forEach(btn => btn.addEventListener('click', () => {
      const hit = items[Number(btn.getAttribute('data-cmp-open'))]?.row;
      if (hit) openEvidenceInspector(hit);
    }));
    onClick('cmpCopyMdBtn', () => {
      const md = formatMultiSchoolCompareMarkdown({ query, topicLabel, items });
      copyTextWithToast(md, '已复制带官网出处的跨校对比 Markdown 摘要', '复制失败，请手动选中复制', 'info');
    });
    onClick('cmpShareCardBtn', async () => {
      const clickSeq = activeRequestSeq;
      try {
        showToast('正在生成高清对比批注图…', 'info', 2200);
        const { exportAnnotationShareCard } = await import('../lib/share-card.js');
        if (clickSeq !== activeRequestSeq || !container.isConnected) return;
        await exportAnnotationShareCard({ mode: 'compare', title: maskSensitiveInput(query), topicLabel: maskSensitiveInput(topicLabel), items, filenameTag: maskSensitiveInput(`${pickedSchools.join('vs')}-${topicLabel}`) });
      } catch (err) { showToast(err?.message || '生成批注图失败', 'error'); }
    });
    onClick('cmpGoPassportPkBtn', () => {
      bus.emit('navigate', { view: 'ask' });
      setTimeout(() => {
        bus.emit('passport:open-pk', { schoolA: pickedSchools[0], schoolB: pickedSchools[1] });
        document.getElementById('campusPassportHost')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    });
    onClick('cmpGoRadarBtn', () => bus.emit('navigate', { view: 'discover', tab: 'radar', schoolA: pickedSchools[0], schoolB: pickedSchools[1] }));
    onClick('cmpGoDiffBtn', () => bus.emit('navigate', { view: 'discover', tab: 'diff', questionNo: targetTopicNo, schools: pickedSchools }));
    onClick('cmpGoMapBtn', () => bus.emit('navigate', { view: 'discover', tab: 'map', query: String(targetTopicNo) }));
  };
  const renderNetworkErrorCard = ({ query, school, topicHint, reason }) => {
    container.innerHTML = `
      <div class="wc-workspace-panel" id="askResultPanel" data-route="network-error"><section class="surface-paper stack-md"><div class="row-between"><div class="meta-line"><span class="text-danger">${iconSvg('warning', 'sm')} 网络连接异常</span>
              ${renderQuerySchoolText(school, appState.school)}
            </div><button type="button" class="btn quiet sm" id="askClearBtn">换个问题</button> </div><h2 class="heading-3">暂时无法核对「${esc(school || '全国高校')} · ${esc(topicHint || query)}」</h2><p class="body-2 muted">${esc(reason || '当前处于离线状态或请求超时，系统绝不编造离线答案，请恢复网络后重试。')}</p><div class="row-wrap">
            <button type="button" class="btn primary sm" id="askRetryLiveBtn">重新查询</button> <button type="button" class="btn ghost sm" id="askGoArchiveBtn">看本机已保存的回答</button> </div></section></div>`;
    bindClearBtn({ clearHash: false });
    const errSeq = activeRequestSeq;
    onClick('askRetryLiveBtn', async () => { await loadAllHandbookAnswers(true).catch(() => {}); if (errSeq !== activeRequestSeq || !container.isConnected) return; executeAnswer(query, { ...lastOpts, skipReverse: true }); });
    onClick('askGoArchiveBtn', () => bus.emit('navigate', { view: 'me' }));
  };
  const renderArticleView = ({
    displayQ, displaySchoolTag, fromQuerySchool, topicLabel, leadText, steps, evidenceList, primaryRow,
    scheduleHit = null, onlyOneInSchool = false, isSampleSchool = false, archiveMeta = null, archiveId = '',
    viaText = '', allowFilterBar = true, onRequery = null
  }) => {
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 760;
    const primaryGrade = normalizeGrade(primaryRow?.effectiveGrade || primaryRow?.grade);
    const primaryBadge = describeGradeBadge(primaryRow);
    const topSources = (evidenceList || []).slice(0, 3);
    const extraSources = (evidenceList || []).slice(3, 6);
    const inlineCitesHtml = topSources.map((ev, i) => renderCitationMarker({
      index: i + 1, cardId: `res-cite-${i + 1}`, school: ev.school, title: ev.title,
      domain: extractDomain(ev.source_url) || ev.source_type || '学校官网',
      date: ev.source_date || '近期核验', snippet: ev.answer, sourceUrl: ev.source_url, rowId: ev.id
    })).join('');
    const cleanLead = cleanAiLeadText(leadText);
    const citesGroupHtml = inlineCitesHtml ? `<span class="wc-cite-group">${inlineCitesHtml}</span>` : '';
    const leadHtml = citesGroupHtml
      ? `${renderHighlightText(cleanLead.length > 8 ? cleanLead.slice(0, -8) : '')}<span class="article-lead-tail">${renderHighlightText(cleanLead.length > 8 ? cleanLead.slice(-8) : cleanLead)}${citesGroupHtml}</span>`
      : renderHighlightText(cleanLead);
    const chainHtml = renderEvidenceChainHtml({
      stepStates: buildResultEvidenceChainStates({ school: isSampleSchool ? '' : displaySchoolTag, fromQuerySchool, topicLabel: topicLabel || primaryRow?.title || '', row: primaryRow, refused: false }),
      collapsible: true, expanded: false, summaryLabel: `已完成 5 步核验 · ${primaryBadge.text}`, idPrefix: archiveMeta ? 'archive-evc' : 'answer-evc'
    });
    container.innerHTML = `
      <div class="wc-workspace-panel" id="askResultPanel" data-route="${archiveMeta ? 'archive-replay' : 'answered'}" data-archive-id="${esc(archiveId)}" data-school="${esc(displaySchoolTag)}" data-topic-no="${esc(primaryRow?.question_no || '')}"><section class="article-sheet"><div class="article-meta-bar"><div class="meta-line min-w-0">
              ${renderQuerySchoolText(displaySchoolTag, appState.school)}
              ${topicLabel ? `<span class="meta-sep">·</span><span>${esc(topicLabel)}</span>` : ''}
              ${primaryRow?.trafficLight && !primaryBadge.historical ? `<span class="meta-sep">·</span>${renderTrafficLight(primaryRow.trafficLight)}` : ''}
              ${primaryRow ? `<span class="meta-sep">·</span><span class="grade-badge ${primaryBadge.cls}" title="${esc(primaryBadge.title)}">${esc(primaryBadge.text)}</span>` : ''}
              ${archiveMeta ? `<span class="meta-sep">·</span><span class="text-accent">本机历史快照</span>` : ''}
            </div><div class="row-sm shrink-0">
              ${archiveMeta ? `<button type="button" class="btn primary sm" id="askRequeryLiveBtn">重新联网核对</button>` : ''}
              <button type="button" class="btn ghost sm" id="askOpenMapBtn">${iconSvg('map', 'sm')} 比比其他学校</button> <button type="button" class="btn quiet sm" id="askClearBtn">换个问题</button> </div></div><div class="article-result-grid"><div class="article-main-col"><h2 class="heading-2">${esc(displayQ)}</h2>
              ${archiveMeta ? `<p class="caption-4">保存于 <span class="mono">${esc(formatDateTime(archiveMeta.updatedAt || archiveMeta.createdAt))}</span>，学校规定可能已更新。</p>` : ''}
              ${isSampleSchool ? renderSampleSchoolNotice(displaySchoolTag) : ''}
              ${onlyOneInSchool ? `<p class="caption-3 text-accent">注：该校目前只找到 1 条对应出处，这里不混入外校规定。</p>` : ''}
              ${(() => {
                const keyBadges = extractAnswerKeyBadges(primaryRow, leadText);
                if (!keyBadges.length) return '';
                return `<div class="ask-key-badges" id="askKeyBadges" aria-label="校规核心速览">${keyBadges.map(b => `<span class="ask-key-badge is-${esc(b.kind)}"><strong>${esc(b.label)}：</strong>${esc(b.value)}</span>`).join('')}</div>`;
              })()}
              <p class="article-lead" id="aiTypewriterLead">${leadHtml}</p><div id="askAiEnhanceBar" class="ask-ai-bar" hidden></div>
              ${renderScheduleHitBox(scheduleHit)}
              ${buildStepsDisclosureHtml(steps, primaryRow, isMobile)}
              <footer class="article-foot"><span class="caption-5">${esc(viaText || '依据学校公开原文整理 · 已存入本机历史')}</span> <div class="row-wrap"><button type="button" class="btn primary sm" id="askActionKitBtn">${iconSvg('check-circle', 'sm')} 按此校规生成办事包</button>
                  <button type="button" class="btn ghost sm" id="askSimulateBtn">${iconSvg('sliders', 'sm')} 测测我符不符合</button> <button type="button" class="btn ghost sm" id="askFactCheckBtn">${iconSvg('shield-check', 'sm')} 照妖镜验真</button> <button type="button" class="btn ghost sm" id="askShareCardBtn">${iconSvg('download', 'sm')} 生成批注图</button> <button type="button" class="btn ghost sm" id="askCopyCiteBtn">${iconSvg('file-text', 'sm')} 复制带出处摘要</button> <button type="button" class="btn ghost sm" id="askCopyLinkBtn">${iconSvg('copy', 'sm')} 复制链接</button>
                  <button type="button" class="btn ghost sm" id="askSettleForumBtn">${iconSvg('plus', 'sm')} 存成学长经验</button> </div></footer>${(() => {
                const followUps = buildRelatedFollowUpQuestions({ school: isSampleSchool ? '' : displaySchoolTag, topicLabel: topicLabel || primaryRow?.title || '', query: displayQ, row: primaryRow });
                if (!followUps.length) return '';
                return `<div class="ask-followup-bar" id="askFollowUpBar"><span class="caption-5 shrink-0">顺手再查：</span><div class="row-wrap">${followUps.map(f => `<button type="button" class="wc-filter-chip" data-followup-q="${esc(f.query)}">${esc(f.label)} ${iconSvg('arrow-right', 'xs')}</button>`).join('')}</div></div>`;
              })()}</div><aside class="article-margin-col" aria-label="官网出处批注"><div class="article-margin-top"><div class="stack-xs min-w-0"><span class="caption-3 text-primary"><strong>官网出处批注</strong></span>
                  <span class="caption-5">共找到 ${evidenceList.length} 条可核验规定</span>
                  ${(() => {
                    const vMeta = buildEvidenceVerificationMeta(evidenceList, { school: displaySchoolTag });
                    return vMeta.summaryBadge ? `<span class="caption-5 ${vMeta.hasStaleRisk ? 'text-danger' : 'muted'}" id="askEvidenceVerifyMeta">${esc(vMeta.summaryBadge)}</span>` : '';
                  })()} </div>
                ${renderSeal({ text: primaryBadge.historical ? '历史存档' : (primaryGrade === 'A' ? '官方核验' : '出处可查'), sub: primaryRow?.source_date ? String(primaryRow.source_date).slice(0, 7) : '官网原文', round: true, stampAnim: !archiveMeta })}
              </div><div class="stack-sm" id="articleMarginList">${topSources.map((ev, i) => renderMarginNote({ index: i + 1, row: ev, active: i === 0 })).join('')}</div>
              ${extraSources.length ? `<details class="article-more-sources"><summary class="btn link caption-4">展开其余 ${extraSources.length} 条相关出处</summary><div class="stack-sm mt-sm">${extraSources.map((ev, i) => renderMarginNote({ index: i + 4, row: ev })).join('')}</div></details>` : ''}
              <div id="askInlineTraceSlot">${chainHtml}</div></aside></div></section>
        ${allowFilterBar && evidenceList.length > 1 ? `
          <section class="stack-sm"><div class="row-between"><h3 class="heading-5">按条件筛看命中的出处（共 ${evidenceList.length} 条）</h3><div class="row-wrap" role="group" aria-label="快捷筛选">
                ${FILTER_CHIPS.map(([key, label]) => `<button type="button" class="wc-filter-chip" data-ws-filter="${key}" aria-pressed="${appState.filters[key] ? 'true' : 'false'}">${label}</button>`).join('')}
              </div></div><div class="handbook-grid" id="askEvidenceGrid">${evidenceList.slice(0, 6).map(r => renderEvidenceCardHtml(r, { compact: true })).join('')}</div></section>` : ''}
      </div>`;
    wireEvidenceChainToggle(container.querySelector('#askInlineTraceSlot'));
    wireEvidenceCards(container.querySelector('#askEvidenceGrid'), evidenceList);
    wireCitationHovercards(container, {
      onActivate: ({ index, rowId }) => {
        const marginEl = container.querySelector(`.wc-margin-note[data-margin-idx="${index}"]`);
        if (marginEl) {
          container.querySelectorAll('.wc-margin-note').forEach(m => m.classList.remove('is-active'));
          marginEl.classList.add('is-active');
          marginEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        } else {
          const hit = evidenceList.find(r => String(r.id) === String(rowId));
          if (hit) openEvidenceInspector(hit);
        }
      }
    });
    container.querySelectorAll('[data-followup-q]').forEach(btn => btn.addEventListener('click', () => {
      const q = btn.getAttribute('data-followup-q');
      if (q) executeAnswer(q, { skipReverse: true });
    }));
    container.querySelectorAll('.article-margin-col [data-open-inspector]').forEach(btn => btn.addEventListener('click', () => {
      const hit = evidenceList.find(r => String(r.id) === String(btn.getAttribute('data-open-inspector')));
      if (hit) openEvidenceInspector(hit);
    }));
    container.querySelectorAll('[data-ws-filter]').forEach(btn => btn.addEventListener('click', () => {
      const k = btn.getAttribute('data-ws-filter');
      appState.filters[k] = !appState.filters[k];
      btn.setAttribute('aria-pressed', appState.filters[k] ? 'true' : 'false');
      bus.emit('filters:change', { ...appState.filters });
    }));
    onClick('askOpenMapBtn', () => bus.emit('navigate', { view: 'discover', tab: 'map', query: String(primaryRow?.question_no || displayQ) }));
    onClick('askActionKitBtn', async () => {
      const clickSeq = activeRequestSeq;
      try {
        const { openActionKitDialog } = await import('./action-kit.js');
        if (clickSeq !== activeRequestSeq || !container.isConnected) return;
        openActionKitDialog({ school: displaySchoolTag, topicLabel: topicLabel || primaryRow?.title || '', query: displayQ, leadText, steps, row: primaryRow });
      } catch { showToast('办事包模块加载失败，请检查网络后重试', 'error'); }
    });
    onClick('askSimulateBtn', async () => {
      const clickSeq = activeRequestSeq;
      try {
        const { openPolicySimulatorDialog } = await import('./policy-simulator.js');
        if (clickSeq !== activeRequestSeq || !container.isConnected) return;
        openPolicySimulatorDialog({ initialSchool: displaySchoolTag || appState.school || '湖南文理学院', initialScenario: inferSimulatorScenario(`${displayQ} ${topicLabel || ''}`) });
      } catch { showToast('政策推演模块加载失败，请检查网络后重试', 'error'); }
    });
    onClick('askFactCheckBtn', async () => {
      const clickSeq = activeRequestSeq;
      try {
        const { openFactCheckArenaDialog } = await import('./factcheck-arena.js');
        if (clickSeq !== activeRequestSeq || !container.isConnected) return;
        openFactCheckArenaDialog({ initialSchool: displaySchoolTag || appState.school || '湖南文理学院' });
      } catch { showToast('照妖镜验真模块加载失败，请检查网络后重试', 'error'); }
    });
    onClick('askShareCardBtn', async () => {
      const clickSeq = activeRequestSeq;
      try {
        showToast('正在生成高清批注卡片图…', 'info', 2200);
        const { exportAnnotationShareCard } = await import('../lib/share-card.js');
        if (clickSeq !== activeRequestSeq || !container.isConnected) return;
        const safeSteps = (Array.isArray(steps) ? steps : []).map(s => ({ ...s, title: maskSensitiveInput(s?.title || ''), detail: maskSensitiveInput(s?.detail || '') }));
        await exportAnnotationShareCard({ mode: 'single', title: maskSensitiveInput(displayQ), school: maskSensitiveInput(displaySchoolTag), lead: maskSensitiveInput(leadText), steps: safeSteps, row: primaryRow, filenameTag: maskSensitiveInput(`${displaySchoolTag || '全国'}-${topicLabel || '校规'}`) });
      } catch (err) { showToast(err?.message || '生成批注图失败', 'error'); }
    });
    onClick('askCopyCiteBtn', () => {
      const md = formatAnswerCitationMarkdown({ query: displayQ, school: displaySchoolTag, topicLabel: topicLabel || primaryRow?.title || '', leadText, steps, evidenceList });
      copyTextWithToast(md, '已复制带官网出处的 Markdown 摘要', '复制失败，请手动选中复制', 'info');
    });
    onClick('askCopyLinkBtn', () => copyTextWithToast(window.location.href, '已复制回放链接', '请直接复制浏览器地址栏链接', 'info'));
    onClick('askRequeryLiveBtn', () => { if (typeof onRequery === 'function') onRequery(); });
    onClick('askSettleForumBtn', () => {
      bus.emit('navigate', {
        view: 'forum', draftTitle: maskSensitiveInput(displayQ),
        draftBody: maskSensitiveInput((steps || []).map((s, i) => `${i + 1}. ${s.title}：${s.detail}`).join('\n') || leadText || ''),
        draftSchool: displaySchoolTag || appState.school || '',
        draftSchoolFromQuery: Boolean(displaySchoolTag && (fromQuerySchool || displaySchoolTag !== appState.school)),
        draftType: 'guide'
      });
      showToast(`已带入「${displaySchoolTag || '全国通用'}」的整理内容`, 'success');
    });
    onClick('askPickSampleSchoolBtn', () => openSchoolSwitcherDialog((picked) => {
      if (picked) executeAnswer(displayQ, { skipReverse: true, schoolOverride: picked, fromQuerySchool: false });
    }));
    bindClearBtn();
  };
  const renderArchiveSnapshot = (item) => {
    if (!item || !item.q) return false;
    lastQuestion = item.q;
    if (item.refused) {
      mountRefusalView({ query: item.q, school: item.school || '', fromQuerySchool: Boolean(item.school), topicLabel: item.topicLabel || '', archiveMeta: item, onRequery: () => executeAnswer(item.q, { skipReverse: true }) });
      return true;
    }
    const ans = item.answer && typeof item.answer === 'object' ? item.answer : { lead: String(item.answer || ''), steps: [] };
    const evList = Array.isArray(item.evidence) ? item.evidence : [];
    const primaryEv = evList[0] || null;
    renderArticleView({
      displayQ: item.q, displaySchoolTag: item.school || primaryEv?.school || '', fromQuerySchool: Boolean(item.school),
      topicLabel: item.topicLabel || primaryEv?.title || '', leadText: ans.lead || item.summary || '', steps: ans.steps || [],
      evidenceList: evList, primaryRow: primaryEv, archiveMeta: item, archiveId: item.id,
      viaText: '本机离线快照 · 无需联网即可回看', allowFilterBar: false, onRequery: () => executeAnswer(item.q, { skipReverse: true })
    });
    return true;
  };
  const renderReverseAskCard = (rev) => {
    const answers = { school: rev.prefillSchool || '', grade: '', college: '' };
    const needAskSchool = !rev.schoolLockedFromQuery;
    const choiceQs = (rev.questions || []).filter(q => q.type === 'choice');
    const confirmCount = (needAskSchool ? 1 : 0) + choiceQs.length;
    container.innerHTML = `
      <div class="wc-workspace-panel" id="askResultPanel" data-route="reverse-ask"><section class="reverse-ask-card" id="reverseAskBox"><header class="row-between"><div class="meta-line"><span class="text-accent"><strong>补充一下你的情况</strong></span> <span>· 各校细则不同，选准学校更省时间</span>
              ${rev.schoolLockedFromQuery ? `<span class="badge grade-a" id="revLockedSchoolBadge">已识别：${esc(rev.prefillSchool)}</span>` : ''}
            </div><button type="button" class="btn quiet sm" id="revSkipBtn">直接查结果</button> </header><div><h3 class="heading-4">查「${esc(rev.originalQuery)}」前，先确认 ${confirmCount || '一'} 件事</h3><p class="body-6 muted mt-xs">${esc(rev.reason)}</p></div><div class="reverse-q-group"><label class="title-4" for="revSchoolInput">
              ${needAskSchool ? '1. 你在哪所学校？' : '已自动锁定学校（可直接修改）'}
            </label> <input id="revSchoolInput" class="field" list="revSchoolDatalist" value="${esc(answers.school)}" placeholder="例如：清华大学 / 浙江大学 / 华南农业大学"><datalist id="revSchoolDatalist">
              ${HOT_SCHOOLS.map(s => `<option value="${esc(s)}"></option>`).join('')}
            </datalist>
            ${needAskSchool ? `<div class="reverse-choice-row" id="revHotSchools">${HOT_SCHOOLS.map(s => `<button type="button" class="choice-pill ${answers.school === s ? 'selected' : ''}" data-rev-school="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
          </div>
          ${choiceQs.map((q, idx) => `<div class="reverse-q-group"><div class="title-4">${needAskSchool ? idx + 2 : idx + 1}. ${esc(q.label)}</div><div class="reverse-choice-row">${q.options.map(opt => `<button type="button" class="choice-pill" data-rev-key="${esc(q.key)}" data-rev-val="${esc(opt)}">${esc(opt)}</button>`).join('')}</div></div>`).join('')}
          <div class="row-between pt-sm border-t"><span class="caption-5" id="revStatusHint">确认后立刻匹配该校公开原文</span> <button type="button" class="btn primary" id="revConfirmBtn">${iconSvg('arrow-right', 'sm')} 查本校规定</button> </div></section></div>`;
    getSchoolPickerList().then(schools => {
      if (!container.isConnected) return;
      const dl = container.querySelector('#revSchoolDatalist');
      if (dl && schools.length) dl.innerHTML = schools.map(s => `<option value="${esc(s.school)}">${esc(s.city)}</option>`).join('');
    }).catch(() => {});
    const schoolInput = container.querySelector('#revSchoolInput');
    schoolInput.addEventListener('input', () => {
      answers.school = schoolInput.value.trim();
      container.querySelectorAll('[data-rev-school]').forEach(b => b.classList.toggle('selected', b.getAttribute('data-rev-school') === answers.school));
    });
    container.querySelectorAll('[data-rev-school]').forEach(btn => btn.addEventListener('click', () => {
      answers.school = btn.getAttribute('data-rev-school');
      schoolInput.value = answers.school;
      container.querySelectorAll('[data-rev-school]').forEach(b => b.classList.toggle('selected', b === btn));
    }));
    container.querySelectorAll('[data-rev-key]').forEach(btn => btn.addEventListener('click', () => {
      const k = btn.getAttribute('data-rev-key');
      answers[k] = btn.getAttribute('data-rev-val');
      container.querySelectorAll(`[data-rev-key="${k}"]`).forEach(b => b.classList.toggle('selected', b === btn));
    }));
    onClick('revSkipBtn', () => executeAnswer(rev.originalQuery, { skipReverse: true, schoolOverride: answers.school || rev.prefillSchool || '', fromQuerySchool: rev.schoolLockedFromQuery }));
    onClick('revConfirmBtn', () => {
      answers.school = schoolInput.value.trim();
      if (answers.school && !rev.schoolLockedFromQuery && !appState.school) setGlobalSchool(answers.school);
      const clarified = buildClarifiedQuery(rev.originalQuery, answers);
      executeAnswer(clarified.searchQuery, { skipReverse: true, displayQuery: clarified.displayQuery, schoolOverride: clarified.school, fromQuerySchool: rev.schoolLockedFromQuery, gradeContext: clarified.grade, collegeContext: clarified.college });
    });
  };
  async function fetchAiEnhancement(query, matchedRows, opts = {}) {
    const proxyUrl = window.WC_AI_PROXY_URL || '';
    const isLocalPreview = typeof window !== 'undefined' && /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);
    const activeRows = (Array.isArray(matchedRows) ? matchedRows : []).filter(r => r && !r.superseded_by && String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D');
    if (!proxyUrl || isLocalPreview || navigator.onLine === false || !activeRows.length) return { ok: false, skipped: true };
    const maskText = (t) => (window.WCCore?.maskPII ? window.WCCore.maskPII(t) : maskSensitiveInput(t));
    const basis = activeRows.slice(0, 3).map(r => `[${r.school}·${r.effectiveGrade || r.grade || 'B'}级·${r.source_date || ''}] ${maskText(String(r.answer || '').slice(0, 320))}`).join('\n');
    const safeQuery = maskText(query);
    const safeBg = maskText(`${opts.schoolOverride || appState.school || '全国高校'} ${opts.gradeContext || ''} ${opts.collegeContext || ''}`.trim());
    abortActiveAi();
    const ctrl = new AbortController();
    activeAiCtrl = ctrl;
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (window.WCCore?.getDeviceId) { try { headers['x-wc-device'] = String(window.WCCore.getDeviceId() || ''); } catch {} }
      const res = await fetch(proxyUrl, {
        method: 'POST', signal: ctrl.signal, headers,
        body: JSON.stringify({
          messages: [
            { role: 'system', content: '你是 WisdomCampus 校园规定助手。只根据提供的高校公开原文给出克制、精准、分步的中文解答，不编造未核实数字与网址，导语与第 1 步不要重复。输出纯 JSON：{"lead":"一句核心结论(<=55字)","steps":[{"title":"精确步骤标题","detail":"具体做法","grade":"A或B或C"}]}' },
            { role: 'user', content: `学生背景：${safeBg}\n问题：${safeQuery}\n站内依据：\n${basis}` }
          ],
          temperature: 0.2
        })
      });
      if (!res.ok) {
        let serverMsg = '';
        try { const errJson = await res.json(); if (errJson?.error) serverMsg = String(errJson.error); } catch {}
        return formatAiEnhancementError(res.status, serverMsg);
      }
      return parseAiEnhancementPayload(await res.json());
    } catch (err) {
      return err?.name === 'AbortError'
        ? { ok: false, reason: 'timeout', message: 'AI 响应超时（已等待 20 秒），可点击重试；上方官网条款与证据链仍可正常核对。' }
        : { ok: false, reason: 'network', message: `AI 补答暂时不可用：${err?.message || '网络波动'}，可点击重试；上方官网条款仍可正常核对。` };
    } finally { clearTimeout(timer); if (activeAiCtrl === ctrl) activeAiCtrl = null; }
  }
  const renderAiEnhanceBar = ({ status = 'hidden', message = '', onRetry = null } = {}) => {
    const bar = container.querySelector('#askAiEnhanceBar');
    if (!bar) return;
    if (status === 'hidden') { bar.hidden = true; bar.className = 'ask-ai-bar'; bar.innerHTML = ''; return; }
    bar.hidden = false;
    bar.className = `ask-ai-bar is-${status}`;
    if (status === 'pending') {
      bar.innerHTML = `<span class="caption-4 text-accent">${iconSvg('sparkles', 'sm')} AI 正在基于官网原文补充要点（最长约 20 秒，不阻塞上方阅读）…</span>`;
      return;
    }
    bar.innerHTML = `<span class="caption-4">${esc(message || 'AI 补答暂时不可用')} 上方官网条款与 5 步证据链不受影响。</span> <button type="button" class="btn ghost sm" id="askAiRetryBtn">${iconSvg('sparkles', 'sm')} 重新生成 AI 补答</button>`;
    bar.querySelector('#askAiRetryBtn')?.addEventListener('click', () => { if (typeof onRetry === 'function') onRetry(); });
  };
  const renderAmbiguousSchoolCard = (query, amb, topicRes) => {
    setArchiveHash('');
    const topicLabel = topicRes?.matched?.[0]?.label || '';
    const cands = Array.isArray(amb?.candidates) ? amb.candidates : [];
    container.innerHTML = `
      <div class="wc-workspace-panel" id="askResultPanel" data-route="ambiguous-school"><section class="reverse-ask-card" id="askAmbiguousBox"><header class="row-between"><div class="meta-line"><span class="text-accent">${iconSvg('shield-check', 'sm')} <strong>防串校消歧确认</strong></span> <span>· 简称「${esc(amb?.alias || '')}」对应多所高校</span> </div><button type="button" class="btn quiet sm" id="askClearBtn">换个问题</button> </header><div><h3 class="heading-4">查「${esc(query)}」前，请先点选你要查询的高校</h3><p class="body-6 muted mt-xs">为了避免把外校规定套用到你所在的学校，系统已暂停默认匹配。选定高校后将立即精准核对${topicLabel ? `「${esc(topicLabel)}」` : ''}官网原文。</p></div><div class="reverse-choice-row" id="askAmbiguousPills">${cands.map(c => `<button type="button" class="choice-pill" data-amb-school="${esc(c)}">${esc(c)}</button>`).join('')}</div><div class="row-between pt-sm border-t"><span class="caption-5">也可跳过单校锁定，查看全国高校口径</span> <button type="button" class="btn ghost sm" id="askAmbNationalBtn">按全国多校查看</button> </div></section></div>`;
    bindClearBtn();
    container.querySelectorAll('[data-amb-school]').forEach(btn => btn.addEventListener('click', () => {
      const picked = btn.getAttribute('data-amb-school') || '';
      if (!picked) return;
      const nextQ = amb?.alias ? query.replace(amb.alias, picked) : `${picked} ${query}`;
      executeAnswer(nextQ, { skipReverse: true, skipAmbiguous: true, schoolOverride: picked, fromQuerySchool: true });
    }));
    onClick('askAmbNationalBtn', () => executeAnswer(query, { skipReverse: true, skipAmbiguous: true }));
  };
  const executeAnswer = async (query, opts = {}) => {
    const cleanQ = String(query || '').trim();
    if (!cleanQ) return;
    lastQuestion = cleanQ;
    lastOpts = opts;
    const mySeq = ++activeRequestSeq;
    abortActiveAi();
    const intent = classifyIntent(cleanQ);
    if (intent.id === 'crisis') { renderSafetyShield(cleanQ, intent); return; }
    if (intent.id === 'emotion') { renderEmotionCare(cleanQ, intent); return; }
    const schoolHit = detectSchools(cleanQ);
    const topicRes = detectTopics(schoolHit.strippedText || cleanQ);
    if (schoolHit.isMultiSchool) { await renderMultiSchoolCompare(cleanQ, schoolHit.schools, topicRes, mySeq); return; }
    if (!opts.schoolOverride && !opts.skipAmbiguous && schoolHit.ambiguous?.length) {
      renderAmbiguousSchoolCard(cleanQ, schoolHit.ambiguous[0], topicRes);
      return;
    }
    const fromQuerySchool = Boolean(schoolHit.singleSchool) || Boolean(opts.fromQuerySchool);
    const activeSchool = schoolHit.singleSchool || opts.schoolOverride || appState.school || '';
    const demoSnap = findDemoSnapshot(cleanQ, activeSchool);
    if (schoolHit.singleSchool && !opts.skipReverse && schoolHit.singleSchool !== appState.school) showToast(`已按你的问题查询 ${schoolHit.singleSchool}`, 'info', 2800);
    if (!opts.skipReverse && !topicRes.unsupportedTopic && !demoSnap) {
      const rev = matchReverseAsk(cleanQ, activeSchool, false, { detectedSchool: schoolHit.singleSchool });
      if (rev) { renderReverseAskCard(rev); return; }
    }
    const topicHint = topicRes.unsupportedTopic?.label || topicRes.matched[0]?.label || (schoolHit.strippedText || cleanQ).slice(0, 20);
    const displayQ = opts.displayQuery || cleanQ;
    if (typeof navigator !== 'undefined' && navigator.onLine === false && !demoSnap) {
      renderNetworkErrorCard({ query: displayQ, school: activeSchool, topicHint, reason: '当前浏览器离线，无法联网核对高校规定。你可以在「我的」查看已保存的历史记录。' });
      return;
    }
    clearSlowTimer();
    if (!demoSnap) {
      container.innerHTML = `<div class="wc-workspace-panel" id="askLoadingPanel"><div class="ask-progress-banner" id="askProgressBanner" role="status" aria-live="polite"><span id="askProgressText">正在核对：<strong>${esc(activeSchool || '全国高校')}</strong> · ${esc(topicHint)}</span> <button type="button" class="btn quiet sm" id="askCancelLoadingBtn">换个问题</button> </div>${renderAnnotatedSkeleton('article')}</div>`;
      onClick('askCancelLoadingBtn', () => { clearTimeout(slowTimer); activeRequestSeq += 1; abortActiveAi(); slowTimer = null; container.innerHTML = ''; lastQuestion = ''; bus.emit('search:focus'); });
      slowTimer = setTimeout(() => {
        if (mySeq !== activeRequestSeq || !container.isConnected) return;
        const txtEl = container.querySelector('#askProgressText');
        if (txtEl) txtEl.innerHTML = `正在逐条比对 <strong>${esc(activeSchool || '全国高校')}</strong> · ${esc(topicHint)} 的官网公开原文…`;
      }, 8000);
    }
    try {
      const schHits = window.WCMetabolism?.matchSchedules ? window.WCMetabolism.matchSchedules(cleanQ) : null;
      const scheduleHit = schHits?.length ? schHits[0] : null;
      let matched;
      if (demoSnap) {
        matched = demoSnap.rows;
        if (appState.dbStatus !== 'live') loadAllHandbookAnswers().catch(() => {});
      } else {
        matched = await searchHandbookAnswers(cleanQ, { school: activeSchool, topicNos: topicRes.topicNos.length ? topicRes.topicNos : null, unsupportedTopic: topicRes.unsupportedTopic, excludeGradeD: true, filters: appState.filters, limit: 8 });
      }
      if (mySeq !== activeRequestSeq || !container.isConnected) { clearSlowTimer(); return; }
      matched = (Array.isArray(matched) ? matched : []).filter(r => r && !r.superseded_by && String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D');
      if (!matched.length && appState.dbStatus === 'offline') {
        clearSlowTimer();
        renderNetworkErrorCard({ query: displayQ, school: activeSchool, topicHint, reason: appState.dbError || '网络连接中断，恢复网络后可重新核对。' });
        return;
      }
      if (!matched.length && !(scheduleHit && intent.id === 'time')) {
        clearSlowTimer();
        const hasActiveFilters = Object.values(appState.filters || {}).some(Boolean);
        import('../lib/supabase-extra.js').then(m => m.recordAnonymousQueryStat({ school: activeSchool || null, topicNo: topicRes.topicNos[0] || null, refused: true })).catch(() => {});
        const topicLabel = topicRes.unsupportedTopic?.label || topicRes.matched[0]?.label || '';
        const refusalBody = `已核查「${activeSchool || '全国高校'}」关于「${topicLabel || '当前问题'}」的公开规定，暂未找到可核验的官网原文。`;
        if (!hasActiveFilters) {
          saveArchiveRecord(displayQ, `未查到公开出处（${activeSchool || '全国范围'}）`, { school: activeSchool, refused: true, topicLabel, answer: { lead: refusalBody, steps: [] }, evidence: [], confidence: null, model: 'refusal-grounded' });
        }
        mountRefusalView({
          query: displayQ, school: activeSchool, fromQuerySchool, topicLabel, isOffline: appState.dbStatus === 'offline', hasActiveFilters, intentLabel: intent.label,
          onRetryDb: async () => { await loadAllHandbookAnswers(true).catch(() => {}); if (mySeq !== activeRequestSeq || !container.isConnected) return; executeAnswer(cleanQ, { ...opts, skipReverse: true }); },
          onResetFilters: () => {
            Object.keys(appState.filters || {}).forEach(k => { appState.filters[k] = false; });
            bus.emit('filters:change', { ...appState.filters });
            executeAnswer(cleanQ, { ...opts, skipReverse: true });
          }
        });
        return;
      }
      if (!matched.length && scheduleHit && intent.id === 'time') {
        clearSlowTimer();
        saveArchiveRecord(displayQ, `服务时间：${scheduleHit.name}`, {
          school: activeSchool, refused: false, topicLabel: scheduleHit.catLabel || '校园服务时间',
          answer: { lead: `${scheduleHit.name}：${scheduleHit.hours}（位置：${scheduleHit.location}）`, steps: [{ title: scheduleHit.is_demo ? '通用参考时间' : '本校实测时间', detail: scheduleHit.note || '', grade: 'C' }] },
          evidence: [], confidence: null, model: 'schedule-template'
        });
        container.innerHTML = `<div class="wc-workspace-panel" id="askResultPanel" data-route="schedule"><section class="article-sheet stack-md"><div class="row-between"><div class="meta-line"><span class="text-accent">${iconSvg('clock', 'sm')} 校园服务时间</span> ${renderQuerySchoolText(activeSchool, appState.school)} </div><button type="button" class="btn quiet sm" id="askClearBtn">换个问题</button> </div><h2 class="heading-3">${esc(displayQ)}</h2>${renderScheduleHitBox(scheduleHit)}</section></div>`;
        bindClearBtn();
        return;
      }
      if (matched[0]) import('../lib/supabase-extra.js').then(m => m.recordQuestionHeat(matched[0].category)).catch(() => {});
      import('../lib/supabase-extra.js').then(m => m.recordAnonymousQueryStat({ school: activeSchool || matched[0]?.school || null, topicNo: matched[0]?.question_no || topicRes.topicNos[0] || null, refused: false })).catch(() => {});
      const groundedDraft = buildGroundedDraft(matched, { ...opts, schoolOverride: activeSchool });
      clearSlowTimer();
      if (mySeq !== activeRequestSeq || !container.isConnected) return;
      const primaryRow = matched[0];
      const displaySchoolTag = activeSchool || primaryRow.school || '';
      const topicLabel = topicRes.matched[0]?.label || primaryRow.title || '';
      const savedArchive = saveArchiveRecord(displayQ, primaryRow.title || intent.label, {
        school: displaySchoolTag, refused: false, topicLabel,
        answer: { lead: groundedDraft.lead || '', steps: groundedDraft.steps || [] },
        evidence: matched.slice(0, 6), confidence: primaryRow.trustScore || null, model: groundedDraft.model
      });
      const baseRenderPayload = {
        displayQ, displaySchoolTag, fromQuerySchool, topicLabel,
        leadText: groundedDraft.lead || '', steps: groundedDraft.steps || [], evidenceList: matched, primaryRow, scheduleHit,
        onlyOneInSchool: Boolean(activeSchool) && matched.length === 1,
        isSampleSchool: !activeSchool && Boolean(primaryRow.school),
        archiveId: savedArchive?.id || '',
        viaText: demoSnap ? '本地真实快照秒开 · 后台正在与云端同步最新条款' : '直接摘录自学校官网公开原文 · 已保存至本机历史',
        allowFilterBar: true
      };
      renderArticleView(baseRenderPayload);
      const triggerAiEnhance = () => {
        renderAiEnhanceBar({ status: 'pending' });
        fetchAiEnhancement(cleanQ, matched, { ...opts, schoolOverride: activeSchool }).then((rawAiRes) => {
          if (mySeq !== activeRequestSeq || !container.isConnected) return;
          if (!rawAiRes || rawAiRes.skipped) { renderAiEnhanceBar({ status: 'hidden' }); return; }
          const aiRes = rawAiRes.ok
            ? validateAiEnhancementAgainstEvidence(rawAiRes, matched, { activeSchool: activeSchool || primaryRow?.school || '' })
            : rawAiRes;
          if (aiRes.ok) {
            if (!container.querySelector('#askResultPanel[data-route="answered"]')) return;
            renderArticleView({ ...baseRenderPayload, leadText: aiRes.lead || groundedDraft.lead, steps: aiRes.steps || groundedDraft.steps, viaText: '依据本校官网公开原文 AI 提炼（已过防串校、链接与数值三重核验）· 已保存至本机历史' });
            renderAiEnhanceBar({ status: 'hidden' });
            return;
          }
          renderAiEnhanceBar({ status: 'error', message: aiRes.message, onRetry: triggerAiEnhance });
        }).catch((err) => {
          if (mySeq !== activeRequestSeq || !container.isConnected) return;
          renderAiEnhanceBar({ status: 'error', message: `AI 补答暂时不可用：${err?.message || '网络波动'}，可点击重试。`, onRetry: triggerAiEnhance });
        });
      };
      triggerAiEnhance();
    } catch (err) {
      clearSlowTimer();
      if (mySeq !== activeRequestSeq || !container.isConnected) return;
      renderNetworkErrorCard({ query: displayQ, school: activeSchool, topicHint, reason: err?.message || '查询过程中遇到网络异常，请检查网络后重试。' });
    }
  };
  const replayArchive = (archiveId) => {
    const rec = window.WCLiving?.getProblemById ? window.WCLiving.getProblemById(archiveId) : null;
    if (!rec) return false;
    if (rec.answer || rec.refused) { setArchiveHash(rec.id); return renderArchiveSnapshot(rec); }
    executeAnswer(rec.q, { skipReverse: true });
    return true;
  };
  const offFilters = bus.on('filters:change', () => {
    if (!container.isConnected || appState.view !== 'ask') return;
    if (lastQuestion && container.querySelector('#askResultPanel[data-route="answered"], #askResultPanel[data-refusal="true"]')) executeAnswer(lastQuestion, { ...lastOpts, skipReverse: true });
  });
  const destroy = () => { try { offFilters(); } catch {} clearSlowTimer(); activeRequestSeq += 1; abortActiveAi(); lastQuestion = ''; };
  return { ask: executeAnswer, replayArchive, destroy };
}
