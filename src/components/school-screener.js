import { appState, bus, esc } from '../lib/bus.js';
import { downloadBlobFile, sanitizeFilename } from '../lib/format-utils.js';
import { getActiveAnswers, getSchoolCompletenessList, isHandbookCacheLive, loadAllHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { tryNativePrintHtml } from '../lib/native-bridge.js';
import {
  SCREENER_CRITERIA,
  SCREENER_PRESETS,
  formatScreenerCsv,
  formatScreenerMarkdown,
  formatScreenerPrintHtml,
  screenSchoolsByPolicy
} from '../lib/school-screener-engine.js';
import { renderEmptyState, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';

export function mountSchoolScreener(container) {
  if (!container) return () => {};
  let selectedCriteria = ['transfer_flex', 'high_transparency'];
  let keyword = '';
  let pageLimit = 24;
  let allRows = [];
  let schoolsMeta = [];
  let lastResults = [];
  let searchTimer = 0;
  let pkTimer = 0;
  let loadSeq = 0;
  let isLoading = true;
  const pickedForPk = new Set();

  const buildShell = () => {
    container.innerHTML = `
      <div class="stack-md" id="scrRoot">
        <section class="wc-card stack-sm">
          <div class="row-between">
            <div>
              <h2 class="heading-4" id="screenerHeading" data-anchor>${iconSvg('sliders', 'sm')} <span class="scr-head-seg">365 校政策条件</span><span class="scr-head-seg">反向选校筛查</span></h2>
              <p class="caption-3 mt-xs">勾选你在意的校规条件，从全国真实高校公开条文中反向筛出更契合的学校（未收录维度如实标注，绝不猜测）。</p>
            </div>
            <div class="row-wrap scr-head-actions">
              <button type="button" class="btn ghost sm" id="scrExportCsvBtn">${iconSvg('download', 'xs')} 导出 CSV</button>
              <button type="button" class="btn ghost sm" id="scrExportMdBtn">${iconSvg('file-text', 'xs')} 导出简报 .md</button>
              <button type="button" class="btn ghost sm" id="scrPrintBtn">${iconSvg('file-text', 'xs')} 打印选校单</button>
            </div>
          </div>
          <div class="row-wrap" role="group" aria-label="快捷选校偏好组合">
            <span class="caption-5">一键预设：</span>
            ${SCREENER_PRESETS.map(p => `<button type="button" class="wc-filter-chip" data-scr-preset="${esc(p.id)}">${esc(p.label)}</button>`).join('')}
          </div>
          <div class="scr-criteria-grid" id="scrCriteriaBar" role="group" aria-label="勾选筛选条件">
            ${SCREENER_CRITERIA.map(c => `
              <button type="button" class="scr-chip ${selectedCriteria.includes(c.id) ? 'is-active' : ''}" data-scr-crit="${esc(c.id)}" aria-pressed="${selectedCriteria.includes(c.id) ? 'true' : 'false'}">
                <strong class="caption-3">${esc(c.label)}</strong>
                <span class="caption-5">${esc(c.desc)}</span>
              </button>
            `).join('')}
          </div>
          <div class="row-between pt-xs border-t">
            <input type="search" id="scrSearchInput" class="field" style="width:min(280px,100%);min-height:36px;" value="${esc(keyword)}" placeholder="按校名或城市进一步缩小范围…" aria-label="筛选候选高校">
            <span class="caption-4" id="scrSummaryMeta">正在读取全国高校公开条款…</span>
          </div>
        </section>
        <div class="score-pk-bar surface-paper" id="scrPkBar" hidden></div>
        <div id="scrListSlot" class="stack-md"></div>
        <div class="row-wrap" style="justify-content:center;" id="scrPagerWrap"></div>
      </div>
    `;
    const syncCritUi = () => {
      container.querySelectorAll('[data-scr-crit]').forEach(btn => {
        const on = selectedCriteria.includes(btn.getAttribute('data-scr-crit'));
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    };
    container.querySelectorAll('[data-scr-crit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-scr-crit');
        if (selectedCriteria.includes(id)) selectedCriteria = selectedCriteria.filter(x => x !== id);
        else selectedCriteria = [...selectedCriteria, id];
        pageLimit = 24;
        syncCritUi();
        renderResults();
      });
    });
    container.querySelectorAll('[data-scr-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const preset = SCREENER_PRESETS.find(p => p.id === btn.getAttribute('data-scr-preset'));
        if (!preset) return;
        selectedCriteria = [...preset.criteria];
        pageLimit = 24;
        syncCritUi();
        renderResults();
      });
    });
    const sInput = container.querySelector('#scrSearchInput');
    sInput?.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        keyword = sInput.value;
        pageLimit = 24;
        renderResults();
      }, 120);
    });
    container.querySelector('#scrExportCsvBtn')?.addEventListener('click', () => {
      if (!lastResults.length) { showToast('当前没有可导出的筛查结果', 'info'); return; }
      const csv = formatScreenerCsv(lastResults, selectedCriteria);
      const fname = `${sanitizeFilename(`WisdomCampus-选校筛查-${new Date().toISOString().slice(0, 10)}`)}.csv`;
      if (downloadBlobFile(fname, csv, 'text/csv;charset=utf-8')) showToast(`已导出 ${lastResults.length} 所高校 CSV`, 'success');
    });
    container.querySelector('#scrExportMdBtn')?.addEventListener('click', () => {
      if (!lastResults.length) { showToast('当前没有可导出的筛查结果', 'info'); return; }
      const md = formatScreenerMarkdown(lastResults, selectedCriteria);
      const fname = `${sanitizeFilename(`WisdomCampus-选校筛查简报-${new Date().toISOString().slice(0, 10)}`)}.md`;
      if (downloadBlobFile(fname, md, 'text/markdown;charset=utf-8')) showToast(`已导出选校筛查简报 ${fname}`, 'success');
    });
    container.querySelector('#scrPrintBtn')?.addEventListener('click', () => {
      if (!lastResults.length) { showToast('当前没有可打印的筛查结果', 'info'); return; }
      const sf = appState.studioFilters || {};
      const html = formatScreenerPrintHtml(lastResults, selectedCriteria, { region: sf.region || 'ALL', keyword });
      const title = `WisdomCampus-选校单-${new Date().toISOString().slice(0, 10)}`;
      if (tryNativePrintHtml(html, title)) return;
      try {
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const win = window.open(url, '_blank', 'noopener,noreferrer');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        if (win) { showToast('已打开 A4 批注本选校单，可直接打印或另存 PDF', 'success'); return; }
      } catch {}
      const fname = `${sanitizeFilename(title)}.html`;
      if (downloadBlobFile(fname, html, 'text/html;charset=utf-8')) showToast(`浏览器拦截了新窗口，已自动下载可打印选校单 ${fname}`, 'info');
    });
  };

  const syncPkBar = () => {
    const bar = container.querySelector('#scrPkBar');
    if (!bar) return;
    const picked = Array.from(pickedForPk);
    if (!picked.length) { bar.hidden = true; bar.innerHTML = ''; return; }
    bar.hidden = false;
    if (picked.length === 1) {
      bar.innerHTML = `<div class="row-between"><span class="caption-3">已选 <strong>${esc(picked[0])}</strong>，再勾选 1 所高校即可发起双校 PK</span><button type="button" class="btn quiet sm" id="scrPkClearBtn">清空</button></div>`;
    } else {
      bar.innerHTML = `
        <div class="row-between">
          <span class="caption-3">已选对决：<strong>${esc(picked[0])}</strong> <span class="text-accent">VS</span> <strong>${esc(picked[1])}</strong></span>
          <div class="row-wrap">
            <button type="button" class="btn ghost sm" id="scrPkRadarBtn">${iconSvg('sparkles', 'xs')} 六维雷达</button>
            <button type="button" class="btn ghost sm" id="scrPkDiffBtn">${iconSvg('layers', 'xs')} 逐条对比</button>
            <button type="button" class="btn ghost sm" id="scrPkReportBtn">${iconSvg('file-text', 'xs')} 深度研报</button>
            <button type="button" class="btn primary sm" id="scrPkPassportBtn">${iconSvg('shield-check', 'xs')} 8 维护照 PK</button>
            <button type="button" class="btn quiet sm" id="scrPkClearBtn">清空</button>
          </div>
        </div>
      `;
    }
    bar.querySelector('#scrPkClearBtn')?.addEventListener('click', () => { pickedForPk.clear(); renderResults(); });
    bar.querySelector('#scrPkRadarBtn')?.addEventListener('click', () => bus.emit('navigate', { view: 'discover', tab: 'radar', schoolA: picked[0], schoolB: picked[1] }));
    bar.querySelector('#scrPkDiffBtn')?.addEventListener('click', () => bus.emit('navigate', { view: 'discover', tab: 'diff', questionNo: 44, schools: picked }));
    bar.querySelector('#scrPkReportBtn')?.addEventListener('click', async () => {
      try {
        const { openResearchReportDialog } = await import('./research-report-modal.js');
        if (!container.isConnected) return;
        openResearchReportDialog({ initialSchools: picked });
      } catch { showToast('多校深度研报模块加载失败，请稍后重试', 'error'); }
    });
    bar.querySelector('#scrPkPassportBtn')?.addEventListener('click', () => {
      bus.emit('navigate', { view: 'ask' });
      clearTimeout(pkTimer);
      pkTimer = setTimeout(() => bus.emit('passport:open-pk', { schoolA: picked[0], schoolB: picked[1] }), 120);
    });
  };

  const renderResults = () => {
    if (isLoading) return;
    const listSlot = container.querySelector('#scrListSlot');
    const summaryEl = container.querySelector('#scrSummaryMeta');
    const pagerWrap = container.querySelector('#scrPagerWrap');
    if (!listSlot || !summaryEl || !pagerWrap) return;
    ['#scrExportCsvBtn', '#scrExportMdBtn', '#scrPrintBtn'].forEach(sel => { const b = container.querySelector(sel); if (b) b.disabled = false; });

    const sf = appState.studioFilters || {};
    const out = screenSchoolsByPolicy({
      allRows,
      schoolsMeta,
      selectedCriteria,
      region: sf.region || 'ALL',
      keyword,
      hasLinkOnly: Boolean(sf.hasLinkOnly),
      minMatch: 1
    });
    lastResults = out.results;
    summaryEl.innerHTML = selectedCriteria.length
      ? `扫描 <strong class="tabular">${out.totalScanned}</strong> 所高校，命中 <strong class="tabular text-accent">${out.matchedCount}</strong> 所（至少满足 1 项条件）`
      : `未勾选偏好条件 · 按透明度展示全部 <strong class="tabular">${out.matchedCount}</strong> 所高校`;

    if (!out.results.length) {
      listSlot.innerHTML = renderEmptyState({
        icon: 'compass',
        title: '没有完全符合当前条件的高校',
        desc: '试试减少勾选条件、放宽顶部地区筛选或清空搜索关键词。',
        actionLabel: '重置筛查条件',
        actionId: 'scrResetBtn'
      });
      listSlot.querySelector('#scrResetBtn')?.addEventListener('click', () => {
        selectedCriteria = ['high_transparency'];
        keyword = '';
        const sInput = container.querySelector('#scrSearchInput');
        if (sInput) sInput.value = '';
        container.querySelectorAll('[data-scr-crit]').forEach(b => {
          const on = selectedCriteria.includes(b.getAttribute('data-scr-crit'));
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        renderResults();
      });
      pagerWrap.innerHTML = '';
      syncPkBar();
      return;
    }

    const shown = out.results.slice(0, pageLimit);
    listSlot.innerHTML = `<div class="handbook-grid">${shown.map(item => {
      const checked = pickedForPk.has(item.school);
      const badgeCls = item.totalCriteria && item.matchCount === item.totalCriteria ? 'badge accent' : 'badge';
      return `
        <article class="wc-card scr-card stack-sm" data-scr-school="${esc(item.school)}">
          <div class="row-between">
            <div class="stack-xs min-w-0">
              <div class="row-sm">
                <label class="row-sm caption-5 shrink-0" style="cursor:pointer;">
                  <input type="checkbox" class="ak-checkbox" data-scr-pk="${esc(item.school)}" aria-label="勾选 ${esc(item.school)} 参与 PK" ${checked ? 'checked' : ''}>
                </label>
                <strong class="title-2 truncate">${esc(item.school)}</strong>
                ${item.city ? `<span class="caption-5 muted shrink-0">${esc(item.city)}</span>` : ''}
              </div>
              <span class="caption-5">覆盖度 ${item.score}/100 · 官网直链 ${item.linkRatio}% · 公开 ${item.total} 条</span>
            </div>
            <span class="${badgeCls} shrink-0">${item.totalCriteria ? `匹配 ${item.matchCount}/${item.totalCriteria} · ${item.compositeScore} 分` : `透明 ${item.score} 分`}</span>
          </div>
          ${item.details.length ? `
            <ul class="scr-evidence-list">
              ${item.details.map(d => {
                const pillCls = d.status === 'match' ? 'is-pass' : (d.status === 'missing' ? 'is-warn' : 'is-blocker');
                const pillTxt = d.status === 'match' ? '命中' : (d.status === 'missing' ? '暂未收录' : '未命中');
                return `
                  <li class="scr-evidence-item">
                    <div class="row-between">
                      <strong class="caption-4 text-primary">${esc(d.label)}</strong>
                      <span class="sim-pill ${pillCls}">${pillTxt}</span>
                    </div>
                    <p class="caption-5 muted">${esc(d.quote)}</p>
                    ${d.row ? `<div class="row-sm"><button type="button" class="btn link caption-5" data-scr-inspect="${esc(item.school)}::${esc(d.id)}">看条文全文</button>${/^https?:\/\//i.test(String(d.sourceUrl || '').trim()) ? `<a class="btn link caption-5" href="${esc(String(d.sourceUrl).trim())}" target="_blank" rel="noopener noreferrer">官网原文 ${iconSvg('arrow-up-right', 'xs')}</a>` : ''}</div>` : ''}
                  </li>
                `;
              }).join('')}
            </ul>
          ` : ''}
        </article>
      `;
    }).join('')}</div>`;

    listSlot.querySelectorAll('[data-scr-pk]').forEach(cb => {
      cb.addEventListener('change', () => {
        const sch = cb.getAttribute('data-scr-pk');
        if (cb.checked) {
          if (pickedForPk.size >= 2) {
            cb.checked = false;
            showToast('最多同时勾选 2 所高校发起 PK，请先取消一所', 'info', 2200);
            return;
          }
          pickedForPk.add(sch);
        } else {
          pickedForPk.delete(sch);
        }
        syncPkBar();
      });
    });

    listSlot.querySelectorAll('[data-scr-inspect]').forEach(btn => {
      btn.addEventListener('click', () => {
        const [sch, critId] = String(btn.getAttribute('data-scr-inspect') || '').split('::');
        const hitSchool = shown.find(x => x.school === sch);
        const row = hitSchool?.details?.find(d => d.id === critId)?.row;
        if (row) openEvidenceInspector(row);
      });
    });

    const remain = out.results.length - shown.length;
    pagerWrap.innerHTML = remain > 0
      ? `<button type="button" class="btn ghost sm" id="scrMoreBtn">再加载 ${Math.min(24, remain)} 所（还剩 ${remain} 所）</button>`
      : (out.results.length ? `<span class="caption-5">已展示全部 ${out.results.length} 所匹配高校</span>` : '');
    pagerWrap.querySelector('#scrMoreBtn')?.addEventListener('click', () => { pageLimit += 24; renderResults(); });
    syncPkBar();
  };

  const renderLoadingState = () => {
    const summaryEl = container.querySelector('#scrSummaryMeta');
    const listSlot = container.querySelector('#scrListSlot');
    const pagerWrap = container.querySelector('#scrPagerWrap');
    ['#scrExportCsvBtn', '#scrExportMdBtn', '#scrPrintBtn'].forEach(sel => { const b = container.querySelector(sel); if (b) b.disabled = true; });
    if (summaryEl) summaryEl.textContent = '正在同步全国高校公开条款…';
    if (pagerWrap) pagerWrap.innerHTML = '';
    if (listSlot) {
      listSlot.setAttribute('aria-busy', 'true');
      listSlot.innerHTML = `
        <div class="handbook-grid" aria-hidden="true">
          ${Array.from({ length: 3 }).map(() => `
            <div class="wc-card stack-sm">
              <div class="row-between"><div class="skeleton" style="height:20px;width:48%;"></div><div class="skeleton" style="height:22px;width:26%;"></div></div>
              <div class="skeleton" style="height:14px;width:72%;"></div>
              <div class="skeleton" style="height:58px;width:100%;"></div>
              <div class="skeleton" style="height:58px;width:100%;"></div>
            </div>
          `).join('')}
        </div>
        <p class="caption-4 muted" style="text-align:center;">正在同步 365 所高校公开条款以执行条件筛查，首次加载约需 5–10 秒（完成后本机缓存将秒开）…</p>
      `;
    }
  };

  const loadData = async () => {
    const seq = ++loadSeq;
    if (!container.querySelector('#scrRoot')) buildShell();
    isLoading = !isHandbookCacheLive();
    if (isLoading) renderLoadingState();
    const [rows, meta] = await Promise.all([
      getActiveAnswers('').catch(() => []),
      getSchoolCompletenessList().catch(() => [])
    ]);
    if (seq !== loadSeq || !container.isConnected) return;
    if (!Array.isArray(rows) || !rows.length) {
      isLoading = false;
      container.innerHTML = renderEmptyState({
        icon: 'warning',
        title: '暂无法连接全国高校条款库',
        desc: appState.dbError || '断网状态下不编造选校结果，恢复网络后重试即可。',
        actionLabel: '重新连接',
        actionId: 'scrRetryBtn'
      });
      container.querySelector('#scrRetryBtn')?.addEventListener('click', async () => { await loadAllHandbookAnswers(true).catch(() => {}); if (!container.isConnected) return; loadData(); });
      return;
    }
    allRows = rows;
    schoolsMeta = Array.isArray(meta) ? meta : [];
    isLoading = false;
    container.querySelector('#scrListSlot')?.removeAttribute('aria-busy');
    renderResults();
  };

  const offStudio = bus.on('studio:filters', () => { pageLimit = 24; renderResults(); });
  loadData();
  return () => { loadSeq += 1; clearTimeout(searchTimer); clearTimeout(pkTimer); offStudio(); };
}
