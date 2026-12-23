import { appState, bus, esc } from '../lib/bus.js';
import { downloadBlobFile, readLS, sanitizeFilename, writeLS } from '../lib/format-utils.js';
import { fetchSchoolRowsFast } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { tryNativePrintHtml } from '../lib/native-bridge.js';
import {
  AID_PRESETS,
  DEFAULT_AID_PROFILE,
  SCHOLARSHIP_PROFILE_STORAGE_KEY,
  buildScholarshipAidIcs,
  formatScholarshipAidMarkdown,
  formatScholarshipAidPrintHtml,
  normalizeAidProfile,
  runScholarshipAidAudit
} from '../lib/scholarship-aid-engine.js';
import { copyTextWithToast, openSheetDialog, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
import { openSchoolSwitcherDialog } from './school-switcher-opener.js';

function renderWaterfallSvg(report) {
  const active = report.items.filter(it => it.selectedInOptimal && it.amount > 0);
  if (!active.length) {
    return `<div class="surface-paper caption-4 muted" style="padding:14px;">当前条件下暂无可叠加现金资助项，可调整上方学业或勤工助学工时实时试算。</div>`;
  }
  const maxVal = Math.max(...active.map(it => it.amount), 1000);
  const rows = active.map(it => {
    const pct = Math.max(8, Math.round((it.amount / maxVal) * 100));
    const cls = it.category === 'loan' ? 'is-loan' : (it.category === 'work' ? 'is-work' : 'is-grant');
    return `
      <div class="sa-bar-row">
        <div class="sa-bar-meta">
          <span class="caption-4 text-primary truncate">${esc(it.name)}</span>
          <strong class="caption-3 mono">¥${it.amount.toLocaleString('zh-CN')}</strong>
        </div>
        <div class="sa-bar-track"><div class="sa-bar-fill ${cls}" style="width:${pct}%;"></div></div>
      </div>
    `;
  }).join('');
  return `<div class="sa-waterfall stack-xs">${rows}</div>`;
}

export function openScholarshipAidDialog({ initialSchool = '', initialPreset = '' } = {}) {
  let activeSchool = initialSchool || appState.school || '湖南文理学院';
  const savedRaw = readLS(SCHOLARSHIP_PROFILE_STORAGE_KEY, null);
  const saved = savedRaw && typeof savedRaw === 'object' && !Array.isArray(savedRaw) ? savedRaw : null;
  const presetObj = initialPreset ? AID_PRESETS.find(p => p.id === initialPreset) : null;
  let profile = normalizeAidProfile(presetObj?.profile || saved || DEFAULT_AID_PROFILE);
  let schoolRows = [];
  let latestReport = null;
  let loadSeq = 0;

  const bodyHtml = `
    <div class="sa-shell stack-md">
      <div class="surface-paper stack-sm">
        <div class="row-between">
          <div class="stack-xs min-w-0">
            <span class="caption-3 text-accent"><strong>${iconSvg('trophy', 'sm')} 奖助学金与勤工助学全额测算器 · 互斥选优引擎</strong></span>
            <p class="caption-5">对照国家 2024–2026 提标政策与本校公开细则，自动识别「国奖 vs 国励志」互斥红线，算出合法可叠加最高年度资助总额（100% 仅存本机）。</p>
          </div>
          <button type="button" class="btn ghost sm shrink-0" id="saSchoolBtn">${iconSvg('map-pin', 'sm')} <span id="saSchoolLabel">${esc(activeSchool)}</span></button>
        </div>
        <div class="row-wrap" role="group" aria-label="一键体验资助方案画像">
          <span class="caption-5">一键试算画像：</span>
          ${AID_PRESETS.map(p => `<button type="button" class="wc-filter-chip" data-sa-preset="${esc(p.id)}" title="${esc(p.desc)}">${esc(p.label)}</button>`).join('')}
        </div>
      </div>

      <section class="wc-card stack-sm" aria-label="个人资助测算条件">
        <div class="row-between">
          <strong class="title-4">我的学业与家庭资助条件（0ms 实时重算）</strong>
          <button type="button" class="btn quiet sm" id="saResetBtn">重置默认</button>
        </div>
        <div class="sa-inputs-grid">
          <label class="ga-field"><span class="caption-5">当前年级</span>
            <select id="saGrade" class="field">
              ${['大一', '大二', '大三', '大四'].map(g => `<option value="${g}" ${profile.grade === g ? 'selected' : ''}>${g}</option>`).join('')}
            </select>
          </label>
          <label class="ga-field"><span class="caption-5">家庭经济困难认定</span>
            <select id="saFamilyTier" class="field">
              <option value="none" ${profile.familyTier === 'none' ? 'selected' : ''}>非困难生</option>
              <option value="general" ${profile.familyTier === 'general' ? 'selected' : ''}>一般困难</option>
              <option value="special" ${profile.familyTier === 'special' ? 'selected' : ''}>特别困难 / 建档立卡</option>
            </select>
          </label>
          <label class="ga-field"><span class="caption-5">均绩 GPA（0–5）</span><input id="saGpa" type="number" step="0.05" min="0" max="5" class="field" value="${profile.gpa}"></label>
          <label class="ga-field"><span class="caption-5">专业综测前 (%)</span><input id="saRankPct" type="number" step="1" min="1" max="100" class="field" value="${profile.rankPct}"></label>
          <label class="ga-field"><span class="caption-5">本学年挂科门数</span><input id="saFailedCount" type="number" step="1" min="0" max="20" class="field" value="${profile.failedCount}"></label>
          <label class="ga-field"><span class="caption-5">年学费（元）</span><input id="saTuition" type="number" step="200" min="0" max="30000" class="field" value="${profile.tuitionAnnual}"></label>
          <label class="ga-field"><span class="caption-5">勤工助学（时/月）</span><input id="saWorkHours" type="number" step="2" min="0" max="40" class="field" value="${profile.workStudyHoursMonth}"></label>
          <div class="ga-field" style="justify-content:flex-end;">
            <label class="row-sm caption-5" style="cursor:pointer;"><input type="checkbox" id="saNatAward" ${profile.hasNationalAward ? 'checked' : ''}><span>国赛/论文破格</span></label>
            <label class="row-sm caption-5" style="cursor:pointer;"><input type="checkbox" id="saDiscipline" ${profile.hasDisciplineRecord ? 'checked' : ''}><span>有未解除处分</span></label>
          </div>
        </div>
      </section>

      <div id="saResultHost" class="stack-md" aria-live="polite"></div>
    </div>
  `;

  openSheetDialog({
    id: 'wcScholarshipAidDialog',
    title: '奖助学金与勤工助学全额测算器',
    bodyHtml,
    onMount(dlg) {
      const q = (sel) => dlg.querySelector(sel);
      const resultHost = q('#saResultHost');
      const schoolLabel = q('#saSchoolLabel');

      const syncInputs = () => {
        if (q('#saGrade')) q('#saGrade').value = profile.grade;
        if (q('#saFamilyTier')) q('#saFamilyTier').value = profile.familyTier;
        if (q('#saGpa')) q('#saGpa').value = profile.gpa;
        if (q('#saRankPct')) q('#saRankPct').value = profile.rankPct;
        if (q('#saFailedCount')) q('#saFailedCount').value = profile.failedCount;
        if (q('#saTuition')) q('#saTuition').value = profile.tuitionAnnual;
        if (q('#saWorkHours')) q('#saWorkHours').value = profile.workStudyHoursMonth;
        if (q('#saNatAward')) q('#saNatAward').checked = profile.hasNationalAward;
        if (q('#saDiscipline')) q('#saDiscipline').checked = profile.hasDisciplineRecord;
      };

      const readInputs = () => {
        profile = normalizeAidProfile({
          grade: q('#saGrade')?.value,
          familyTier: q('#saFamilyTier')?.value,
          gpa: q('#saGpa')?.value,
          rankPct: q('#saRankPct')?.value,
          failedCount: q('#saFailedCount')?.value,
          tuitionAnnual: q('#saTuition')?.value,
          workStudyHoursMonth: q('#saWorkHours')?.value,
          hasNationalAward: q('#saNatAward')?.checked,
          hasDisciplineRecord: q('#saDiscipline')?.checked
        });
        writeLS(SCHOLARSHIP_PROFILE_STORAGE_KEY, profile);
        bus.emit('profiles:change', { source: 'scholarship' });
      };

      const renderReport = () => {
        latestReport = runScholarshipAidAudit({ school: activeSchool, profile, schoolRows });
        const r = latestReport;
        resultHost.innerHTML = `
          <section class="wc-card stack-sm" aria-label="年度资助测算总览">
            <div class="sa-kpi-grid">
              <div class="sa-kpi-card is-accent">
                <span class="caption-5">最高合规无偿奖助 + 勤工</span>
                <strong class="title-1 mono text-accent">¥${r.maxGrantTotal.toLocaleString('zh-CN')}</strong>
                <span class="caption-5">不含贷款，已剔除互斥冲突</span>
              </div>
              <div class="sa-kpi-card">
                <span class="caption-5">含全额贴息助学贷款</span>
                <strong class="title-1 mono">¥${r.maxWithLoanTotal.toLocaleString('zh-CN')}</strong>
                <span class="caption-5">在校期间财政 100% 贴息</span>
              </div>
              <div class="sa-kpi-card">
                <span class="caption-5">命中本校官网依据</span>
                <strong class="title-1 mono">${r.officialMatchedCount} / ${r.totalPrograms}</strong>
                <span class="caption-5">未收录项按国家统一标准标明</span>
              </div>
            </div>

            ${r.conflicts.length ? `
              <div class="sa-conflict-box stack-xs">
                ${r.conflicts.map(c => `
                  <div class="row-sm" style="align-items:flex-start;">
                    <span class="text-accent shrink-0">${iconSvg('warning', 'sm')}</span>
                    <div class="stack-xs min-w-0">
                      <strong class="caption-3 text-accent">${esc(c.title)}</strong>
                      <p class="caption-4">${esc(c.detail)}</p>
                    </div>
                  </div>
                `).join('')}
              </div>
            ` : ''}

            <div class="stack-xs">
              <strong class="caption-3 text-primary">最优合规叠加构成瀑布图</strong>
              ${renderWaterfallSvg(r)}
            </div>

            <div class="row-wrap pt-sm border-t">
              <button type="button" class="btn primary sm" id="saExportIcsBtn">${iconSvg('calendar', 'xs')} 导出资助死线 .ics</button>
              <button type="button" class="btn ghost sm" id="saPrintBtn">${iconSvg('file-pdf', 'xs')} 打印 A4 资助方案</button>
              <button type="button" class="btn ghost sm" id="saCopyMdBtn">${iconSvg('copy', 'xs')} 复制 Markdown</button>
              <button type="button" class="btn ghost sm" id="saDownloadMdBtn">${iconSvg('download', 'xs')} 下载 .md</button>
            </div>
          </section>

          <section class="sa-prog-grid" aria-label="7 大资助通道核验明细">
            ${r.items.map((it, idx) => `
              <article class="wc-card sa-prog-card ${it.selectedInOptimal ? 'is-pass' : (it.excludedByMutex ? 'is-warn' : 'is-muted')} stack-xs">
                <div class="row-between">
                  <strong class="title-4">${esc(it.name)}</strong>
                  <span class="badge ${it.selectedInOptimal ? 'grade-a' : (it.excludedByMutex ? 'grade-b' : 'grade-c')}">
                    ${it.selectedInOptimal ? `¥${it.amount.toLocaleString('zh-CN')}` : (it.excludedByMutex ? '互斥舍弃' : '暂不符')}
                  </span>
                </div>
                <span class="caption-5">${iconSvg('clock', 'xs')} 窗口：${esc(it.monthWindow)}</span>
                <p class="caption-4 text-primary">${esc(it.reason)}</p>
                <p class="caption-5 muted">行动建议：${esc(it.action)}</p>
                <div class="row-between pt-sm border-t" style="margin-top:auto;">
                  <span class="caption-5 truncate">${it.hasOfficialRow ? `本校依据：${esc(it.officialDomain || '公开库')}` : '国家 2024–2026 统一标准参考'}</span>
                  ${it.officialRow ? `<button type="button" class="btn link caption-5 shrink-0" data-sa-inspect="${idx}">查看原文 ${iconSvg('arrow-up-right', 'xs')}</button>` : ''}
                </div>
              </article>
            `).join('')}
          </section>
        `;

        resultHost.querySelectorAll('[data-sa-inspect]').forEach(btn => {
          btn.addEventListener('click', () => {
            const it = latestReport?.items?.[Number(btn.getAttribute('data-sa-inspect'))];
            if (it?.officialRow) openEvidenceInspector(it.officialRow);
          });
        });

        resultHost.querySelector('#saExportIcsBtn')?.addEventListener('click', () => {
          if (!latestReport) return;
          const ics = buildScholarshipAidIcs(latestReport);
          if (!ics) return;
          const fname = `${sanitizeFilename(`WisdomCampus-${activeSchool}-奖助学金申请日历`)}.ics`;
          if (downloadBlobFile(fname, ics, 'text/calendar;charset=utf-8')) {
            showToast('已导出奖助申请日历 .ics（含提前 3 天提醒）', 'success', 3200);
          }
        });

        resultHost.querySelector('#saCopyMdBtn')?.addEventListener('click', () => {
          if (!latestReport) return;
          copyTextWithToast(formatScholarshipAidMarkdown(latestReport), '已复制奖助学金全额测算方案');
        });

        resultHost.querySelector('#saDownloadMdBtn')?.addEventListener('click', () => {
          if (!latestReport) return;
          const md = formatScholarshipAidMarkdown(latestReport);
          const fname = `${sanitizeFilename(`WisdomCampus-${activeSchool}-奖助测算方案`)}.md`;
          if (downloadBlobFile(fname, md, 'text/markdown;charset=utf-8')) showToast(`已下载 ${fname}`, 'success');
        });

        resultHost.querySelector('#saPrintBtn')?.addEventListener('click', () => {
          if (!latestReport) return;
          const html = formatScholarshipAidPrintHtml(latestReport);
          if (tryNativePrintHtml(`${activeSchool}-奖助测算方案`, html)) return;
          const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const win = window.open(url, '_blank', 'noopener');
          if (!win) showToast('浏览器拦截了打印窗口，请允许弹窗或改用“下载 .md”', 'info', 3600);
          else setTimeout(() => { try { win.focus(); win.print(); } catch {} }, 350);
          setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 60000);
        });
      };

      const loadSchool = async (sch) => {
        activeSchool = sch || '湖南文理学院';
        if (schoolLabel) schoolLabel.textContent = activeSchool;
        const seq = ++loadSeq;
        resultHost.innerHTML = `<div class="surface-paper caption-4" style="padding:18px;">正在对照「${esc(activeSchool)}」官网资助与奖学金细则…</div>`;
        try {
          const rows = await fetchSchoolRowsFast(activeSchool);
          if (seq !== loadSeq || !dlg.isConnected) return;
          schoolRows = Array.isArray(rows) ? rows : [];
        } catch {
          if (seq !== loadSeq || !dlg.isConnected) return;
          schoolRows = [];
        }
        renderReport();
      };

      ['#saGrade', '#saFamilyTier', '#saGpa', '#saRankPct', '#saFailedCount', '#saTuition', '#saWorkHours', '#saNatAward', '#saDiscipline'].forEach(sel => {
        const el = q(sel);
        if (!el) return;
        const evt = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
        el.addEventListener(evt, () => { readInputs(); renderReport(); });
      });

      dlg.querySelectorAll('[data-sa-preset]').forEach(btn => {
        btn.addEventListener('click', () => {
          const p = AID_PRESETS.find(x => x.id === btn.getAttribute('data-sa-preset'));
          if (!p) return;
          dlg.querySelectorAll('[data-sa-preset]').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
          profile = normalizeAidProfile(p.profile);
          writeLS(SCHOLARSHIP_PROFILE_STORAGE_KEY, profile);
          bus.emit('profiles:change', { source: 'scholarship' });
          syncInputs();
          renderReport();
          showToast(`已切换画像：${p.label}`, 'info', 2000);
        });
      });

      q('#saResetBtn')?.addEventListener('click', () => {
        dlg.querySelectorAll('[data-sa-preset]').forEach(b => b.setAttribute('aria-pressed', 'false'));
        profile = normalizeAidProfile(DEFAULT_AID_PROFILE);
        writeLS(SCHOLARSHIP_PROFILE_STORAGE_KEY, profile);
        bus.emit('profiles:change', { source: 'scholarship' });
        syncInputs();
        renderReport();
      });

      q('#saSchoolBtn')?.addEventListener('click', () => {
        openSchoolSwitcherDialog((picked) => { if (picked) loadSchool(picked); });
      });
      dlg.addEventListener('close', () => { loadSeq += 1; }, { once: true });

      loadSchool(activeSchool);
    }
  });
}
