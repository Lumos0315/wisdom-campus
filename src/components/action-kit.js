import {
  applyDraftPlaceholders,
  buildActionChecklist,
  buildActionKitIcs,
  buildCounselorMessage,
  buildFormalApplicationDraft,
  computeActionKitReadiness,
  extractDomainSafe,
  formatActionKitChecklistText,
  maskSensitiveInput
} from '../lib/action-kit-engine.js';
import { streamAiCompletion } from '../lib/ai-stream.js';
import { inferSimulatorScenario } from '../lib/answer-helpers.js';
import { appState, esc } from '../lib/bus.js';
import { downloadBlobFile, readLS, sanitizeFilename, writeLS } from '../lib/format-utils.js';
import { describeGradeBadge } from '../lib/grading.js';
import { iconSvg } from '../lib/icons.js';
import { copyTextWithToast, openSheetDialog, showToast } from './feedback.js';
import { renderChecklistItemHtml } from './page-ui.js';

const STORAGE_PREFIX = 'wc-action-kit-v10:';
const getProgressKey = (school, topic) => `${STORAGE_PREFIX}${String(school || 'all').slice(0, 24)}:${String(topic || 'item').slice(0, 32)}`;
const loadCheckedIds = (key) => { const arr = readLS(key, []); return new Set(Array.isArray(arr) ? arr : []); };
const saveCheckedIds = (key, set) => writeLS(key, Array.from(set));

function streamAiPolish({ school, topic, officialSnippet, domain, tone, userContext, onDelta, signal }) {
  const safeContext = maskSensitiveInput(userContext);
  const toneLabel = tone === 'appeal' ? '正式复核申诉' : (tone === 'urgent' ? '紧急补办说明' : '常规书面申请');
  const systemPrompt = '你是高校校园事务循证写作助手。要求：严格依据提供的「学校官网公开条款原文」与学生补充的个人情境，改写一份可直接提交的中文书面申请书/说明。严禁编造原文未提及的窗口号、电话、政策条款号或承诺结果；涉及姓名、学号、手机号必须使用 [你的姓名] 等占位符。语气礼貌克制、事实清楚、分条列明依据与随附材料，总字数 260–420 字。';
  const userPrompt = [`目标高校：${maskSensitiveInput(school || '本校')}`, `办理事项：${maskSensitiveInput(topic || '校园事务')}`, `文书类型：${toneLabel}`, `官网依据（${domain || '公开渠道'}）：${maskSensitiveInput(String(officialSnippet || '').slice(0, 600))}`, `学生补充的个人具体情况（已脱敏）：${safeContext || '按常规情况申请'}`].join('\n');
  return streamAiCompletion({
    temperature: 0.35, onDelta, externalSignal: signal,
    messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }],
    messagesMap: {
      unconfigured: '当前环境未配置服务端 AI 代理，已保留本地循证草稿。',
      rateLimit: '今日 AI 精修额度已用完，下方本地循证草稿仍可直接使用与导出。',
      httpError: 'AI 服务暂时繁忙，已保留本地循证草稿。',
      empty: 'AI 返回为空，已保留本地草稿。'
    }
  });
}

