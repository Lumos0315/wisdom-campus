import { inferSimulatorScenario } from '../lib/answer-helpers.js';
import { appState, bus, esc } from '../lib/bus.js';
import { FACTCHECK_PRESETS, auditClaimsAgainstCorpus, buildCalibratedReply, buildFactCheckRumorQuickCard, formatFactCheckMarkdownReport, formatFactCheckPrintHtml } from '../lib/factcheck-engine.js';
import { downloadBlobFile, sanitizeFilename } from '../lib/format-utils.js';
import { fetchTopicSliceFast, searchHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { tryNativePrintHtml } from '../lib/native-bridge.js';
import { detectSchools } from '../lib/school-mention.js';
import { maskSensitiveInput } from '../lib/text-signals.js';
import { detectTopics } from '../lib/topic-dictionary.js';

import { copyTextWithToast, openSheetDialog, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
import { openSchoolSwitcherDialog } from './school-switcher-opener.js';
export function openFactCheckArenaDialog({ initialText = '', initialSchool = '' } = {}) {
  let targetSchool = initialSchool || appState.school || '湖南文理学院';
  const bodyHtml = `
    <div class="fc-shell stack-md"><div class="surface-paper stack-xs fc-intro-banner"><div class="row-between"><div class="stack-xs min-w-0"><span class="caption-3 text-accent"><strong>${iconSvg('shield-check', 'sm')} AI 幻觉照妖镜 · 365 校真库朱砂批改</strong></span> <p class="caption-5">把 ChatGPT / DeepSeek / 豆包的回答或群聊传言粘贴进来，系统逐句核对 365 校官网原文，现场抓出「胡编数值」与「跨校张冠李戴」。</p>
          </div><button type="button" class="btn ghost sm shrink-0" id="fcSchoolBtn">
            ${iconSvg('map-pin', 'sm')}
            <span id="fcSchoolLabel">${esc(targetSchool)}</span> </button> </div></div><div class="row-wrap" role="group" aria-label="一键打假示例"><span class="caption-5">一键现场打假：</span>
        ${FACTCHECK_PRESETS.map(p => `
          <button type="button" class="wc-filter-chip" data-fc-preset="${esc(p.id)}">${esc(p.label)}（${esc(p.school)}）</button>
        `).join('')}
      </div><div class="stack-xs"><label class="sr-only" for="fcInputArea">粘贴待核查的 AI 回答或校园传言</label> <textarea
          id="fcInputArea"
          class="field ak-textarea"
          rows="4"
          placeholder="粘贴一段 AI 给你的校园建议、学长口述或群聊传言，例如：听说大一不能转专业且必须绩点 3.8 以上…"
        >${esc(initialText)}</textarea><div class="row-between"><span class="caption-5">自动本地脱敏隐私字段 · 逐句比对目标校与全国 365 校真库</span> <div class="row-sm"><button type="button" class="btn quiet sm" id="fcClearBtn">清空</button> <button type="button" class="btn primary sm" id="fcRunBtn">${iconSvg('sparkles', 'sm')} 启动朱砂逐句打假</button> </div></div></div>
      <div id="fcResultHost" class="stack-md" aria-live="polite"></div></div>
  `;
  openSheetDialog({
    id: 'wcFactCheckArenaDialog',
    title: 'AI 幻觉照妖镜 · 校规真伪逐句核查台',
    bodyHtml,
    onMount(dlg) {
      const inputEl = dlg.querySelector('#fcInputArea');
      const schoolLabelEl = dlg.querySelector('#fcSchoolLabel');
      const resultHost = dlg.querySelector('#fcResultHost');
      const runBtn = dlg.querySelector('#fcRunBtn');
      const syncSchool = () => { if (schoolLabelEl) schoolLabelEl.textContent = targetSchool || '选择高校'; };
      const renderReport = (report, firstOfficialRow) => {
        const scoreTone = report.trustScore >= 75 ? 'is-safe' : (report.trustScore >= 45 ? 'is-warn' : 'is-danger');
        const crossHit = (report.items || []).find(it => it.status === 'cross_school' && it.officialSchool && it.officialSchool !== report.targetSchool);
        const calibrated = (report.counts.conflict > 0 || report.counts.crossSchool > 0) ? buildCalibratedReply(report) : { text: '' };
        const quickCard = buildFactCheckRumorQuickCard(report);
        resultHost.innerHTML = `
          <section class="fc-score-card surface-paper ${scoreTone}"><div class="fc-score-left"><span class="caption-5">本段说法可信度</span> <div class="fc-score-num-row"><strong class="fc-score-val tabular">${report.trustScore}</strong> <span class="caption-4 muted">/ 100</span> </div>
              <span class="caption-4 text-primary"><strong>${esc(report.headline)}</strong></span> </div><div class="fc-score-stats"><div class="fc-stat-pill is-verified"><span>官网证实</span><strong class="tabular">${report.counts.verified}</strong></div>
              <div class="fc-stat-pill is-conflict"><span>与本校冲突</span><strong class="tabular">${report.counts.conflict}</strong></div><div class="fc-stat-pill is-cross"><span>疑似串校</span><strong class="tabular">${report.counts.crossSchool}</strong></div>
              <div class="fc-stat-pill is-unverified"><span>无公开依据</span><strong class="tabular">${report.counts.unverified}</strong></div></div></section><section class="stack-sm"><div class="row-between"><strong class="title-4">朱砂逐句批改卷（共拆出 ${report.counts.total} 条断言）</strong> <div class="row-wrap">
                ${crossHit ? `<button type="button" class="btn ghost sm" id="fcRadarBtn">${iconSvg('sparkles', 'sm')} 六维对比两校</button> <button type="button" class="btn ghost sm" id="fcPassportPkBtn">${iconSvg('shield-check', 'sm')} 8 维护照 PK</button>` : ''}
                ${quickCard ? `<button type="button" class="btn ghost sm" id="fcCopyQuickCardBtn">${iconSvg('chat', 'sm')} 复制群聊辟谣短卡</button>` : ''}
                <button type="button" class="btn ghost sm" id="fcPrintBtn">${iconSvg('file-text', 'sm')} 打印辟谣卷</button> <button type="button" class="btn ghost sm" id="fcExportCardBtn">${iconSvg('download', 'sm')} 生成朱砂辟谣图</button> <button type="button" class="btn ghost sm" id="fcCopyReportBtn">${iconSvg('copy', 'sm')} 复制打假报告</button>
                ${firstOfficialRow ? `<button type="button" class="btn ghost sm" id="fcSimBtn">${iconSvg('sliders', 'sm')} 资格沙盘验算</button> <button type="button" class="btn primary sm" id="fcOpenKitBtn">${iconSvg('check-circle', 'sm')} 按本校正确条文生成办事包</button>` : ''}
              </div></div><ol class="fc-claims-list">
              ${report.items.map((it, idx) => `
                <li class="fc-claim-card is-${esc(it.status)}"><div class="row-between"><span class="fc-status-tag is-${esc(it.status)}">0${idx + 1} · ${esc(it.label)}</span>
                    ${/^https?:\/\//i.test(String(it.officialUrl || '').trim()) ? `
                      <a class="btn link caption-5 shrink-0" href="${esc(it.officialUrl)}" target="_blank" rel="noopener noreferrer">
                        ${esc(it.officialDomain)} ${iconSvg('arrow-up-right', 'xs')}
                      </a>
                    ` : ''}
                  </div><p class="fc-claim-text ${it.status === 'conflict' ? 'is-struck' : ''}">「${esc(it.claim)}」</p>${it.numericDiff ? `<div class="fc-num-diff"><span class="fc-num-bad">网传 ${esc(it.numericDiff.claimed)}</span><span aria-hidden="true">→</span><span class="fc-num-ok">官网 ${esc(it.numericDiff.official)}</span></div>` : ''}<p class="caption-4 fc-claim-reason">${esc(it.reason)}</p>
                  ${it.officialQuote ? `
                    <div class="fc-official-box"><div class="row-between">
                        <span class="caption-5 text-primary"><strong>${esc(it.officialSchool)}官网原文</strong>${it.officialDate ? ` · ${esc(it.officialDate)}` : ''}</span>
                        <button type="button" class="btn link caption-5" data-fc-inspect="${idx}">查看全文</button> </div><p class="caption-4 muted mt-xs">${esc(it.officialQuote)}${it.officialQuote.length >= 160 ? '…' : ''}</p></div>
                  ` : ''}
                </li>
              `).join('')}
            </ol></section>${calibrated.text ? `<section class="fc-calibrated-box surface-paper stack-xs"><div class="row-between"><strong class="title-4 text-primary">${iconSvg('check-circle', 'sm')} 去幻觉 · 官网校准版安全答复</strong><button type="button" class="btn primary sm" id="fcCopyCalibratedBtn">${iconSvg('copy', 'sm')} 一键复制发群辟谣</button></div><pre class="caption-4 fc-calibrated-pre">${esc(calibrated.text)}</pre></section>` : ''}
        `;
        resultHost.querySelectorAll('[data-fc-inspect]').forEach(btn => {
          btn.addEventListener('click', () => { const hit = report.items[Number(btn.getAttribute('data-fc-inspect'))]?.row; if (hit) openEvidenceInspector(hit); });
        });
        const onResClick = (id, fn) => resultHost.querySelector(`#${id}`)?.addEventListener('click', fn);
        onResClick('fcCopyCalibratedBtn', () => copyTextWithToast(calibrated.text, '校准版答复已复制，可直接发群辟谣'));
        onResClick('fcCopyQuickCardBtn', () => copyTextWithToast(quickCard, '群聊辟谣短卡已复制，直接粘贴进班级/宿舍群'));
        onResClick('fcRadarBtn', () => { if (!crossHit) return; dlg.close(); bus.emit('navigate', { view: 'discover', tab: 'radar', schoolA: report.targetSchool, schoolB: crossHit.officialSchool }); });
        onResClick('fcPassportPkBtn', () => { if (!crossHit) return; dlg.close(); bus.emit('navigate', { view: 'ask' }); setTimeout(() => bus.emit('passport:open-pk', { schoolA: report.targetSchool, schoolB: crossHit.officialSchool }), 120); });
        const safeTargetSchool = maskSensitiveInput(report.targetSchool || '目标高校');
        onResClick('fcCopyReportBtn', () => copyTextWithToast(formatFactCheckMarkdownReport(report), '打假核查报告已复制，可直接发群辟谣'));
        onResClick('fcPrintBtn', () => {
          const html = formatFactCheckPrintHtml(report);
          const title = `WisdomCampus-辟谣卷-${safeTargetSchool}-${new Date().toISOString().slice(0, 10)}`;
          if (tryNativePrintHtml(html, title)) return;
          try {
            const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const win = window.open(url, '_blank', 'noopener,noreferrer');
            setTimeout(() => URL.revokeObjectURL(url), 60000);
            if (win) { showToast('已打开 A4 朱砂辟谣卷，可直接打印或另存 PDF', 'success'); return; }
          } catch {}
          const fname = `${sanitizeFilename(title, '照妖镜辟谣卷')}.html`;
          if (downloadBlobFile(fname, html, 'text/html;charset=utf-8')) showToast(`浏览器拦截了新窗口，已自动下载可打印辟谣卷 ${fname}`, 'info');
        });
        onResClick('fcExportCardBtn', async () => {
          try {
            const { exportAnnotationShareCard } = await import('../lib/share-card.js');
            if (!dlg.isConnected) return;
            exportAnnotationShareCard({ mode: 'factcheck', report, school: safeTargetSchool, filenameTag: `${safeTargetSchool}-辟谣`, title: `${safeTargetSchool} AI 幻觉照妖镜核查报告` });
          } catch { showToast('分享图模块加载失败，请稍后重试', 'error'); }
        });
        onResClick('fcSimBtn', async () => {
          if (!firstOfficialRow) return;
          try {
            const { openPolicySimulatorDialog } = await import('./policy-simulator.js');
            if (!dlg.isConnected) return;
            dlg.close();
            openPolicySimulatorDialog({ initialSchool: firstOfficialRow.school || report.targetSchool, initialScenario: inferSimulatorScenario(firstOfficialRow.title || inputEl?.value || '') });
          } catch { showToast('资格沙盘模块加载失败，请稍后重试', 'error'); }
        });
        onResClick('fcOpenKitBtn', async () => {
          if (!firstOfficialRow) return;
          try {
            const { openActionKitDialog } = await import('./action-kit.js');
            if (!dlg.isConnected) return;
            dlg.close();
            openActionKitDialog({ school: firstOfficialRow.school || report.targetSchool, topicLabel: firstOfficialRow.title || '校规办理', query: firstOfficialRow.title || '', leadText: firstOfficialRow.answer || '', steps: [], row: firstOfficialRow });
          } catch { showToast('办事包模块加载失败，请稍后重试', 'error'); }
        });
      };
      let auditSeq = 0;
      const executeAudit = async () => {
        const raw = inputEl?.value?.trim() || '';
        if (raw.length < 8) { showToast('请先粘贴待核查的说法（至少 8 个字），或点上方一键打假样例', 'info'); return; }
        const seq = ++auditSeq;
        runBtn.disabled = true;
        runBtn.textContent = '正在核对 365 校官网真库…';
        try {
          const detectedSch = detectSchools(raw)?.schools || [];
          const resolvedSchool = detectedSch[0] || targetSchool || '湖南文理学院';
          if (detectedSch[0]) { targetSchool = detectedSch[0]; syncSchool(); }
          const topicRes = detectTopics(raw);
          const topicNo = topicRes?.topicNos?.[0] || 0;
          const topicKeywords = (topicRes?.matched || []).map(m => m.label).join(' ');
          const searchQ = [resolvedSchool, topicKeywords || raw.slice(0, 26)].filter(Boolean).join(' ');
          const [targetRows, peerSlice] = await Promise.all([
            searchHandbookAnswers(searchQ, {
              school: resolvedSchool,
              strictSchool: true,
              noFullFallback: true,
              limit: 8
            }).catch(() => []),
            topicNo
              ? fetchTopicSliceFast(topicNo).catch(() => [])
              : searchHandbookAnswers(topicKeywords || raw.slice(0, 26), {
                school: '',
                strictSchool: false,
                noFullFallback: true,
                limit: 24
              }).catch(() => [])
          ]);
          if (seq !== auditSeq || !dlg.isConnected) return;
          const report = auditClaimsAgainstCorpus(raw, {
            targetSchool: resolvedSchool,
            targetRows: Array.isArray(targetRows) ? targetRows : [],
            allSchoolRows: Array.isArray(peerSlice) ? peerSlice : []
          });
          const firstTargetRow = (report.items.find(it => it.row && it.officialSchool === resolvedSchool)?.row)
            || (Array.isArray(targetRows) ? targetRows.find(r => r && !r.superseded_by && String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D') : null) || null;
          renderReport(report, firstTargetRow);
        } catch {
          if (seq === auditSeq && dlg.isConnected) {
            showToast('核查过程发生异常，请稍后重试', 'error');
          }
        } finally {
          if (seq === auditSeq && dlg.isConnected) {
            runBtn.disabled = false;
            runBtn.innerHTML = `${iconSvg('sparkles', 'sm')} 启动朱砂逐句打假`;
          }
        }
      };
      dlg.querySelector('#fcSchoolBtn')?.addEventListener('click', () => {
        openSchoolSwitcherDialog((picked) => {
          if (picked) {
            targetSchool = picked;
            syncSchool();
            if (inputEl?.value?.trim().length >= 8) executeAudit();
          }
        });
      });
      dlg.querySelectorAll('[data-fc-preset]').forEach(btn => {
        btn.addEventListener('click', () => {
          const preset = FACTCHECK_PRESETS.find(p => p.id === btn.getAttribute('data-fc-preset'));
          if (!preset || !inputEl) return;
          inputEl.value = preset.text;
          targetSchool = preset.school;
          syncSchool();
          executeAudit();
        });
      });
      dlg.querySelector('#fcClearBtn')?.addEventListener('click', () => { auditSeq += 1; if (inputEl) inputEl.value = ''; resultHost.innerHTML = ''; runBtn.disabled = false; runBtn.innerHTML = `${iconSvg('sparkles', 'sm')} 启动朱砂逐句打假`; });
      dlg.addEventListener('close', () => { auditSeq += 1; }, { once: true });
      runBtn?.addEventListener('click', executeAudit);
      if (initialText && initialText.trim().length >= 8) { executeAudit(); }
    }
  });
}
