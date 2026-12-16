/* ==========================================================================
   WisdomCampus · 学校列表与覆盖完整度数据表 (school-score.js)
   - 遵循 modern-web-guidance (responsive-table)：
     · role="region" + tabindex="0" + container-type: inline-size
     · 粘性列头 + 语义 <th scope="row"> 单行省略 + 窄容器自动堆叠卡片化
   - A/B 级分布改为直观分段横条，整行可点直达本校手册
   ========================================================================== */

import { matchRegionGroup } from '../data/city-coords.js';
import { appState, bus, esc, setGlobalSchool } from '../lib/bus.js';
import { getSchoolCompletenessList, isHandbookCacheLive, loadAllHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { renderEmptyState, showToast } from './feedback.js';

export function mountSchoolScoreBoard(container) {
  if (!container) return () => {};

  let sortKey = 'score';
  let sortDir = -1;
  let keyword = '';

  const renderAbSegmentBar = (aCount, bCount, total) => {
    const t = Math.max(1, Number(total) || (aCount + bCount));
    const aPct = Math.round((aCount / t) * 100);
    const bPct = Math.round((bCount / t) * 100);
    return `
      <div class="ab-bar-wrap" title="高可信 A 级 ${aCount} 条 · 官方 B 级 ${bCount} 条">
        <span class="ab-bar" aria-hidden="true">
          <i class="ab-seg-a" style="width:${aPct}%"></i>
          <i class="ab-seg-b" style="width:${bPct}%"></i>
        </span>
        <span class="caption-5 tabular">A ${aCount} / B ${bCount}</span>
      </div>
    `;
  };

  const draw = async () => {
    if (!isHandbookCacheLive() && appState.dbStatus !== 'offline' && !container.querySelector('.wc-data-table')) {
      container.innerHTML = `
        <div class="stack-md" aria-busy="true">
          <div class="wc-card row-between">
            <div>
              <h2 class="heading-4">全国高校收录列表</h2>
              <p class="caption-3 mt-xs">正在汇总各校公开规定数量与官网直链比例，稍候片刻即可按覆盖度排序与筛选…</p>
            </div>
            <span class="caption-4 text-accent">正在整理列表</span>
          </div>
          <div class="wc-card stack-sm">
            ${Array.from({ length: 7 }, (_, i) => `
              <div class="row-between" style="padding:10px 0;${i < 6 ? 'border-bottom:1px solid var(--hairline);' : ''}">
                <div class="skeleton" style="height:18px;width:28%;"></div>
                <div class="skeleton" style="height:16px;width:14%;"></div>
                <div class="skeleton" style="height:16px;width:22%;"></div>
                <div class="skeleton" style="height:28px;width:14%;"></div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }
    const list = await getSchoolCompletenessList();
    if (!list.length) {
      container.innerHTML = renderEmptyState({
        icon: 'warning',
        title: '暂无法连接高校列表',
        desc: appState.dbError || '当前网络不可达，断网时不会展示虚构榜单。',
        actionLabel: '重新连接',
        actionId: 'scoreRetryBtn'
      });
      container.querySelector('#scoreRetryBtn')?.addEventListener('click', async () => {
        await loadAllHandbookAnswers(true);
        draw();
      });
      return;
    }

    const sf = appState.studioFilters || {};
    const kw = keyword.trim().toLowerCase();
    let filtered = list.filter(s => {
      if (sf.region && sf.region !== 'ALL' && !matchRegionGroup(s.city, sf.region)) return false;
      if (sf.hasLinkOnly && s.linkRatio <= 0) return false;
      if (kw && !`${s.school} ${s.city}`.toLowerCase().includes(kw)) return false;
      return true;
    });

    filtered = filtered.slice().sort((a, b) => {
      if (sortKey === 'school') return a.school.localeCompare(b.school, 'zh-CN') * sortDir;
      return ((a[sortKey] || 0) - (b[sortKey] || 0)) * sortDir || (b.total - a.total);
    });

    const avgScore = filtered.length ? Math.round(filtered.reduce((s, x) => s + x.score, 0) / filtered.length) : 0;
    const arrow = (k) => sortKey === k ? (sortDir === -1 ? ' ↓' : ' ↑') : '';

    container.innerHTML = `
      <div class="stack-md">
        <div class="wc-card row-between">
          <div>
            <h2 class="heading-4" id="schoolListCaption">${list.length} 所高校收录列表</h2>
            <p class="caption-3 mt-xs">当前匹配 <strong class="tabular">${filtered.length}</strong> 所，平均覆盖度 <strong class="tabular">${avgScore} / 100</strong>。点击任意一行直达该校政策手册。</p>
          </div>
          <input type="search" id="scoreSearchInput" class="field" style="width:min(280px,100%);" value="${esc(keyword)}" placeholder="按校名或城市筛选…">
        </div>

        <div class="data-table-wrap" tabindex="0" role="region" aria-labelledby="schoolListCaption">
          <table class="wc-data-table">
            <thead>
              <tr>
                <th scope="col"><button type="button" class="sort-btn ${sortKey === 'school' ? 'is-sorted' : ''}" data-sort-col="school">学校名称${arrow('school')}</button></th>
                <th scope="col">城市</th>
                <th scope="col"><button type="button" class="sort-btn ${sortKey === 'score' ? 'is-sorted' : ''}" data-sort-col="score">覆盖度${arrow('score')}</button></th>
                <th scope="col"><button type="button" class="sort-btn ${sortKey === 'total' ? 'is-sorted' : ''}" data-sort-col="total">公开规定${arrow('total')}</button></th>
                <th scope="col"><button type="button" class="sort-btn ${sortKey === 'aCount' ? 'is-sorted' : ''}" data-sort-col="aCount">来源结构${arrow('aCount')}</button></th>
                <th scope="col"><button type="button" class="sort-btn ${sortKey === 'linkRatio' ? 'is-sorted' : ''}" data-sort-col="linkRatio">官网链接${arrow('linkRatio')}</button></th>
                <th scope="col" class="col-action">入学包</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.slice(0, 60).map(s => `
                <tr class="school-row" data-row-school="${esc(s.school)}">
                  <th scope="row" title="${esc(s.school)}">
                    <span class="school-cell-name">${esc(s.school)}</span>
                  </th>
                  <td data-label="城市" class="caption-3">${esc(s.city || '—')}</td>
                  <td data-label="覆盖度">
                    <strong class="tabular ${s.score >= 80 ? 'text-accent' : ''}">${s.score}</strong>
                    <span class="caption-5">/100</span>
                  </td>
                  <td data-label="本校直达 / 总问数" class="tabular">${s.direct != null ? s.direct : s.linkCount} 条 / 共 ${s.total} 问</td>
                  <td data-label="来源结构">${renderAbSegmentBar(s.aCount, s.bCount, s.total)}</td>
                  <td data-label="官网链接">
                    <div class="row-sm">
                      <span class="trust-bar"><i style="width:${s.linkRatio}%"></i></span>
                      <span class="caption-5 tabular">${s.linkRatio}%</span>
                    </div>
                  </td>
                  <td data-label="操作" class="col-action">
                    <button type="button" class="btn ghost sm" data-pdf-school="${esc(s.school)}">${iconSvg('file-pdf', 'sm')} 导出 PDF</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-sort-col]').forEach(btn => {
      btn.addEventListener('click', () => {
        const col = btn.getAttribute('data-sort-col');
        if (sortKey === col) sortDir = -sortDir;
        else { sortKey = col; sortDir = col === 'school' ? 1 : -1; }
        draw();
      });
    });

    const sInput = container.querySelector('#scoreSearchInput');
    sInput?.addEventListener('input', () => {
      keyword = sInput.value;
      draw();
      const refreshed = container.querySelector('#scoreSearchInput');
      if (refreshed) { refreshed.focus(); refreshed.setSelectionRange(keyword.length, keyword.length); }
    });

    // 整行可点直达该校政策手册（点击 PDF 按钮时阻止冒泡）
    container.querySelectorAll('.school-row').forEach(tr => {
      tr.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        const sch = tr.getAttribute('data-row-school');
        if (sch) {
          setGlobalSchool(sch);
          bus.emit('navigate', { view: 'handbook' });
        }
      });
    });

    container.querySelectorAll('[data-pdf-school]').forEach(btn => {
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
        } finally {
          btn.disabled = false;
        }
      });
    });
  };

  const offStudio = bus.on('studio:filters', draw);
  draw();
  return () => offStudio();
}