export function openActionKitDialog({ school = '', topicLabel = '', query = '', leadText = '', steps = [], row = null } = {}) {
  const effectiveSchool = school || row?.school || appState.school || '本校';
  const kit = buildActionChecklist({ school: effectiveSchool, topicLabel, query, leadText, steps, row });
  const validRow = row && !row.superseded_by && String(row.effectiveGrade || row.grade || '').toUpperCase() !== 'D' ? row : null;
  const safeSourceUrl = /^https?:\/\//i.test(String(row?.source_url || '').trim()) && !row?.superseded_by && validRow ? String(validRow.source_url).trim() : '';
  const domain = safeSourceUrl ? extractDomainSafe(safeSourceUrl) : '';
  const sourceDate = validRow?.source_date ? String(validRow.source_date).slice(0, 10) : '';
  const badge = validRow ? describeGradeBadge(validRow) : { text: '公开参考', cls: 'grade-b', title: '' };
  const progressKey = getProgressKey(kit.school, kit.topic);
  let activeTab = 'checklist';
  let activeTone = 'apply';
  const checkedSet = loadCheckedIds(progressKey);
  let fillFields = { name: '', college: '', major: '', studentId: '' };
  let abortCtrl = null;
  const safeBaseName = sanitizeFilename(`${maskSensitiveInput(kit.school)}-${maskSensitiveInput(kit.topic)}`, '校园办事包');
  const bodyHtml = `
    <div class="ak-shell stack-md"><div class="surface-paper ak-provenance"><div class="row-between"><div class="meta-line min-w-0"><strong class="title-4 text-primary">${esc(kit.school)}</strong> <span class="meta-sep">·</span> <span class="caption-3 truncate">${esc(kit.topic)}</span> <span class="meta-sep">·</span>
            <span class="grade-badge ${esc(badge.cls)}">${esc(badge.text)}</span> </div>
          <div class="row-sm shrink-0"><button type="button" class="btn ghost sm" id="akOpenSimBtn">${iconSvg('sliders', 'xs')} 资格沙盘</button><button type="button" class="btn ghost sm" id="akOpenNoticeBtn">${iconSvg('bell', 'xs')} 核验通知</button><button type="button" class="btn ghost sm" id="akOpenCalendarBtn">${iconSvg('calendar', 'xs')} 学年日历</button>${safeSourceUrl ? `<a class="btn link caption-4" href="${esc(safeSourceUrl)}" target="_blank" rel="noopener noreferrer">官网原文 ${iconSvg('arrow-up-right', 'xs')}</a>` : ''}</div>
        </div><p class="caption-5 mt-xs">${esc(kit.verificationNote)}</p></div><div class="seg ak-tabs" role="tablist" aria-label="办事包内容切换"><button type="button" class="on" data-ak-tab="checklist" role="tab" aria-selected="true">
          ${iconSvg('check-circle', 'sm')} <span>可勾选清单</span> </button> <button type="button" data-ak-tab="counselor" role="tab" aria-selected="false">
          ${iconSvg('chat', 'sm')} <span>辅导员话术</span> </button> <button type="button" data-ak-tab="draft" role="tab" aria-selected="false">
          ${iconSvg('book-open', 'sm')} <span>书面申请草稿</span> </button> </div><details class="ak-fill-panel" id="akFillPanel"><summary class="caption-3">快捷填槽 · 仅本机内存替换，不上传服务器（可选）</summary><div class="stack-xs mt-xs"><div class="ak-fill-grid"><input type="text" id="akFillName" class="field" placeholder="你的姓名（如：林某）" aria-label="你的姓名"><input type="text" id="akFillCollege" class="field" placeholder="你的学院（如：信息学院）" aria-label="你的学院"><input type="text" id="akFillMajor" class="field" placeholder="年级/专业班级（如：2024级软件1班）" aria-label="年级或专业班级"><input type="text" id="akFillStudentId" class="field" placeholder="学号（选填，留空保留占位符）" aria-label="学号"></div><div class="row-sm"><button type="button" class="btn primary sm" id="akFillApplyBtn">应用到话术与草稿</button><button type="button" class="btn quiet sm" id="akFillResetBtn">恢复占位符</button></div></div></details><section class="stack-sm" data-ak-panel="checklist"><div class="ak-progress-row"><div class="row-sm"><span class="caption-4 text-primary" id="akProgressLabel">已完成 0 / ${kit.items.length} 项</span><span class="sim-pill is-warn" id="akReadinessPill">核对中</span></div> <div class="row-wrap">
            <button type="button" class="btn primary sm" id="akExportIcsBtn">${iconSvg('calendar', 'sm')} 导入日历 .ics</button> <button type="button" class="btn ghost sm" id="akCopyChecklistBtn">${iconSvg('copy', 'sm')} 复制清单</button> <button type="button" class="btn quiet sm" id="akResetCheckBtn">重置勾选</button> </div></div><div class="ak-progress-track" aria-hidden="true"><div class="ak-progress-fill" id="akProgressFill" style="width:0%"></div></div>
        <ul class="ak-checklist" id="akChecklistEl">
          ${kit.items.map(it => renderChecklistItemHtml({ attr: 'data-ak-id', key: it.id, phase: it.phase, text: it.text, checked: checkedSet.has(it.id), critical: it.critical })).join('')}
        </ul></section><section class="stack-sm" data-ak-panel="counselor" hidden><div class="row-between"><span class="caption-4">选择沟通情境：</span> <div class="row-sm" role="group" aria-label="话术语气"><button type="button" class="wc-filter-chip" data-ak-tone="apply" aria-pressed="true">常规确认</button>
            <button type="button" class="wc-filter-chip" data-ak-tone="appeal" aria-pressed="false">复核申诉</button> <button type="button" class="wc-filter-chip" data-ak-tone="urgent" aria-pressed="false">突发急办</button> </div></div><textarea id="akCounselorText" class="field ak-textarea" rows="7" aria-label="给辅导员的沟通话术"></textarea><div class="row-between">
          <span class="caption-5">隐私保护：姓名/学号已自动用占位符代替，发送前替换为本人信息即可。</span> <button type="button" class="btn primary sm" id="akCopyCounselorBtn">${iconSvg('copy', 'sm')} 复制话术</button> </div></section><section class="stack-sm" data-ak-panel="draft" hidden><div class="ak-ai-polish-box surface-paper stack-xs"><label class="caption-4 text-primary" for="akPersonalCtx">
            ${iconSvg('sparkles', 'sm')} <strong>补充 1 句你的个人情况，让 AI 按本校原文帮你精修（可选）</strong> </label> <div class="row-sm"><input id="akPersonalCtx" class="field flex-1" type="text" placeholder="例如：大一软件工程，均绩 3.6，想转计算机；或突发急性肠胃炎有校医院病历"><button type="button" class="btn primary sm shrink-0" id="akAiPolishBtn">${iconSvg('sparkles', 'sm')} AI 循证精修</button> </div>
          <span class="caption-5">发送前自动在本地脱敏手机号、邮箱、身份证号与学号，严禁编造原文未写的条款。</span> </div><textarea id="akDraftText" class="field ak-textarea ak-textarea-lg" rows="13" aria-label="正式书面申请草稿"></textarea><div class="row-between"><span class="caption-5" id="akDraftStatus">已依据 ${esc(kit.school)} 公开条款生成结构化草稿</span> <div class="row-sm">
            <button type="button" class="btn ghost sm" id="akExportTxtBtn">${iconSvg('download', 'sm')} 导出 .txt</button> <button type="button" class="btn primary sm" id="akCopyDraftBtn">${iconSvg('copy', 'sm')} 复制全文</button> </div></div></section></div>`;
  openSheetDialog({
    id: 'wcActionKitDialog',
    title: `${kit.school} · 循证办事包`,
    bodyHtml,
    onMount(dlg) {
      const q = (sel) => dlg.querySelector(sel);
      const onClick = (id, fn) => q(`#${id}`)?.addEventListener('click', fn);
      const progressLabel = q('#akProgressLabel');
      const readinessPill = q('#akReadinessPill');
      const progressFill = q('#akProgressFill');
      const counselorArea = q('#akCounselorText');
      const draftArea = q('#akDraftText');
      const draftStatus = q('#akDraftStatus');
      const polishBtn = q('#akAiPolishBtn');
      const personalCtxInput = q('#akPersonalCtx');
      const syncProgress = () => {
        const r = computeActionKitReadiness(kit, checkedSet);
        if (progressLabel) progressLabel.textContent = `已完成 ${r.done} / ${r.total} 项（${r.pct}% · 本机自动保存）`;
        if (progressFill) progressFill.style.width = `${r.pct}%`;
        if (readinessPill) {
          readinessPill.textContent = r.statusLabel;
          readinessPill.className = `sim-pill is-${r.readyToSubmit ? 'pass' : 'warn'}`;
        }
      };
      const syncToneOutputs = () => {
        if (counselorArea) counselorArea.value = applyDraftPlaceholders(buildCounselorMessage({ school: kit.school, topicLabel: kit.topic, query, row, tone: activeTone }), fillFields);
        if (draftArea) draftArea.value = applyDraftPlaceholders(buildFormalApplicationDraft({ school: kit.school, topicLabel: kit.topic, query, row, tone: activeTone, materials: kit.materials, offices: kit.offices }), fillFields);
      };
      onClick('akFillApplyBtn', () => {
        fillFields = {
          name: q('#akFillName')?.value?.trim() || '',
          college: q('#akFillCollege')?.value?.trim() || '',
          major: q('#akFillMajor')?.value?.trim() || '',
          studentId: q('#akFillStudentId')?.value?.trim() || ''
        };
        syncToneOutputs();
        showToast('已在本地替换话术与申请书占位符', 'success', 2200);
      });
      onClick('akFillResetBtn', () => {
        fillFields = { name: '', college: '', major: '', studentId: '' };
        ['#akFillName', '#akFillCollege', '#akFillMajor', '#akFillStudentId'].forEach(sel => { const el = q(sel); if (el) el.value = ''; });
        syncToneOutputs();
        showToast('已恢复默认隐私占位符', 'info', 2000);
      });
      syncProgress();
      syncToneOutputs();
      dlg.querySelectorAll('[data-ak-tab]').forEach(btn => btn.addEventListener('click', () => {
        activeTab = btn.getAttribute('data-ak-tab');
        dlg.querySelectorAll('[data-ak-tab]').forEach(b => {
          const on = b.getAttribute('data-ak-tab') === activeTab;
          b.classList.toggle('on', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        dlg.querySelectorAll('[data-ak-panel]').forEach(p => { p.hidden = p.getAttribute('data-ak-panel') !== activeTab; });
      }));
      dlg.querySelectorAll('.ak-checkbox').forEach(cb => cb.addEventListener('change', () => {
        const id = cb.getAttribute('data-ak-id');
        if (cb.checked) checkedSet.add(id); else checkedSet.delete(id);
        cb.closest('.ak-check-item')?.classList.toggle('is-done', cb.checked);
        saveCheckedIds(progressKey, checkedSet);
        syncProgress();
      }));
      dlg.querySelectorAll('[data-ak-tone]').forEach(btn => btn.addEventListener('click', () => {
        activeTone = btn.getAttribute('data-ak-tone');
        dlg.querySelectorAll('[data-ak-tone]').forEach(b => b.setAttribute('aria-pressed', b.getAttribute('data-ak-tone') === activeTone ? 'true' : 'false'));
        syncToneOutputs();
      }));
      onClick('akResetCheckBtn', () => {
        checkedSet.clear();
        saveCheckedIds(progressKey, checkedSet);
        dlg.querySelectorAll('.ak-checkbox').forEach(cb => { cb.checked = false; cb.closest('.ak-check-item')?.classList.remove('is-done'); });
        syncProgress();
        showToast('已重置清单勾选状态', 'info');
      });
      const resolvedSchool = kit.school === '本校' ? (appState.school || '湖南文理学院') : kit.school;
      onClick('akOpenSimBtn', async () => {
        try {
          const { openPolicySimulatorDialog } = await import('./policy-simulator.js');
          if (!dlg.isConnected) return;
          dlg.close();
          openPolicySimulatorDialog({ initialSchool: resolvedSchool, initialScenario: inferSimulatorScenario(`${query} ${kit.topic}`) });
        } catch { showToast('资格沙盘模块加载失败，请稍后重试', 'error'); }
      });
      onClick('akOpenNoticeBtn', async () => {
        try {
          const { openNoticeAuditorDialog } = await import('./notice-auditor.js');
          if (!dlg.isConnected) return;
          dlg.close();
          openNoticeAuditorDialog({ initialSchool: resolvedSchool });
        } catch { showToast('通知核验模块加载失败，请稍后重试', 'error'); }
      });
      onClick('akOpenCalendarBtn', async () => {
        try {
          const { openPolicyCalendarDialog } = await import('./policy-calendar-modal.js');
          if (!dlg.isConnected) return;
          dlg.close();
          openPolicyCalendarDialog({ initialSchool: resolvedSchool });
        } catch { showToast('学年政策日历模块加载失败，请稍后重试', 'error'); }
      });
      onClick('akExportIcsBtn', () => {
        const ics = buildActionKitIcs(kit, { sourceUrl: safeSourceUrl });
        if (downloadBlobFile(`${safeBaseName}-办事提醒.ics`, ics, 'text/calendar;charset=utf-8')) {
          showToast('已导出 .ics 日历提醒，双击即可导入手机/电脑日历', 'success');
        } else showToast('日历导出失败，请先复制清单', 'error');
      });
      onClick('akCopyChecklistBtn', () => copyTextWithToast(formatActionKitChecklistText(kit, checkedSet, safeSourceUrl), '办事清单已复制，可直接发给室友或存备忘录'));
      onClick('akCopyCounselorBtn', () => copyTextWithToast(counselorArea?.value || '', '辅导员沟通话术已复制'));
      onClick('akCopyDraftBtn', () => copyTextWithToast(draftArea?.value || '', '书面申请草稿已复制'));
      onClick('akExportTxtBtn', () => {
        const fullDoc = [draftArea?.value || '', '', '----------------------------------------', `核验依据：${kit.verificationNote}`, safeSourceUrl ? `官网原文：${safeSourceUrl}` : '', `生成来源：WisdomCampus 批注本 (${sourceDate || '公开条款'})`].filter(Boolean).join('\n');
        const safeName = `${safeBaseName}-办事申请包.txt`;
        if (downloadBlobFile(safeName, fullDoc)) showToast(`已导出 ${safeName}`, 'success');
        else showToast('导出失败，请使用「复制全文」', 'error');
      });
      polishBtn?.addEventListener('click', async () => {
        if (abortCtrl) abortCtrl.abort();
        const ctrl = new AbortController();
        abortCtrl = ctrl;
        polishBtn.disabled = true;
        polishBtn.textContent = '正在循证精修…';
        if (draftStatus) draftStatus.textContent = '已本地脱敏，正在结合本校官网原文流式生成…';
        try {
          const result = await streamAiPolish({
            school: kit.school, topic: kit.topic, officialSnippet: row?.answer || leadText || '', domain, tone: activeTone,
            userContext: personalCtxInput?.value?.trim() || '', signal: ctrl.signal,
            onDelta: (txt) => { if (abortCtrl === ctrl && dlg.isConnected && draftArea) draftArea.value = txt; }
          });
          if (abortCtrl !== ctrl || !dlg.isConnected) return;
          if (result.ok) {
            if (draftStatus) draftStatus.textContent = `已完成 AI 循证精修（依据 ${domain || '公开条款'}）`;
            showToast('书面申请草稿已完成循证精修', 'success');
          } else { if (draftStatus) draftStatus.textContent = result.message; showToast(result.message, 'info'); }
        } catch (err) {
          if (abortCtrl !== ctrl || !dlg.isConnected) return;
          if (err?.name !== 'AbortError') { if (draftStatus) draftStatus.textContent = 'AI 连接超时，已保留下方本地循证草稿。'; showToast('AI 连接超时，已保留本地循证草稿', 'info'); }
        } finally {
          if (abortCtrl === ctrl && dlg.isConnected) {
            polishBtn.disabled = false;
            polishBtn.innerHTML = `${iconSvg('sparkles', 'sm')} AI 循证精修`;
          }
        }
      });
      dlg.addEventListener('close', () => { if (abortCtrl) abortCtrl.abort(); }, { once: true });
    }
  });
}
