import { appState, bus, esc } from '../lib/bus.js';
import { downloadBlobFile, readLS, sanitizeFilename, writeLS } from '../lib/format-utils.js';
import {
  DEFAULT_STUDENT_PROFILE,
  GRAD_AUDIT_STORAGE_KEY,
  STUDENT_AUDIT_PRESETS,
  computeGraduationRemediationPlan,
  formatGraduationAuditMarkdown,
  formatGraduationAuditPrintHtml,
  normalizeStudentProfile,
  runCrossSchoolAudit,
  runGraduationAudit
} from '../lib/graduation-audit-engine.js';
import { fetchSchoolRowsFast } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { tryNativePrintHtml } from '../lib/native-bridge.js';
import { copyTextWithToast, openSheetDialog, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
import { openSchoolSwitcherDialog } from './school-switcher-opener.js';

function renderScoreRingSvg(score, label, tone = 'accent') {
  const pct = Math.max(0, Math.min(100, Number(score) || 0));
  const r = 34;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct / 100);
  const strokeColor = tone === 'green' ? 'var(--status-green)' : (tone === 'warn' ? 'var(--status-yellow)' : 'var(--accent)');
  return `
    <div class="ga-ring-card">
      <svg class="ga-ring-svg" viewBox="0 0 88 88" aria-label="${esc(label)} ${pct} 分">
        <circle cx="44" cy="44" r="${r}" fill="none" stroke="var(--border)" stroke-width="7"></circle>
        <circle cx="44" cy="44" r="${r}" fill="none" stroke="${strokeColor}" stroke-width="7" stroke-linecap="round"
          stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" transform="rotate(-90 44 44)"></circle>
        <text x="44" y="48" text-anchor="middle" class="ga-ring-num">${pct}</text>
      </svg>
      <span class="caption-4 text-primary"><strong>${esc(label)}</strong></span>
    </div>
  `;
}

