import { appState, bus, esc } from '../lib/bus.js';
import { downloadBlobFile, sanitizeFilename } from '../lib/format-utils.js';
import { fetchTopicSliceFast, searchHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { tryNativePrintHtml } from '../lib/native-bridge.js';
import { SIMULATOR_SCENARIOS, compareDualSchoolSimulation, computeCounterfactualHints, evaluateScenario, formatDualSchoolSimulationMarkdown, formatSimulatorMarkdownReport, formatSimulatorPrintHtml } from '../lib/simulator-engine.js';
import { maskSensitiveInput } from '../lib/text-signals.js';

import { copyTextWithToast, openSheetDialog, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
import { openSchoolSwitcherDialog } from './school-switcher-opener.js';
export function openPolicySimulatorDialog({ initialSchool = '', initialSchoolB = '', initialScenario = 'transfer' } = {}) {
  let activeSchool = initialSchool || appState.school || '湖南文理学院';
  let activeSchoolB = initialSchoolB || (activeSchool === '清华大学' ? '北京大学' : '清华大学');
  let pkMode = false;
  let activeScenarioId = SIMULATOR_SCENARIOS.some(s => s.id === initialScenario) ? initialScenario : 'transfer';
  let userInputs = {};
  let cachedOfficialRow = null;
  let cachedOfficialRowB = null;
  let cachedPeerRows = [];
  let loadSeq = 0;
  let passportTimer = null;
  const initDefaults = (scenarioId) => {
    const sc = SIMULATOR_SCENARIOS.find(s => s.id === scenarioId) || SIMULATOR_SCENARIOS[0];
    const next = {};
    sc.fields.forEach(f => { next[f.key] = f.defaultVal; });
    userInputs = next;
  };
  initDefaults(activeScenarioId);
  const bodyHtml = `
    <div class="sim-shell stack-md"><div class="surface-paper stack-sm"><div class="row-between"><div class="stack-xs min-w-0"><span class="caption-3 text-accent"><strong>${iconSvg('sliders', 'sm')} 资格与流程决策沙盘 · 7 场景 + 双校 PK</strong></span> <p class="caption-5">勾选你的个人情况，实时核对本校官网红线门槛，并对比全国 365 所高校严苛度分位。</p></div>
          <div class="row-wrap sim-head-actions"><div class="seg" id="simModeSeg" role="tablist" aria-label="推演模式"><button type="button" class="on" data-sim-mode="single" role="tab">单校推演</button><button type="button" data-sim-mode="pk" role="tab">双校 PK</button></div><button type="button" class="btn ghost sm shrink-0" id="simSchoolBtn">
            ${iconSvg('map-pin', 'sm')}
            <span id="simSchoolLabel">${esc(activeSchool)}</span> </button><button type="button" class="btn ghost sm shrink-0" id="simSchoolBBtn" hidden>VS <span id="simSchoolBLabel">${esc(activeSchoolB)}</span></button></div> </div><div class="row-wrap" id="simScenarioBar" role="tablist" aria-label="选择推演场景">
          ${SIMULATOR_SCENARIOS.map(sc => `
            <button type="button" class="wc-filter-chip" data-sim-sc="${esc(sc.id)}" aria-pressed="${sc.id === activeScenarioId ? 'true' : 'false'}">
              ${esc(sc.label)}
            </button>
          `).join('')}
        </div></div><section class="sim-controls-card wc-card stack-sm" id="simControlsHost"></section><section id="simResultHost" class="stack-md" aria-live="polite"></section></div>
  `;
  openSheetDialog({
    id: 'wcPolicySimulatorDialog',
    title: '本校资格与流程决策沙盘',
    bodyHtml,
    onMount(dlg) {
      const schoolLabelEl = dlg.querySelector('#simSchoolLabel');
      const schoolBBtn = dlg.querySelector('#simSchoolBBtn');
      const schoolBLabelEl = dlg.querySelector('#simSchoolBLabel');
      const controlsHost = dlg.querySelector('#simControlsHost');
      const resultHost = dlg.querySelector('#simResultHost');
      const syncModeUi = () => {
        if (schoolBBtn) schoolBBtn.hidden = !pkMode;
        dlg.querySelectorAll('[data-sim-mode]').forEach(b => {
          const isOn = (b.getAttribute('data-sim-mode') === 'pk') === pkMode;
          b.classList.toggle('on', isOn);
          b.setAttribute('aria-selected', isOn ? 'true' : 'false');
        });
      };
      const syncControls = () => {
        const sc = SIMULATOR_SCENARIOS.find(s => s.id === activeScenarioId) || SIMULATOR_SCENARIOS[0];
        controlsHost.innerHTML = `
          <div class="row-between"><strong class="title-4">${esc(sc.label)} · 你的个人条件</strong> <span class="caption-5">${esc(sc.tagline)}</span> </div><div class="sim-fields-grid">
            ${sc.fields.map(f => `
              <div class="sim-field-group"><span class="caption-4 text-primary">${esc(f.label)}</span> <div class="row-wrap">
                  ${f.options.map(opt => `
                    <button type="button" class="choice-pill ${userInputs[f.key] === opt ? 'selected' : ''}" data-sim-key="${esc(f.key)}" data-sim-val="${esc(opt)}" >${esc(opt)}</button>
                  `).join('')}
                </div></div>
            `).join('')}
          </div>
        `;
        controlsHost.querySelectorAll('[data-sim-key]').forEach(btn => {
          btn.addEventListener('click', () => {
            const k = btn.getAttribute('data-sim-key');
            const v = btn.getAttribute('data-sim-val');
            userInputs[k] = v;
            controlsHost.querySelectorAll(`[data-sim-key="${k}"]`).forEach(b => { b.classList.toggle('selected', b.getAttribute('data-sim-val') === v); });
            renderEvaluation();
          });
        });
      };
      const renderEvaluation = () => {
        if (pkMode) {
          const pk = compareDualSchoolSimulation({
            scenarioId: activeScenarioId,
            schoolA: activeSchool,
            schoolB: activeSchoolB,
            userInputs,
            rowA: cachedOfficialRow,
            rowB: cachedOfficialRowB,
            peerRows: cachedPeerRows
          });
          const sideHtml = (res, isWinner) => {
            const vCls = res.verdict === 'eligible' ? 'is-safe' : (res.verdict === 'blocked' ? 'is-danger' : 'is-warn');
            return `<article class="wc-card stack-xs sim-pk-card ${vCls}">
              <div class="row-between"><strong class="title-4">${esc(res.school)}</strong>${isWinner ? '<span class="badge accent">相对有利</span>' : `<span class="sim-pill is-${res.verdict === 'eligible' ? 'pass' : (res.verdict === 'blocked' ? 'blocker' : 'warn')}">${res.checks.filter(c => c.status === 'blocker').length} 红线</span>`}</div>
              <p class="caption-3 text-primary"><strong>${esc(res.verdictTitle)}</strong></p>
              <p class="caption-4 muted">${esc(res.verdictSummary)}</p>
              <ul class="sim-checks-list">
                ${res.checks.map(c => `<li class="sim-check-row is-${esc(c.status)}"><div class="row-between"><strong class="caption-4 text-primary">${esc(c.label)}</strong><span class="sim-pill is-${esc(c.status)}">${c.status === 'pass' ? '通过' : (c.status === 'blocker' ? '硬红线' : '需确认')}</span></div><p class="caption-5 muted">${esc(c.reason)}</p></li>`).join('')}
              </ul>
              ${/^https?:\/\//i.test(String(res.officialMeta?.sourceUrl || '').trim()) ? `<a class="btn link caption-5 mt-xs" href="${esc(res.officialMeta.sourceUrl)}" target="_blank" rel="noopener noreferrer">官网原文 ${iconSvg('arrow-up-right', 'xs')}</a>` : ''}
            </article>`;
          };
          resultHost.innerHTML = `
            <div class="sim-verdict-banner surface-paper is-safe stack-xs">
              <strong class="title-3">${esc(activeSchool)} vs ${esc(activeSchoolB)} · 同条件推演裁决</strong>
              <p class="body-6">${esc(pk.summary)}</p>
            </div>
            <div class="sim-pk-grid">${sideHtml(pk.resA, pk.advantageSchool === activeSchool)}${sideHtml(pk.resB, pk.advantageSchool === activeSchoolB)}</div>
            <div class="row-wrap pt-sm border-t">
              <button type="button" class="btn ghost sm" id="simPkSwapBtn">${iconSvg('sliders', 'sm')} 互换两校</button>
              <button type="button" class="btn ghost sm" id="simPkCopyBtn">${iconSvg('copy', 'sm')} 复制 PK 结论</button>
              <button type="button" class="btn ghost sm" id="simPkPrintBtn">${iconSvg('file-text', 'sm')} 打印 PK 报告</button>
              <button type="button" class="btn ghost sm" id="simPkExportCardBtn">${iconSvg('download', 'sm')} 生成双校 PK 沙盘图</button>
              <button type="button" class="btn ghost sm" id="simPkRadarBtn">${iconSvg('sparkles', 'sm')} 六维雷达对比</button>
              <button type="button" class="btn primary sm" id="simPkPassportBtn">${iconSvg('shield-check', 'sm')} 升级 8 维护照 PK</button>
            </div>
          `;
          const printSimReport = (payload, filename) => {
            if (!dlg.isConnected) return;
            const html = formatSimulatorPrintHtml(payload);
            if (tryNativePrintHtml({ title: filename, html })) return;
            try {
              const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const w = window.open(url, '_blank', 'noopener,noreferrer');
              if (!w) downloadBlobFile(`${sanitizeFilename(filename, 'simulator-report')}.html`, html, 'text/html;charset=utf-8');
              setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 15000);
            } catch { downloadBlobFile(`${sanitizeFilename(filename, 'simulator-report')}.html`, html, 'text/html;charset=utf-8'); }
          };
          resultHost.querySelector('#simPkSwapBtn')?.addEventListener('click', () => {
            [activeSchool, activeSchoolB] = [activeSchoolB, activeSchool];
            [cachedOfficialRow, cachedOfficialRowB] = [cachedOfficialRowB, cachedOfficialRow];
            if (schoolLabelEl) schoolLabelEl.textContent = activeSchool;
            if (schoolBLabelEl) schoolBLabelEl.textContent = activeSchoolB;
            renderEvaluation();
          });
          resultHost.querySelector('#simPkCopyBtn')?.addEventListener('click', () => copyTextWithToast(formatDualSchoolSimulationMarkdown(pk), '双校 PK 推演结论已复制'));
          resultHost.querySelector('#simPkPrintBtn')?.addEventListener('click', () => printSimReport(pk, `${maskSensitiveInput(activeSchool)}-VS-${maskSensitiveInput(activeSchoolB)}-${pk.resA.scenario.label}`));
          resultHost.querySelector('#simPkExportCardBtn')?.addEventListener('click', async () => {
            try {
              const { exportAnnotationShareCard } = await import('../lib/share-card.js');
              if (!dlg.isConnected) return;
              const safeA = maskSensitiveInput(activeSchool);
              const safeB = maskSensitiveInput(activeSchoolB);
              exportAnnotationShareCard({ mode: 'simulator', pk, school: safeA, filenameTag: `${safeA}-VS-${safeB}-${pk.resA.scenario.label}`, title: `${safeA} vs ${safeB} ${pk.resA.scenario.label}推演 PK` });
            } catch { if (dlg.isConnected) showToast('分享图模块加载失败，请稍后重试', 'error'); }
          });
          resultHost.querySelector('#simPkRadarBtn')?.addEventListener('click', () => { dlg.close(); bus.emit('navigate', { view: 'discover', tab: 'radar', schoolA: activeSchool, schoolB: activeSchoolB }); });
          resultHost.querySelector('#simPkPassportBtn')?.addEventListener('click', () => { if (passportTimer) clearTimeout(passportTimer); dlg.close(); bus.emit('navigate', { view: 'ask' }); passportTimer = setTimeout(() => { passportTimer = null; bus.emit('passport:open-pk', { schoolA: activeSchool, schoolB: activeSchoolB }); }, 120); });
          return;
        }
        const res = evaluateScenario({
          scenarioId: activeScenarioId,
          school: activeSchool,
          userInputs,
          officialRow: cachedOfficialRow,
          peerRows: cachedPeerRows
        });
        const whatIfs = computeCounterfactualHints({ scenarioId: activeScenarioId, school: activeSchool, userInputs, officialRow: cachedOfficialRow, peerRows: cachedPeerRows });
        const verdictCls = res.verdict === 'eligible' ? 'is-safe' : (res.verdict === 'blocked' ? 'is-danger' : 'is-warn');
        resultHost.innerHTML = `
          <div class="sim-verdict-banner surface-paper ${verdictCls} stack-xs"><div class="row-between"><strong class="title-3">${esc(res.verdictTitle)}</strong>
              ${/^https?:\/\//i.test(String(res.officialMeta?.sourceUrl || '').trim()) ? `<a class="btn link caption-4 shrink-0" href="${esc(res.officialMeta.sourceUrl)}" target="_blank" rel="noopener noreferrer">核对官网原文 ${iconSvg('arrow-up-right', 'xs')}</a>` : ''}
            </div><p class="body-6">${esc(res.verdictSummary)}</p>
            ${whatIfs.length ? `<div class="stack-xs pt-xs border-t" id="simWhatIfBar"><span class="caption-5 text-accent"><strong>${iconSvg('sparkles', 'xs')} 一键模拟破局路径（点击立即试算）：</strong></span><div class="row-wrap">${whatIfs.map(h => `<button type="button" class="wc-filter-chip" data-sim-whatif-key="${esc(h.fieldKey)}" data-sim-whatif-val="${esc(h.toVal)}">${esc(h.fieldLabel)}${esc(h.summary)}</button>`).join('')}</div></div>` : ''}
          </div>
          ${res.checks.length ? `
            <div class="stack-xs"><strong class="title-4">逐项红线核查（依据 ${esc(activeSchool)} 公开条文）</strong> <ul class="sim-checks-list">
                ${res.checks.map(c => `
                  <li class="sim-check-row is-${esc(c.status)}"><div class="row-between"><strong class="caption-3 text-primary">${esc(c.label)}</strong> <span class="sim-pill is-${esc(c.status)}">${c.status === 'pass' ? '通过' : (c.status === 'blocker' ? '硬性红线' : '需确认')}</span> </div><p class="caption-4 muted">${esc(c.reason)}</p>
                    ${c.officialQuote ? `<blockquote class="sim-quote">原文摘录：「${esc(c.officialQuote)}」</blockquote>` : ''}
                  </li>
                `).join('')}
              </ul></div>
          ` : ''}
          ${res.benchmark.totalPeers > 0 ? `
            <div class="wc-card stack-xs"><div class="row-between"><span class="caption-4 text-primary"><strong>全国 ${res.benchmark.totalPeers} 所高校同题门槛分布</strong></span> <span class="caption-5 tabular">较严格 ${res.benchmark.strictPct}% · 较宽松 ${res.benchmark.flexiblePct}%</span> </div><div class="sim-bench-bar" aria-hidden="true">
                <div class="sim-bench-strict" style="width:${res.benchmark.strictPct}%"></div></div><p class="caption-5">${esc(res.benchmark.insight)}</p></div>
          ` : ''}
          <div class="row-between pt-sm border-t">
            <span class="caption-5">${res.officialMeta ? `依据：${esc(res.officialMeta.domain)} · ${esc(res.officialMeta.sourceDate)}` : '诚实边界：未收录条款不套用外校规定'}</span>
            <div class="row-wrap"><button type="button" class="btn ghost sm" id="simRadarBtn">${iconSvg('sparkles', 'sm')} 六维对比他校</button><button type="button" class="btn ghost sm" id="simCopyBtn">${iconSvg('copy', 'sm')} 复制推演结论</button><button type="button" class="btn ghost sm" id="simPrintBtn">${iconSvg('file-text', 'sm')} 打印推演报告</button><button type="button" class="btn ghost sm" id="simExportCardBtn">${iconSvg('download', 'sm')} 生成沙盘体检图</button>
              ${res.officialMeta?.row ? `<button type="button" class="btn ghost sm" id="simInspectBtn">看条文全文</button>` : ''}
              <button type="button" class="btn primary sm" id="simActionKitBtn">${iconSvg('check-circle', 'sm')} 按推演结果生成办事包</button> </div></div>
        `;
        resultHost.querySelectorAll('[data-sim-whatif-key]').forEach(btn => btn.addEventListener('click', () => {
          userInputs[btn.getAttribute('data-sim-whatif-key')] = btn.getAttribute('data-sim-whatif-val');
          syncControls();
          renderEvaluation();
          showToast('已按破局条件重新推演', 'success');
        }));
        const onResClick = (id, fn) => resultHost.querySelector(`#${id}`)?.addEventListener('click', fn);
        onResClick('simRadarBtn', () => { dlg.close(); bus.emit('navigate', { view: 'discover', tab: 'radar', schoolA: activeSchool }); });
        onResClick('simCopyBtn', () => copyTextWithToast(formatSimulatorMarkdownReport(res), '推演结论已复制，可直接发群核对'));
        onResClick('simPrintBtn', () => {
          if (!dlg.isConnected) return;
          const safeSchool = maskSensitiveInput(activeSchool);
          const filename = `${safeSchool}-${res.scenario.label}-沙盘推演`;
          const html = formatSimulatorPrintHtml(res);
          if (tryNativePrintHtml({ title: filename, html })) return;
          try {
            const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const w = window.open(url, '_blank', 'noopener,noreferrer');
            if (!w) downloadBlobFile(`${sanitizeFilename(filename, 'simulator-report')}.html`, html, 'text/html;charset=utf-8');
            setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 15000);
          } catch { downloadBlobFile(`${sanitizeFilename(filename, 'simulator-report')}.html`, html, 'text/html;charset=utf-8'); }
        });
        onResClick('simExportCardBtn', async () => {
          try {
            const { exportAnnotationShareCard } = await import('../lib/share-card.js');
            if (!dlg.isConnected) return;
            const safeSchool = maskSensitiveInput(activeSchool);
            exportAnnotationShareCard({ mode: 'simulator', result: res, school: safeSchool, filenameTag: `${safeSchool}-${res.scenario.label}`, title: `${safeSchool} ${res.scenario.label}资格决策推演` });
          } catch { if (dlg.isConnected) showToast('分享图模块加载失败，请稍后重试', 'error'); }
        });
        onResClick('simInspectBtn', () => { if (res.officialMeta?.row) openEvidenceInspector(res.officialMeta.row); });
        onResClick('simActionKitBtn', async () => {
          try {
            const { openActionKitDialog } = await import('./action-kit.js');
            if (!dlg.isConnected) return;
            dlg.close();
            openActionKitDialog({ school: activeSchool, topicLabel: res.scenario.label, query: `${activeSchool} ${res.scenario.topicQuery}`, leadText: res.verdictSummary, steps: res.actionPath.map((p, i) => ({ title: `建议步骤 ${i + 1}`, detail: p })), row: res.officialMeta?.row || null });
          } catch { if (dlg.isConnected) showToast('办事包模块加载失败，请稍后重试', 'error'); }
        });
      };
      const fetchAndEvaluate = async () => {
        const seq = ++loadSeq;
        const sc = SIMULATOR_SCENARIOS.find(s => s.id === activeScenarioId) || SIMULATOR_SCENARIOS[0];
        resultHost.innerHTML = `<div class="surface-paper caption-4">正在拉取「${esc(activeSchool)}」及全国高校关于「${esc(sc.label)}」的真实公开条文…</div>`;
        const reqs = [
          searchHandbookAnswers(`${activeSchool} ${sc.topicQuery}`, {
            school: activeSchool,
            strictSchool: true,
            noFullFallback: true,
            limit: 4
          }).catch(() => []),
          fetchTopicSliceFast(sc.questionNo).catch(() => [])
        ];
        if (pkMode) {
          reqs.push(searchHandbookAnswers(`${activeSchoolB} ${sc.topicQuery}`, {
            school: activeSchoolB,
            strictSchool: true,
            noFullFallback: true,
            limit: 4
          }).catch(() => []));
        }
        const [schoolHits, peerRows, schoolBHits = []] = await Promise.all(reqs);
        if (seq !== loadSeq || !dlg.isConnected) return;
        const isActiveRow = (r) => Boolean(r && !r.superseded_by && String(r.trust?.grade || r.effectiveGrade || r.grade || '').toUpperCase() !== 'D');
        cachedPeerRows = (Array.isArray(peerRows) ? peerRows : []).filter(isActiveRow);
        cachedOfficialRow = (Array.isArray(schoolHits) ? schoolHits.find(isActiveRow) : null)
          || cachedPeerRows.find(r => r.school === activeSchool)
          || null;
        cachedOfficialRowB = pkMode
          ? ((Array.isArray(schoolBHits) ? schoolBHits.find(isActiveRow) : null) || cachedPeerRows.find(r => r.school === activeSchoolB) || null)
          : null;
        renderEvaluation();
      };
      dlg.querySelectorAll('[data-sim-mode]').forEach(btn => btn.addEventListener('click', () => {
        pkMode = btn.getAttribute('data-sim-mode') === 'pk';
        syncModeUi();
        fetchAndEvaluate();
      }));
      dlg.querySelector('#simSchoolBBtn')?.addEventListener('click', () => {
        openSchoolSwitcherDialog((picked) => {
          if (!picked) return;
          if (pkMode && picked === activeSchool) { showToast(`「${picked}」已是左侧对比高校，请选择另一所`, 'info'); return; }
          activeSchoolB = picked;
          if (schoolBLabelEl) schoolBLabelEl.textContent = activeSchoolB;
          fetchAndEvaluate();
        });
      });
      dlg.querySelector('#simSchoolBtn')?.addEventListener('click', () => {
        openSchoolSwitcherDialog((picked) => {
          if (!picked) return;
          if (pkMode && picked === activeSchoolB) { showToast(`「${picked}」已是右侧对比高校，请选择另一所`, 'info'); return; }
          activeSchool = picked;
          if (schoolLabelEl) schoolLabelEl.textContent = activeSchool;
          fetchAndEvaluate();
        });
      });
      dlg.querySelectorAll('[data-sim-sc]').forEach(btn => {
        btn.addEventListener('click', () => {
          activeScenarioId = btn.getAttribute('data-sim-sc');
          dlg.querySelectorAll('[data-sim-sc]').forEach(b => { b.setAttribute('aria-pressed', b.getAttribute('data-sim-sc') === activeScenarioId ? 'true' : 'false'); });
          initDefaults(activeScenarioId);
          syncControls();
          fetchAndEvaluate();
        });
      });
      dlg.addEventListener('close', () => { loadSeq += 1; }, { once: true });
      dlg.addEventListener('close', () => { if (passportTimer) { clearTimeout(passportTimer); passportTimer = null; } }, { once: true });
      syncModeUi();
      syncControls();
      fetchAndEvaluate();
    }
  });
}
