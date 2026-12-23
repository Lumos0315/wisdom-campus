import { matchRegionGroup } from '../data/city-coords.js';
import { appState, bus, esc, setGlobalSchool } from '../lib/bus.js';
import { downloadBlobFile, sanitizeFilename } from '../lib/format-utils.js';
import { getSchoolCompletenessList, isHandbookCacheLive, loadAllHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { renderEmptyState, showToast } from './feedback.js';

function csvCell(val) {
  let s = String(val ?? '');
  if (typeof val !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function buildSchoolScoreCsv(list = []) {
  const header = ['学校名称', '城市', '覆盖度', '本校直达条数', '总问数', 'A级条数', 'B级条数', '官网直链率(%)'];
  const lines = [header.map(csvCell).join(',')];
  for (const s of (Array.isArray(list) ? list : [])) {
    lines.push([
      s?.school || '',
      s?.city || '',
      s?.score ?? 0,
      s?.direct != null ? s.direct : (s?.linkCount ?? 0),
      s?.total ?? 0,
      s?.aCount ?? 0,
      s?.bCount ?? 0,
      s?.linkRatio ?? 0
    ].map(csvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function mountSchoolScoreBoard(container) {
  if (!container) return () => {};
  let sortKey = 'score';
  let sortDir = -1;
  let keyword = '';
  let pageLimit = 50;
  let allList = [];
  let lastFilteredList = [];
  let searchTimer = 0;
  let loadSeq = 0;
  const selectedSchools = new Set();

  const renderAbSegmentBar = (aCount, bCount, total) => {
    const t = Math.max(1, Number(total) || (aCount + bCount));
    const aPct = Math.round((aCount / t) * 100);
    const bPct = Math.round((bCount / t) * 100);
    return `
      <div class="ab-bar-wrap" title="高可信 A 级 ${aCount} 条 · 官方 B 级 ${bCount} 条"><span class="ab-bar" aria-hidden="true"><i class="ab-seg-a" style="width:${aPct}%"></i> <i class="ab-seg-b" style="width:${bPct}%"></i> </span> <span class="caption-5 tabular">A ${aCount} / B ${bCount}</span> </div>
    `;
  };

  const buildShell = () => {
    container.innerHTML = `
      <div class="stack-md" id="scoreBoardRoot">
        <div class="wc-card row-between">
          <div>
            <h2 class="heading-4" id="schoolListCaption">全国高校收录列表</h2>
            <p class="caption-3 mt-xs" id="scoreSummaryMeta">正在汇总各校公开规定数量与官网直链比例…</p>
          </div>
          <div class="row-wrap"><input type="search" id="scoreSearchInput" class="field" style="width:min(260px,100%);" value="${esc(keyword)}" placeholder="按校名或城市筛选（支持拼音输入）…" aria-label="按校名或城市筛选高校"><button type="button" class="btn ghost sm shrink-0" id="scoreExportCsvBtn">${iconSvg('download', 'xs')} 导出 CSV</button></div>
        </div>
        <div class="score-pk-bar surface-paper" id="scorePkBar" hidden></div>
        <div class="data-table-wrap" tabindex="0" role="region" aria-labelledby="schoolListCaption">
          <table class="wc-data-table">
            <thead>
              <tr id="scoreTableHead"></tr>
            </thead>
            <tbody id="scoreTableBody"></tbody>
          </table>
        </div>
        <div class="row-wrap" style="justify-content:center;" id="scorePagerWrap"></div>
      </div>
    `;
    const sInput = container.querySelector('#scoreSearchInput');
    sInput?.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        keyword = sInput.value;
        pageLimit = 50;
        renderBody();
      }, 120);
    });
    container.querySelector('#scoreExportCsvBtn')?.addEventListener('click', () => {
      if (!lastFilteredList.length) { showToast('当前没有可导出的高校数据', 'info'); return; }
      const csv = buildSchoolScoreCsv(lastFilteredList);
      const fname = `${sanitizeFilename(`WisdomCampus-高校覆盖榜单-${new Date().toISOString().slice(0, 10)}`)}.csv`;
      if (downloadBlobFile(fname, csv, 'text/csv;charset=utf-8')) showToast(`已导出 ${lastFilteredList.length} 所高校 CSV`, 'success');
    });
  };

  const syncPkBar = () => {
    const bar = container.querySelector('#scorePkBar');
    if (!bar) return;
    const picked = Array.from(selectedSchools);
    if (!picked.length) { bar.hidden = true; bar.innerHTML = ''; return; }
    bar.hidden = false;
    if (picked.length === 1) {
      bar.innerHTML = `<div class="row-between"><span class="caption-3">已选 <strong>${esc(picked[0])}</strong>，再勾选 1 所高校即可发起双校 PK</span><button type="button" class="btn quiet sm" id="scorePkClearBtn">清空</button></div>`;
    } else {
      bar.innerHTML = `
        <div class="row-between">
          <span class="caption-3">已选对决：<strong>${esc(picked[0])}</strong> <span class="text-accent">VS</span> <strong>${esc(picked[1])}</strong></span>
          <div class="row-wrap">
            <button type="button" class="btn ghost sm" id="scorePkRadarBtn">${iconSvg('sparkles', 'xs')} 双校 6 维雷达</button>
            <button type="button" class="btn ghost sm" id="scorePkDiffBtn">${iconSvg('layers', 'xs')} 逐条对比</button>
            <button type="button" class="btn ghost sm" id="scorePkReportBtn">${iconSvg('file-text', 'xs')} 深度研报</button>
            <button type="button" class="btn primary sm" id="scorePkPassportBtn">${iconSvg('shield-check', 'xs')} 8 维护照 PK</button>
            <button type="button" class="btn quiet sm" id="scorePkClearBtn">清空</button>
          </div>
        </div>
      `;
    }
    bar.querySelector('#scorePkClearBtn')?.addEventListener('click', () => {
      selectedSchools.clear();
      renderBody();
    });
    bar.querySelector('#scorePkRadarBtn')?.addEventListener('click', () => {
      bus.emit('navigate', { view: 'discover', tab: 'radar', schoolA: picked[0], schoolB: picked[1] });
    });
    bar.querySelector('#scorePkDiffBtn')?.addEventListener('click', () => {
      bus.emit('navigate', { view: 'discover', tab: 'diff', questionNo: 44, schools: picked });
    });
    bar.querySelector('#scorePkReportBtn')?.addEventListener('click', async () => {
      try {
        const { openResearchReportDialog } = await import('./research-report-modal.js');
        openResearchReportDialog({ initialSchools: picked });
      } catch { showToast('深度研报模块加载失败（可能处于离线状态）', 'error'); }
    });
    bar.querySelector('#scorePkPassportBtn')?.addEventListener('click', () => {
      bus.emit('navigate', { view: 'ask' });
      setTimeout(() => bus.emit('passport:open-pk', { schoolA: picked[0], schoolB: picked[1] }), 120);
    });
  };

  const renderHead = () => {
    const head = container.querySelector('#scoreTableHead');
    if (!head) return;
    const arrow = (k) => sortKey === k ? (sortDir === -1 ? ' ↓' : ' ↑') : '';
    head.innerHTML = `
      <th scope="col" style="width:42px;">PK</th>
      <th scope="col"><button type="button" class="sort-btn ${sortKey === 'school' ? 'is-sorted' : ''}" data-sort-col="school">学校名称${arrow('school')}</button></th>
      <th scope="col">城市</th>
      <th scope="col"><button type="button" class="sort-btn ${sortKey === 'score' ? 'is-sorted' : ''}" data-sort-col="score">覆盖度${arrow('score')}</button></th>
      <th scope="col"><button type="button" class="sort-btn ${sortKey === 'total' ? 'is-sorted' : ''}" data-sort-col="total">公开规定${arrow('total')}</button></th>
      <th scope="col"><button type="button" class="sort-btn ${sortKey === 'aCount' ? 'is-sorted' : ''}" data-sort-col="aCount">来源结构${arrow('aCount')}</button></th>
      <th scope="col"><button type="button" class="sort-btn ${sortKey === 'linkRatio' ? 'is-sorted' : ''}" data-sort-col="linkRatio">官网链接${arrow('linkRatio')}</button></th>
      <th scope="col" class="col-action">入学包</th>
    `;
    head.querySelectorAll('[data-sort-col]').forEach(btn => {
      btn.addEventListener('click', () => {
        const col = btn.getAttribute('data-sort-col');
        if (sortKey === col) sortDir = -sortDir;
        else { sortKey = col; sortDir = col === 'school' ? 1 : -1; }
        renderHead();
        renderBody();
      });
    });
  };

  const renderBody = () => {
    const body = container.querySelector('#scoreTableBody');
    const summaryEl = container.querySelector('#scoreSummaryMeta');
    const capEl = container.querySelector('#schoolListCaption');
    const pagerWrap = container.querySelector('#scorePagerWrap');
    if (!body || !summaryEl || !pagerWrap) return;

    const sf = appState.studioFilters || {};
    const kw = keyword.trim().toLowerCase();
    let filtered = allList.filter(s => {
      if (sf.region && sf.region !== 'ALL' && !matchRegionGroup(s.city, sf.region)) return false;
      if (sf.hasLinkOnly && s.linkRatio <= 0) return false;
      if (kw && !`${s.school} ${s.city}`.toLowerCase().includes(kw)) return false;
      return true;
    });
    filtered = filtered.slice().sort((a, b) => {
      if (sortKey === 'school') return a.school.localeCompare(b.school, 'zh-CN') * sortDir;
      return ((a[sortKey] || 0) - (b[sortKey] || 0)) * sortDir || (b.total - a.total);
    });
    lastFilteredList = filtered;
    const avgScore = filtered.length ? Math.round(filtered.reduce((s, x) => s + x.score, 0) / filtered.length) : 0;
    if (capEl) capEl.textContent = `${allList.length} 所高校收录列表`;
    summaryEl.innerHTML = `当前匹配 <strong class="tabular">${filtered.length}</strong> 所，平均覆盖度 <strong class="tabular">${avgScore} / 100</strong>。勾选任意 2 校可一键 PK，点击行直达该校政策手册。`;

    const shown = filtered.slice(0, pageLimit);
    body.innerHTML = shown.map(s => {
      const checked = selectedSchools.has(s.school);
      return `
        <tr class="school-row" data-row-school="${esc(s.school)}">
          <td data-label="PK对比"><input type="checkbox" class="ak-checkbox" data-pk-pick="${esc(s.school)}" aria-label="勾选 ${esc(s.school)} 参与双校 PK" ${checked ? 'checked' : ''}></td>
          <th scope="row" title="${esc(s.school)}"><span class="school-cell-name">${esc(s.school)}</span></th>
          <td data-label="城市" class="caption-3">${esc(s.city || '—')}</td>
          <td data-label="覆盖度"><strong class="tabular ${s.score >= 80 ? 'text-accent' : ''}">${s.score}</strong> <span class="caption-5">/100</span></td>
          <td data-label="本校直达 / 总问数" class="tabular">${s.direct != null ? s.direct : s.linkCount} 条 / 共 ${s.total} 问</td>
          <td data-label="来源结构">${renderAbSegmentBar(s.aCount, s.bCount, s.total)}</td>
          <td data-label="官网链接"><div class="row-sm"><span class="trust-bar"><i style="width:${s.linkRatio}%"></i></span> <span class="caption-5 tabular">${s.linkRatio}%</span></div></td>
          <td data-label="操作" class="col-action"><button type="button" class="btn ghost sm" data-pdf-school="${esc(s.school)}">${iconSvg('file-pdf', 'sm')} 导出 PDF</button></td>
        </tr>
      `;
    }).join('') || `<tr><td colspan="8" style="text-align:center;padding:24px;" class="muted">没有匹配的高校，请放宽筛选词。</td></tr>`;

    body.querySelectorAll('[data-pk-pick]').forEach(cb => {
      cb.addEventListener('click', (e) => e.stopPropagation());
      cb.addEventListener('change', () => {
        const sch = cb.getAttribute('data-pk-pick');
        if (cb.checked) {
          if (selectedSchools.size >= 2) {
            cb.checked = false;
            showToast('最多同时勾选 2 所高校发起 PK，请先取消一所', 'info', 2200);
            return;
          }
          selectedSchools.add(sch);
        } else {
          selectedSchools.delete(sch);
        }
        syncPkBar();
      });
    });

    body.querySelectorAll('.school-row').forEach(tr => {
      tr.addEventListener('click', (e) => {
        if (e.target.closest('button') || e.target.closest('input')) return;
        const sch = tr.getAttribute('data-row-school');
        if (sch) { setGlobalSchool(sch); bus.emit('navigate', { view: 'handbook' }); }
      });
    });

    body.querySelectorAll('[data-pdf-school]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const sch = btn.getAttribute('data-pdf-school');
        btn.disabled = true;
        showToast(`正在生成「${sch}」新生入学包 PDF…`, 'info', 4000);
        try {
          const { exportFreshmanPackPdf } = await import('../lib/pdf-export.js');
          const res = await exportFreshmanPackPdf(sch);
          showToast(`已导出 ${res.filename}（${res.summaryText}，共 ${res.pages} 页）`, 'success');
        } catch (err) {
          showToast(err.message || '导出失败，请重试', 'error');
        } finally { btn.disabled = false; }
      });
    });

    const remain = filtered.length - shown.length;
    if (remain > 0) {
      pagerWrap.innerHTML = `
        <button type="button" class="btn ghost sm" id="scoreMoreBtn">再加载 ${Math.min(60, remain)} 所（还剩 ${remain} 所）</button>
        <button type="button" class="btn quiet sm" id="scoreAllBtn">展开全部 ${filtered.length} 所</button>
      `;
      pagerWrap.querySelector('#scoreMoreBtn')?.addEventListener('click', () => { pageLimit += 60; renderBody(); });
      pagerWrap.querySelector('#scoreAllBtn')?.addEventListener('click', () => { pageLimit = filtered.length; renderBody(); });
    } else {
      pagerWrap.innerHTML = filtered.length ? `<span class="caption-5">已展示全部 ${filtered.length} 所高校</span>` : '';
    }
    syncPkBar();
  };

  const loadData = async () => {
    const seq = ++loadSeq;
    if (!isHandbookCacheLive() && appState.dbStatus !== 'offline' && !container.querySelector('#scoreBoardRoot')) {
      container.innerHTML = `
        <div class="stack-md" aria-busy="true"><div class="wc-card row-between"><div><h2 class="heading-4">全国高校收录列表</h2><p class="caption-3 mt-xs">正在汇总各校公开规定数量与官网直链比例…</p></div><span class="caption-4 text-accent">正在整理列表</span></div><div class="wc-card stack-sm">
          ${Array.from({ length: 7 }, (_, i) => `<div class="row-between" style="padding:10px 0;${i < 6 ? 'border-bottom:1px solid var(--hairline);' : ''}"><div class="skeleton" style="height:18px;width:28%;"></div><div class="skeleton" style="height:16px;width:14%;"></div><div class="skeleton" style="height:16px;width:22%;"></div><div class="skeleton" style="height:28px;width:14%;"></div></div>`).join('')}
        </div></div>
      `;
    }
    let list = [];
    try { list = await getSchoolCompletenessList(); } catch { list = []; }
    if (seq !== loadSeq || !container.isConnected) return;
    if (!list.length) {
      container.innerHTML = renderEmptyState({
        icon: 'warning',
        title: '暂无法连接高校列表',
        desc: appState.dbError || '当前网络不可达，断网时不会展示虚构榜单。',
        actionLabel: '重新连接',
        actionId: 'scoreRetryBtn'
      });
      container.querySelector('#scoreRetryBtn')?.addEventListener('click', async () => { try { await loadAllHandbookAnswers(true); } catch {} loadData(); });
      return;
    }
    allList = list;
    if (!container.querySelector('#scoreBoardRoot')) buildShell();
    renderHead();
    renderBody();
  };

  const offStudio = bus.on('studio:filters', () => { pageLimit = 50; renderBody(); });
  loadData();
  return () => { loadSeq += 1; clearTimeout(searchTimer); offStudio(); };
}
