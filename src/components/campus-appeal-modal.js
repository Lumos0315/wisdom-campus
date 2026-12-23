import { appState, bus, esc } from '../lib/bus.js';
import {
  APPEAL_DRAFT_STORAGE_KEY,
  APPEAL_SCENARIOS,
  DEFAULT_APPEAL_DRAFT,
  buildAppealDeadlineIcs,
  buildAppealDossier,
  formatAppealDossierMarkdown,
  formatAppealDossierPrintHtml,
  normalizeAppealDraft
} from '../lib/campus-appeal-engine.js';
import { downloadBlobFile, readLS, sanitizeFilename, writeLS } from '../lib/format-utils.js';
import { fetchSchoolRowsFast } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { tryNativePrintHtml } from '../lib/native-bridge.js';
import { copyTextWithToast, openSheetDialog, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
import { openSchoolSwitcherDialog } from './school-switcher-opener.js';

export function openCampusAppealDialog({ initialSchool = '', initialScenario = '' } = {}) {
  let activeSchool = initialSchool || appState.school || '湖南文理学院';
  const savedRaw = readLS(APPEAL_DRAFT_STORAGE_KEY, null);
  const saved = savedRaw && typeof savedRaw === 'object' && !Array.isArray(savedRaw) ? savedRaw : null;
  let draft = normalizeAppealDraft({
    ...(saved || DEFAULT_APPEAL_DRAFT),
    ...(initialScenario ? { scenarioId: initialScenario } : {})
  });
  let schoolRows = [];
  let latestDossier = null;
  let loadSeq = 0;

  const bodyHtml = `
    <div class="ca-shell stack-md">
      <div class="surface-paper stack-sm">
        <div class="row-between">
          <div class="stack-xs min-w-0">
            <span class="caption-3 text-accent"><strong>${iconSvg('shield-check', 'sm')} 校园权益申诉与维权证据链工作台 · 教育部令第 41 号护栏</strong></span>
            <p class="caption-5">覆盖挂科成绩复核、违纪误判听证、评奖异议、宿舍退费与退学申辩，自动计算法定申诉倒计时、挂载本校条文并生成带脱敏护栏的 A4 正式卷宗。</p>
          </div>
          <button type="button" class="btn ghost sm shrink-0" id="caSchoolBtn">${iconSvg('map-pin', 'sm')} <span id="caSchoolLabel">${esc(activeSchool)}</span></button>
        </div>
        <div class="row-wrap" role="group" aria-label="选择申诉场景">
          ${APPEAL_SCENARIOS.map(sc => `
            <button type="button" class="wc-filter-chip" data-ca-scenario="${esc(sc.id)}" aria-pressed="${draft.scenarioId === sc.id ? 'true' : 'false'}">${esc(sc.short)}</button>
          `).join('')}
        </div>
      </div>

      <section class="wc-card stack-sm" aria-label="案件事实与时限录入">
        <div class="row-between">
          <strong class="title-4">案件事实与时限录入（0ms 脱敏重算）</strong>
          <button type="button" class="btn quiet sm" id="caResetDraftBtn">清空重置</button>
        </div>
        <div class="ca-form-grid">
          <label class="ga-field">
            <span class="caption-5">通知送达 / 公示日期（算倒计时）</span>
            <input type="date" id="caEventDate" class="field" value="${esc(draft.eventDate)}">
          </label>
          <label class="ga-field">
            <span class="caption-5">所在学院与专业（自动本地脱敏）</span>
            <input type="text" id="caCollege" class="field" value="${esc(draft.college)}" placeholder="例如：计算机学院 2023 级软件工程">
          </label>
        </div>
        <label class="ga-field">
          <span class="caption-5">客观事实经过（保存与导出前自动脱敏手机号/学号/身份证）</span>
          <textarea id="caFactSummary" class="field" rows="3" placeholder="按时间顺序简述发生了什么、哪项打分/认定存在出入…">${esc(draft.factSummary)}</textarea>
        </label>
        <label class="ga-field">
          <span class="caption-5">具体书面诉求（留空自动套用该场景标准合规诉求）</span>
          <input type="text" id="caRelief" class="field" value="${esc(draft.requestedRelief)}" placeholder="例如：请求核查试卷合分与平时分权重并书面回复">
        </label>
      </section>

      <div id="caResultHost" class="stack-md" aria-live="polite"></div>
    </div>
  `;

  openSheetDialog({
    id: 'wcCampusAppealDialog',
    title: '校园权益申诉与维权证据链工作台',
    bodyHtml,
    onMount(dlg) {
      const q = (sel) => dlg.querySelector(sel);
      const resultHost = q('#caResultHost');
      const schoolLabel = q('#caSchoolLabel');

      const persistDraft = () => {
        writeLS(APPEAL_DRAFT_STORAGE_KEY, draft);
        bus.emit('profiles:change', { source: 'appeal' });
      };

      const renderDossier = () => {
        latestDossier = buildAppealDossier({ school: activeSchool, draft, schoolRows });
        const d = latestDossier;
        const urgencyCls = d.deadline.urgency === 'urgent' || d.deadline.urgency === 'expired' ? 'is-urgent' : (d.deadline.urgency === 'active' ? 'is-active' : '');

        resultHost.innerHTML = `
          <section class="wc-card stack-sm" aria-label="时限倒计时与证据完备度">
            <div class="ca-status-banner ${urgencyCls}">
              <div class="row-between">
                <strong class="caption-3">${iconSvg('clock', 'sm')} ${esc(d.scenario.label)} · 受理窗口：${esc(d.scenario.office)}</strong>
                <span class="badge ${d.readinessScore >= 80 ? 'grade-a' : 'grade-b'}">证据完备度 ${d.readinessScore}%</span>
              </div>
              <p class="caption-4 mt-xs">${esc(d.deadline.summary)}</p>
              <p class="caption-5 muted mt-xs">法定依据：${esc(d.scenario.statuteRef)}</p>
            </div>

            <div class="stack-xs">
              <strong class="caption-3 text-primary">证据链自检清单（勾选已备齐原件，实时更新完备度与申诉书）</strong>
              <div class="ca-ev-grid">
                ${d.checklist.map(ev => `
                  <label class="ca-ev-item ${ev.checked ? 'is-checked' : ''}">
                    <input type="checkbox" data-ca-ev="${esc(ev.id)}" ${ev.checked ? 'checked' : ''}>
                    <span class="caption-4">${esc(ev.label)}${ev.required ? ' <strong class="text-accent">*必备</strong>' : ''}</span>
                  </label>
                `).join('')}
              </div>
            </div>

            <div class="row-wrap pt-sm border-t">
              <button type="button" class="btn primary sm" id="caPrintBtn">${iconSvg('file-pdf', 'xs')} 打印 A4 正式申诉卷宗</button>
              <button type="button" class="btn ghost sm" id="caExportIcsBtn">${iconSvg('calendar', 'xs')} 导出申诉死线 .ics</button>
              <button type="button" class="btn ghost sm" id="caCopyLetterBtn">${iconSvg('copy', 'xs')} 复制书面申诉书</button>
              <button type="button" class="btn ghost sm" id="caDownloadMdBtn">${iconSvg('download', 'xs')} 导出完整卷宗 .md</button>
            </div>
          </section>

          <section class="wc-card stack-sm" aria-label="正式书面申诉书预览">
            <div class="row-between">
              <strong class="title-4">${iconSvg('file-text', 'sm')} 正式书面申诉书（实时生成 · 隐私已脱敏）</strong>
              <span class="caption-5">${d.matchedRows.length ? `已挂载 ${d.matchedRows.length} 条本校条文` : '援引教育部令第 41 号上位法'}</span>
            </div>
            <pre class="ca-letter-preview">${esc(d.formalLetterText)}</pre>
          </section>

          <section class="ca-two-col" aria-label="沟通话术与三级救济路线">
            <div class="wc-card stack-sm">
              <strong class="title-4">${iconSvg('chat', 'sm')} 理性沟通话术（不卑不亢 · 留痕优先）</strong>
              ${d.communicationScripts.map((s, idx) => `
                <div class="surface-paper stack-xs">
                  <div class="row-between">
                    <strong class="caption-3 text-primary">${esc(s.role)}</strong>
                    <button type="button" class="btn link caption-5" data-ca-copy-script="${idx}">${iconSvg('copy', 'xs')} 复制</button>
                  </div>
                  <p class="caption-4">${esc(s.text)}</p>
                </div>
              `).join('')}
            </div>

            <div class="wc-card stack-sm">
              <strong class="title-4">${iconSvg('layers', 'sm')} 三级法定救济路线与本校依据</strong>
              <ol class="stack-xs" style="margin:0;padding-left:18px;">
                ${d.escalationSteps.map(st => `<li class="caption-4"><strong>${esc(st.title)}</strong>：${esc(st.desc)}</li>`).join('')}
              </ol>
              ${d.matchedRows.length ? `
                <div class="stack-xs pt-sm border-t">
                  <span class="caption-5 text-accent"><strong>命中的「${esc(activeSchool)}」公开条文：</strong></span>
                  ${d.matchedRows.map((r, idx) => `
                    <div class="row-between surface-paper" style="padding:8px 10px;">
                      <span class="caption-4 truncate">${esc(r.title)}</span>
                      <button type="button" class="btn link caption-5 shrink-0" data-ca-inspect="${idx}">原文 ${iconSvg('arrow-up-right', 'xs')}</button>
                    </div>
                  `).join('')}
                </div>
              ` : ''}
            </div>
          </section>
        `;

        resultHost.querySelectorAll('[data-ca-ev]').forEach(cb => {
          cb.addEventListener('change', () => {
            const id = cb.getAttribute('data-ca-ev');
            const set = new Set(draft.checkedIds);
            if (cb.checked) set.add(id);
            else set.delete(id);
            draft = normalizeAppealDraft({ ...draft, checkedIds: Array.from(set) });
            persistDraft();
            renderDossier();
          });
        });

        resultHost.querySelectorAll('[data-ca-copy-script]').forEach(btn => {
          btn.addEventListener('click', () => {
            const s = latestDossier?.communicationScripts?.[Number(btn.getAttribute('data-ca-copy-script'))];
            if (s) copyTextWithToast(s.text, '已复制沟通话术');
          });
        });

        resultHost.querySelectorAll('[data-ca-inspect]').forEach(btn => {
          btn.addEventListener('click', () => {
            const r = latestDossier?.matchedRows?.[Number(btn.getAttribute('data-ca-inspect'))];
            if (r) openEvidenceInspector(r);
          });
        });

        resultHost.querySelector('#caCopyLetterBtn')?.addEventListener('click', () => {
          if (!latestDossier) return;
          copyTextWithToast(latestDossier.formalLetterText, '已复制正式书面申诉书');
        });

        resultHost.querySelector('#caExportIcsBtn')?.addEventListener('click', () => {
          if (!latestDossier) return;
          const ics = buildAppealDeadlineIcs(latestDossier);
          if (!ics) {
            q('#caEventDate')?.focus();
            showToast('请先选择通知送达或公示日期，即可生成法定申诉死线日历提醒', 'info', 3200);
            return;
          }
          const fname = `${sanitizeFilename(`WisdomCampus-${activeSchool}-${latestDossier.scenario.short}-申诉死线`)}.ics`;
          if (downloadBlobFile(fname, ics, 'text/calendar;charset=utf-8')) {
            showToast(`已导出 ${fname}（含提前 2 天与 6 小时双提醒）`, 'success', 3200);
          }
        });

        resultHost.querySelector('#caDownloadMdBtn')?.addEventListener('click', () => {
          if (!latestDossier) return;
          const md = formatAppealDossierMarkdown(latestDossier);
          const fname = `${sanitizeFilename(`WisdomCampus-${activeSchool}-${latestDossier.scenario.short}-申诉卷宗`)}.md`;
          if (downloadBlobFile(fname, md, 'text/markdown;charset=utf-8')) showToast(`已导出 ${fname}`, 'success');
        });

        resultHost.querySelector('#caPrintBtn')?.addEventListener('click', () => {
          if (!latestDossier) return;
          const html = formatAppealDossierPrintHtml(latestDossier);
          if (tryNativePrintHtml(`${activeSchool}-申诉卷宗`, html)) return;
          const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const win = window.open(url, '_blank', 'noopener');
          if (!win) showToast('浏览器拦截了打印窗口，请允许弹窗或改用“导出完整卷宗 .md”', 'info', 3600);
          else setTimeout(() => { try { win.focus(); win.print(); } catch {} }, 350);
          setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 60000);
        });
      };

      const loadSchool = async (sch) => {
        activeSchool = sch || '湖南文理学院';
        if (schoolLabel) schoolLabel.textContent = activeSchool;
        const seq = ++loadSeq;
        resultHost.innerHTML = `<div class="surface-paper caption-4" style="padding:18px;">正在检索「${esc(activeSchool)}」相关申诉与管理细则…</div>`;
        try {
          const rows = await fetchSchoolRowsFast(activeSchool);
          if (seq !== loadSeq || !dlg.isConnected) return;
          schoolRows = Array.isArray(rows) ? rows : [];
        } catch {
          if (seq !== loadSeq || !dlg.isConnected) return;
          schoolRows = [];
        }
        renderDossier();
      };

      dlg.querySelectorAll('[data-ca-scenario]').forEach(btn => {
        btn.addEventListener('click', () => {
          const scId = btn.getAttribute('data-ca-scenario');
          const sc = APPEAL_SCENARIOS.find(x => x.id === scId);
          if (!sc) return;
          draft = normalizeAppealDraft({
            ...draft,
            scenarioId: sc.id,
            checkedIds: sc.evidenceChecklist.slice(0, 2).map(e => e.id)
          });
          persistDraft();
          dlg.querySelectorAll('[data-ca-scenario]').forEach(b => b.setAttribute('aria-pressed', b.getAttribute('data-ca-scenario') === sc.id ? 'true' : 'false'));
          renderDossier();
        });
      });

      const syncFormDraft = () => {
        draft = normalizeAppealDraft({
          ...draft,
          eventDate: q('#caEventDate')?.value,
          college: q('#caCollege')?.value,
          factSummary: q('#caFactSummary')?.value,
          requestedRelief: q('#caRelief')?.value
        });
        persistDraft();
        renderDossier();
      };
      ['#caEventDate', '#caCollege', '#caFactSummary', '#caRelief'].forEach(sel => {
        const el = q(sel);
        if (!el) return;
        el.addEventListener(el.type === 'date' ? 'change' : 'input', syncFormDraft);
      });

      q('#caResetDraftBtn')?.addEventListener('click', () => {
        draft = normalizeAppealDraft({ ...DEFAULT_APPEAL_DRAFT, scenarioId: draft.scenarioId });
        if (q('#caEventDate')) q('#caEventDate').value = draft.eventDate;
        if (q('#caCollege')) q('#caCollege').value = draft.college;
        if (q('#caFactSummary')) q('#caFactSummary').value = draft.factSummary;
        if (q('#caRelief')) q('#caRelief').value = draft.requestedRelief;
        persistDraft();
        renderDossier();
        showToast('已清空本机申诉草稿并恢复默认模板', 'info', 2000);
      });

      q('#caSchoolBtn')?.addEventListener('click', () => {
        openSchoolSwitcherDialog((picked) => { if (picked) loadSchool(picked); });
      });
      dlg.addEventListener('close', () => { loadSeq += 1; }, { once: true });

      loadSchool(activeSchool);
    }
  });
}
