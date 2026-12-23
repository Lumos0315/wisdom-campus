import { appState, bus, esc } from '../lib/bus.js';
import { fetchTopicSliceFast, getActiveAnswers, getSchoolCompletenessList, getTitleByNo, isHandbookCacheLive, loadAllHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { describeSourceLink, describeSourceUnit, extractDomain, renderAnnotatedSkeleton, renderHighlightText } from './annotation-ui.js';
import { copyTextWithToast, renderEmptyState, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
import { renderTrafficLight } from './traffic-light.js';
const FAST_DIFF_TOPICS = [44, 14, 42, 74, 125, 236, 238];
export function extractDimension(text, kind) {
  const s = String(text || '');
  if (kind === 'numbers') {
    const out = [];
    const add = (v) => { if (v && !out.includes(v)) out.push(v); };
    const numRe = /(?:\d+(?:\.\d+)?\s*(?:元|%|分|学分|天|周|小时|个工作日|次|门|学年)|零门槛|免费|不限)/g;
    (s.match(numRe) || []).forEach(add);
    const negRe = /(校内一般不组织|不组织|不开放|不允许|不设|未设|暂不组织|暂不开放|不开设|不受理)(?:\s*([A-Za-z0-9\-—（）()]{2,12}|[\u4e00-\u9fa5]{2,10}))?/g;
    let m;
    while ((m = negRe.exec(s)) !== null) {
      const verb = m[1];
      const obj = String(m[2] || '').trim();
      const start = s.lastIndexOf('。', m.index) + 1;
      const endIdx = s.indexOf('。', m.index);
      const clause = s.slice(start, endIdx === -1 ? s.length : endIdx + 1);
      let scope = '';
      if (/口试|CET-?SET/i.test(clause)) scope = '口试(CET-SET)';
      else if (/笔试|CET-?[46]/i.test(clause)) scope = '笔试(CET-4/6)';
      else if (/补考/.test(clause)) scope = '补考';
      else if (/重修/.test(clause)) scope = '重修';
      const objRedundant = obj && scope && scope.replace(/[()\-/A-Za-z0-9]/g, '').includes(obj.replace(/[()\-/A-Za-z0-9]/g, ''));
      if (scope) add(`${scope}：${verb}${obj && !objRedundant ? ` ${obj}` : ''}`);
      else if (obj) add(`${obj}：${verb}`);
    }
    return out.length ? out.slice(0, 4).join(' / ') : '原文未列明具体数字';
  }
  if (kind === 'portal') { const matches = s.match(/(?:教务系统|教务处|学生处|学工系统|宿管|辅导员|学院教务办|cet-bm\.neea\.edu\.cn|小程序|服务大厅|研究生院|校医院)/g); return matches ? Array.from(new Set(matches)).slice(0, 4).join(' → ') : '按本校院系/官网通知办理'; }
  if (kind === 'deadline') {
    const matches = s.match(/(?:考前\s*\d+[^，。；]{0,6}|开考前|每年\s*\d{1,2}月|\d{1,2}月\d{1,2}日|第\s*\d+\s*周|开学第[^，。；]{0,6}|\d+\s*个工作日|春季学期|秋季学期|截止[^，。；]{0,10})/g);
    return matches ? Array.from(new Set(matches)).slice(0, 3).join(' / ') : '原文未注具体截止节点';
  }
  if (kind === 'redline') {
    const hits = s.split(/[。！？；\n]/).map(x => x.trim()).filter(x => /(?:严禁|禁止|不得|不允许|一票否决|取消.*资格|纪律处分|按旷考|按结业|不予)/.test(x));
    return hits.length ? hits[0].slice(0, 42) + (hits[0].length > 42 ? '…' : '') : '未见硬性禁止性措辞';
  }
  return s;
}
export function computeDiffDivergenceScore(compareItems = []) {
  const valid = (Array.isArray(compareItems) ? compareItems : []).filter(x => x && x.row);
  const dimKeys = ['numbers', 'portal', 'deadline', 'redline'];
  if (valid.length < 2) return { score: 0, divergentKeys: [], totalDims: dimKeys.length, summary: '至少选择 2 所已收录高校方可计算差异度' };
  const divergentKeys = [];
  for (const k of dimKeys) {
    const vals = new Set(valid.map(x => extractDimension(x.row.answer, k)));
    if (vals.size > 1) divergentKeys.push(k);
  }
  const score = Math.round((divergentKeys.length / dimKeys.length) * 100);
  const summary = divergentKeys.length === 0
    ? '核心 4 维口径基本一致，细节请核对原文'
    : `4 个核心维度中有 ${divergentKeys.length} 维存在明显分歧`;
  return { score, divergentKeys, totalDims: dimKeys.length, summary };
}
export function mountPolicyDiffStudio(container, initial = {}) {
  if (!container) return () => {};
  let selectedTopicNo = Number(initial.questionNo) || 44;
  let diffOnly = false;
  let disposed = false;
  let renderSeq = 0;
  let pickedSchools = Array.isArray(initial.schools) && initial.schools.length >= 2
    ? initial.schools.slice(0, 3)
    : ['清华大学', '浙江大学', '湖南文理学院'];
  const render = async () => {
    const mySeq = ++renderSeq;
    if (appState.dbStatus === 'offline') {
      container.innerHTML = renderEmptyState({
        icon: 'warning',
        title: '离线状态下无法逐条对比',
        desc: '断网时不编造对照条目，恢复网络后点击重试即可。',
        actionLabel: '重新连接',
        actionId: 'diffRetryBtn'
      });
      container.querySelector('#diffRetryBtn')?.addEventListener('click', async () => { await loadAllHandbookAnswers(true); render(); });
      return;
    }
    if (!container.querySelector('#policyDiffHeading')) { container.innerHTML = renderAnnotatedSkeleton('article'); }
    let topics = [];
    let topicRows = [];
    let schoolsMeta = [];
    const loadFullIndex = async () => {
      const [allRows, meta] = await Promise.all([getActiveAnswers(''), getSchoolCompletenessList()]);
      schoolsMeta = meta;
      const tMap = new Map();
      allRows.forEach(r => {
        const no = Number(r.question_no);
        if (!tMap.has(no)) tMap.set(no, { no, title: r.title, count: 0 });
        tMap.get(no).count += 1;
      });
      topics = Array.from(tMap.values()).sort((a, b) => b.count - a.count);
      if (!tMap.has(selectedTopicNo) && topics[0]) selectedTopicNo = topics[0].no;
      topicRows = allRows.filter(r => Number(r.question_no) === selectedTopicNo);
    };
    if (isHandbookCacheLive()) {
      await loadFullIndex();
    } else {
      topicRows = await fetchTopicSliceFast(selectedTopicNo);
      if (!topicRows.length) await loadFullIndex();
      else {
        topics = Array.from(new Set([selectedTopicNo, ...FAST_DIFF_TOPICS])).map(no => ({ no, title: getTitleByNo(no), count: no === selectedTopicNo ? topicRows.length : 0 }));
        schoolsMeta = topicRows.map(r => ({ school: r.school }));
      }
    }
    if (mySeq !== renderSeq || disposed || !container.isConnected) return;
    const topicMap = new Map(topics.map(t => [t.no, t]));
    const bySchool = new Map(topicRows.map(r => [r.school, r]));
    const availableSchoolNames = topicRows.map(r => r.school);
    pickedSchools = pickedSchools.map((sch, idx) => {
      if (bySchool.has(sch)) return sch;
      return availableSchoolNames.find(n => !pickedSchools.includes(n)) || availableSchoolNames[idx] || sch;
    });
    const compareItems = pickedSchools.map(sch => ({ school: sch, row: bySchool.get(sch) || null }));
    const divergence = computeDiffDivergenceScore(compareItems);
    const numDivergent = divergence.divergentKeys.includes('numbers');
    const portalDivergent = divergence.divergentKeys.includes('portal');
    const deadlineDivergent = divergence.divergentKeys.includes('deadline');
    const redlineDivergent = divergence.divergentKeys.includes('redline');
    const curTopic = topicMap.get(selectedTopicNo);
    const showDim = (key, isDiv) => !diffOnly || !divergence.divergentKeys.length || isDiv;
    container.innerHTML = `
      <div class="stack-md"><section class="wc-card stack-sm"><div class="row-between"><div><div class="row-sm"><h2 class="heading-4" id="policyDiffHeading" data-anchor>多校规定逐条对比</h2><span class="badge ${divergence.score >= 50 ? 'accent' : ''}">各校差异度 ${divergence.score}%</span></div><p class="caption-3 mt-xs">从 ${topics.length} 个常见校园问题中任选 1 项与 2–3 所学校，荧光高亮标出各校不同之处（${esc(divergence.summary)}）。</p></div><div class="row-wrap diff-toolbar"><button type="button" class="wc-filter-chip" id="diffOnlyBtn" aria-pressed="${diffOnly ? 'true' : 'false'}">仅看有分歧维度</button>${appState.school ? `<button type="button" class="btn ghost sm" id="diffAddMySchoolBtn">置入本校</button>` : ''}<button type="button" class="btn ghost sm" id="diffSwapBtn">${iconSvg('arrows-left-right', 'xs')} 轮换顺序</button><button type="button" class="btn ghost sm" id="diffShareCardBtn">${iconSvg('download', 'sm')} 生成对比图</button><button type="button" class="btn ghost sm" id="diffCopyBtn">${iconSvg('copy', 'sm')} 复制摘要</button></div>
          </div><div class="diff-controls-grid"><div><label class="caption-5" for="diffTopicSel">选择问题</label> <select id="diffTopicSel" class="field mt-xs">
                ${topics.map(t => `<option value="${t.no}" ${t.no === selectedTopicNo ? 'selected' : ''}>${esc(t.title)}${t.count ? `（${t.count} 校）` : ''}</option>`).join('')}
              </select></div>
            ${pickedSchools.map((sch, idx) => `
              <div><label class="caption-5" for="diffSch${idx}">学校 ${idx + 1}</label> <select id="diffSch${idx}" class="field mt-xs" data-diff-slot="${idx}">
                  ${schoolsMeta.map(s => `
                    <option value="${esc(s.school)}" ${s.school === sch ? 'selected' : ''}>
                      ${esc(s.school)}${bySchool.has(s.school) ? '' : '（未收录此题）'}
                    </option>
                  `).join('')}
                </select></div>
            `).join('')}
          </div></section><div class="diff-columns">
          ${compareItems.map(({ school, row }) => {
            if (!row) {
              return `
                <article class="diff-col-card"><div class="row-between"><strong class="title-2">${esc(school)}</strong> <span class="caption-5">暂未收录</span> </div><p class="body-6 muted">暂未收录「${esc(school)}」关于「${esc(curTopic?.title || '')}」的公开规定，可在上方切换其他学校。</p></article>
              `;
            }
            const nums = extractDimension(row.answer, 'numbers');
            const portals = extractDimension(row.answer, 'portal');
            const deadlines = extractDimension(row.answer, 'deadline');
            const redlines = extractDimension(row.answer, 'redline');
            const dom = extractDomain(row.source_url) || row.source_type || '学校官网';
            const unit = describeSourceUnit(row.source_url, row.school) || dom;
            const srcLink = describeSourceLink(row);
            return `
              <article class="diff-col-card"><header class="row-between"><div><strong class="title-2">${esc(row.school)}</strong> <div class="caption-5 mt-xs">${esc(row.city || '')} · ${esc(row.source_date || '近期核验')}</div></div>
                  ${renderTrafficLight(row.trafficLight)}
                </header>${showDim('numbers', numDivergent) ? `<div class="diff-field-box ${numDivergent ? 'is-divergent' : ''}"><span class="caption-5">${numDivergent ? '门槛与数字 · 各校不同' : '门槛与数字'}</span>
                  <strong class="title-4">${numDivergent ? `<mark class="wc-hl is-diff">${esc(nums)}</mark>` : esc(nums)}</strong>
                </div>` : ''}${showDim('portal', portalDivergent) ? `<div class="diff-field-box ${portalDivergent ? 'is-divergent' : ''}"><span class="caption-5">${portalDivergent ? '办理入口 · 路径不同' : '办理入口'}</span>
                  <span class="caption-3 text-primary">${portalDivergent ? `<mark class="wc-hl is-diff">${esc(portals)}</mark>` : esc(portals)}</span>
                </div>` : ''}${showDim('deadline', deadlineDivergent) ? `<div class="diff-field-box ${deadlineDivergent ? 'is-divergent' : ''}"><span class="caption-5">${deadlineDivergent ? '时间与节点 · 各校不同' : '时间与节点'}</span>
                  <span class="caption-3 text-primary">${deadlineDivergent ? `<mark class="wc-hl is-diff">${esc(deadlines)}</mark>` : esc(deadlines)}</span>
                </div>` : ''}${showDim('redline', redlineDivergent) ? `<div class="diff-field-box ${redlineDivergent ? 'is-divergent' : ''}"><span class="caption-5">${redlineDivergent ? '禁止与红线 · 各校不同' : '禁止与红线'}</span>
                  <span class="caption-3 text-primary">${redlineDivergent ? `<mark class="wc-hl is-diff">${esc(redlines)}</mark>` : esc(redlines)}</span>
                </div>` : ''}<div class="stack-xs"><span class="caption-5">官网原文摘录</span> <p class="body-6 muted" style="white-space:pre-line;">${renderHighlightText(row.answer, { diff: true })}</p></div>
                ${row.caveat ? `<div class="ev-card-caveat"><strong>适用范围：</strong>${esc(row.caveat)}</div>` : ''}
                <footer class="row-between mt-auto pt-sm border-t"><span class="caption-5 mono truncate" title="${esc(dom)}">${esc(unit)}</span> <div class="row-sm shrink-0"><button type="button" class="btn link caption-4" data-diff-inspect="${esc(row.id)}">看全文</button>
                    ${srcLink ? `<a class="btn link caption-4" href="${esc(srcLink.href)}" target="_blank" rel="noopener noreferrer" title="${esc(srcLink.title)}">${esc(srcLink.short)} ${iconSvg('arrow-up-right', 'sm')}</a>` : ''}
                  </div></footer></article>
            `;
          }).join('')}
        </div></div>
    `;
    container.querySelector('#diffTopicSel')?.addEventListener('change', (e) => { selectedTopicNo = Number(e.target.value); render(); });
    container.querySelector('#diffOnlyBtn')?.addEventListener('click', () => { diffOnly = !diffOnly; render(); });
    container.querySelector('#diffSwapBtn')?.addEventListener('click', () => {
      if (pickedSchools.length >= 2) { pickedSchools = [...pickedSchools.slice(1), pickedSchools[0]]; render(); }
    });
    container.querySelector('#diffAddMySchoolBtn')?.addEventListener('click', () => {
      if (appState.school) {
        pickedSchools = [appState.school, ...pickedSchools.filter(s => s !== appState.school)].slice(0, pickedSchools.length);
        render();
      }
    });
    container.querySelectorAll('[data-diff-slot]').forEach(sel => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.getAttribute('data-diff-slot'));
        pickedSchools[idx] = sel.value;
        render();
      });
    });
    container.querySelectorAll('[data-diff-inspect]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-diff-inspect');
        const found = compareItems.find(x => x.row && String(x.row.id) === id)?.row;
        if (found) openEvidenceInspector(found);
      });
    });
    container.querySelector('#diffShareCardBtn')?.addEventListener('click', async () => {
      try {
        showToast('正在生成多校对比批注图…', 'info', 2200);
        const { exportAnnotationShareCard } = await import('../lib/share-card.js');
        await exportAnnotationShareCard({ mode: 'compare', title: `${pickedSchools.join(' vs ')} · ${curTopic?.title || '校规对比'}`, topicLabel: curTopic?.title || '多校逐条对比', items: compareItems, filenameTag: `${pickedSchools.join('vs')}-对比` });
      } catch (err) { showToast(err?.message || '生成批注图失败', 'error'); }
    });
    container.querySelector('#diffCopyBtn')?.addEventListener('click', () => {
      const lines = [`【WisdomCampus 多校规定对比】${curTopic?.title || ''}`, ...compareItems.map(({ school, row }) => {
        if (!row) return `- ${school}：暂未收录`;
        const safeUrl = /^https?:\/\//i.test(String(row.source_url || '').trim()) ? String(row.source_url).trim() : '';
        return `- ${school}（${row.source_date || '近期'}）：${String(row.answer || '').slice(0, 140)}${safeUrl ? ` ${safeUrl}` : ''}`;
      })];
      copyTextWithToast(lines.join('\n'), '已复制对比摘要', '复制失败，请检查剪贴板权限');
    });
  };
  const offReady = bus.on('db:ready', () => { if (!disposed && container.isConnected) render(); });
  render();
  return () => { disposed = true; renderSeq += 1; offReady(); };
}
