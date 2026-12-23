import { appState, esc } from '../lib/bus.js';
import { downloadBlobFile, sanitizeFilename } from '../lib/format-utils.js';
import { computeClauseSentenceDiff } from '../lib/handbook-analytics.js';
import { getTimelineVersions, getTopicSchoolCounts } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { renderHighlightText } from './annotation-ui.js';
import { renderEmptyState, showToast } from './feedback.js';
const TIMELINE_TOPICS = [
  { no: 44, label: '四六级报名' },
  { no: 74, label: '夏令营申请' },
  { no: 42, label: '缓考申请' },
  { no: 125, label: '换宿舍' },
  { no: 14, label: '转专业' },
  { no: 1, label: '新生报到材料' }
];
export function formatTimelineMarkdown(dataset) {
  if (!dataset || !Array.isArray(dataset.nodes) || !dataset.nodes.length) return '';
  const lines = [
    `# ${dataset.title || '校园规定'} · 历年公开文件演变`,
    `> 范围：${dataset.school || '全国高校'} ｜ ${dataset.note || '全部节点均来自真实公开文件'}`,
    ''
  ];
  dataset.nodes.forEach((n, idx) => {
    lines.push(`## ${idx + 1}. ${n.version || n.year || '实录'} · ${n.school || ''}${n.date ? `（${n.date}）` : ''}${n.isCurrent ? ' [当前版本]' : ''}`);
    if (n.diffNote) lines.push(`- 节点说明：${n.diffNote}`);
    if (n.fullAnswer) lines.push('', String(n.fullAnswer).slice(0, 360) + (String(n.fullAnswer).length > 360 ? '…' : ''));
    if (idx > 0 && dataset.nodes[idx - 1]?.fullAnswer && n.fullAnswer) {
      const diff = computeClauseSentenceDiff(dataset.nodes[idx - 1].fullAnswer, n.fullAnswer);
      if (diff.added.length || diff.removed.length) {
        lines.push('', `> 与上一节点句级变动率：${diff.changeRate}%`);
        diff.added.slice(0, 2).forEach(s => lines.push(`> + ${s}`));
        diff.removed.slice(0, 2).forEach(s => lines.push(`> - ${s}`));
      }
    }
    const safeUrl = /^https?:\/\//i.test(String(n.sourceUrl || '').trim()) ? String(n.sourceUrl).trim() : '';
    if (safeUrl) lines.push('', `- 官网原文：${safeUrl}`);
    lines.push('');
  });
  return lines.join('\n').trim();
}
export function mountTimeline(container, initialNo = 44, initialSchool = '') {
  if (!container) return () => {};
  let currentNo = Number(initialNo) || 44;
  let scopeMode = initialSchool ? 'school' : 'all';
  let targetSchool = initialSchool || appState.school || '';
  let dataset = null;
  let activeIdx = 0;
  let loadSeq = 0;
  container.innerHTML = `
    <div class="stack-md"><div class="wc-card stack-sm"><div class="row-between"><div><h2 class="heading-4" id="timelineHeading" data-anchor>历年公开文件变化</h2><p class="caption-3 mt-xs" id="tlSubNote">按各校官网文件的实际发布年份整理，绝不虚构历史版本。</p></div><div class="row-wrap"><button type="button" class="btn ghost sm" id="tlExportMdBtn">${iconSvg('download', 'xs')} 导出演变 .md</button><div class="seg" role="tablist">
            <button type="button" class="${scopeMode === 'all' ? 'on' : ''}" data-tl-scope="all">全国多校</button> <button type="button" class="${scopeMode === 'school' ? 'on' : ''}" data-tl-scope="school" ${targetSchool ? '' : 'disabled'}>
              ${targetSchool ? `仅看 ${esc(targetSchool)}` : '先选学校'}
            </button> </div></div></div><div class="row-wrap" id="tlTopicBar">
          ${TIMELINE_TOPICS.map(t => `
            <button type="button" class="wc-filter-chip" data-tl-no="${t.no}" aria-pressed="${t.no === currentNo ? 'true' : 'false'}">${esc(t.label)}</button>
          `).join('')}
        </div></div><div class="timeline-track" id="tlTrack" role="tablist" aria-label="年份节点"></div><div id="tlSnapshotBox"></div></div>
  `;
  const trackEl = container.querySelector('#tlTrack');
  const snapBox = container.querySelector('#tlSnapshotBox');
  const subNote = container.querySelector('#tlSubNote');
  const renderSnapshot = (overrideRow = null) => {
    if (!dataset || !dataset.nodes.length) {
      snapBox.innerHTML = renderEmptyState({
        icon: 'git-commit',
        title: '暂无按年份归档的记录',
        desc: dataset?.note || '当前离线或该议题暂无带发布日期的官网公告。'
      });
      return;
    }
    const node = dataset.nodes[activeIdx] || dataset.nodes[dataset.nodes.length - 1];
    const shownSchool = overrideRow ? overrideRow.school : node.school;
    const shownDate = overrideRow ? overrideRow.source_date : node.date;
    const shownAnswer = overrideRow ? overrideRow.answer : node.fullAnswer;
    const shownSourceType = overrideRow ? overrideRow.source_type : node.sourceType;
    const rawSourceUrl = overrideRow ? overrideRow.source_url : node.sourceUrl;
    const shownSourceUrl = /^https?:\/\//i.test(String(rawSourceUrl || '').trim()) ? String(rawSourceUrl).trim() : '';
    const shownCaveat = overrideRow ? overrideRow.caveat : node.caveat;
    const prevNode = activeIdx > 0 ? dataset.nodes[activeIdx - 1] : null;
    const diffRes = (prevNode && prevNode.fullAnswer && shownAnswer)
      ? computeClauseSentenceDiff(prevNode.fullAnswer, shownAnswer)
      : null;
    const diffHtml = (diffRes && (diffRes.added.length || diffRes.removed.length))
      ? `<div class="tl-diff-box stack-xs">
          <div class="row-between"><strong class="caption-3 text-primary">与「${esc(prevNode.version)}」句级对比</strong><span class="badge ${diffRes.changeRate >= 50 ? 'accent' : ''}">变动率 ${diffRes.changeRate}%</span></div>
          ${diffRes.added.slice(0, 3).map(s => `<div class="tl-diff-add caption-4">+ ${esc(s)}</div>`).join('')}
          ${diffRes.removed.slice(0, 3).map(s => `<div class="tl-diff-del caption-4">- ${esc(s)}</div>`).join('')}
        </div>`
      : '';
    snapBox.innerHTML = `
      <section class="surface-paper stack-sm"><div class="row-between"><div class="meta-line"><span class="badge ${node.isCurrent ? 'accent' : ''}">${esc(node.version)}</span> <strong class="text-primary">${esc(shownSchool)}</strong> <span class="meta-sep">·</span> <span class="mono">${esc(shownDate)}</span> </div><span class="caption-4">${esc(node.diffNote)}</span> </div>
        ${Array.isArray(node.peerSchools) && node.peerSchools.length > 1 ? `
          <div class="row-wrap"><span class="caption-5">同年收录学校：</span>
            ${node.peerSchools.map((p, pIdx) => `
              <button type="button" class="wc-filter-chip" data-peer-idx="${pIdx}" aria-pressed="${p.school === shownSchool ? 'true' : 'false'}">
                ${esc(p.school)}
              </button>
            `).join('')}
          </div>
        ` : ''}
        <h3 class="heading-4">${esc(dataset.title)}</h3><p class="ev-card-body">${renderHighlightText(shownAnswer)}</p>
        ${diffHtml}
        ${shownCaveat ? `<p class="ev-card-caveat"><strong>适用范围：</strong>${esc(shownCaveat)}</p>` : ''}
        <div class="row-between pt-sm border-t"><span class="caption-4">来源：${esc(shownSourceType || '学校官方公告')}</span>
          ${shownSourceUrl ? `<a class="btn primary sm" href="${esc(shownSourceUrl)}" target="_blank" rel="noopener noreferrer">查看官网原文 ${iconSvg('arrow-up-right', 'sm')}</a>` : ''}
        </div></section>
    `;
    snapBox.querySelectorAll('[data-peer-idx]').forEach(btn => {
      btn.addEventListener('click', () => { const p = node.peerSchools[Number(btn.getAttribute('data-peer-idx'))]; if (p?.row) renderSnapshot(p.row); });
    });
  };
  const renderTrack = () => {
    if (!dataset || !dataset.nodes.length) { trackEl.innerHTML = ''; return; }
    trackEl.innerHTML = dataset.nodes.map((n, idx) => `
      <button type="button" class="timeline-node ${idx === activeIdx ? 'is-selected' : ''}" data-tl-idx="${idx}" role="tab" aria-selected="${idx === activeIdx ? 'true' : 'false'}"><div class="timeline-node-top"><span class="badge ${n.isCurrent ? 'accent' : ''}">${esc(n.version)}</span> <span class="caption-5 tabular">${n.countInYear} 校</span> </div>
        <strong class="title-4">${esc(n.school)}</strong> <span class="caption-5 mono">${esc(n.date)}</span> </button>
    `).join('');
    trackEl.querySelectorAll('[data-tl-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeIdx = Number(btn.getAttribute('data-tl-idx'));
        renderTrack();
        renderSnapshot();
      });
    });
  };
  const load = async (no) => {
    const seq = ++loadSeq;
    currentNo = Number(no) || 44;
    container.querySelectorAll('[data-tl-no]').forEach(b => { b.setAttribute('aria-pressed', Number(b.getAttribute('data-tl-no')) === currentNo ? 'true' : 'false'); });
    const useSchool = scopeMode === 'school' ? targetSchool : '';
    let nextData = null;
    try { nextData = await getTimelineVersions(currentNo, useSchool); } catch { nextData = { nodes: [], note: '当前离线或加载失败，请稍后重试。' }; }
    if (seq !== loadSeq || !container.isConnected) return;
    dataset = nextData;
    subNote.textContent = dataset.note || '按各校官网文件的实际发布年份整理。';
    activeIdx = Math.max(0, (dataset.nodes?.length || 1) - 1);
    renderTrack();
    renderSnapshot();
  };
  container.querySelector('#tlExportMdBtn')?.addEventListener('click', () => {
    const md = formatTimelineMarkdown(dataset);
    if (!md) { showToast('当前暂无可导出的时间轴记录', 'info'); return; }
    const fname = `${sanitizeFilename(`${dataset?.title || '校规'}-历年演变`)}.md`;
    if (downloadBlobFile(fname, md, 'text/markdown;charset=utf-8')) showToast(`已导出 ${fname}`, 'success');
  });
  container.querySelectorAll('[data-tl-no]').forEach(btn => { btn.addEventListener('click', () => load(btn.getAttribute('data-tl-no'))); });
  container.querySelectorAll('[data-tl-scope]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      scopeMode = btn.getAttribute('data-tl-scope');
      container.querySelectorAll('[data-tl-scope]').forEach(b => {
        const on = b === btn;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      load(currentNo);
    });
  });
  getTopicSchoolCounts().then(counts => {
    if (!container.isConnected) return;
    container.querySelectorAll('[data-tl-no]').forEach(btn => {
      const no = Number(btn.getAttribute('data-tl-no'));
      const item = TIMELINE_TOPICS.find(t => t.no === no);
      const cnt = counts.get(no);
      if (item && cnt) btn.textContent = `${item.label} (${cnt}校)`;
    });
  }).catch(() => {});
  load(currentNo);
  return () => { loadSeq += 1; };
}
