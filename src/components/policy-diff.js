/* ==========================================================================
   WisdomCampus · 任意 2–3 校规定逐条对比 (policy-diff.js)
   - 保留 id="policyDiffHeading" 护栏
   - 差异点以荧光笔高亮标出，清爽左右对照，告别嵌套卡片堆叠
   ========================================================================== */

import { appState, bus, esc } from '../lib/bus.js';
import { fetchTopicSliceFast, getActiveAnswers, getSchoolCompletenessList, getTitleByNo, isHandbookCacheLive, loadAllHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { describeSourceLink, describeSourceUnit, extractDomain, renderAnnotatedSkeleton, renderHighlightText } from './annotation-ui.js';
import { renderEmptyState, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-drawer.js';
import { renderTrafficLight } from './traffic-light.js';

const FAST_DIFF_TOPICS = [44, 14, 42, 74, 125, 236, 238];

function extractDimension(text, kind) {
  const s = String(text || '');
  if (kind === 'numbers') {
    const out = [];
    const add = (v) => { if (v && !out.includes(v)) out.push(v); };
    const numRe = /(?:\d+(?:\.\d+)?\s*(?:元|%|分|学分|天|周|小时|个工作日|次|门|学年)|零门槛|免费|不限)/g;
    (s.match(numRe) || []).forEach(add);
    // 否定限定必须与具体对象绑定（例如「口试(CET-SET)：校内一般不组织」），绝不输出裸「不组织」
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
  if (kind === 'portal') {
    const matches = s.match(/(?:教务系统|教务处|学生处|学工系统|宿管|辅导员|学院教务办|cet-bm\.neea\.edu\.cn|小程序|服务大厅|研究生院|校医院)/g);
    return matches ? Array.from(new Set(matches)).slice(0, 4).join(' → ') : '按本校院系/官网通知办理';
  }
  return s;
}

export function mountPolicyDiffStudio(container, initial = {}) {
  if (!container) return () => {};

  let selectedTopicNo = Number(initial.questionNo) || 44;
  let pickedSchools = Array.isArray(initial.schools) && initial.schools.length >= 2
    ? initial.schools.slice(0, 3)
    : ['清华大学', '浙江大学', '湖南文理学院'];

  const render = async () => {
    if (appState.dbStatus === 'offline') {
      container.innerHTML = renderEmptyState({
        icon: 'warning',
        title: '离线状态下无法逐条对比',
        desc: '断网时不编造对照条目，恢复网络后点击重试即可。',
        actionLabel: '重新连接',
        actionId: 'diffRetryBtn'
      });
      container.querySelector('#diffRetryBtn')?.addEventListener('click', async () => {
        await loadAllHandbookAnswers(true);
        render();
      });
      return;
    }

    if (!container.querySelector('#policyDiffHeading')) {
      container.innerHTML = renderAnnotatedSkeleton('article');
    }

    let topics = [];
    let topicRows = [];
    let schoolsMeta = [];

    if (isHandbookCacheLive()) {
      const [allRows, meta] = await Promise.all([
        getActiveAnswers(''),
        getSchoolCompletenessList()
      ]);
      schoolsMeta = meta;
      const topicMap = new Map();
      allRows.forEach(r => {
        const no = Number(r.question_no);
        if (!topicMap.has(no)) topicMap.set(no, { no, title: r.title, count: 0 });
        topicMap.get(no).count += 1;
      });
      topics = Array.from(topicMap.values()).sort((a, b) => b.count - a.count);
      if (!topicMap.has(selectedTopicNo) && topics[0]) selectedTopicNo = topics[0].no;
      topicRows = allRows.filter(r => Number(r.question_no) === selectedTopicNo);
    } else {
      // 全量同步中：直连单议题快查切片（< 400ms 秒开三校逐条对比，全量就绪后自动升级完整题库）
      topicRows = await fetchTopicSliceFast(selectedTopicNo);
      if (!topicRows.length) {
        const [allRows, meta] = await Promise.all([
          getActiveAnswers(''),
          getSchoolCompletenessList()
        ]);
        schoolsMeta = meta;
        const topicMap = new Map();
        allRows.forEach(r => {
          const no = Number(r.question_no);
          if (!topicMap.has(no)) topicMap.set(no, { no, title: r.title, count: 0 });
          topicMap.get(no).count += 1;
        });
        topics = Array.from(topicMap.values()).sort((a, b) => b.count - a.count);
        if (!topicMap.has(selectedTopicNo) && topics[0]) selectedTopicNo = topics[0].no;
        topicRows = allRows.filter(r => Number(r.question_no) === selectedTopicNo);
      } else {
        const presetNos = Array.from(new Set([selectedTopicNo, ...FAST_DIFF_TOPICS]));
        topics = presetNos.map(no => ({
          no,
          title: getTitleByNo(no),
          count: no === selectedTopicNo ? topicRows.length : 0
        }));
        schoolsMeta = topicRows.map(r => ({ school: r.school }));
      }
    }

    const topicMap = new Map(topics.map(t => [t.no, t]));
    const bySchool = new Map(topicRows.map(r => [r.school, r]));
    const availableSchoolNames = topicRows.map(r => r.school);

    pickedSchools = pickedSchools.map((sch, idx) => {
      if (bySchool.has(sch)) return sch;
      return availableSchoolNames.find(n => !pickedSchools.includes(n)) || availableSchoolNames[idx] || sch;
    });

    const compareItems = pickedSchools.map(sch => ({
      school: sch,
      row: bySchool.get(sch) || null
    }));

    const numSet = new Set(compareItems.filter(x => x.row).map(x => extractDimension(x.row.answer, 'numbers')));
    const portalSet = new Set(compareItems.filter(x => x.row).map(x => extractDimension(x.row.answer, 'portal')));
    const numDivergent = numSet.size > 1;
    const portalDivergent = portalSet.size > 1;
    const curTopic = topicMap.get(selectedTopicNo);

    container.innerHTML = `
      <div class="stack-md">
        <section class="wc-card stack-sm">
          <div class="row-between">
            <div>
              <h2 class="heading-4" id="policyDiffHeading" data-anchor>多校规定逐条对比</h2>
              <p class="caption-3 mt-xs">从 ${topics.length} 个常见校园问题中任选 1 项与 2–3 所学校，荧光高亮标出各校不同之处。</p>
            </div>
            <button type="button" class="btn ghost sm" id="diffCopyBtn">${iconSvg('copy', 'sm')} 复制对比摘要</button>
          </div>

          <div class="diff-controls-grid">
            <div>
              <label class="caption-5" for="diffTopicSel">选择问题</label>
              <select id="diffTopicSel" class="field mt-xs">
                ${topics.map(t => `<option value="${t.no}" ${t.no === selectedTopicNo ? 'selected' : ''}>${esc(t.title)}${t.count ? `（${t.count} 校）` : ''}</option>`).join('')}
              </select>
            </div>
            ${pickedSchools.map((sch, idx) => `
              <div>
                <label class="caption-5" for="diffSch${idx}">学校 ${idx + 1}</label>
                <select id="diffSch${idx}" class="field mt-xs" data-diff-slot="${idx}">
                  ${schoolsMeta.map(s => `
                    <option value="${esc(s.school)}" ${s.school === sch ? 'selected' : ''}>
                      ${esc(s.school)}${bySchool.has(s.school) ? '' : '（未收录此题）'}
                    </option>
                  `).join('')}
                </select>
              </div>
            `).join('')}
          </div>
        </section>

        <div class="diff-columns">
          ${compareItems.map(({ school, row }) => {
            if (!row) {
              return `
                <article class="diff-col-card">
                  <div class="row-between">
                    <strong class="title-2">${esc(school)}</strong>
                    <span class="caption-5">暂未收录</span>
                  </div>
                  <p class="body-6 muted">暂未收录「${esc(school)}」关于「${esc(curTopic?.title || '')}」的公开规定，可在上方切换其他学校。</p>
                </article>
              `;
            }
            const nums = extractDimension(row.answer, 'numbers');
            const portals = extractDimension(row.answer, 'portal');
            const dom = extractDomain(row.source_url) || row.source_type || '学校官网';
            const unit = describeSourceUnit(row.source_url, row.school) || dom;
            const srcLink = describeSourceLink(row);

            return `
              <article class="diff-col-card">
                <header class="row-between">
                  <div>
                    <strong class="title-2">${esc(row.school)}</strong>
                    <div class="caption-5 mt-xs">${esc(row.city || '')} · ${esc(row.source_date || '近期核验')}</div>
                  </div>
                  ${renderTrafficLight(row.trafficLight)}
                </header>

                <div class="diff-field-box ${numDivergent ? 'is-divergent' : ''}">
                  <span class="caption-5">${numDivergent ? '门槛与数字 · 各校不同' : '门槛与数字'}</span>
                  <strong class="title-4">${numDivergent ? `<mark class="wc-hl is-diff">${esc(nums)}</mark>` : esc(nums)}</strong>
                </div>

                <div class="diff-field-box ${portalDivergent ? 'is-divergent' : ''}">
                  <span class="caption-5">${portalDivergent ? '办理入口 · 路径不同' : '办理入口'}</span>
                  <span class="caption-3 text-primary">${portalDivergent ? `<mark class="wc-hl is-diff">${esc(portals)}</mark>` : esc(portals)}</span>
                </div>

                <div class="stack-xs">
                  <span class="caption-5">官网原文摘录</span>
                  <p class="body-6 muted" style="white-space:pre-line;">${renderHighlightText(row.answer, { diff: true })}</p>
                </div>

                ${row.caveat ? `<div class="ev-card-caveat"><strong>适用范围：</strong>${esc(row.caveat)}</div>` : ''}

                <footer class="row-between mt-auto pt-sm border-t">
                  <span class="caption-5 mono truncate" title="${esc(dom)}">${esc(unit)}</span>
                  <div class="row-sm shrink-0">
                    <button type="button" class="btn link caption-4" data-diff-inspect="${esc(row.id)}">看全文</button>
                    ${srcLink ? `<a class="btn link caption-4" href="${esc(srcLink.href)}" target="_blank" rel="noopener noreferrer" title="${esc(srcLink.title)}">${esc(srcLink.short)} ${iconSvg('arrow-up-right', 'sm')}</a>` : ''}
                  </div>
                </footer>
              </article>
            `;
          }).join('')}
        </div>
      </div>
    `;

    container.querySelector('#diffTopicSel')?.addEventListener('change', (e) => {
      selectedTopicNo = Number(e.target.value);
      render();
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
    container.querySelector('#diffCopyBtn')?.addEventListener('click', async () => {
      const lines = [`【WisdomCampus 多校规定对比】${curTopic?.title || ''}`];
      compareItems.forEach(({ school, row }) => {
        if (!row) lines.push(`- ${school}：暂未收录`);
        else lines.push(`- ${school}（${row.source_date || '近期'}）：${String(row.answer || '').slice(0, 140)} ${row.source_url || ''}`);
      });
      try {
        await navigator.clipboard.writeText(lines.join('\n'));
        showToast('已复制对比摘要', 'success');
      } catch {
        showToast('复制失败，请检查剪贴板权限', 'error');
      }
    });
  };

  const offReady = bus.on('db:ready', () => {
    if (container.isConnected) render();
  });
  render();
  return () => offReady();
}
