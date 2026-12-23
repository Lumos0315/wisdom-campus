import { SAMPLE_CAMPUS_NOTICES, buildActionKitIcs, compareNoticeWithOfficialClause, extractDomainSafe, formatNoticeAuditMarkdown, parseCampusNotice } from '../lib/action-kit-engine.js';
import { inferSimulatorScenario } from '../lib/answer-helpers.js';
import { appState, esc } from '../lib/bus.js';
import { downloadBlobFile, readLS, sanitizeFilename, writeLS } from '../lib/format-utils.js';
import { searchHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { detectSchools } from '../lib/school-mention.js';
import { maskSensitiveInput } from '../lib/text-signals.js';
import { detectTopics } from '../lib/topic-dictionary.js';
import { copyTextWithToast, openSheetDialog, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
import { renderChecklistItemHtml } from './page-ui.js';
import { openSchoolSwitcherDialog } from './school-switcher-opener.js';
const NOTICE_CHECK_KEY = 'wc-notice-auditor-checks-v10';
const loadNoticeChecks = () => { const arr = readLS(NOTICE_CHECK_KEY, []); return new Set(Array.isArray(arr) ? arr : []); };
const saveNoticeChecks = (set) => writeLS(NOTICE_CHECK_KEY, Array.from(set));
export function openNoticeAuditorDialog({ initialText = '', initialSchool = '' } = {}) {
  let targetSchool = initialSchool || appState.school || '';
  const checkedSet = loadNoticeChecks();
  const bodyHtml = `
    <div class="na-shell stack-md"><div class="surface-paper stack-xs"><div class="row-between"><span class="caption-3 text-primary"><strong>粘贴群通知，自动对照本校官网真库并拆出办事清单</strong></span> <button type="button" class="btn ghost sm shrink-0" id="naSchoolBtn">
            ${iconSvg('map-pin', 'sm')}
            <span id="naSchoolLabel">${esc(targetSchool || '自动识别学校')}</span> </button> </div><p class="caption-5">发送前自动在本地脱敏手机号、身份证号、邮箱与学号；若真库暂未收录该校条文，绝不混入外校规定。</p></div><div class="row-wrap" role="group" aria-label="一键体验示例通知"><span class="caption-5">一键体验示例：</span>
        ${SAMPLE_CAMPUS_NOTICES.map(s => `
          <button type="button" class="wc-filter-chip" data-na-sample="${esc(s.id)}">${esc(s.label)}（${esc(s.schoolHint)}）</button>
        `).join('')}
      </div><div class="stack-xs"><label class="sr-only" for="naInputArea">粘贴校园或群聊通知全文</label> <textarea
          id="naInputArea"
          class="field ak-textarea"
          rows="5"
          placeholder="把班级群、辅导员或教务处发的通知粘贴在这里，例如：关于本学期转专业、缓考、助学贷款、宿舍安全检查的通知…"
        >${esc(initialText)}</textarea><div class="row-between"><span class="caption-5" id="naInputHint">支持任意长度纯文本通知，不依赖第三方登录</span> <div class="row-sm"><button type="button" class="btn quiet sm" id="naClearBtn">清空</button> <button type="button" class="btn primary sm" id="naAnalyzeBtn">${iconSvg('shield-check', 'sm')} 核对校规并拆清单</button> </div></div></div>
      <div id="naResultHost" class="stack-md" aria-live="polite"></div></div>
  `;
  openSheetDialog({
    id: 'wcNoticeAuditorDialog',
    title: '校园通知核验台 · 对照 365 校官网真库',
    bodyHtml,
    onMount(dlg) {
      const inputEl = dlg.querySelector('#naInputArea');
      const schoolLabelEl = dlg.querySelector('#naSchoolLabel');
      const resultHost = dlg.querySelector('#naResultHost');
      const analyzeBtn = dlg.querySelector('#naAnalyzeBtn');
      const syncSchoolLabel = () => { if (schoolLabelEl) schoolLabelEl.textContent = targetSchool || '自动识别学校'; };
      const renderAuditResult = (parsed, audit, matchedRow) => {
        const effectiveRow = (audit?.status !== 'no_official_clause' && matchedRow && !matchedRow.superseded_by) ? matchedRow : null;
        const safeSourceUrl = /^https?:\/\//i.test(String(matchedRow?.source_url || '').trim()) && effectiveRow ? String(effectiveRow.source_url).trim() : '';
        const domain = safeSourceUrl ? extractDomainSafe(safeSourceUrl) : '';
        const sourceDate = effectiveRow?.source_date ? String(effectiveRow.source_date).slice(0, 10) : '';
        const statusCls = audit.status === 'verified'
          ? 'grade-a'
          : (audit.status === 'needs_attention' ? 'grade-b' : 'grade-c');
        resultHost.innerHTML = `
          <section class="surface-paper na-audit-banner stack-xs"><div class="row-between"><div class="meta-line"><span class="grade-badge ${statusCls}">${esc(audit.badge)}</span>
                ${parsed.school ? `<span><strong>${esc(parsed.school)}</strong></span>` : ''}
                ${parsed.topic ? `<span class="meta-sep">·</span><span>${esc(parsed.topic)}</span>` : ''}
              </div>
              ${safeSourceUrl ? `
                <a class="btn link caption-4 shrink-0" href="${esc(safeSourceUrl)}" target="_blank" rel="noopener noreferrer">
                  看官网原文 ${iconSvg('arrow-up-right', 'xs')}
                </a>
              ` : ''}
            </div><p class="body-6">${esc(audit.summary)}</p>
            ${audit.findings.length ? `
              <ul class="na-findings-list">
                ${audit.findings.map(f => `
                  <li class="na-finding-item is-${esc(f.type)}">${esc(f.text)}</li>
                `).join('')}
              </ul>
            ` : ''}
            ${effectiveRow ? `
              <div class="na-official-excerpt"><div class="row-between">
                  <span class="caption-5 text-primary"><strong>本校官网条文摘录</strong> · ${esc(domain || effectiveRow.source_type || '公开渠道')}${sourceDate ? ` · ${esc(sourceDate)}` : ''}</span>
                  <button type="button" class="btn link caption-5" id="naInspectOfficialBtn">展开条文全文</button> </div><p class="caption-4 muted mt-xs">${esc(String(effectiveRow.answer || '').slice(0, 190))}${String(effectiveRow.answer || '').length > 190 ? '…' : ''}</p></div>
            ` : ''}
          </section><section class="na-signals-grid"><div class="wc-card stack-xs"><span class="caption-5 text-accent">${iconSvg('clock', 'xs')} 截止时间</span> <p class="caption-3">${parsed.deadlines.length ? esc(parsed.deadlines.join(' / ')) : '通知未写明，务必向辅导员确认'}</p></div><div class="wc-card stack-xs">
              <span class="caption-5 text-primary">${iconSvg('buildings', 'xs')} 受理部门 / 地点</span> <p class="caption-3">${parsed.offices.length ? esc(parsed.offices.join(' · ')) : '未识别到具体窗口，建议先问学院教务办'}</p></div><div class="wc-card stack-xs"><span class="caption-5 text-primary">${iconSvg('layers', 'xs')} 所需材料 / 签章</span>
              <p class="caption-3">${parsed.materials.length ? esc(parsed.materials.join('、')) : '通知未列明材料清单'}</p></div><div class="wc-card stack-xs"><span class="caption-5 text-danger">${iconSvg('warning', 'xs')} 防跑空红线</span> <p class="caption-3">${parsed.risks.length ? esc(parsed.risks.join('；')) : '未检测到硬性否决词，仍建议提前 1 天提交'}</p></div></section>
          <section class="stack-sm"><div class="row-between"><strong class="title-4">可执行办事清单（勾选自动保存在本机）</strong> <div class="row-wrap"><button type="button" class="btn ghost sm" id="naExportIcsBtn">${iconSvg('calendar', 'sm')} 导入日历 .ics</button> <button type="button" class="btn ghost sm" id="naOpenCalendarBtn">${iconSvg('calendar', 'sm')} 学年政策日历</button> <button type="button" class="btn ghost sm" id="naExportCardBtn">${iconSvg('download', 'sm')} 导出核验卡图</button> <button type="button" class="btn ghost sm" id="naCopyListBtn">${iconSvg('copy', 'sm')} 复制清单</button> <button type="button" class="btn ghost sm" id="naSimBtn">${iconSvg('sliders', 'sm')} 沙盘验算</button> <button type="button" class="btn ghost sm" id="naFactCheckBtn">${iconSvg('shield-check', 'sm')} 照妖镜逐句验真</button> <button type="button" class="btn primary sm" id="naOpenActionKitBtn">${iconSvg('sparkles', 'sm')} 生成申请书与话术</button> </div>
            </div><ul class="ak-checklist">
              ${parsed.checklist.map(it => {
                const key = `${parsed.school || 'any'}:${it.id}:${it.text.slice(0, 16)}`;
                return renderChecklistItemHtml({ attr: 'data-na-check', key, phase: it.phase, text: it.text, checked: checkedSet.has(key), critical: it.critical });
              }).join('')}
            </ul></section>
        `;
        resultHost.querySelectorAll('[data-na-check]').forEach(cb => {
          cb.addEventListener('change', () => {
            const key = cb.getAttribute('data-na-check');
            if (cb.checked) checkedSet.add(key);
            else checkedSet.delete(key);
            cb.closest('.ak-check-item')?.classList.toggle('is-done', cb.checked);
            saveNoticeChecks(checkedSet);
          });
        });
        const onResClick = (id, fn) => resultHost.querySelector(`#${id}`)?.addEventListener('click', fn);
        const activeSchool = parsed.school || targetSchool || '湖南文理学院';
        const safeSchoolTag = maskSensitiveInput(parsed.school || targetSchool || '校园');
        onResClick('naInspectOfficialBtn', () => { if (effectiveRow) openEvidenceInspector(effectiveRow); });
        onResClick('naExportIcsBtn', () => {
          const ics = buildActionKitIcs({ school: maskSensitiveInput(parsed.school || targetSchool || '本校'), topic: parsed.topic || '校园通知事项', deadlines: parsed.deadlines, offices: parsed.offices, items: parsed.checklist, verificationNote: audit.summary }, { sourceUrl: safeSourceUrl });
          const fname = `${sanitizeFilename(`${safeSchoolTag}-${parsed.topic || '通知提醒'}`, '校园通知提醒')}.ics`;
          if (downloadBlobFile(fname, ics, 'text/calendar;charset=utf-8')) showToast('已导出 .ics 日历提醒，双击即可导入手机/电脑日历', 'success');
          else showToast('日历导出失败，请先复制清单', 'error');
        });
        onResClick('naOpenCalendarBtn', async () => {
          try {
            const { openPolicyCalendarDialog } = await import('./policy-calendar-modal.js');
            if (!dlg.isConnected) return;
            dlg.close();
            openPolicyCalendarDialog({ initialSchool: activeSchool });
          } catch { showToast('学年政策日历模块加载失败，请稍后重试', 'error'); }
        });
        onResClick('naExportCardBtn', async () => {
          try {
            const { exportAnnotationShareCard } = await import('../lib/share-card.js');
            if (!dlg.isConnected) return;
            exportAnnotationShareCard({ mode: 'noticeAudit', parsed, audit, matchedRow: effectiveRow, school: safeSchoolTag, filenameTag: `${safeSchoolTag}-通知核验`, title: `${safeSchoolTag} 校园通知核验办事卡` });
          } catch { showToast('核验卡图模块加载失败，请稍后重试', 'error'); }
        });
        onResClick('naSimBtn', async () => {
          try {
            const { openPolicySimulatorDialog } = await import('./policy-simulator.js');
            if (!dlg.isConnected) return;
            dlg.close();
            openPolicySimulatorDialog({ initialSchool: activeSchool, initialScenario: inferSimulatorScenario(`${parsed.topic || ''} ${parsed.sanitizedText || ''}`) });
          } catch { showToast('资格沙盘模块加载失败，请稍后重试', 'error'); }
        });
        onResClick('naCopyListBtn', () => copyTextWithToast(formatNoticeAuditMarkdown(parsed, audit, effectiveRow), '通知核验简报与清单已复制'));
        onResClick('naFactCheckBtn', async () => {
          try {
            const { openFactCheckArenaDialog } = await import('./factcheck-arena.js');
            if (!dlg.isConnected) return;
            dlg.close();
            openFactCheckArenaDialog({ initialSchool: activeSchool, initialText: parsed.sanitizedText || '' });
          } catch { showToast('照妖镜模块加载失败，请稍后重试', 'error'); }
        });
        onResClick('naOpenActionKitBtn', async () => {
          try {
            const { openActionKitDialog } = await import('./action-kit.js');
            if (!dlg.isConnected) return;
            dlg.close();
            openActionKitDialog({ school: parsed.school || targetSchool, topicLabel: parsed.topic || effectiveRow?.title || '通知事项办理', query: parsed.topic || '校园通知事项', leadText: effectiveRow?.answer || parsed.sanitizedText, steps: parsed.checklist.map(c => ({ title: c.phase, detail: c.text })), row: effectiveRow });
          } catch { showToast('办事包模块加载失败，请稍后重试', 'error'); }
        });
      };
      let auditSeq = 0;
      const runAudit = async () => {
        const raw = inputEl?.value?.trim() || '';
        if (raw.length < 8) { showToast('请先粘贴一段完整的校园通知（至少 8 个字），或点上方一键示例', 'info'); return; }
        const seq = ++auditSeq;
        analyzeBtn.disabled = true;
        analyzeBtn.textContent = '正在核对 365 校真库…';
        try {
          const schoolRes = detectSchools(raw);
          const topicRes = detectTopics(raw);
          const detectedSchools = Array.isArray(schoolRes?.schools) ? schoolRes.schools : [];
          const detectedTopics = (topicRes?.matched || []).map(m => m.label).filter(Boolean);
          const resolvedSchool = detectedSchools[0] || targetSchool || '';
          if (detectedSchools[0]) { targetSchool = detectedSchools[0]; syncSchoolLabel(); }
          const parsed = parseCampusNotice(raw, {
            fallbackSchool: resolvedSchool,
            detectedSchools,
            detectedTopics
          });
          let matchedRow = null;
          if (parsed.school) {
            const q = [parsed.school, parsed.topic || raw.slice(0, 24)].filter(Boolean).join(' ');
            const hits = await searchHandbookAnswers(q, {
              school: parsed.school,
              strictSchool: true,
              noFullFallback: true,
              limit: 4
            }).catch(() => []);
            matchedRow = Array.isArray(hits) ? (hits.find(r => r && !r.superseded_by && String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D') || null) : null;
          }
          if (seq !== auditSeq || !dlg.isConnected) return;
          const audit = compareNoticeWithOfficialClause(parsed, matchedRow);
          renderAuditResult(parsed, audit, matchedRow);
        } finally {
          if (seq === auditSeq && dlg.isConnected) {
            analyzeBtn.disabled = false;
            analyzeBtn.innerHTML = `${iconSvg('shield-check', 'sm')} 核对校规并拆清单`;
          }
        }
      };
      dlg.querySelector('#naSchoolBtn')?.addEventListener('click', () => {
        openSchoolSwitcherDialog((picked) => {
          targetSchool = picked || '';
          syncSchoolLabel();
          if (inputEl?.value?.trim().length >= 8) runAudit();
        });
      });
      dlg.querySelectorAll('[data-na-sample]').forEach(btn => {
        btn.addEventListener('click', () => {
          const sample = SAMPLE_CAMPUS_NOTICES.find(s => s.id === btn.getAttribute('data-na-sample'));
          if (!sample || !inputEl) return;
          inputEl.value = sample.text;
          targetSchool = sample.schoolHint;
          syncSchoolLabel();
          runAudit();
        });
      });
      dlg.querySelector('#naClearBtn')?.addEventListener('click', () => {
        auditSeq += 1;
        if (inputEl) inputEl.value = '';
        resultHost.innerHTML = '';
        analyzeBtn.disabled = false;
        analyzeBtn.innerHTML = `${iconSvg('shield-check', 'sm')} 核对校规并拆清单`;
      });
      dlg.addEventListener('close', () => { auditSeq += 1; }, { once: true });
      analyzeBtn?.addEventListener('click', runAudit);
      if (initialText && initialText.trim().length >= 8) { runAudit(); }
    }
  });
}
