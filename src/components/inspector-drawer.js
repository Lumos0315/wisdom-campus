import { getBookmark, isBookmarked, toggleBookmark, updateBookmarkNote } from '../lib/bookmarks.js';
import { bus, esc } from '../lib/bus.js';
import { describeGradeBadge, normalizeGrade, sourceGradeTitle } from '../lib/grading.js';
import { computeClauseSentenceDiff } from '../lib/handbook-analytics.js';
import { fetchTopicSliceFast, getTimelineVersions } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { getVerificationInfo, isCloudSyncEnabled, submitVerification } from '../lib/supabase-extra.js';
import { describeSourceLink, describeSourceUnit, extractDomain, renderHighlightText, renderSeal, smartExcerpt } from './annotation-ui.js';
import { copyTextWithToast, showToast } from './feedback.js';
import { renderLifespanNote, renderTrafficLight } from './traffic-light.js';
import { openCorrectionDialog } from './verify-crowd.js';
let escHandler = null;
let prevInspectorFocus = null;
let inspectorOpenSeq = 0;
let activePeerSearchTimer = 0;
export function closeEvidenceInspector() {
  inspectorOpenSeq += 1;
  clearTimeout(activePeerSearchTimer);
  activePeerSearchTimer = 0;
  const root = document.getElementById('wcInspectorRoot');
  if (root) root.innerHTML = '';
  document.body.style.overflow = '';
  if (escHandler) { window.removeEventListener('keydown', escHandler); escHandler = null; }
  if (prevInspectorFocus && document.contains(prevInspectorFocus)) {
    try { prevInspectorFocus.focus(); } catch {}
  }
  prevInspectorFocus = null;
}
export function extractInspectorTimelineItems(timelineData) {
  if (!timelineData) return [];
  if (Array.isArray(timelineData.nodes) && timelineData.nodes.length) {
    return timelineData.nodes.map(n => {
      const year = String(n.year || (n.date ? String(n.date).slice(0, 4) : '') || n.version || '实录');
      const peerNames = Array.isArray(n.peerSchools)
        ? n.peerSchools.map(p => (typeof p === 'string' ? p : p?.school)).filter(Boolean)
        : [];
      const sampleSchools = peerNames.length ? peerNames : (n.school ? [n.school] : []);
      const count = Number(n.countInYear || n.count || sampleSchools.length || 1);
      return {
        year,
        version: n.version || `${year} 年`,
        date: n.date || '',
        count,
        sampleSchools,
        diffNote: n.diffNote || '',
        isCurrent: Boolean(n.isCurrent)
      };
    });
  }
  if (Array.isArray(timelineData.yearGroups) && timelineData.yearGroups.length) {
    return timelineData.yearGroups.map(g => ({
      year: String(g.year || '实录'),
      version: `${g.year || '实录'} 年`,
      date: '',
      count: Number(g.count || (Array.isArray(g.sampleSchools) ? g.sampleSchools.length : 0)),
      sampleSchools: Array.isArray(g.sampleSchools) ? g.sampleSchools.filter(Boolean) : [],
      diffNote: '',
      isCurrent: false
    }));
  }
  return [];
}
export function filterInspectorPeerRows(rows = [], keyword = '', excludeId = '') {
  const kw = String(keyword || '').trim().toLowerCase();
  const ex = String(excludeId ?? '');
  return (Array.isArray(rows) ? rows : []).filter(p => {
    if (!p) return false;
    if (ex && String(p.id) === ex) return false;
    if (!kw) return true;
    return `${p.school || ''} ${p.city || ''}`.toLowerCase().includes(kw);
  });
}
export async function openEvidenceInspector(row, opts = {}) {
  const root = document.getElementById('wcInspectorRoot');
  if (!root || !row) return;
  const mySeq = ++inspectorOpenSeq;
  clearTimeout(activePeerSearchTimer);
  activePeerSearchTimer = 0;
  prevInspectorFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let activeTab = opts.tab || 'detail';
  let compareRow = null;
  let peerRows = [];
  let peerKeyword = '';
  let timelineData = null;
  let timelineLoaded = false;
  document.body.style.overflow = 'hidden';
  if (escHandler) window.removeEventListener('keydown', escHandler);
  escHandler = (e) => { if (e.key === 'Escape') closeEvidenceInspector(); };
  window.addEventListener('keydown', escHandler);
  fetchTopicSliceFast(row.question_no).then(all => {
    if (mySeq !== inspectorOpenSeq) return;
    peerRows = (Array.isArray(all) ? all : [])
      .filter(r => r && r.school !== row.school)
      .sort((a, b) => (b.trustScore || 0) - (a.trustScore || 0));
    if (activeTab === 'spectrum') updateSpectrumSlots();
  }).catch(() => {});
  getTimelineVersions(row.question_no, row.school).then(res => {
    if (mySeq !== inspectorOpenSeq) return;
    timelineData = res;
  }).catch(() => {
    if (mySeq !== inspectorOpenSeq) return;
    timelineData = null;
  }).finally(() => {
    if (mySeq !== inspectorOpenSeq) return;
    timelineLoaded = true;
    if (activeTab === 'history') renderBody();
  });
  const drawShell = () => {
    const grade = normalizeGrade(row.effectiveGrade);
    const gradeBadge = describeGradeBadge(row);
    root.innerHTML = `
      <div class="inspector-backdrop" id="wcInspectorBackdrop" role="dialog" aria-modal="true" aria-label="官网原文与核验详情"><aside class="inspector-drawer" id="wcInspectorDrawer"><header class="inspector-head"><div class="min-w-0"><div class="meta-line"><span class="badge">${esc(row.school || '通用目录')}</span>
                <span class="grade-badge ${gradeBadge.cls}" title="${esc(gradeBadge.title)}">${esc(gradeBadge.text)}</span> </div><h2 class="title-1 truncate mt-xs">${esc(row.title)}</h2></div><button type="button" class="btn quiet icon-only" id="inspCloseBtn" aria-label="关闭原文抽屉">
              ${iconSvg('x', 'sm')}
            </button> </header><nav class="inspector-tabs" role="tablist" aria-label="抽屉分区"><button type="button" role="tab" aria-selected="${activeTab === 'detail' ? 'true' : 'false'}" class="inspector-tab-btn ${activeTab === 'detail' ? 'is-active' : ''}" data-insp-tab="detail">官网原文</button> <button type="button" role="tab" aria-selected="${activeTab === 'spectrum' ? 'true' : 'false'}" class="inspector-tab-btn ${activeTab === 'spectrum' ? 'is-active' : ''}" data-insp-tab="spectrum">其他学校怎么规定</button>
            <button type="button" role="tab" aria-selected="${activeTab === 'history' ? 'true' : 'false'}" class="inspector-tab-btn ${activeTab === 'history' ? 'is-active' : ''}" data-insp-tab="history">历年记录与纠错</button> </nav><div class="inspector-body" id="inspBodySlot"></div></aside></div>
    `;
    root.querySelector('#inspCloseBtn')?.addEventListener('click', closeEvidenceInspector);
    root.querySelector('#wcInspectorBackdrop')?.addEventListener('click', (e) => { if (e.target.id === 'wcInspectorBackdrop') closeEvidenceInspector(); });
    root.querySelectorAll('[data-insp-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeTab = btn.getAttribute('data-insp-tab');
        root.querySelectorAll('[data-insp-tab]').forEach(b => {
          const on = b === btn;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        renderBody();
      });
    });
    renderBody();
    try { root.querySelector('#inspCloseBtn')?.focus({ preventScroll: true }); } catch {}
  };
  const updateSpectrumSlots = () => {
    const slot = root.querySelector('#inspBodySlot');
    const cmpSlot = slot?.querySelector('#inspPeerCompareSlot');
    const listSlot = slot?.querySelector('#inspPeerListSlot');
    const metaEl = slot?.querySelector('#inspPeerCountMeta');
    if (!cmpSlot || !listSlot) return;
    if (compareRow) {
      const diffRes = computeClauseSentenceDiff(row.answer || '', compareRow.answer || '');
      cmpSlot.innerHTML = `
        <section class="surface-paper stack-sm">
          <div class="row-between">
            <div class="row-sm min-w-0">
              <strong class="title-4 text-accent truncate">${esc(row.school)} vs ${esc(compareRow.school)}</strong>
              <span class="badge ${diffRes.changeRate >= 50 ? 'accent' : ''}">差异度 ${diffRes.changeRate}%</span>
            </div>
            <button type="button" class="btn quiet sm" id="inspClearCmp">收起</button>
          </div>
          <div class="two-col-split">
            <div class="stack-xs"><strong class="caption-3 text-primary">${esc(row.school)}</strong><p class="caption-4">${esc(smartExcerpt(row.answer, 140))}</p></div>
            <div class="stack-xs"><strong class="caption-3 text-accent">${esc(compareRow.school)}</strong><p class="caption-4">${esc(smartExcerpt(compareRow.answer, 140))}</p></div>
          </div>
          ${diffRes.added.length ? `<div class="tl-diff-add caption-5">对方新增/不同：${esc(diffRes.added[0].slice(0, 96))}</div>` : ''}
          <div class="row-wrap pt-xs border-t">
            <button type="button" class="btn ghost sm" id="inspCmpRadarBtn">${iconSvg('sparkles', 'xs')} 六维雷达</button>
            <button type="button" class="btn primary sm" id="inspCmpReportBtn">${iconSvg('file-text', 'xs')} 双校研报</button>
          </div>
        </section>
      `;
      cmpSlot.querySelector('#inspClearCmp')?.addEventListener('click', () => { compareRow = null; updateSpectrumSlots(); });
      cmpSlot.querySelector('#inspCmpRadarBtn')?.addEventListener('click', () => {
        closeEvidenceInspector();
        bus.emit('navigate', { view: 'discover', tab: 'radar', schoolA: row.school, schoolB: compareRow.school });
      });
      cmpSlot.querySelector('#inspCmpReportBtn')?.addEventListener('click', async () => {
        try {
          const pair = [row.school, compareRow.school];
          const { openResearchReportDialog } = await import('./research-report-modal.js');
          openResearchReportDialog({ initialSchools: pair });
        } catch { showToast('深度研报模块加载失败，请检查网络后重试', 'error'); }
      });
    } else {
      cmpSlot.innerHTML = '';
    }
    const filteredPeers = filterInspectorPeerRows(peerRows, peerKeyword, row.id);
    if (metaEl) metaEl.textContent = peerKeyword ? `匹配 ${filteredPeers.length} 所高校（共 ${peerRows.length} 所）` : `共收录 ${peerRows.length} 所其他高校，展示前 ${Math.min(30, filteredPeers.length)} 所`;
    const listToShow = peerKeyword ? filteredPeers.slice(0, 30) : [row, ...filteredPeers].slice(0, 30);
    listSlot.innerHTML = listToShow.map(p => {
      const isCurrent = String(p.id) === String(row.id);
      const pg = normalizeGrade(p.effectiveGrade);
      return `
        <button type="button" class="switcher-school-btn ${compareRow?.id === p.id ? 'active' : ''}" ${isCurrent ? 'disabled' : `data-cmp-peer="${esc(p.id)}"`}>
          <div class="min-w-0 flex-1"><div class="row-sm"><strong class="title-4">${esc(p.school)}</strong> <span class="caption-5">${esc(p.city || '')}</span>
              ${isCurrent ? '<span class="badge accent">当前查看</span>' : ''}
            </div><div class="caption-5 truncate mt-xs">${esc(smartExcerpt(p.answer, 52))}</div></div><span class="caption-5 mono shrink-0" title="${esc(sourceGradeTitle(pg))}">来源 ${esc(pg)} · ${p.trustScore || 80} 分</span> </button>
      `;
    }).join('') || `<p class="body-6 muted">${peerRows.length ? '未找到匹配校名或城市的对比高校。' : '正在加载其他学校规定…'}</p>`;
    listSlot.querySelectorAll('[data-cmp-peer]').forEach(btn => {
      btn.addEventListener('click', () => {
        compareRow = peerRows.find(p => String(p.id) === btn.getAttribute('data-cmp-peer')) || null;
        updateSpectrumSlots();
      });
    });
  };
  const renderBody = () => {
    const slot = root.querySelector('#inspBodySlot');
    if (!slot) return;
    if (activeTab === 'detail') {
      const verif = getVerificationInfo(row);
      const savedBm = getBookmark(row.id);
      const saved = Boolean(savedBm);
      const hostDomain = extractDomain(row.source_url);
      slot.innerHTML = `
        <div class="row-between">
          ${renderTrafficLight(row.trafficLight)}
          <span class="caption-5 mono">${esc(row.city || '')} · 核验于 ${esc(row.source_date || '近期')}</span> </div><section class="surface-paper stack-sm"><div class="row-between"><span class="caption-4 text-primary"><strong>条款原文摘录</strong></span>
            ${renderSeal({ text: '原文出处', sub: hostDomain || row.source_type || '公开渠道' })}
          </div><div class="body-2" style="white-space:pre-line;">${renderHighlightText(row.answer)}</div>
          ${row.caveat ? `<div class="ev-card-caveat"><strong>适用范围：</strong>${esc(row.caveat)}</div>` : ''}
        </section><section class="inspector-radar-row"><div class="inspector-metric-box"><span class="caption-5">来源渠道</span> <strong class="title-4 truncate">${esc(row.source_type || '学校官方公告')}</strong> <span class="caption-5 mono truncate" title="${esc(hostDomain || '')}">${esc(describeSourceUnit(row.source_url, row.school) || hostDomain || '公开页面')}</span>
          </div><div class="inspector-metric-box"><span class="caption-5">时效状态</span>
            <div class="mt-xs">${renderLifespanNote(row.lifespan) || `<span class="caption-4">常规核验期</span>`}</div>
          </div></section><section class="stack-sm pt-sm border-t"><div class="row-wrap">
            ${(() => {
              const link = describeSourceLink(row);
              if (!link) return '';
              return `
                <a class="btn primary sm" href="${esc(link.href)}" target="_blank" rel="noopener noreferrer" title="${esc(link.title)}">
                  ${esc(link.label)} ${iconSvg('arrow-up-right', 'sm')}
                </a>
              `;
            })()}
            <button type="button" class="btn ghost sm" id="inspActionKitBtn">${iconSvg('check-circle', 'sm')} 生成办事包</button> <button type="button" class="btn ghost sm ${saved ? 'text-accent' : ''}" id="inspBookmarkBtn" aria-pressed="${saved ? 'true' : 'false'}">${iconSvg('bookmark', 'sm')} <span>${saved ? '已收藏' : '收藏到笔记本'}</span></button> <button type="button" class="btn ghost sm" id="inspCopyBtn">${iconSvg('copy', 'sm')} 复制引用</button> <button type="button" class="btn ghost sm" id="inspJumpDiffBtn">${iconSvg('layers', 'sm')} 逐条对比其他学校</button> </div><div class="row-between pt-sm border-t"><div class="row-sm"><button type="button" class="btn ghost sm ${verif.myVote === 1 ? 'text-accent' : ''}" id="inspVoteUpBtn" aria-pressed="${verif.myVote === 1 ? 'true' : 'false'}">
                ${iconSvg('thumbs-up', 'sm')} 核对准确 (${verif.up})
              </button> <button type="button" class="btn ghost sm ${verif.myVote === -1 ? 'text-danger' : ''}" id="inspVoteDownBtn" aria-pressed="${verif.myVote === -1 ? 'true' : 'false'}">
                ${iconSvg('thumbs-down', 'sm')} 有变动 (${verif.down})
              </button> </div><span class="caption-5">${isCloudSyncEnabled() ? '已同步云端' : '仅保存在本机'}</span> </div></section><section class="bookmark-note-box stack-xs" id="inspNoteBox"><div class="row-between"><label class="caption-3 text-primary" for="inspNoteInput"><strong>${iconSvg('bookmark', 'xs')} 我的私人批注便签</strong></label><span class="caption-5" id="inspNoteStatus">${savedBm?.note ? '已保存在本机（已脱敏）' : '保存时自动收藏并本地脱敏'}</span></div><textarea id="inspNoteInput" class="field" rows="3" placeholder="记下你自己的办理要点，例如：需要找班主任先签字、周五前交给教务办…">${esc(savedBm?.note || '')}</textarea><div class="row-between"><span class="caption-5">仅存储在当前浏览器，绝不上传云端。</span><button type="button" class="btn primary sm" id="inspNoteSaveBtn">保存批注</button></div></section>
      `;
      slot.querySelector('#inspBookmarkBtn')?.addEventListener('click', () => {
        const res = toggleBookmark(row);
        const btn = slot.querySelector('#inspBookmarkBtn');
        if (btn) {
          btn.classList.toggle('text-accent', res.saved);
          btn.setAttribute('aria-pressed', res.saved ? 'true' : 'false');
          const lbl = btn.querySelector('span');
          if (lbl) lbl.textContent = res.saved ? '已收藏' : '收藏到笔记本';
        }
        showToast(res.saved ? '已收藏到「我的 · 校规批注笔记本」' : '已取消收藏', res.saved ? 'success' : 'info', 2200);
      });
      slot.querySelector('#inspNoteSaveBtn')?.addEventListener('click', () => {
        const noteVal = slot.querySelector('#inspNoteInput')?.value || '';
        const updated = updateBookmarkNote(row.id, noteVal, row);
        const st = slot.querySelector('#inspNoteStatus');
        if (st) st.textContent = updated ? '刚刚已保存在本机（已脱敏）' : '保存失败';
        const bmBtn = slot.querySelector('#inspBookmarkBtn');
        if (bmBtn && updated) {
          bmBtn.classList.add('text-accent');
          bmBtn.setAttribute('aria-pressed', 'true');
          const lbl = bmBtn.querySelector('span');
          if (lbl) lbl.textContent = '已收藏';
        }
        showToast(noteVal.trim() ? '批注已保存并同步收藏' : '已清空批注', 'success', 2200);
      });
      slot.querySelector('#inspActionKitBtn')?.addEventListener('click', async () => {
        try {
          const { openActionKitDialog } = await import('./action-kit.js');
          openActionKitDialog({
            school: row.school || '',
            topicLabel: row.title || '',
            query: `${row.school || ''} ${row.title || ''}`.trim(),
            leadText: row.answer || '',
            row
          });
        } catch { showToast('办事包模块加载失败，请检查网络后重试', 'error'); }
      });
      slot.querySelector('#inspCopyBtn')?.addEventListener('click', () => {
        const safeUrl = /^https?:\/\//i.test(String(row.source_url || '').trim()) ? String(row.source_url).trim() : '';
        const citation = `[${row.school}·${row.title}] ${row.answer}${safeUrl ? `\n官网原文：${safeUrl}` : ''}`;
        copyTextWithToast(citation, '已复制带官网链接的引用', '复制失败，请手动复制');
      });
      slot.querySelector('#inspJumpDiffBtn')?.addEventListener('click', () => {
        closeEvidenceInspector();
        bus.emit('navigate', {
          view: 'discover',
          tab: 'diff',
          questionNo: Number(row.question_no),
          schools: [row.school, peerRows[0]?.school || '清华大学', peerRows[1]?.school || '浙江大学'].filter((v, i, a) => v && a.indexOf(v) === i).slice(0, 3)
        });
      });
      slot.querySelector('#inspVoteUpBtn')?.addEventListener('click', async () => {
        const res = await submitVerification(row, 1);
        showToast(res.message, res.changed ? 'success' : 'info');
        renderBody();
      });
      slot.querySelector('#inspVoteDownBtn')?.addEventListener('click', async () => {
        const res = await submitVerification(row, -1);
        showToast(res.message, res.changed ? 'success' : 'info');
        renderBody();
      });
      return;
    }
    if (activeTab === 'spectrum') {
      slot.innerHTML = `
        <p class="caption-3">
          同一件事「<strong>${esc(row.title)}</strong>」还收录了其他高校规定。搜校或点选任意一所立即并排对照：
        </p>
        <div class="stack-xs">
          <input type="search" id="inspPeerSearch" class="field" value="${esc(peerKeyword)}" placeholder="按校名或城市搜索对比高校（如：北京、复旦）…" aria-label="搜索对比高校">
          <span class="caption-5" id="inspPeerCountMeta"></span>
        </div>
        <div id="inspPeerCompareSlot"></div>
        <div class="stack-xs" id="inspPeerListSlot"></div>
      `;
      const sInput = slot.querySelector('#inspPeerSearch');
      sInput?.addEventListener('input', () => {
        clearTimeout(activePeerSearchTimer);
        activePeerSearchTimer = setTimeout(() => {
          if (mySeq !== inspectorOpenSeq) return;
          peerKeyword = sInput.value;
          updateSpectrumSlots();
        }, 120);
      });
      updateSpectrumSlots();
      return;
    }
    if (activeTab === 'history') {
      const items = extractInspectorTimelineItems(timelineData);
      slot.innerHTML = `
        <p class="caption-3">以下年份节点均来自各校实际公开文件的发布日期，绝不虚构历史版本。</p><div class="stack-xs">
          ${items.slice(0, 8).map(g => `
            <div class="surface-flat stack-xs"><div class="row-between"><div class="row-sm"><strong class="title-4 tabular">${esc(g.version || `${g.year} 年`)}</strong>${g.isCurrent ? '<span class="badge accent">当前版本</span>' : ''}</div><span class="caption-4">${g.count} 所学校${g.date ? ` · ${esc(g.date)}` : ''}</span> </div>${g.sampleSchools.length ? `<div class="caption-5">涉及学校：${esc(g.sampleSchools.join('、'))}</div>` : ''}${g.diffNote ? `<div class="caption-5 muted">${esc(g.diffNote)}</div>` : ''}</div>
          `).join('') || `<p class="body-6 muted">${timelineLoaded ? '暂无跨年度归档记录。' : '正在核对历年公开版本…'}</p>`}
        </div><div class="row-between pt-sm border-t"><span class="caption-4">发现本校新学期规定有变化？</span> <button type="button" class="btn primary sm" id="inspCorrBtn">${iconSvg('flag', 'sm')} 提交纠错</button> </div>
      `;
      slot.querySelector('#inspCorrBtn')?.addEventListener('click', () => openCorrectionDialog(row));
    }
  };
  drawShell();
}
