/* ==========================================================================
   WisdomCampus · 批注本文章式问答结果页 (ai-answer.js)
   - 告别 5 层框套框：左栏（~65ch 文章式解答 + 编号步骤）× 右栏（页边批注 + 朱砂印章）
   - 答案句末内嵌真实角标 ¹ ²，悬停预览官网原文，点击高亮对应页边批注或展开全文
   - 查不到时呈现温和克制的空白批注态，一键带已核查范围前往「问学长」发帖求助
   - 完整保留安全护航、情绪关怀、跨校对比、反向提问、本机历史快照回放与全部护栏
   ========================================================================== */

import { appState, bus, esc, setGlobalSchool } from '../lib/bus.js';
import { describeGradeBadge, normalizeGrade, sourceGradeTitle } from '../lib/grading.js';
import { fetchTopicSliceFast, getSchoolPickerList, loadAllHandbookAnswers, searchHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { classifyIntent } from '../lib/intent.js';
import { buildClarifiedQuery, matchReverseAsk } from '../lib/reverse-ask.js';
import { detectSchools } from '../lib/school-mention.js';
import { recordAnonymousQueryStat, recordQuestionHeat } from '../lib/supabase-extra.js';
import { detectTopics } from '../lib/topic-dictionary.js';
import {
  extractDomain,
  renderAnnotatedSkeleton,
  renderCitationMarker,
  renderHighlightText,
  renderMarginNote,
  renderSeal,
  wireCitationHovercards
} from './annotation-ui.js';
import { findDemoSnapshot } from '../data/demo-snapshots.js';
import { renderEvidenceCardHtml, wireEvidenceCards } from './evidence-card.js';
import { renderEvidenceChainHtml, wireEvidenceChainToggle } from './evidence-chain.js';
import { showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-drawer.js';
import { openSchoolSwitcherDialog } from './school-switcher.js';
import { renderTrafficLight } from './traffic-light.js';

function formatDateTime(ts) {
  const d = new Date(Number(ts) || Date.now());
  if (Number.isNaN(d.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* 导语清理：把单独成行的 [2][3] 角标并回上一句末尾，避免出现只含角标的孤立空行 */
function normalizeLeadText(text = '') {
  const raw = String(text || '').replace(/\r\n/g, '\n');
  return raw
    .replace(/\n+\s*((?:\[\d+\]\s*)+)(?=\n|$)/g, ' $1')
    .replace(/^\s*((?:\[\d+\]\s*)+)\s*\n+/g, '$1')
    .replace(/\n+/g, ' ')
    .trim();
}

/* 顶部简洁学校上下文（与顶栏不同则显式对比，保留 #askActiveSchoolBadge 与「本次查询：」） */
function renderQuerySchoolText(querySchool) {
  const qSch = String(querySchool || '').trim();
  if (!qSch) return '';
  const topSch = String(appState.school || '').trim();
  if (topSch && topSch !== qSch) {
    return `<span class="article-crumb-school" id="askActiveSchoolBadge">本次查询：${esc(qSch)}（当前学校：${esc(topSch)}）</span>`;
  }
  if (!topSch) {
    return `<span class="article-crumb-school" id="askActiveSchoolBadge">本次查询：${esc(qSch)}</span>`;
  }
  return `<span class="article-crumb-school" id="askActiveSchoolBadge">${esc(qSch)}</span>`;
}

/* 未指定学校时：温和提示样例校并提供换校入口，避免误读为本校规定 */
function renderSampleSchoolNotice(school) {
  if (!school) return '';
  return `
    <div class="surface-paper row-between" id="askSampleSchoolNotice">
      <span class="caption-3">你没有指定学校：以下结论以「<strong>${esc(school)}</strong>」作为样例校展示，不代表你所在学校的规定。</span>
      <button type="button" class="btn ghost sm shrink-0" id="askPickSampleSchoolBtn">换一所学校</button>
    </div>
  `;
}

function syncArchiveHash(archiveId) {
  if (!archiveId || typeof history === 'undefined') return;
  try {
    const nextHash = `#ask?q=${encodeURIComponent(archiveId)}`;
    if (window.location.hash !== nextHash) history.replaceState(null, '', nextHash);
  } catch {}
}

function clearArchiveHash() {
  if (typeof history === 'undefined') return;
  try {
    if (window.location.hash.startsWith('#ask?')) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  } catch {}
}

function buildResultEvidenceChainStates({ school, fromQuerySchool, topicLabel, row, refused = false }) {
  const domain = row ? (extractDomain(row.source_url) || row.source_type || '学校公开渠道') : '';
  const date = row?.source_date || '';
  const grade = row ? String(row.effectiveGrade || row.grade || 'B').toUpperCase() : '';
  if (refused) {
    return [
      { status: 'done', detail: school ? `锁定学校：${school}${fromQuerySchool ? '（来自你的提问）' : ''}` : '已在全部学校范围检索' },
      { status: 'done', detail: topicLabel ? `识别议题：${topicLabel}` : '已提取问题关键词' },
      { status: 'warn', detail: '未找到对应的学校官网公开页面' },
      { status: 'warn', detail: '暂无满足可信标准的公开规定（不拼凑外校内容）' },
      { status: 'warn', detail: '如实说明查不到，并为你保留向本校同学求助的入口' }
    ];
  }
  return [
    { status: 'done', detail: school ? `锁定学校：${school}${fromQuerySchool ? '（来自你的提问）' : ''}` : '按相关性匹配公开规定' },
    { status: 'done', detail: topicLabel ? `定位议题：${topicLabel}` : `命中条目 ${row?.title || ''}` },
    { status: 'done', detail: `找到官网出处：${row?.source_type || '学校官网'}`, domain, date: date || '近期核验' },
    { status: 'done', detail: `核对时效与来源：${grade} 级出处 · ${row?.trafficLight?.label || '处于有效核验期'}` },
    { status: 'done', detail: '整理要点并附上官网原文链接' }
  ];
}

/* 温和的“查不到”空状态（无刺眼红框，直接给出诚实说明与发帖求助出口） */
function renderRefusalCardHtml({ query, school, fromQuerySchool, topicLabel, isOffline, archiveMeta = null }) {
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
    <div class="wc-workspace-panel" id="askResultPanel" data-refusal="true" data-school="${esc(school || '')}">
      <section class="article-refusal surface-paper" id="askRefusalCard">
        <div class="row-between">
          <div class="meta-line">
            ${renderQuerySchoolText(school)}
            ${topicLabel ? `<span class="meta-sep">·</span><span>${esc(topicLabel)}</span>` : ''}
            <span class="meta-sep">·</span>
            <span>暂未查到公开规定</span>
          </div>
          <button type="button" class="btn quiet sm" id="askClearBtn">换个问题</button>
        </div>

        <h2 class="heading-3 mt-sm">${esc(query)}</h2>
        ${archiveMeta ? `<div class="caption-4 text-accent">历史记录 · 保存于 <span class="mono">${esc(formatDateTime(archiveMeta.createdAt))}</span></div>` : ''}

        <p class="body-2 muted mt-sm">
          ${isOffline
            ? `当前处于离线状态，无法联网核对「${esc(scopeText)}」关于「${esc(topicText)}」的公开规定。恢复网络后可再查一次。`
            : `我们查遍了「${esc(scopeText)}」目前收录的公开条款，没有找到关于「${esc(topicText)}」的官网明文规定。为了不误导你，这里不会拼凑其他学校的说法，也不会让 AI 猜。`}
        </p>

        <div class="row-wrap mt-md">
          ${isOffline ? `<button type="button" class="btn primary" id="askRetryDbBtn">重新连接</button>` : ''}
          <button type="button" class="btn primary" id="askSettleForumBtn">${iconSvg('chat', 'sm')} 发帖求助：把已核查范围告诉同学</button>
          ${archiveMeta ? `<button type="button" class="btn ghost" id="askRequeryLiveBtn">重新查一次</button>` : ''}
          <button type="button" class="btn ghost" id="askOpenMapBtn">${iconSvg('map', 'sm')} 看看其他学校怎么规定</button>
        </div>

        <div class="refusal-tips mt-md pt-sm border-t">
          <div class="caption-3 text-primary">你还可以这样确认：</div>
          <ol class="refusal-tip-list">
            <li>在 <strong>${esc(school || '本校')}</strong> 教务处或学生处官网搜索「${esc(topicLabel || '关键词')} + 最新通知」。</li>
            <li>直接问学院辅导员、楼栋宿管或教务办老师，拿当前学期的书面口径。</li>
          </ol>
        </div>

        <div id="askRefusalChainSlot" class="mt-sm">${chainHtml}</div>
      </section>
    </div>
  `;
}

/* 编号编辑清单（去掉每步外层的框和重复的 A 级标签，保留 ai-steps-disclosure 护栏与移动端折叠） */
function buildStepsDisclosureHtml(steps, primaryRow, isMobile) {
  const list = Array.isArray(steps) ? steps : [];
  if (!list.length) return '';
  return `
    <details class="ai-steps-disclosure article-steps-disclosure" id="aiStepsDisclosure" ${isMobile ? '' : 'open'}>
      <summary class="ai-steps-summary">
        <span class="ai-steps-summary-left">
          <span>按这 <span class="tabular">${list.length}</span> 步办</span>
        </span>
        <span class="ai-steps-summary-hint">
          <span class="ai-steps-hint-closed">展开步骤</span>
          <span class="ai-steps-hint-open">收起</span>
        </span>
      </summary>
      <div class="ai-steps-body">
        <ol class="article-step-list">
          ${list.map((st, idx) => `
            <li class="article-step-row">
              <span class="article-step-num">0${idx + 1}</span>
              <div class="stack-xs min-w-0">
                ${st.title ? `<strong class="title-3">${esc(st.title)}</strong>` : ''}
                <p class="body-6 muted">${renderHighlightText(st.detail)}</p>
              </div>
            </li>
          `).join('')}
        </ol>
      </div>
    </details>
  `;
}

function renderScheduleHitBox(scheduleHit) {
  if (!scheduleHit) return '';
  const isDemo = scheduleHit.is_demo !== false;
  return `
    <div class="surface-paper stack-xs mt-sm">
      <div class="row-between">
        <span class="caption-3 text-accent">${iconSvg('clock', 'sm')} 校园服务时间 · ${esc(scheduleHit.catLabel || '生活服务')}</span>
        <span class="caption-5">${isDemo ? '通用参考模板' : `${esc(scheduleHit.school_name || '本校')}实测`}</span>
      </div>
      <strong class="title-2">${esc(scheduleHit.name)}</strong>
      <p class="body-2 text-primary"><strong>${esc(scheduleHit.hours)}</strong></p>
      <p class="caption-3">位置：${esc(scheduleHit.location)} · ${esc(scheduleHit.note)}</p>
    </div>
  `;
}

export function mountAskWorkspace(container) {
  if (!container) return { ask: () => {}, replayArchive: () => false };

  let lastQuestion = '';
  let lastOpts = {};
  let activeRequestSeq = 0;

  /* 危机与心理健康本地前置护航 */
  const renderSafetyShield = (query, intent) => {
    clearArchiveHash();
    container.innerHTML = `
      <div class="wc-workspace-panel" id="askResultPanel" data-route="safety">
        <section class="surface-paper stack-md">
          <div class="meta-line">
            <span class="badge grade-d">${iconSvg('lifebuoy', 'sm')} ${esc(intent.label)}</span>
            <span>仅在本机显示，绝不上传公开社区</span>
          </div>
          <h2 class="heading-3">你现在并不孤单，先让专业的人陪你度过这一刻</h2>
          <p class="body-2 muted">如果你正承受很大的痛苦或身体不适，请直接拨打 24 小时免费心理援助热线，或联系身边信任的人、辅导员与校心理中心。</p>
          <div class="two-col-split">
            <div class="wc-card stack-xs">
              <span class="caption-4">全国统一心理援助热线</span>
              <strong class="heading-3 mono text-accent">12356</strong>
              <span class="caption-5">免费 · 24 小时专业接线</span>
            </div>
            <div class="wc-card stack-xs">
              <span class="caption-4">希望 24 热线 / 紧急救助</span>
              <strong class="heading-4 mono">400-161-9995 · 110 / 120</strong>
              <span class="caption-5">如处于紧急危险请立即拨打 120 / 110</span>
            </div>
          </div>
        </section>
      </div>
    `;
  };

  /* 情绪关怀本地流程 */
  const renderEmotionCare = (query, intent) => {
    clearArchiveHash();
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 760;
    const steps = [
      { title: '先做 3 分钟 4-7-8 放慢呼吸', detail: '吸气 4 秒、屏息 7 秒、缓缓呼气 8 秒，让紧绷的身体先缓下来。' },
      { title: '把脑子里打转的事写下 1 件最小行动', detail: '今晚不必解决明天的全部难题，写下明早起床后最先做的 1 件小事即可合眼。' },
      { title: '预约校心理中心（严格保密、不记入个人学籍档案）', detail: '点击下方可直接查看本校心理中心预约方式，或拨打全国公益热线 12356。' }
    ];
    container.innerHTML = `
      <div class="wc-workspace-panel" id="askResultPanel" data-route="emotion">
        <section class="article-sheet stack-md" id="askEmotionCard">
          <div class="row-between">
            <span class="caption-3 text-accent">${iconSvg('sparkles', 'sm')} ${esc(intent.label)} · 仅本机可见</span>
            <button type="button" class="btn quiet sm" id="askClearBtn">返回</button>
          </div>
          <h2 class="heading-3">先慢下来喘口气，焦虑和失眠不需要硬扛</h2>
          <p class="body-2 muted">这段记录只留在你的浏览器里，不会发到任何公开页面。如果压力已经持续超过两周或明显影响睡眠，约一次校心理中心一对一咨询往往比自己硬熬更有帮助。</p>
          ${buildStepsDisclosureHtml(steps, null, isMobile)}
          <div class="row-wrap pt-sm border-t">
            <button type="button" class="btn primary sm" id="emoCheckCenterBtn">查看本校心理中心预约方式</button>
            <button type="button" class="btn ghost sm" id="emoPrivacyBtn">心理咨询会记入档案吗</button>
          </div>
        </section>
      </div>
    `;
    container.querySelector('#askPickSampleSchoolBtn')?.addEventListener('click', () => {
      openSchoolSwitcherDialog((picked) => {
        if (picked) {
          executeAnswer(displayQ, { skipReverse: true, schoolOverride: picked, fromQuerySchool: false });
        }
      });
    });

    container.querySelector('#askClearBtn')?.addEventListener('click', () => { container.innerHTML = ''; bus.emit('search:focus'); });
    container.querySelector('#emoCheckCenterBtn')?.addEventListener('click', () => executeAnswer('心理中心怎么预约', { skipReverse: true }));
    container.querySelector('#emoPrivacyBtn')?.addEventListener('click', () => executeAnswer('心理咨询会被记入档案吗', { skipReverse: true }));
  };

  /* 跨校自然语言直接并排批注对比（原地拉取 2–3 所高校真库原文对照 + 一键导出对比批注图） */
  const renderMultiSchoolCompare = async (query, schools, topicRes) => {
    clearArchiveHash();
    const targetTopicNo = topicRes.topicNos[0] || (/(宿舍|寝室|住宿)/.test(query) ? 125 : (/(缓考)/.test(query) ? 42 : 44));
    const topicLabel = topicRes.matched[0]?.label || (targetTopicNo === 42 ? '缓考申请' : (targetTopicNo === 125 ? '换宿舍' : '四六级报名'));
    const pickedSchools = schools.slice(0, 3);

    container.innerHTML = `
      <div class="wc-workspace-panel" id="askResultPanel" data-route="compare">
        <section class="article-sheet stack-md" id="askCompareCard">
          <div class="article-meta-bar">
            <div class="meta-line">
              <span class="text-accent">${iconSvg('arrows-left-right', 'sm')} <strong>跨校并排批注对照</strong></span>
              <span class="meta-sep">·</span>
              <span>${esc(pickedSchools.join(' vs '))}</span>
              <span class="meta-sep">·</span>
              <span>${esc(topicLabel)}</span>
            </div>
            <button type="button" class="btn quiet sm" id="askClearBtn">换个问题</button>
          </div>
          <h2 class="heading-2">${esc(query)}</h2>
          <p class="caption-3">正在核对 ${esc(pickedSchools.join('、'))} 的官网公开原文…</p>
        </section>
      </div>
    `;
    container.querySelector('#askClearBtn')?.addEventListener('click', () => { container.innerHTML = ''; bus.emit('search:focus'); });

    let sliceRows = [];
    try {
      sliceRows = await fetchTopicSliceFast(targetTopicNo);
    } catch {}
    if (!container.isConnected) return;

    const items = pickedSchools.map(sch => {
      const hit = sliceRows.find(r => r.school === sch) || null;
      return { school: sch, row: hit };
    });
    const matchedCount = items.filter(x => x.row).length;

    container.innerHTML = `
      <div class="wc-workspace-panel" id="askResultPanel" data-route="compare">
        <section class="article-sheet stack-md" id="askCompareCard">
          <div class="article-meta-bar">
            <div class="meta-line">
              <span class="text-accent">${iconSvg('arrows-left-right', 'sm')} <strong>跨校并排批注对照</strong></span>
              <span class="meta-sep">·</span>
              <span>${esc(pickedSchools.join(' vs '))}</span>
              <span class="meta-sep">·</span>
              <span>${esc(topicLabel)}（已命中 ${matchedCount}/${pickedSchools.length} 校）</span>
            </div>
            <button type="button" class="btn quiet sm" id="askClearBtn">换个问题</button>
          </div>

          <h2 class="heading-2">${esc(query)}</h2>

          <div class="inline-compare-grid" style="--cmp-cols:${Math.max(2, items.length)};">
            ${items.map((it, idx) => {
              const r = it.row;
              if (!r) {
                return `
                  <article class="inline-compare-col is-missing">
                    <div class="row-between">
                      <strong class="title-3">${idx + 1}. ${esc(it.school)}</strong>
                      <span class="badge">暂未收录</span>
                    </div>
                    <p class="body-6 muted">公开条款库暂未收录「${esc(it.school)}」关于「${esc(topicLabel)}」的官方原文，这里不混入外校条款。</p>
                  </article>
                `;
              }
              const grade = normalizeGrade(r.effectiveGrade || r.grade);
              const gb = describeGradeBadge(r);
              const dom = extractDomain(r.source_url) || r.source_type || '学校官网';
              return `
                <article class="inline-compare-col">
                  <div class="row-between">
                    <strong class="title-3">${idx + 1}. ${esc(it.school)}</strong>
                    <span class="badge ${gb.cls || (grade === 'A' ? 'grade-a' : 'grade-b')}" title="${esc(gb.title)}">${esc(gb.text)}</span>
                  </div>
                  <p class="body-6">${esc(String(r.answer || '').slice(0, 240))}${String(r.answer || '').length > 240 ? '…' : ''}</p>
                  <div class="row-between pt-sm border-t">
                    <span class="caption-5 mono truncate">${esc(dom)}${r.source_date ? ` · ${esc(String(r.source_date).slice(0, 10))}` : ''}</span>
                    <div class="row-sm shrink-0">
                      <button type="button" class="btn link caption-4" data-cmp-open="${idx}">全文</button>
                      ${r.source_url ? `<a class="btn link caption-4" href="${esc(r.source_url)}" target="_blank" rel="noopener noreferrer">官网原文 ${iconSvg('arrow-up-right', 'xs')}</a>` : ''}
                    </div>
                  </div>
                </article>
              `;
            }).join('')}
          </div>

          <footer class="article-foot">
            <span class="caption-5">各校原文独立核对，绝不交叉混写</span>
            <div class="row-wrap">
              <button type="button" class="btn ghost sm" id="cmpShareCardBtn">${iconSvg('download', 'sm')} 生成对比批注图</button>
              <button type="button" class="btn primary sm" id="cmpGoDiffBtn">${iconSvg('layers', 'sm')} 看全部 114 题逐条对比</button>
              <button type="button" class="btn ghost sm" id="cmpGoMapBtn">${iconSvg('map', 'sm')} 在全国地图上看差异</button>
            </div>
          </footer>
        </section>
      </div>
    `;

    container.querySelector('#askClearBtn')?.addEventListener('click', () => { container.innerHTML = ''; bus.emit('search:focus'); });
    container.querySelectorAll('[data-cmp-open]').forEach(btn => {
      btn.addEventListener('click', () => {
        const hit = items[Number(btn.getAttribute('data-cmp-open'))]?.row;
        if (hit) openEvidenceInspector(hit);
      });
    });
    container.querySelector('#cmpShareCardBtn')?.addEventListener('click', async () => {
      try {
        showToast('正在生成高清对比批注图…', 'info', 2200);
        const { exportAnnotationShareCard } = await import('../lib/share-card.js');
        await exportAnnotationShareCard({
          mode: 'compare',
          title: query,
          topicLabel,
          items,
          filenameTag: `${pickedSchools.join('vs')}-${topicLabel}`
        });
      } catch (err) {
        showToast(err?.message || '生成批注图失败', 'error');
      }
    });
    container.querySelector('#cmpGoDiffBtn')?.addEventListener('click', () => {
      bus.emit('navigate', { view: 'discover', tab: 'diff', questionNo: targetTopicNo, schools: pickedSchools });
    });
    container.querySelector('#cmpGoMapBtn')?.addEventListener('click', () => {
      bus.emit('navigate', { view: 'discover', tab: 'map', query: String(targetTopicNo) });
    });
  };

  /* 网络异常卡 */
  const renderNetworkErrorCard = ({ query, school, topicHint, reason }) => {
    container.innerHTML = `
      <div class="wc-workspace-panel" id="askResultPanel" data-route="network-error">
        <section class="surface-paper stack-md">
          <div class="row-between">
            <div class="meta-line">
              <span class="text-danger">${iconSvg('warning', 'sm')} 网络连接异常</span>
              ${renderQuerySchoolText(school)}
            </div>
            <button type="button" class="btn quiet sm" id="askClearBtn">换个问题</button>
          </div>
          <h2 class="heading-3">暂时无法核对「${esc(school || '全国高校')} · ${esc(topicHint || query)}」</h2>
          <p class="body-2 muted">${esc(reason || '当前处于离线状态或请求超时，系统绝不编造离线答案，请恢复网络后重试。')}</p>
          <div class="row-wrap">
            <button type="button" class="btn primary sm" id="askRetryLiveBtn">重新查询</button>
            <button type="button" class="btn ghost sm" id="askGoArchiveBtn">看本机已保存的回答</button>
          </div>
        </section>
      </div>
    `;
    container.querySelector('#askPickSampleSchoolBtn')?.addEventListener('click', () => {
      openSchoolSwitcherDialog((picked) => {
        if (picked) {
          executeAnswer(displayQ, { skipReverse: true, schoolOverride: picked, fromQuerySchool: false });
        }
      });
    });

    container.querySelector('#askClearBtn')?.addEventListener('click', () => { container.innerHTML = ''; lastQuestion = ''; bus.emit('search:focus'); });
    container.querySelector('#askRetryLiveBtn')?.addEventListener('click', async () => {
      await loadAllHandbookAnswers(true).catch(() => {});
      executeAnswer(query, { ...lastOpts, skipReverse: true });
    });
    container.querySelector('#askGoArchiveBtn')?.addEventListener('click', () => bus.emit('navigate', { view: 'me' }));
  };

  /* 文章式结果页渲染器（同时用于实时结果与本机快照回放） */
  const renderArticleView = ({
    displayQ,
    displaySchoolTag,
    fromQuerySchool,
    topicLabel,
    leadText,
    steps,
    evidenceList,
    primaryRow,
    scheduleHit = null,
    onlyOneInSchool = false,
    isSampleSchool = false,
    archiveMeta = null,
    archiveId = '',
    viaText = '',
    allowFilterBar = true,
    onRequery = null
  }) => {
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 760;
    const primaryGrade = normalizeGrade(primaryRow?.effectiveGrade || primaryRow?.grade);
    const primaryBadge = describeGradeBadge(primaryRow);
    const topSources = (evidenceList || []).slice(0, 3);
    const extraSources = (evidenceList || []).slice(3, 6);

    const inlineCitesHtml = topSources.map((ev, i) => renderCitationMarker({
      index: i + 1,
      cardId: `res-cite-${i + 1}`,
      school: ev.school,
      title: ev.title,
      domain: extractDomain(ev.source_url) || ev.source_type || '学校官网',
      date: ev.source_date || '近期核验',
      snippet: ev.answer,
      sourceUrl: ev.source_url,
      rowId: ev.id
    })).join('');
    const cleanLead = normalizeLeadText(leadText);
    const citesGroupHtml = inlineCitesHtml ? `<span class="wc-cite-group">${inlineCitesHtml}</span>` : '';
    // 角标统一收进 nowrap 组，并与末句最后 8 个字绑定，绝不单独掉到下一行
    const leadTailLen = 8;
    const leadHtml = citesGroupHtml
      ? `${renderHighlightText(cleanLead.length > leadTailLen ? cleanLead.slice(0, -leadTailLen) : '')}<span class="article-lead-tail">${renderHighlightText(cleanLead.length > leadTailLen ? cleanLead.slice(-leadTailLen) : cleanLead)}${citesGroupHtml}</span>`
      : renderHighlightText(cleanLead);

    const chainHtml = renderEvidenceChainHtml({
      stepStates: buildResultEvidenceChainStates({
        school: isSampleSchool ? '' : displaySchoolTag,
        fromQuerySchool,
        topicLabel: topicLabel || primaryRow?.title || '',
        row: primaryRow,
        refused: false
      }),
      collapsible: true,
      expanded: false,
      summaryLabel: `已完成 5 步核验 · ${primaryBadge.text}`,
      idPrefix: archiveMeta ? 'archive-evc' : 'answer-evc'
    });

    container.innerHTML = `
      <div class="wc-workspace-panel" id="askResultPanel" data-route="${archiveMeta ? 'archive-replay' : 'answered'}" data-archive-id="${esc(archiveId)}" data-school="${esc(displaySchoolTag)}" data-topic-no="${esc(primaryRow?.question_no || '')}">
        <section class="article-sheet">
          <!-- 顶部极简一行面包屑元信息（告别 5 个彩色大徽章） -->
          <div class="article-meta-bar">
            <div class="meta-line min-w-0">
              ${renderQuerySchoolText(displaySchoolTag)}
              ${topicLabel ? `<span class="meta-sep">·</span><span>${esc(topicLabel)}</span>` : ''}
              ${primaryRow?.trafficLight && !primaryBadge.historical ? `<span class="meta-sep">·</span>${renderTrafficLight(primaryRow.trafficLight)}` : ''}
              ${primaryRow ? `<span class="meta-sep">·</span><span class="grade-badge ${primaryBadge.cls}" title="${esc(primaryBadge.title)}">${esc(primaryBadge.text)}</span>` : ''}
              ${archiveMeta ? `<span class="meta-sep">·</span><span class="text-accent">本机历史快照</span>` : ''}
            </div>
            <div class="row-sm shrink-0">
              ${archiveMeta ? `<button type="button" class="btn primary sm" id="askRequeryLiveBtn">重新联网核对</button>` : ''}
              <button type="button" class="btn ghost sm" id="askOpenMapBtn">${iconSvg('map', 'sm')} 比比其他学校</button>
              <button type="button" class="btn quiet sm" id="askClearBtn">换个问题</button>
            </div>
          </div>

          <!-- 左栏文章式答案 × 右栏页边批注 -->
          <div class="article-result-grid">
            <div class="article-main-col">
              <h2 class="heading-2">${esc(displayQ)}</h2>

              ${archiveMeta ? `
                <p class="caption-4">保存于 <span class="mono">${esc(formatDateTime(archiveMeta.updatedAt || archiveMeta.createdAt))}</span>，学校规定可能已更新。</p>
              ` : ''}

              ${isSampleSchool ? renderSampleSchoolNotice(displaySchoolTag) : ''}

              ${onlyOneInSchool ? `
                <p class="caption-3 text-accent">注：该校目前只找到 1 条对应出处，这里不混入外校规定。</p>
              ` : ''}

              <!-- 核心回答 + 句末朱砂引文角标 -->
              <p class="article-lead" id="aiTypewriterLead">${leadHtml}</p>
              <div id="askAiEnhanceBar" class="ask-ai-bar" hidden></div>

              ${renderScheduleHitBox(scheduleHit)}

              <!-- 编号步骤（无嵌套卡片，移动端可折叠） -->
              ${buildStepsDisclosureHtml(steps, primaryRow, isMobile)}

              <!-- 底部操作行 -->
              <footer class="article-foot">
                <span class="caption-5">${esc(viaText || '依据学校公开原文整理 · 已存入本机历史')}</span>
                <div class="row-wrap">
                  <button type="button" class="btn ghost sm" id="askShareCardBtn">${iconSvg('download', 'sm')} 生成批注图</button>
                  <button type="button" class="btn ghost sm" id="askCopyLinkBtn">${iconSvg('copy', 'sm')} 复制链接</button>
                  <button type="button" class="btn ghost sm" id="askSettleForumBtn">${iconSvg('plus', 'sm')} 存成学长经验</button>
                </div>
              </footer>
            </div>

            <!-- 右栏：页边批注 + 朱砂印章 -->
            <aside class="article-margin-col" aria-label="官网出处批注">
              <div class="article-margin-top">
                <div class="stack-xs min-w-0">
                  <span class="caption-3 text-primary"><strong>官网出处批注</strong></span>
                  <span class="caption-5">共找到 ${evidenceList.length} 条可核验规定</span>
                </div>
                ${renderSeal({
                  text: primaryBadge.historical ? '历史存档' : (primaryGrade === 'A' ? '官方核验' : '出处可查'),
                  sub: primaryRow?.source_date ? String(primaryRow.source_date).slice(0, 7) : '官网原文',
                  round: true,
                  stampAnim: !archiveMeta
                })}
              </div>

              <div class="stack-sm" id="articleMarginList">
                ${topSources.map((ev, i) => renderMarginNote({ index: i + 1, row: ev, active: i === 0 })).join('')}
              </div>

              ${extraSources.length ? `
                <details class="article-more-sources">
                  <summary class="btn link caption-4">展开其余 ${extraSources.length} 条相关出处</summary>
                  <div class="stack-sm mt-sm">
                    ${extraSources.map((ev, i) => renderMarginNote({ index: i + 4, row: ev })).join('')}
                  </div>
                </details>
              ` : ''}

              <div id="askInlineTraceSlot">${chainHtml}</div>
            </aside>
          </div>
        </section>

        ${allowFilterBar && evidenceList.length > 1 ? `
          <section class="stack-sm">
            <div class="row-between">
              <h3 class="heading-5">按条件筛看命中的出处（共 ${evidenceList.length} 条）</h3>
              <div class="row-wrap" role="group" aria-label="快捷筛选">
                ${[
                  ['officialOnly', '仅官网来源'],
                  ['semesterOnly', '仅本学期'],
                  ['hasLinkOnly', '仅带原文链接'],
                  ['gradeABOnly', '仅高可信']
                ].map(([key, label]) => `
                  <button type="button" class="wc-filter-chip" data-ws-filter="${key}" aria-pressed="${appState.filters[key] ? 'true' : 'false'}">${label}</button>
                `).join('')}
              </div>
            </div>
            <div class="handbook-grid" id="askEvidenceGrid">
              ${evidenceList.slice(0, 6).map(r => renderEvidenceCardHtml(r, { compact: true })).join('')}
            </div>
          </section>
        ` : ''}
      </div>
    `;

    wireEvidenceChainToggle(container.querySelector('#askInlineTraceSlot'));
    wireEvidenceCards(container.querySelector('#askEvidenceGrid'), evidenceList);

    // 绑定角标点击 → 高亮对应页边批注；悬浮预览由 wireCitationHovercards 处理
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

    // 页边批注里的「展开全文」直开抽屉
    container.querySelectorAll('.article-margin-col [data-open-inspector]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-open-inspector');
        const hit = evidenceList.find(r => String(r.id) === String(id));
        if (hit) openEvidenceInspector(hit);
      });
    });

    container.querySelectorAll('[data-ws-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-ws-filter');
        appState.filters[k] = !appState.filters[k];
        btn.setAttribute('aria-pressed', appState.filters[k] ? 'true' : 'false');
        bus.emit('filters:change', { ...appState.filters });
      });
    });

    container.querySelector('#askOpenMapBtn')?.addEventListener('click', () => {
      bus.emit('navigate', { view: 'discover', tab: 'map', query: String(primaryRow?.question_no || displayQ) });
    });

    container.querySelector('#askShareCardBtn')?.addEventListener('click', async () => {
      try {
        showToast('正在生成高清批注卡片图…', 'info', 2200);
        const { exportAnnotationShareCard } = await import('../lib/share-card.js');
        await exportAnnotationShareCard({
          mode: 'single',
          title: displayQ,
          school: displaySchoolTag,
          lead: leadText,
          steps,
          row: primaryRow,
          filenameTag: `${displaySchoolTag || '全国'}-${topicLabel || '校规'}`
        });
      } catch (err) {
        showToast(err?.message || '生成批注图失败', 'error');
      }
    });

    container.querySelector('#askCopyLinkBtn')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(window.location.href);
        showToast('已复制回放链接', 'success');
      } catch {
        showToast('请直接复制浏览器地址栏链接', 'info');
      }
    });

    container.querySelector('#askRequeryLiveBtn')?.addEventListener('click', () => {
      if (typeof onRequery === 'function') onRequery();
    });

    container.querySelector('#askSettleForumBtn')?.addEventListener('click', () => {
      bus.emit('navigate', {
        view: 'forum',
        draftTitle: displayQ,
        draftBody: (steps || []).map((s, i) => `${i + 1}. ${s.title}：${s.detail}`).join('\n') || leadText || '',
        draftSchool: displaySchoolTag || appState.school || '',
        draftSchoolFromQuery: Boolean(displaySchoolTag && (fromQuerySchool || displaySchoolTag !== appState.school)),
        draftType: 'guide'
      });
      showToast(`已带入「${displaySchoolTag || '全国通用'}」的整理内容`, 'success');
    });

    container.querySelector('#askPickSampleSchoolBtn')?.addEventListener('click', () => {
      openSchoolSwitcherDialog((picked) => {
        if (picked) {
          executeAnswer(displayQ, { skipReverse: true, schoolOverride: picked, fromQuerySchool: false });
        }
      });
    });

    container.querySelector('#askClearBtn')?.addEventListener('click', () => {
      container.innerHTML = '';
      lastQuestion = '';
      clearArchiveHash();
      bus.emit('search:focus');
    });
  };

  /* 历史快照离线回放 */
  const renderArchiveSnapshot = (item) => {
    if (!item || !item.q) return false;
    lastQuestion = item.q;

    if (item.refused) {
      container.innerHTML = renderRefusalCardHtml({
        query: item.q,
        school: item.school || '',
        fromQuerySchool: Boolean(item.school),
        topicLabel: item.topicLabel || '',
        isOffline: false,
        archiveMeta: item
      });
      wireEvidenceChainToggle(container.querySelector('#askRefusalChainSlot'));
      container.querySelector('#askPickSampleSchoolBtn')?.addEventListener('click', () => {
      openSchoolSwitcherDialog((picked) => {
        if (picked) {
          executeAnswer(displayQ, { skipReverse: true, schoolOverride: picked, fromQuerySchool: false });
        }
      });
    });

    container.querySelector('#askClearBtn')?.addEventListener('click', () => {
        container.innerHTML = '';
        lastQuestion = '';
        clearArchiveHash();
        bus.emit('search:focus');
      });
      container.querySelector('#askRequeryLiveBtn')?.addEventListener('click', () => executeAnswer(item.q, { skipReverse: true }));
      container.querySelector('#askSettleForumBtn')?.addEventListener('click', () => {
        const draftBody = [
          `已核查学校：${item.school || '全国高校'}`,
          `已核查议题：${item.topicLabel || item.q}`,
          '已查可靠出处：0 条（未检索到官网公开规定）',
          '希望本校同学补充：最新书面口径、办理窗口或官网通知链接。'
        ].join('\n');
        bus.emit('navigate', {
          view: 'forum',
          draftTitle: item.q,
          draftBody,
          draftSchool: item.school || appState.school || '',
          draftSchoolFromQuery: Boolean(item.school),
          draftType: 'help'
        });
      });
      container.querySelector('#askOpenMapBtn')?.addEventListener('click', () => {
        bus.emit('navigate', { view: 'discover', tab: 'map', query: '44' });
      });
      return true;
    }

    const ans = item.answer && typeof item.answer === 'object' ? item.answer : { lead: String(item.answer || ''), steps: [] };
    const evList = Array.isArray(item.evidence) ? item.evidence : [];
    const primaryEv = evList[0] || null;

    renderArticleView({
      displayQ: item.q,
      displaySchoolTag: item.school || primaryEv?.school || '',
      fromQuerySchool: Boolean(item.school),
      topicLabel: item.topicLabel || primaryEv?.title || '',
      leadText: ans.lead || item.summary || '',
      steps: ans.steps || [],
      evidenceList: evList,
      primaryRow: primaryEv,
      archiveMeta: item,
      archiveId: item.id,
      viaText: '本机离线快照 · 无需联网即可回看',
      allowFilterBar: false,
      onRequery: () => executeAnswer(item.q, { skipReverse: true })
    });
    return true;
  };

  /* 反向提问卡片 */
  const renderReverseAskCard = (rev, intent) => {
    const hotSchools = ['清华大学', '北京大学', '华南农业大学', '浙江大学', '湖南文理学院', '复旦大学', '武汉大学', '中山大学'];
    const answers = { school: rev.prefillSchool || '', grade: '', college: '' };
    const needAskSchool = !rev.schoolLockedFromQuery;
    const choiceQs = (rev.questions || []).filter(q => q.type === 'choice');
    const confirmCount = (needAskSchool ? 1 : 0) + choiceQs.length;

    container.innerHTML = `
      <div class="wc-workspace-panel" id="askResultPanel" data-route="reverse-ask">
        <section class="reverse-ask-card" id="reverseAskBox">
          <header class="row-between">
            <div class="meta-line">
              <span class="text-accent"><strong>补充一下你的情况</strong></span>
              <span>· 各校细则不同，选准学校更省时间</span>
              ${rev.schoolLockedFromQuery ? `<span class="badge grade-a" id="revLockedSchoolBadge">已识别：${esc(rev.prefillSchool)}</span>` : ''}
            </div>
            <button type="button" class="btn quiet sm" id="revSkipBtn">直接查结果</button>
          </header>

          <div>
            <h3 class="heading-4">查「${esc(rev.originalQuery)}」前，先确认 ${confirmCount || '一'} 件事</h3>
            <p class="body-6 muted mt-xs">${esc(rev.reason)}</p>
          </div>

          <div class="reverse-q-group">
            <label class="title-4" for="revSchoolInput">
              ${needAskSchool ? '1. 你在哪所学校？' : '已自动锁定学校（可直接修改）'}
            </label>
            <input id="revSchoolInput" class="field" list="revSchoolDatalist" value="${esc(answers.school)}" placeholder="例如：清华大学 / 浙江大学 / 华南农业大学">
            <datalist id="revSchoolDatalist">
              ${hotSchools.map(s => `<option value="${esc(s)}"></option>`).join('')}
            </datalist>
            ${needAskSchool ? `
              <div class="reverse-choice-row" id="revHotSchools">
                ${hotSchools.map(s => `<button type="button" class="choice-pill ${answers.school === s ? 'selected' : ''}" data-rev-school="${esc(s)}">${esc(s)}</button>`).join('')}
              </div>
            ` : ''}
          </div>

          ${choiceQs.map((q, idx) => `
            <div class="reverse-q-group">
              <div class="title-4">${needAskSchool ? idx + 2 : idx + 1}. ${esc(q.label)}</div>
              <div class="reverse-choice-row">
                ${q.options.map(opt => `
                  <button type="button" class="choice-pill" data-rev-key="${esc(q.key)}" data-rev-val="${esc(opt)}">${esc(opt)}</button>
                `).join('')}
              </div>
            </div>
          `).join('')}

          <div class="row-between pt-sm border-t">
            <span class="caption-5" id="revStatusHint">确认后立刻匹配该校公开原文</span>
            <button type="button" class="btn primary" id="revConfirmBtn">${iconSvg('arrow-right', 'sm')} 查本校规定</button>
          </div>
        </section>
      </div>
    `;

    getSchoolPickerList().then(schools => {
      const dl = container.querySelector('#revSchoolDatalist');
      if (dl && schools.length) {
        dl.innerHTML = schools.map(s => `<option value="${esc(s.school)}">${esc(s.city)}</option>`).join('');
      }
    }).catch(() => {});

    const schoolInput = container.querySelector('#revSchoolInput');
    schoolInput.addEventListener('input', () => {
      answers.school = schoolInput.value.trim();
      container.querySelectorAll('[data-rev-school]').forEach(b => b.classList.toggle('selected', b.getAttribute('data-rev-school') === answers.school));
    });
    container.querySelectorAll('[data-rev-school]').forEach(btn => {
      btn.addEventListener('click', () => {
        answers.school = btn.getAttribute('data-rev-school');
        schoolInput.value = answers.school;
        container.querySelectorAll('[data-rev-school]').forEach(b => b.classList.toggle('selected', b === btn));
      });
    });
    container.querySelectorAll('[data-rev-key]').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-rev-key');
        const v = btn.getAttribute('data-rev-val');
        answers[k] = v;
        container.querySelectorAll(`[data-rev-key="${k}"]`).forEach(b => b.classList.toggle('selected', b === btn));
      });
    });
    container.querySelector('#revSkipBtn').addEventListener('click', () => {
      executeAnswer(rev.originalQuery, {
        skipReverse: true,
        schoolOverride: answers.school || rev.prefillSchool || '',
        fromQuerySchool: rev.schoolLockedFromQuery
      });
    });
    container.querySelector('#revConfirmBtn').addEventListener('click', () => {
      answers.school = schoolInput.value.trim();
      if (answers.school && !rev.schoolLockedFromQuery && !appState.school) {
        setGlobalSchool(answers.school);
      }
      const clarified = buildClarifiedQuery(rev.originalQuery, answers);
      executeAnswer(clarified.searchQuery, {
        skipReverse: true,
        displayQuery: clarified.displayQuery,
        schoolOverride: clarified.school,
        fromQuerySchool: rev.schoolLockedFromQuery,
        gradeContext: clarified.grade,
        collegeContext: clarified.college
      });
    });
  };

  /* 1) 基于真库官网原文的即时精准结构化整理（0 延迟秒出，绝不错位、绝不与导语重复） */
  function buildGroundedDraft(matchedRows, opts = {}) {
    const top = matchedRows[0];
    const rawAnswer = String(top.answer || '').replace(/\r\n/g, '\n').trim();

    // 优先按句号/问号/感叹号/换行切分完整句（保留「申请基本条件：A；B；C」内部分号不打散）
    let chunks = rawAnswer
      .split(/(?<=[。！？])|\n+/)
      .map(s => s.trim())
      .filter(s => s.length >= 4);

    // 若整段不含句号或第一句用分号拼接了「主管部门；政策依据」，只拆不含冒号的纯分号复合句
    const refined = [];
    for (const c of chunks) {
      if (!c.includes('：') && !c.includes(':') && /[；;]/.test(c)) {
        const sub = c.split(/[；;]+/).map(x => x.trim()).filter(x => x.length >= 6);
        if (sub.length > 1) {
          refined.push(...sub);
          continue;
        }
      }
      refined.push(c);
    }
    chunks = refined.slice(0, 4);

    const stepTitleFor = (text, idx, used) => {
      // 优先提取原文官方小标题（如「申请基本条件：...」「办理流程：...」）
      const colonMatch = text.match(/^([\u4e00-\u9fa5A-Za-z0-9]{2,10})[：:]/);
      if (colonMatch) {
        const rawHead = colonMatch[1].trim();
        if (rawHead && !used.has(rawHead)) return rawHead;
      }
      const rules = [
        [/(申请条件|基本条件|报名条件|报考资格|报名资格|准入条件|门槛|绩点|成绩要求|全日制|已满一学期|限报|资格)/, '申请条件与资格'],
        [/(材料|证件|证明|照片|复印件|表格|盖章|成绩单|申请表)/, '准备申请材料'],
        [/(系统|教务网|平台|网站|入口|线上|网报|登录|提交申请|填报)/, '办理入口与流程'],
        [/(截止|报名时间|申请时间|考试时间|工作日|春季学期|秋季学期|每学年|每学期|\d+月|\d+日|窗口期|起止|前完成)/, '关注时间节点'],
        [/(考核|笔试|面试|遴选|审核|审批|公示|录取)/, '考核与审核环节'],
        [/(费用|缴费|收费|\d+元)/, '费用说明'],
        [/(统筹|负责|教务处|本科生院|招生办公室|学籍科|学生处|学院|辅导员|宿管|联系|咨询|电话)/, '主管部门与咨询'],
        [/(依据|办法|规定|条例|通知|实施细则|适用范围|适用对象)/, '政策依据与范围']
      ];
      for (const [re, title] of rules) {
        if (re.test(text) && !used.has(title)) return title;
      }
      // 兜底：优先取句首完整短语作小标题，避免在词语或数字中间硬截断
      const lead = String(text || '').replace(/^[，。；：、\s]+/, '');
      const parts = lead
        .split(/[，。；;！？!?、\n：:]/)
        .map(x => x.replace(/[，。；;！？!?、：:\s]+$/, '').trim())
        .filter(x => x.length >= 4);
      let clause = parts[0] || lead.replace(/[，。；;！？!?、：:\s]+$/, '').trim();
      if (clause.length > 24) {
        const shorter = clause.split(/[，。；;！？!?、\s]/).map(x => x.trim()).find(x => x.length >= 4 && x.length <= 24);
        clause = shorter || clause.slice(0, 24).replace(/[，。；;！？!?、：:\s]+$/, '');
      }
      if (clause && !used.has(clause)) return clause;
      return '';
    };

    const usedTitles = new Set();
    const steps = chunks.map((s, idx) => {
      const title = stepTitleFor(s, idx, usedTitles);
      usedTitles.add(title);
      // 若原文以「标题：」开头且已抽作步骤标题，正文去掉重复前缀更干净
      let detail = s;
      if (detail.startsWith(`${title}：`) || detail.startsWith(`${title}:`)) {
        detail = detail.slice(title.length + 1).trim();
      }
      detail = detail + (/[。！？]$/.test(detail) ? '' : '。');
      return {
        title,
        detail,
        grade: top.effectiveGrade
      };
    });

    if (!steps.length) {
      steps.push({ title: '核对本校官网原文', detail: rawAnswer || '请查看右侧学校官网原文。', grade: top.effectiveGrade });
    } else if (top.caveat && steps.length < 4) {
      steps.push({ title: '适用边界与复核', detail: String(top.caveat), grade: top.effectiveGrade });
    }

    // 导语浓缩出处与核心概要，避免与第 1 步一字不差重复
    const sourceBrief = top.source_type ? `依据「${top.source_type}」` : '依据学校官网公开文件';
    const dateBrief = top.source_date ? `（${top.source_date}）` : '';
    const gradeBrief = opts.gradeContext ? ` · ${opts.gradeContext}` : '';
    const lead = `已为你核对 ${top.school}「${top.title}」${gradeBrief}：${sourceBrief}${dateBrief}整理出以下 ${steps.length} 项关键口径，右侧可直接打开官网原文复核。`;

    return {
      lead,
      steps,
      via: 'evidence-grounded',
      model: 'evidence-grounded'
    };
  }

  /* 2) 后台 AI 精炼增强（不阻塞首屏阅读；20 秒超时，失败显式提示并支持重试） */
  async function fetchAiEnhancement(query, matchedRows, opts = {}) {
    const proxyUrl = window.WC_AI_PROXY_URL || '';
    const isLocalPreview = typeof window !== 'undefined' && /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);
    if (!proxyUrl || isLocalPreview || navigator.onLine === false || !matchedRows.length) {
      return { ok: false, skipped: true };
    }

    const basis = matchedRows.slice(0, 3).map(r => `[${r.school}·${r.effectiveGrade}级·${r.source_date || ''}] ${String(r.answer || '').slice(0, 320)}`).join('\n');
    const safeQuery = window.WCCore?.maskPII ? window.WCCore.maskPII(query) : query;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (window.WCCore?.getDeviceId) {
        try { headers['x-wc-device'] = String(window.WCCore.getDeviceId() || ''); } catch {}
      }
      const res = await fetch(proxyUrl, {
        method: 'POST',
        signal: ctrl.signal,
        headers,
        body: JSON.stringify({
          messages: [
            {
              role: 'system',
              content: '你是 WisdomCampus 校园规定助手。只根据提供的高校公开原文给出克制、精准、分步的中文解答，不编造未核实数字，导语与第 1 步不要重复。输出纯 JSON：{"lead":"一句核心结论(<=55字)","steps":[{"title":"精确步骤标题","detail":"具体做法","grade":"A或B或C"}]}'
            },
            {
              role: 'user',
              content: `学生背景：${opts.schoolOverride || appState.school || '全国高校'} ${opts.gradeContext || ''} ${opts.collegeContext || ''}\n问题：${safeQuery}\n站内依据：\n${basis}`
            }
          ],
          temperature: 0.2
        })
      });
      if (!res.ok) {
        let serverMsg = '';
        try {
          const errJson = await res.json();
          if (errJson?.error) serverMsg = String(errJson.error);
        } catch {}
        const reasonText = res.status === 429
          ? '今日 AI 补答次数已用完，可明天再试；上方官网条款与证据链不受影响。'
          : `AI 补答服务返回异常（${res.status}）${serverMsg ? `：${serverMsg}` : ''}`;
        return { ok: false, reason: 'http', status: res.status, message: reasonText };
      }
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content || data?.content || '';
      const m = String(content).match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        if (parsed.lead && Array.isArray(parsed.steps) && parsed.steps.length) {
          return { ok: true, ...parsed, via: 'ai-proxy', model: data?.model || 'glm-4-flash' };
        }
      }
      return { ok: false, reason: 'parse', message: 'AI 返回内容格式异常，未采用未经核对的内容' };
    } catch (err) {
      if (err?.name === 'AbortError') {
        return { ok: false, reason: 'timeout', message: 'AI 响应超时（已等待 20 秒），可点击重试；上方官网条款与证据链仍可正常核对。' };
      }
      return { ok: false, reason: 'network', message: `AI 补答暂时不可用：${err?.message || '网络波动'}，可点击重试；上方官网条款仍可正常核对。` };
    } finally {
      clearTimeout(timer);
    }
  }

  /* AI 补答状态条：失败时保留官方证据链并给出明显的重试入口 */
  const renderAiEnhanceBar = ({ status = 'hidden', message = '', onRetry = null } = {}) => {
    const bar = container.querySelector('#askAiEnhanceBar');
    if (!bar) return;
    if (status === 'hidden') {
      bar.hidden = true;
      bar.className = 'ask-ai-bar';
      bar.innerHTML = '';
      return;
    }
    bar.hidden = false;
    bar.className = `ask-ai-bar is-${status}`;
    if (status === 'pending') {
      bar.innerHTML = `<span class="caption-4 text-accent">${iconSvg('sparkles', 'sm')} AI 正在基于官网原文补充要点（最长约 20 秒，不阻塞上方阅读）…</span>`;
      return;
    }
    bar.innerHTML = `
      <span class="caption-4">${esc(message || 'AI 补答暂时不可用')} 上方官网条款与 5 步证据链不受影响。</span>
      <button type="button" class="btn ghost sm" id="askAiRetryBtn">${iconSvg('sparkles', 'sm')} 重新生成 AI 补答</button>
    `;
    bar.querySelector('#askAiRetryBtn')?.addEventListener('click', () => {
      if (typeof onRetry === 'function') onRetry();
    });
  };

  /* 主检索链路 */
  const executeAnswer = async (query, opts = {}) => {
    const cleanQ = String(query || '').trim();
    if (!cleanQ) return;
    lastQuestion = cleanQ;
    lastOpts = opts;
    const mySeq = ++activeRequestSeq;

    const intent = classifyIntent(cleanQ);
    if (intent.id === 'crisis') { renderSafetyShield(cleanQ, intent); return; }
    if (intent.id === 'emotion') { renderEmotionCare(cleanQ, intent); return; }

    const schoolHit = detectSchools(cleanQ);
    const topicRes = detectTopics(schoolHit.strippedText || cleanQ);
    if (schoolHit.isMultiSchool) {
      await renderMultiSchoolCompare(cleanQ, schoolHit.schools, topicRes);
      return;
    }

    const fromQuerySchool = Boolean(schoolHit.singleSchool) || Boolean(opts.fromQuerySchool);
    const activeSchool = schoolHit.singleSchool || opts.schoolOverride || appState.school || '';
    const demoSnap = findDemoSnapshot(cleanQ, activeSchool);

    if (schoolHit.singleSchool && !opts.skipReverse && schoolHit.singleSchool !== appState.school) {
      showToast(`已按你的问题查询 ${schoolHit.singleSchool}`, 'info', 2800);
    }

    // 本地预置快照直接给出完整答案，不再被反向提问卡截断
    if (!opts.skipReverse && !topicRes.unsupportedTopic && !demoSnap) {
      const rev = matchReverseAsk(cleanQ, activeSchool, false, { detectedSchool: schoolHit.singleSchool });
      if (rev) {
        renderReverseAskCard(rev, intent);
        return;
      }
    }

    const topicHint = topicRes.unsupportedTopic?.label || topicRes.matched[0]?.label || (schoolHit.strippedText || cleanQ).slice(0, 20);
    if (typeof navigator !== 'undefined' && navigator.onLine === false && !demoSnap) {
      renderNetworkErrorCard({
        query: opts.displayQuery || cleanQ,
        school: activeSchool,
        topicHint,
        reason: '当前浏览器离线，无法联网核对高校规定。你可以在「我的」查看已保存的历史记录。'
      });
      return;
    }

    let slowTimer = null;
    if (!demoSnap) {
      container.innerHTML = `
        <div class="wc-workspace-panel" id="askLoadingPanel">
          <div class="ask-progress-banner" id="askProgressBanner" role="status" aria-live="polite">
            <span id="askProgressText">正在核对：<strong>${esc(activeSchool || '全国高校')}</strong> · ${esc(topicHint)}</span>
            <button type="button" class="btn quiet sm" id="askCancelLoadingBtn">换个问题</button>
          </div>
          ${renderAnnotatedSkeleton('article')}
        </div>
      `;
      container.querySelector('#askCancelLoadingBtn')?.addEventListener('click', () => {
        activeRequestSeq += 1;
        container.innerHTML = '';
        lastQuestion = '';
        bus.emit('search:focus');
      });

      slowTimer = setTimeout(() => {
        if (mySeq !== activeRequestSeq) return;
        const txtEl = container.querySelector('#askProgressText');
        if (txtEl) {
          txtEl.innerHTML = `正在逐条比对 <strong>${esc(activeSchool || '全国高校')}</strong> · ${esc(topicHint)} 的官网公开原文…`;
        }
      }, 8000);
    }

    try {
      let scheduleHit = null;
      if (window.WCMetabolism && typeof window.WCMetabolism.matchSchedules === 'function') {
        const schHits = window.WCMetabolism.matchSchedules(cleanQ);
        if (schHits && schHits.length) scheduleHit = schHits[0];
      }

      let matched;
      if (demoSnap) {
        // 本地真实快照秒开，后台继续同步云端最新条款
        matched = demoSnap.rows;
        if (appState.dbStatus !== 'live') loadAllHandbookAnswers().catch(() => {});
      } else {
        matched = await searchHandbookAnswers(cleanQ, {
          school: activeSchool,
          topicNos: topicRes.topicNos.length ? topicRes.topicNos : null,
          unsupportedTopic: topicRes.unsupportedTopic,
          excludeGradeD: true,
          filters: appState.filters,
          limit: 8
        });
      }

      if (mySeq !== activeRequestSeq) { clearTimeout(slowTimer); return; }

      if (!matched.length && appState.dbStatus === 'offline') {
        clearTimeout(slowTimer);
        renderNetworkErrorCard({
          query: opts.displayQuery || cleanQ,
          school: activeSchool,
          topicHint,
          reason: appState.dbError || '网络连接中断，恢复网络后可重新核对。'
        });
        return;
      }

      if (!matched.length && !(scheduleHit && intent.id === 'time')) {
        clearTimeout(slowTimer);
        recordAnonymousQueryStat({
          school: activeSchool || null,
          topicNo: topicRes.topicNos[0] || null,
          refused: true
        });
        const topicLabel = topicRes.unsupportedTopic?.label || topicRes.matched[0]?.label || '';
        const displayQ = opts.displayQuery || cleanQ;
        const refusalBody = `已核查「${activeSchool || '全国高校'}」关于「${topicLabel || '当前问题'}」的公开规定，暂未找到可核验的官网原文。`;

        const savedArchive = window.WCLiving?.recordProblem
          ? window.WCLiving.recordProblem(displayQ, `未查到公开出处（${activeSchool || '全国范围'}）`, {
              school: activeSchool,
              refused: true,
              topicLabel,
              answer: { lead: refusalBody, steps: [] },
              evidence: [],
              confidence: null,
              model: 'refusal-grounded'
            })
          : null;
        if (savedArchive?.id) syncArchiveHash(savedArchive.id);

        container.innerHTML = renderRefusalCardHtml({
          query: displayQ,
          school: activeSchool,
          fromQuerySchool,
          topicLabel,
          isOffline: appState.dbStatus === 'offline'
        });
        wireEvidenceChainToggle(container.querySelector('#askRefusalChainSlot'));
        container.querySelector('#askPickSampleSchoolBtn')?.addEventListener('click', () => {
      openSchoolSwitcherDialog((picked) => {
        if (picked) {
          executeAnswer(displayQ, { skipReverse: true, schoolOverride: picked, fromQuerySchool: false });
        }
      });
    });

    container.querySelector('#askClearBtn')?.addEventListener('click', () => {
          container.innerHTML = '';
          lastQuestion = '';
          clearArchiveHash();
          bus.emit('search:focus');
        });
        container.querySelector('#askRetryDbBtn')?.addEventListener('click', async () => {
          await loadAllHandbookAnswers(true);
          executeAnswer(cleanQ, { ...opts, skipReverse: true });
        });
        container.querySelector('#askSettleForumBtn')?.addEventListener('click', () => {
          const draftBody = [
            `已核查学校：${activeSchool || '全国高校（未指定单校）'}`,
            `问题类型：${intent.label}${topicLabel ? ` · ${topicLabel}` : ''}`,
            '已查公开出处：0 条（暂未找到官网明文规定）',
            '想请本校同学补充：当前学期的实际要求、办理窗口或官方公告链接。'
          ].join('\n');
          bus.emit('navigate', {
            view: 'forum',
            draftTitle: displayQ,
            draftBody,
            draftSchool: activeSchool || appState.school || '',
            draftSchoolFromQuery: Boolean(activeSchool && fromQuerySchool),
            draftType: 'help'
          });
          showToast('已把核查范围带到「问学长」发帖窗口', 'success');
        });
        container.querySelector('#askOpenMapBtn')?.addEventListener('click', () => {
          bus.emit('navigate', { view: 'discover', tab: 'map', query: '44' });
        });
        return;
      }

      if (!matched.length && scheduleHit && intent.id === 'time') {
        clearTimeout(slowTimer);
        const displayQ = opts.displayQuery || cleanQ;
        const savedArchive = window.WCLiving?.recordProblem
          ? window.WCLiving.recordProblem(displayQ, `服务时间：${scheduleHit.name}`, {
              school: activeSchool,
              refused: false,
              topicLabel: scheduleHit.catLabel || '校园服务时间',
              answer: {
                lead: `${scheduleHit.name}：${scheduleHit.hours}（位置：${scheduleHit.location}）`,
                steps: [{ title: scheduleHit.is_demo ? '通用参考时间' : '本校实测时间', detail: scheduleHit.note || '', grade: 'C' }]
              },
              evidence: [],
              confidence: null,
              model: 'schedule-template'
            })
          : null;
        if (savedArchive?.id) syncArchiveHash(savedArchive.id);

        container.innerHTML = `
          <div class="wc-workspace-panel" id="askResultPanel" data-route="schedule">
            <section class="article-sheet stack-md">
              <div class="row-between">
                <div class="meta-line">
                  <span class="text-accent">${iconSvg('clock', 'sm')} 校园服务时间</span>
                  ${renderQuerySchoolText(activeSchool)}
                </div>
                <button type="button" class="btn quiet sm" id="askClearBtn">换个问题</button>
              </div>
              <h2 class="heading-3">${esc(displayQ)}</h2>
              ${renderScheduleHitBox(scheduleHit)}
            </section>
          </div>
        `;
        container.querySelector('#askPickSampleSchoolBtn')?.addEventListener('click', () => {
      openSchoolSwitcherDialog((picked) => {
        if (picked) {
          executeAnswer(displayQ, { skipReverse: true, schoolOverride: picked, fromQuerySchool: false });
        }
      });
    });

    container.querySelector('#askClearBtn')?.addEventListener('click', () => {
          container.innerHTML = '';
          lastQuestion = '';
          clearArchiveHash();
          bus.emit('search:focus');
        });
        return;
      }

      if (matched[0]) recordQuestionHeat(matched[0].category);
      recordAnonymousQueryStat({
        school: activeSchool || matched[0]?.school || null,
        topicNo: matched[0]?.question_no || topicRes.topicNos[0] || null,
        refused: false
      });

      // 真库原文立即秒出，彻底告别 9 秒 AI 代理等待卡顿
      const groundedDraft = buildGroundedDraft(matched, { ...opts, schoolOverride: activeSchool });
      clearTimeout(slowTimer);
      if (mySeq !== activeRequestSeq) return;

      const primaryRow = matched[0];
      const displayQ = opts.displayQuery || cleanQ;
      const onlyOneInSchool = Boolean(activeSchool) && matched.length === 1;
      const displaySchoolTag = activeSchool || primaryRow.school || '';
      const isSampleSchool = !activeSchool && Boolean(primaryRow.school);

      const savedArchive = window.WCLiving?.recordProblem
        ? window.WCLiving.recordProblem(displayQ, primaryRow.title || intent.label, {
            school: displaySchoolTag,
            refused: false,
            topicLabel: topicRes.matched[0]?.label || primaryRow.title || '',
            answer: { lead: groundedDraft.lead || '', steps: groundedDraft.steps || [] },
            evidence: matched.slice(0, 6),
            confidence: primaryRow.trustScore || null,
            model: groundedDraft.model
          })
        : null;
      if (savedArchive?.id) syncArchiveHash(savedArchive.id);

      const baseRenderPayload = {
        displayQ,
        displaySchoolTag,
        fromQuerySchool,
        topicLabel: topicRes.matched[0]?.label || primaryRow.title || '',
        leadText: groundedDraft.lead || '',
        steps: groundedDraft.steps || [],
        evidenceList: matched,
        primaryRow,
        scheduleHit,
        onlyOneInSchool,
        isSampleSchool,
        archiveId: savedArchive?.id || '',
        viaText: demoSnap
          ? '本地真实快照秒开 · 后台正在与云端同步最新条款'
          : '直接摘录自学校官网公开原文 · 已保存至本机历史',
        allowFilterBar: true
      };
      renderArticleView(baseRenderPayload);

      // 后台请求 AI 精炼要点：成功则平滑升级；超时/失败显式提示并保留重试按钮，不影响官方证据链
      const triggerAiEnhance = () => {
        renderAiEnhanceBar({ status: 'pending' });
        fetchAiEnhancement(cleanQ, matched, { ...opts, schoolOverride: activeSchool }).then((aiRes) => {
          if (mySeq !== activeRequestSeq || !container.isConnected) return;
          if (!aiRes || aiRes.skipped) {
            renderAiEnhanceBar({ status: 'hidden' });
            return;
          }
          if (aiRes.ok) {
            const panel = container.querySelector('#askResultPanel[data-route="answered"]');
            if (!panel) return;
            renderArticleView({
              ...baseRenderPayload,
              leadText: aiRes.lead || groundedDraft.lead,
              steps: aiRes.steps || groundedDraft.steps,
              viaText: '依据本校官网公开原文 AI 提炼 · 已保存至本机历史'
            });
            renderAiEnhanceBar({ status: 'hidden' });
            return;
          }
          renderAiEnhanceBar({ status: 'error', message: aiRes.message, onRetry: triggerAiEnhance });
        }).catch((err) => {
          if (mySeq !== activeRequestSeq || !container.isConnected) return;
          renderAiEnhanceBar({
            status: 'error',
            message: `AI 补答暂时不可用：${err?.message || '网络波动'}，可点击重试。`,
            onRetry: triggerAiEnhance
          });
        });
      };
      triggerAiEnhance();
    } catch (err) {
      clearTimeout(slowTimer);
      if (mySeq !== activeRequestSeq) return;
      renderNetworkErrorCard({
        query: opts.displayQuery || cleanQ,
        school: activeSchool,
        topicHint,
        reason: err?.message || '查询过程中遇到网络异常，请检查网络后重试。'
      });
    }
  };

  const replayArchive = (archiveId) => {
    const rec = window.WCLiving?.getProblemById ? window.WCLiving.getProblemById(archiveId) : null;
    if (!rec) return false;
    if (rec.answer || rec.refused) {
      syncArchiveHash(rec.id);
      return renderArchiveSnapshot(rec);
    }
    executeAnswer(rec.q, { skipReverse: true });
    return true;
  };

  // 仅当问答页仍挂载在文档中时才响应筛选变化，避免离开 #ask 后误触发 history.replaceState 把 URL 改回 #ask
  const offFilters = bus.on('filters:change', () => {
    if (!container.isConnected || appState.view !== 'ask') return;
    if (lastQuestion && container.querySelector('#askResultPanel[data-route="answered"]')) {
      executeAnswer(lastQuestion, { ...lastOpts, skipReverse: true });
    }
  });

  const destroy = () => {
    try { offFilters(); } catch {}
    activeRequestSeq += 1;
    lastQuestion = '';
  };

  return { ask: executeAnswer, replayArchive, destroy };
}