export function openGraduationAuditDialog({ initialSchool = '', initialPreset = '' } = {}) {
  let activeSchool = initialSchool || appState.school || '湖南文理学院';
  const saved = readLS(GRAD_AUDIT_STORAGE_KEY, null);
  const validSaved = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : null;
  const presetObj = initialPreset ? STUDENT_AUDIT_PRESETS.find(p => p.id === initialPreset) : null;
  let profile = normalizeStudentProfile(presetObj?.profile || validSaved || DEFAULT_STUDENT_PROFILE);
  let schoolRows = [];
  let crossAudit = null;
  let latestReport = null;
  let loadSeq = 0;

  const bodyHtml = `
    <div class="ga-shell stack-md">
      <div class="surface-paper stack-sm">
        <div class="row-between">
          <div class="stack-xs min-w-0">
            <span class="caption-3 text-accent"><strong>${iconSvg('graduation-cap', 'sm')} 毕业与保研资格全景预警中心 · 6 维真库体检</strong></span>
            <p class="caption-5">输入个人成绩档案（100% 仅存本机，不上传服务器），实时对照本校官网学位、挂科、四六级、体测、推免与论文查重红线。</p>
          </div>
          <button type="button" class="btn ghost sm shrink-0" id="gaSchoolBtn">${iconSvg('map-pin', 'sm')} <span id="gaSchoolLabel">${esc(activeSchool)}</span></button>
        </div>
        <div class="row-wrap" role="group" aria-label="一键体验典型学生画像">
          <span class="caption-5">一键体验画像：</span>
          ${STUDENT_AUDIT_PRESETS.map(p => `<button type="button" class="wc-filter-chip" data-ga-preset="${esc(p.id)}" title="${esc(p.desc)}">${esc(p.label)}</button>`).join('')}
        </div>
      </div>

      <section class="wc-card stack-sm" aria-label="个人学业档案输入">
        <div class="row-between">
          <strong class="title-4">个人学业档案（实时 0ms 重算）</strong>
          <button type="button" class="btn quiet sm" id="gaResetProfileBtn">重置默认</button>
        </div>
        <div class="ga-inputs-grid">
          <label class="ga-field"><span class="caption-5">当前年级</span>
            <select id="gaGrade" class="field">
              ${['大一', '大二', '大三', '大四'].map(g => `<option value="${g}" ${profile.grade === g ? 'selected' : ''}>${g}</option>`).join('')}
            </select>
          </label>
          <label class="ga-field"><span class="caption-5">均绩 GPA（0–5）</span><input id="gaGpa" type="number" step="0.05" min="0" max="5" class="field" value="${profile.gpa}"></label>
          <label class="ga-field"><span class="caption-5">专业排名前 (%)</span><input id="gaRankPct" type="number" step="1" min="1" max="100" class="field" value="${profile.rankPct}"></label>
          <label class="ga-field"><span class="caption-5">累计挂科学分</span><input id="gaFailedCredits" type="number" step="0.5" min="0" max="60" class="field" value="${profile.failedCredits}"></label>
          <label class="ga-field"><span class="caption-5">英语四级分数</span><input id="gaCet4" type="number" step="5" min="0" max="710" class="field" value="${profile.cet4}"></label>
          <label class="ga-field"><span class="caption-5">英语六级分数</span><input id="gaCet6" type="number" step="5" min="0" max="710" class="field" value="${profile.cet6}"></label>
          <label class="ga-field"><span class="caption-5">体测成绩（分）</span><input id="gaPeScore" type="number" step="1" min="0" max="100" class="field" value="${profile.peScore}"></label>
          <label class="ga-field"><span class="caption-5">论文查重预估 (%)</span><input id="gaThesisDup" type="number" step="1" min="0" max="100" class="field" value="${profile.thesisDupPct}"></label>
        </div>
        <label class="row-sm caption-4" style="cursor:pointer;">
          <input type="checkbox" id="gaDiscipline" ${profile.hasDisciplineRecord ? 'checked' : ''}>
          <span>曾有未解除的违纪处分记录（用于核验学位与推免一票否决红线）</span>
        </label>
      </section>

      <div id="gaResultHost" class="stack-md" aria-live="polite"></div>
    </div>
  `;

  openSheetDialog({
    id: 'wcGradAuditDialog',
    title: '毕业与保研资格全景预警中心',
    bodyHtml,
    onMount(dlg) {
      const q = (sel) => dlg.querySelector(sel);
      const resultHost = q('#gaResultHost');
      const schoolLabel = q('#gaSchoolLabel');

      const syncInputsFromProfile = () => {
        if (q('#gaGrade')) q('#gaGrade').value = profile.grade;
        if (q('#gaGpa')) q('#gaGpa').value = profile.gpa;
        if (q('#gaRankPct')) q('#gaRankPct').value = profile.rankPct;
        if (q('#gaFailedCredits')) q('#gaFailedCredits').value = profile.failedCredits;
        if (q('#gaCet4')) q('#gaCet4').value = profile.cet4;
        if (q('#gaCet6')) q('#gaCet6').value = profile.cet6;
        if (q('#gaPeScore')) q('#gaPeScore').value = profile.peScore;
        if (q('#gaThesisDup')) q('#gaThesisDup').value = profile.thesisDupPct;
        if (q('#gaDiscipline')) q('#gaDiscipline').checked = profile.hasDisciplineRecord;
      };

      const readProfileFromInputs = () => {
        profile = normalizeStudentProfile({
          grade: q('#gaGrade')?.value,
          gpa: q('#gaGpa')?.value,
          rankPct: q('#gaRankPct')?.value,
          failedCredits: q('#gaFailedCredits')?.value,
          cet4: q('#gaCet4')?.value,
          cet6: q('#gaCet6')?.value,
          peScore: q('#gaPeScore')?.value,
          thesisDupPct: q('#gaThesisDup')?.value,
          hasDisciplineRecord: q('#gaDiscipline')?.checked
        });
        writeLS(GRAD_AUDIT_STORAGE_KEY, profile);
        bus.emit('profiles:change', { source: 'grad-audit' });
      };

      const renderAudit = () => {
        const report = runGraduationAudit({ school: activeSchool, profile, schoolRows });
        const remediation = computeGraduationRemediationPlan(report, schoolRows);
        latestReport = report;
        const gradTone = report.graduationScore >= 85 ? 'green' : (report.graduationScore >= 60 ? 'warn' : 'accent');
        const baoyanTone = report.baoyanScore >= 80 ? 'green' : (report.baoyanScore >= 55 ? 'warn' : 'accent');
        const statusCls = report.overallLevel === 'pass' ? 'grade-a' : (report.overallLevel === 'warn' ? 'grade-b' : (report.overallLevel === 'unverified' ? 'grade-c' : 'grade-d'));

        resultHost.innerHTML = `
          <section class="surface-paper ga-hero-band">
            <div class="ga-rings-wrap">
              ${renderScoreRingSvg(report.graduationScore, '毕业稳妥度', gradTone)}
              ${renderScoreRingSvg(report.baoyanScore, '保研就绪度', baoyanTone)}
            </div>
            <div class="stack-xs min-w-0 flex-1">
              <div class="meta-line">
                <span class="grade-badge ${statusCls}">${esc(report.overallLabel)}</span>
                <span class="caption-5">官网真库命中 ${report.officialMatchedCount}/${report.items.length} 维</span>
              </div>
              <p class="caption-4 muted">稳过 ${report.counts.pass} 项 · 临界预警 ${report.counts.warn} 项 · 高危红线 ${report.counts.block} 项 · 待核实 ${report.counts.unverified} 项</p>
              <div class="row-wrap mt-xs">
                <button type="button" class="btn primary sm" id="gaCrossTestBtn">${iconSvg('layers', 'sm')} 三校同步压力测试</button>
                <button type="button" class="btn ghost sm" id="gaCopyMdBtn">${iconSvg('copy', 'sm')} 复制体检单</button>
                <button type="button" class="btn ghost sm" id="gaDownloadMdBtn">${iconSvg('download', 'sm')} 导出 .md</button>
                <button type="button" class="btn ghost sm" id="gaPrintPdfBtn">${iconSvg('file-pdf', 'sm')} 打印/存 PDF</button>
                <button type="button" class="btn ghost sm" id="gaOpenCalendarBtn">${iconSvg('calendar', 'sm')} 学年节点日历</button>
              </div>
            </div>
          </section>

          ${remediation.hasGap ? `
            <section class="wc-card stack-xs" id="gaRemediationCard" aria-label="红线逆转路径与提分预测">
              <div class="row-between">
                <strong class="title-4 text-accent">${iconSvg('sparkles', 'sm')} 红线逆转路径与提分预测</strong>
                <button type="button" class="btn ghost sm" id="gaApplyRemediationBtn">按逆转方案预演</button>
              </div>
              <p class="caption-4 muted">完成以下 ${remediation.steps.length} 项定量补救后，预计毕业稳妥度 <strong>${report.graduationScore} → ${remediation.projectedGradScore}</strong>（+${remediation.gradScoreGain}），保研就绪度 <strong>${report.baoyanScore} → ${remediation.projectedBaoyanScore}</strong>（+${remediation.baoyanScoreGain}）。</p>
              <ol class="stack-xs caption-4" style="margin:0;padding-left:18px;">
                ${remediation.steps.map(st => `<li><strong>${esc(st.label)}</strong>：${esc(st.delta)}</li>`).join('')}
              </ol>
            </section>
          ` : ''}

          ${crossAudit ? `
            <section class="wc-card stack-sm" aria-label="三校同步压力测试对比">
              <div class="row-between">
                <strong class="title-4">${iconSvg('layers', 'sm')} 同一档案 · 三校同步压力测试结果</strong>
                <div class="row-sm">
                  <span class="caption-5">相对宽松：${esc(crossAudit.easiestSchool)} ｜ 门槛更严：${esc(crossAudit.strictestSchool)}</span>
                  <button type="button" class="btn quiet sm" id="gaCopyCrossBtn">${iconSvg('copy', 'xs')} 复制三校对比</button>
                </div>
              </div>
              <div class="ga-cross-grid">
                ${crossAudit.schools.map(sr => `
                  <div class="surface-paper stack-xs">
                    <div class="row-between">
                      <strong class="title-4">${esc(sr.school)}</strong>
                      <span class="badge ${sr.overallLevel === 'pass' ? 'grade-a' : (sr.overallLevel === 'warn' ? 'grade-b' : 'grade-d')}">${sr.counts.block ? `${sr.counts.block} 项红线` : '无红线'}</span>
                    </div>
                    <div class="caption-4">毕业稳妥度 <strong>${sr.graduationScore}</strong> · 保研就绪度 <strong>${sr.baoyanScore}</strong></div>
                    <p class="caption-5 muted">${esc(sr.overallLabel)}（命中 ${sr.officialMatchedCount}/6 维官网）</p>
                  </div>
                `).join('')}
              </div>
            </section>
          ` : ''}

          <section class="ga-dim-grid" aria-label="六维毕业与保研红线明细">
            ${report.items.map((it, idx) => {
              const badgeCls = it.status === 'pass' ? 'grade-a' : (it.status === 'warn' ? 'grade-b' : (it.status === 'block' ? 'grade-d' : 'grade-c'));
              return `
                <article class="wc-card ga-dim-card is-${esc(it.status)} stack-xs">
                  <div class="row-between">
                    <strong class="title-4">${esc(it.label)}</strong>
                    <span class="badge ${badgeCls}">${esc(it.badge)}</span>
                  </div>
                  <p class="caption-3 text-primary">${esc(it.headline)}</p>
                  <p class="caption-5 muted">${esc(it.detail)}</p>
                  <p class="caption-4"><strong>破局建议：</strong>${esc(it.action)}</p>
                  <div class="row-between mt-auto pt-xs border-t">
                    <span class="caption-5 truncate">${it.row ? `${esc(it.domain || '官网公开')}${it.sourceDate ? ` · ${esc(it.sourceDate)}` : ''}` : '本校暂未收录公开条文'}</span>
                    <div class="row-sm shrink-0">
                      ${it.row ? `<button type="button" class="btn link caption-5" data-ga-inspect="${idx}">看原文</button>` : ''}
                      <button type="button" class="btn ghost sm" data-ga-sim="${esc(it.simScenario)}">${iconSvg('sliders', 'xs')} 沙盘</button>
                    </div>
                  </div>
                </article>
              `;
            }).join('')}
          </section>
        `;

        resultHost.querySelectorAll('[data-ga-inspect]').forEach(btn => btn.addEventListener('click', () => {
          const item = report.items[Number(btn.getAttribute('data-ga-inspect'))];
          if (item?.row) openEvidenceInspector(item.row);
        }));
        resultHost.querySelectorAll('[data-ga-sim]').forEach(btn => btn.addEventListener('click', async () => {
          const sc = btn.getAttribute('data-ga-sim') || 'transfer';
          try {
            const { openPolicySimulatorDialog } = await import('./policy-simulator.js');
            dlg.close();
            openPolicySimulatorDialog({ initialSchool: activeSchool, initialScenario: sc });
          } catch { showToast('政策沙盘模块加载失败，请检查网络后重试', 'error'); }
        }));
        resultHost.querySelector('#gaApplyRemediationBtn')?.addEventListener('click', () => {
          profile = normalizeStudentProfile(remediation.projectedProfile);
          writeLS(GRAD_AUDIT_STORAGE_KEY, profile);
          bus.emit('profiles:change', { source: 'grad-audit' });
          syncInputsFromProfile();
          crossAudit = null;
          renderAudit();
          showToast('已按逆转目标预演：可随时点「重置默认」恢复', 'success', 2600);
        });
        resultHost.querySelector('#gaCopyMdBtn')?.addEventListener('click', () => {
          if (!latestReport) return;
          copyTextWithToast(formatGraduationAuditMarkdown(latestReport), '毕业与保研体检单已复制');
        });
        resultHost.querySelector('#gaDownloadMdBtn')?.addEventListener('click', () => {
          if (!latestReport) return;
          const fname = `${sanitizeFilename(`${activeSchool}-毕业保研预警体检`, '毕业保研预警体检')}.md`;
          if (downloadBlobFile(fname, formatGraduationAuditMarkdown(latestReport), 'text/markdown;charset=utf-8')) {
            showToast(`已导出 ${fname}`, 'success');
          } else showToast('导出失败，请先复制体检单', 'error');
        });
        resultHost.querySelector('#gaPrintPdfBtn')?.addEventListener('click', () => {
          if (!latestReport) return;
          const html = formatGraduationAuditPrintHtml(latestReport);
          if (!html) return;
          if (tryNativePrintHtml(`${activeSchool} 毕业与保研预警体检单`, html)) return;
          const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const win = window.open(url, '_blank', 'noopener');
          if (!win) showToast('浏览器拦截了打印窗口，可改用导出 .md', 'info', 3200);
          else setTimeout(() => { try { win.focus(); win.print(); } catch {} }, 350);
          setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 60000);
        });
        resultHost.querySelector('#gaOpenCalendarBtn')?.addEventListener('click', async () => {
          try {
            const { openPolicyCalendarDialog } = await import('./policy-calendar-modal.js');
            dlg.close();
            openPolicyCalendarDialog({ initialSchool: activeSchool });
          } catch { showToast('学年日历模块加载失败，请检查网络后重试', 'error'); }
        });
        resultHost.querySelector('#gaCopyCrossBtn')?.addEventListener('click', () => {
          if (!crossAudit?.schools?.length) return;
          const lines = [
            `【WisdomCampus 同一档案三校同步压力测试】`,
            `相对宽松：${crossAudit.easiestSchool} ｜ 门槛更严：${crossAudit.strictestSchool}`,
            ...crossAudit.schools.map((sr, i) => `${i + 1}. ${sr.school}：毕业稳妥度 ${sr.graduationScore} / 保研就绪度 ${sr.baoyanScore}（${sr.counts.block ? `${sr.counts.block} 项红线` : '无红线'} · 官网命中 ${sr.officialMatchedCount}/6 维）`)
          ];
          copyTextWithToast(lines.join('\n'), '三校同步压力测试结论已复制');
        });
        resultHost.querySelector('#gaCrossTestBtn')?.addEventListener('click', async (e) => {
          const btn = e.currentTarget;
          const seq = ++loadSeq;
          btn.disabled = true;
          btn.textContent = '正在并发拉取 3 校真库…';
          try {
            const peers = ['清华大学', '复旦大学', '武汉大学'].filter(s => s !== activeSchool).slice(0, 2);
            const targets = [activeSchool, ...peers];
            const lists = await Promise.all(targets.map(s => (s === activeSchool ? Promise.resolve(schoolRows) : fetchSchoolRowsFast(s).catch(() => []))));
            if (seq !== loadSeq || !dlg.isConnected) return;
            const map = {};
            targets.forEach((s, i) => { map[s] = Array.isArray(lists[i]) ? lists[i] : []; });
            crossAudit = runCrossSchoolAudit({ profile, schoolRowsMap: map });
            renderAudit();
            showToast(`已完成 ${targets.join(' / ')} 三校同步压力测试`, 'success');
          } catch {
            if (seq !== loadSeq || !dlg.isConnected) return;
            btn.disabled = false;
            btn.innerHTML = `${iconSvg('layers', 'sm')} 三校同步压力测试`;
            showToast('三校压力测试拉取失败，请稍后重试', 'error');
          }
        });
      };

      const loadSchoolData = async () => {
        const seq = ++loadSeq;
        if (schoolLabel) schoolLabel.textContent = activeSchool;
        crossAudit = null;
        resultHost.innerHTML = `<div class="surface-paper caption-4">正在拉取「${esc(activeSchool)}」官网公开条文并执行 6 维毕业/保研红线体检…</div>`;
        const rows = await fetchSchoolRowsFast(activeSchool).catch(() => []);
        if (seq !== loadSeq || !dlg.isConnected) return;
        schoolRows = Array.isArray(rows) ? rows : [];
        renderAudit();
      };

      ['#gaGrade', '#gaGpa', '#gaRankPct', '#gaFailedCredits', '#gaCet4', '#gaCet6', '#gaPeScore', '#gaThesisDup', '#gaDiscipline'].forEach(sel => {
        const el = q(sel);
        if (!el) return;
        const evt = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
        el.addEventListener(evt, () => {
          readProfileFromInputs();
          crossAudit = null;
          renderAudit();
        });
      });

      dlg.querySelectorAll('[data-ga-preset]').forEach(btn => btn.addEventListener('click', () => {
        const hit = STUDENT_AUDIT_PRESETS.find(p => p.id === btn.getAttribute('data-ga-preset'));
        if (!hit) return;
        dlg.querySelectorAll('[data-ga-preset]').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
        profile = normalizeStudentProfile(hit.profile);
        writeLS(GRAD_AUDIT_STORAGE_KEY, profile);
        bus.emit('profiles:change', { source: 'grad-audit' });
        syncInputsFromProfile();
        crossAudit = null;
        renderAudit();
        showToast(`已切换至「${hit.label}」画像并完成 0ms 重算`, 'info', 2200);
      }));

      q('#gaResetProfileBtn')?.addEventListener('click', () => {
        dlg.querySelectorAll('[data-ga-preset]').forEach(b => b.setAttribute('aria-pressed', 'false'));
        profile = normalizeStudentProfile(DEFAULT_STUDENT_PROFILE);
        writeLS(GRAD_AUDIT_STORAGE_KEY, profile);
        bus.emit('profiles:change', { source: 'grad-audit' });
        syncInputsFromProfile();
        crossAudit = null;
        renderAudit();
      });

      q('#gaSchoolBtn')?.addEventListener('click', () => {
        openSchoolSwitcherDialog((picked) => {
          if (picked) {
            activeSchool = picked;
            loadSchoolData();
          }
        });
      });
      dlg.addEventListener('close', () => { loadSeq += 1; }, { once: true });

      loadSchoolData();
    }
  });
}
