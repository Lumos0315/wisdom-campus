import { listBookmarks } from '../lib/bookmarks.js';
import { appState, esc } from '../lib/bus.js';
import { tryNativePrintHtml } from '../lib/native-bridge.js';
import { downloadBlobFile, sanitizeFilename } from '../lib/format-utils.js';
import { fetchSchoolRowsFast } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import {
  REPORT_PRESETS,
  buildMultiSchoolResearchReport,
  formatResearchReportMarkdown,
  formatResearchReportPrintHtml
} from '../lib/research-report-engine.js';
import { copyTextWithToast, openSheetDialog, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
import { openSchoolSwitcherDialog } from './school-switcher-opener.js';

export function openResearchReportDialog({ initialSchools = [] } = {}) {
  const defaults = [appState.school || '湖南文理学院', '清华大学', '浙江大学'];
  let pickedSchools = Array.from(new Set(
    (Array.isArray(initialSchools) && initialSchools.length ? initialSchools : defaults)
      .map(s => String(s || '').trim())
      .filter(Boolean)
  )).slice(0, 4);
  if (pickedSchools.length < 2) {
    for (const d of defaults) {
      if (pickedSchools.length >= 2) break;
      if (!pickedSchools.includes(d)) pickedSchools.push(d);
    }
  }
  let currentReport = null;
  let loadSeq = 0;

  const bodyHtml = `
    <div class="rr-shell stack-md">
      <section class="surface-paper stack-sm">
        <div class="row-between">
          <div class="stack-xs">
            <strong class="title-4">${iconSvg('file-text', 'sm')} 多校政策深度调研报告（2–4 校全景矩阵）</strong>
            <span class="caption-5">并发拉取各校真实官网条款，生成 8 维分歧矩阵、红线警示与关联个人批注；支持导出 Markdown 或独立排版打印 PDF。</span>
          </div>
          <button type="button" class="btn primary sm shrink-0" id="rrRunBtn">${iconSvg('sparkles', 'sm')} 生成深度研报</button>
        </div>
        <div class="row-wrap" role="group" aria-label="快捷高校组合">
          <span class="caption-5">预设组合：</span>
          ${REPORT_PRESETS.map(p => `<button type="button" class="wc-filter-chip" data-rr-preset="${esc(p.id)}">${esc(p.label)}</button>`).join('')}
        </div>
        <div class="rr-school-tags" id="rrSchoolTags"></div>
      </section>
      <div id="rrReportSlot" class="stack-md" aria-live="polite"></div>
    </div>
  `;

  openSheetDialog({
    id: 'wcResearchReportDialog',
    title: '多校政策深度调研报告',
    bodyHtml,
    footerHtml: `<form method="dialog"><button class="btn ghost sm" value="cancel">关闭</button></form><button type="button" class="btn ghost sm" id="rrCopySummaryBtn" disabled>${iconSvg('copy', 'xs')} 复制核心结论</button><button type="button" class="btn ghost sm" id="rrPrintBtn" disabled>${iconSvg('file-pdf', 'xs')} 打印 / 另存 PDF</button><button type="button" class="btn primary sm" id="rrExportMdBtn" disabled>${iconSvg('download', 'xs')} 下载研报 .md</button>`,
    onMount(dlg) {
      const tagsEl = dlg.querySelector('#rrSchoolTags');
      const slotEl = dlg.querySelector('#rrReportSlot');
      const runBtn = dlg.querySelector('#rrRunBtn');
      const mdBtn = dlg.querySelector('#rrExportMdBtn');
      const printBtn = dlg.querySelector('#rrPrintBtn');
      const copyBtn = dlg.querySelector('#rrCopySummaryBtn');

      const syncActionBtns = (ready) => {
        [mdBtn, printBtn, copyBtn].forEach(b => { if (b) b.disabled = !ready; });
      };

      const renderTags = () => {
        if (!tagsEl) return;
        const canRemove = pickedSchools.length > 2;
        tagsEl.innerHTML = `${pickedSchools.map((sch, idx) => `
          <span class="rr-school-tag">
            <strong>${esc(sch)}</strong>
            <button type="button" class="rr-tag-del" data-rr-del="${idx}" aria-label="移除 ${esc(sch)}" ${canRemove ? '' : 'disabled'}>×</button>
          </span>
        `).join('')}${pickedSchools.length < 4 ? `<button type="button" class="btn ghost sm" id="rrAddSchoolBtn">${iconSvg('plus', 'xs')} 添加高校（${pickedSchools.length}/4）</button>` : ''}`;
        tagsEl.querySelectorAll('[data-rr-del]').forEach(btn => {
          btn.addEventListener('click', () => {
            if (pickedSchools.length <= 2) return;
            const idx = Number(btn.getAttribute('data-rr-del'));
            pickedSchools = pickedSchools.filter((_, i) => i !== idx);
            currentReport = null;
            syncActionBtns(false);
            renderTags();
          });
        });
        tagsEl.querySelector('#rrAddSchoolBtn')?.addEventListener('click', () => {
          openSchoolSwitcherDialog((picked) => {
            if (!picked) return;
            if (pickedSchools.includes(picked)) { showToast(`「${picked}」已在列表中`, 'info', 2000); return; }
            if (pickedSchools.length >= 4) { showToast('最多同时生成 4 所高校的深度研报', 'info', 2200); return; }
            pickedSchools = [...pickedSchools, picked];
            currentReport = null;
            syncActionBtns(false);
            renderTags();
          });
        });
      };

      const generate = async () => {
        if (pickedSchools.length < 2) { showToast('请至少选择 2 所高校', 'info'); return; }
        const seq = ++loadSeq;
        currentReport = null;
        syncActionBtns(false);
        if (runBtn) runBtn.disabled = true;
        slotEl.innerHTML = `<div class="surface-paper caption-4">正在并行核验 ${esc(pickedSchools.join('、'))} 的 8 大核心校规条款…</div>`;
        try {
          const rowsBySchool = {};
          const entries = await Promise.all(pickedSchools.map(async (sch) => {
            const rows = await fetchSchoolRowsFast(sch).catch(() => []);
            return [sch, Array.isArray(rows) ? rows : []];
          }));
          if (seq !== loadSeq || !dlg.isConnected) return;
          entries.forEach(([sch, rows]) => { rowsBySchool[sch] = rows; });
          const report = buildMultiSchoolResearchReport({
            schools: pickedSchools,
            rowsBySchool,
            bookmarks: listBookmarks()
          });
          currentReport = report;
          syncActionBtns(true);
          const headCols = report.schools.map(s => `<th>${esc(s)}</th>`).join('');
          const rowsHtml = report.dimensionMatrix.map(d => {
            const cells = d.cells.map(c => {
              const cls = c.severity === 'danger' ? 'is-blocker' : (c.severity === 'safe' ? 'is-pass' : 'is-warn');
              return `<td>
                <div class="row-between" style="margin-bottom:4px;">
                  <span class="sim-pill ${cls}">${esc(c.severityLabel)}</span>
                  ${c.score ? `<strong class="caption-5 mono">${c.score}</strong>` : ''}
                </div>
                <p class="caption-5 muted" style="margin:0 0 4px;">${esc(c.alertText)}</p>
                ${c.row ? `<button type="button" class="btn link caption-5" data-rr-inspect="${esc(c.school)}::${esc(d.id)}">原文</button>` : ''}
              </td>`;
            }).join('');
            return `<tr>
              <th scope="row"><strong>${esc(d.label)}</strong>${d.isKeyBattleground ? `<div class="rr-cell-badge">核心分歧 · ${d.scoreSpread}</div>` : ''}</th>
              ${cells}
            </tr>`;
          }).join('');
          slotEl.innerHTML = `
            <div class="surface-paper stack-xs" style="border-left:4px solid var(--accent);">
              <strong class="title-4">执行摘要</strong>
              <p class="body-6">${esc(report.executiveSummary)}</p>
            </div>
            <div class="rr-kpi-grid">
              ${report.schoolSummaries.map(s => `
                <article class="wc-card stack-xs">
                  <strong class="title-4 truncate">${esc(s.school)}</strong>
                  <div class="heading-3 tabular text-accent">${s.transparencyScore}<small class="caption-5 muted">/100</small></div>
                  <span class="caption-5">收录 ${s.coveredCount}/${s.totalDims} · 直链 ${s.directLinkCount} · 红线 ${s.dangerCount}</span>
                </article>
              `).join('')}
            </div>
            <div class="rr-matrix-wrap">
              <table class="rr-matrix-table">
                <thead><tr><th>核验维度</th>${headCols}</tr></thead>
                <tbody>${rowsHtml}</tbody>
              </table>
            </div>
            ${report.redlineAlerts.length ? `
              <section class="stack-xs">
                <strong class="title-4">重点高危红线警示（${report.redlineAlerts.length} 项）</strong>
                <ul class="rr-redline-list">
                  ${report.redlineAlerts.slice(0, 8).map(a => `<li class="caption-4"><strong>${esc(a.school)} · ${esc(a.dimLabel)}：</strong>${esc(a.alertText)}</li>`).join('')}
                </ul>
              </section>
            ` : ''}
            ${report.relatedBookmarks.length ? `
              <section class="surface-paper stack-xs">
                <strong class="title-4">${iconSvg('bookmark', 'xs')} 关联本机个人批注（${report.relatedBookmarks.length} 条）</strong>
                ${report.relatedBookmarks.map(b => `<p class="caption-4 muted" style="margin:0;"><strong>${esc(b.school)} · ${esc(b.title)}：</strong>${esc(b.note || '已收藏待补充笔记')}</p>`).join('')}
              </section>
            ` : ''}
          `;
          slotEl.querySelectorAll('[data-rr-inspect]').forEach(btn => {
            btn.addEventListener('click', () => {
              const [sch, dimId] = String(btn.getAttribute('data-rr-inspect') || '').split('::');
              const dim = report.dimensionMatrix.find(d => d.id === dimId);
              const cell = dim?.cells?.find(c => c.school === sch);
              if (cell?.row) openEvidenceInspector(cell.row);
            });
          });
        } catch (err) {
          if (seq === loadSeq && dlg.isConnected) {
            slotEl.innerHTML = `<div class="surface-paper caption-4 text-danger">研报生成失败：${esc(err?.message || '网络波动，请稍后重试')}</div>`;
          }
        } finally {
          if (seq === loadSeq && runBtn) runBtn.disabled = false;
        }
      };

      dlg.querySelectorAll('[data-rr-preset]').forEach(btn => {
        btn.addEventListener('click', () => {
          const preset = REPORT_PRESETS.find(p => p.id === btn.getAttribute('data-rr-preset'));
          if (!preset) return;
          dlg.querySelectorAll('[data-rr-preset]').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
          pickedSchools = [...preset.schools];
          renderTags();
          generate();
        });
      });
      runBtn?.addEventListener('click', generate);
      mdBtn?.addEventListener('click', () => {
        if (!currentReport) return;
        const md = formatResearchReportMarkdown(currentReport);
        const fname = `${sanitizeFilename(`${currentReport.schools.join('vs')}-深度研报`)}.md`;
        if (downloadBlobFile(fname, md, 'text/markdown;charset=utf-8')) showToast(`已导出 ${fname}`, 'success');
      });
      printBtn?.addEventListener('click', () => {
        if (!currentReport) return;
        const html = formatResearchReportPrintHtml(currentReport);
        if (tryNativePrintHtml(`${currentReport.schools.join('vs')}政策深度研报`, html)) {
          showToast('已调起系统打印 / 另存 PDF', 'success');
          return;
        }
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const win = window.open(url, '_blank', 'noopener');
        if (!win) showToast('浏览器拦截了弹出窗口，请允许弹窗或下载 Markdown 研报', 'info', 3500);
        else setTimeout(() => { try { win.focus(); win.print(); } catch {} }, 350);
        setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 60000);
      });
      copyBtn?.addEventListener('click', () => {
        if (currentReport) copyTextWithToast(currentReport.executiveSummary, '已复制研报核心结论', '复制失败，请手动选中复制', 'info');
      });
      dlg.addEventListener('close', () => { loadSeq += 1; }, { once: true });

      renderTags();
      generate();
    }
  });
}
