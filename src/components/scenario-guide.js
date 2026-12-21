import { SCENARIOS } from '../data/scenarios.js';
import { appState, bus, esc } from '../lib/bus.js';
import { fetchTopicSliceFast, getActiveAnswers, isHandbookCacheLive, searchHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { ROADMAP_STAGES, buildFourYearRoadmap } from '../lib/roadmap-engine.js';
import { renderEvidenceCardHtml, wireEvidenceCards } from './evidence-card.js';
import { showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-drawer.js';
export function mountScenarioSection(container) {
  if (!container) return;
  let activeScenarioId = null;
  let activeStepIdx = 0;
  let activeStageId = 'year1';
  let roadmapSeq = 0;
  let hasLoadedRoadmap = false;
  let roadmapIo = null;
  const completedSteps = new Set();
  const renderRoadmap = async () => {
    hasLoadedRoadmap = true;
    if (roadmapIo) { roadmapIo.disconnect(); roadmapIo = null; }
    const slot = container.querySelector('#roadmapStageSlot');
    if (!slot) return;
    const seq = ++roadmapSeq;
    const school = appState.school || '湖南文理学院';
    const stage = ROADMAP_STAGES.find(s => s.id === activeStageId) || ROADMAP_STAGES[0];
    container.querySelectorAll('[data-rm-stage]').forEach(btn => {
      const on = btn.getAttribute('data-rm-stage') === activeStageId;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    slot.innerHTML = `<div class="surface-paper caption-4">正在为「${esc(school)}」拉取「${esc(stage.yearTag)}」核心校规节点…</div>`;
    const entries = await Promise.all(stage.milestones.map(async (m) => {
      const hits = await searchHandbookAnswers(`${school} ${m.query}`, { school, strictSchool: true, noFullFallback: true, limit: 2 }).catch(() => []);
      return [m.id, (Array.isArray(hits) && hits[0]) || null];
    }));
    if (seq !== roadmapSeq || !container.isConnected) return;
    const rm = buildFourYearRoadmap({ school, stageId: activeStageId, rowsByMilestone: Object.fromEntries(entries) });
    slot.innerHTML = `
      <div class="roadmap-panel surface-paper">
        <div class="row-between mb-sm">
          <div>
            <div class="meta-line"><strong class="title-3">${esc(rm.school)} · ${esc(rm.stage.title)}</strong><span class="meta-sep">·</span><span class="caption-4 text-accent">已直链 ${rm.covered}/${rm.total} 项官网条款</span></div>
            <p class="caption-4 muted mt-xs">${esc(rm.stage.subtitle)}</p>
          </div>
        </div>
        <div class="roadmap-grid">
          ${rm.items.map((it, idx) => `
            <article class="roadmap-node ${it.hasStrictRedline ? 'is-strict' : (it.covered ? 'is-ok' : 'is-missing')}">
              <div class="row-between">
                <span class="caption-5 mono text-accent">${esc(it.month)}</span>
                <span class="sim-pill is-${it.hasStrictRedline ? 'blocker' : (it.covered ? 'pass' : 'warn')}">${esc(it.risk)}</span>
              </div>
              <strong class="title-4">0${idx + 1} · ${esc(it.title)}</strong>
              <p class="caption-4 roadmap-summary">${esc(it.summary)}</p>
              <div class="row-between pt-xs border-t mt-auto">
                <span class="caption-5 mono truncate">${esc(it.domain || '暂未收录')}</span>
                <div class="row-sm shrink-0">
                  ${it.row ? `<button type="button" class="btn link caption-5" data-rm-inspect="${it.id}">原文</button>` : ''}
                  ${it.row ? `<button type="button" class="btn link caption-5" data-rm-kit="${it.id}">办事包</button>` : ''}
                  ${it.simId ? `<button type="button" class="btn link caption-5" data-rm-sim="${it.simId}">沙盘</button>` : ''}
                </div>
              </div>
            </article>
          `).join('')}
        </div>
      </div>`;
    slot.querySelectorAll('[data-rm-inspect]').forEach(b => b.addEventListener('click', () => {
      const hit = rm.items.find(x => x.id === b.getAttribute('data-rm-inspect'))?.row;
      if (hit) openEvidenceInspector(hit);
    }));
    slot.querySelectorAll('[data-rm-kit]').forEach(b => b.addEventListener('click', async () => {
      const it = rm.items.find(x => x.id === b.getAttribute('data-rm-kit'));
      if (!it?.row) return;
      const { openActionKitDialog } = await import('./action-kit.js');
      openActionKitDialog({ school: rm.school, topicLabel: it.title, query: `${rm.school} ${it.query}`, leadText: it.row.answer || '', row: it.row });
    }));
    slot.querySelectorAll('[data-rm-sim]').forEach(b => b.addEventListener('click', async () => {
      const { openPolicySimulatorDialog } = await import('./policy-simulator.js');
      openPolicySimulatorDialog({ initialSchool: rm.school, initialScenario: b.getAttribute('data-rm-sim') });
    }));
  };
  const renderRunner = async () => {
    const runnerHost = container.querySelector('#scenarioRunnerHost');
    if (!runnerHost) return;
    const scenario = SCENARIOS.find(s => s.id === activeScenarioId);
    if (!scenario) { runnerHost.innerHTML = ''; return; }
    const rankForScenario = (rows) => {
      const lifeWeight = { green: 0, amber: 1, red: 2 };
      const gradeWeight = { A: 0, B: 1, C: 2, D: 3 };
      return rows
        .filter(r => (r.trust?.grade || r.confidence) !== 'D')
        .sort((a, b) => {
          const la = lifeWeight[a.lifespan?.status] ?? 2;
          const lb = lifeWeight[b.lifespan?.status] ?? 2;
          if (la !== lb) return la - lb;
          const ga = gradeWeight[a.trust?.grade || a.confidence] ?? 3;
          const gb = gradeWeight[b.trust?.grade || b.confidence] ?? 3;
          if (ga !== gb) return ga - gb;
          return String(b.source_date || '').localeCompare(String(a.source_date || ''));
        });
    };
    const step = scenario.steps[activeStepIdx] || scenario.steps[0];
    let topicRows = [];
    if (!isHandbookCacheLive() && appState.dbStatus !== 'offline') { topicRows = await fetchTopicSliceFast(step.questionNo); }
    let matched = [];
    if (topicRows.length) {
      const schoolScoped = appState.school ? topicRows.filter(r => r.school === appState.school) : topicRows;
      matched = rankForScenario(schoolScoped.length ? schoolScoped : topicRows);
      const fresh = matched.filter(r => r.lifespan?.status !== 'red');
      matched = (fresh.length ? fresh : matched).slice(0, 2);
    } else {
      const all = await getActiveAnswers(appState.school);
      matched = rankForScenario(all.filter(r => r.question_no === step.questionNo));
      if (!matched.length) {
        const globalAll = await getActiveAnswers('');
        matched = rankForScenario(globalAll.filter(r => r.question_no === step.questionNo)).slice(0, 2);
      } else {
        const fresh = matched.filter(r => r.lifespan?.status !== 'red');
        matched = (fresh.length ? fresh : matched).slice(0, 2);
      }
    }
    const stepKey = `${scenario.id}:${activeStepIdx}`;
    const isDone = completedSteps.has(stepKey);
    runnerHost.innerHTML = `
      <div class="scenario-runner"><header class="row-between"><div><span class="caption-4 text-accent">${esc(scenario.tag)} · 第 ${activeStepIdx + 1} / ${scenario.steps.length} 步</span> <h3 class="heading-4 mt-xs">${esc(scenario.title)}：${esc(step.title)}</h3><p class="body-6 muted mt-xs">${esc(step.tip)}</p></div><div class="row-wrap">
            <button type="button" class="btn ghost sm" id="scCompareMapBtn">${iconSvg('map', 'sm')} 看各校差异</button> <button type="button" class="btn quiet sm" id="scCloseBtn">${iconSvg('x', 'sm')} 收起</button> </div></header><div class="scenario-stepper" role="tablist">
          ${scenario.steps.map((st, idx) => {
            const done = completedSteps.has(`${scenario.id}:${idx}`);
            return `
              <button type="button" class="scenario-step-btn ${idx === activeStepIdx ? 'active' : ''} ${done ? 'done' : ''}" data-sc-step="${idx}">
                <span class="mono">${done ? '✓' : `0${idx + 1}`}</span>
                <span>${esc(st.title)}</span> </button>
            `;
          }).join('')}
        </div><div id="scEvidenceSlot" class="stack-sm">
          ${matched.map(r => `
            ${r.lifespan?.status === 'red' ? '<div class="caption-4" style="color:var(--status-amber);">历史版本，仅供参考 · 建议点开官网确认最新通知</div>' : ''}
            ${renderEvidenceCardHtml(r, { compact: true })}
          `).join('') || `<p class="body-6 muted">${appState.dbStatus === 'offline' ? '当前离线，恢复网络后即可查看本校具体规定。' : '当前议题暂未在本校收录专属条目。'}</p>`}
        </div><div class="row-between mt-md pt-sm border-t"><button type="button" class="btn ghost sm" id="scPrevBtn" ${activeStepIdx === 0 ? 'disabled' : ''}>上一步</button> <button type="button" class="btn ${isDone ? 'ghost' : 'primary'} sm" id="scNextBtn">
            ${activeStepIdx < scenario.steps.length - 1 ? '已了解，看下一步' : '完成全部核对'} ${iconSvg('arrow-right', 'sm')}
          </button> </div></div>
    `;
    wireEvidenceCards(runnerHost.querySelector('#scEvidenceSlot'), matched);
    runnerHost.querySelectorAll('[data-sc-step]').forEach(btn => {
      btn.addEventListener('click', () => { activeStepIdx = Number(btn.getAttribute('data-sc-step')); renderRunner(); });
    });
    runnerHost.querySelector('#scPrevBtn')?.addEventListener('click', () => {
      if (activeStepIdx > 0) { activeStepIdx -= 1; renderRunner(); }
    });
    runnerHost.querySelector('#scNextBtn')?.addEventListener('click', () => {
      completedSteps.add(stepKey);
      if (activeStepIdx < scenario.steps.length - 1) {
        activeStepIdx += 1;
        renderRunner();
      } else {
        showToast(`已完成「${scenario.title}」全部步骤核对`, 'success');
        renderRunner();
      }
    });
    runnerHost.querySelector('#scCompareMapBtn')?.addEventListener('click', () => {
      bus.emit('navigate', { view: 'discover', tab: 'map', query: String(step.questionNo) });
    });
    runnerHost.querySelector('#scCloseBtn')?.addEventListener('click', () => { activeScenarioId = null; renderRunner(); });
  };
  container.innerHTML = `
    <div class="stack-lg" id="fourYearRoadmapRoot">
      <div class="wc-section-head">
        <div>
          <span class="editorial-kicker"><span class="editorial-kicker-dot"></span>本科四年全周期导航</span>
          <h2 class="heading-2 mt-xs">从大一报到至大四毕业，校规防踩坑路线图</h2>
          <p class="body-6 muted mt-xs">按学期节点实时拉取本校官方红线，点开即可直达原文、生成办事包或进入沙盘推演。</p>
        </div>
        <button type="button" class="btn link caption-3" id="scGoHandbookBtn">浏览全部政策手册 ${iconSvg('arrow-right', 'sm')}</button>
      </div>
      <div class="roadmap-rail" role="tablist" aria-label="本科四年阶段">
        ${ROADMAP_STAGES.map((st, idx) => `
          <button type="button" class="roadmap-stage-btn ${st.id === activeStageId ? 'is-active' : ''}" data-rm-stage="${st.id}" role="tab" aria-selected="${st.id === activeStageId ? 'true' : 'false'}">
            <span class="roadmap-stage-idx mono">0${idx + 1}</span>
            <span class="roadmap-stage-copy"><strong>${esc(st.yearTag)}</strong><small class="caption-5 muted">${esc(st.title)}</small></span>
          </button>
        `).join('')}
      </div>
      <div id="roadmapStageSlot" aria-live="polite"></div>
      <div class="scenario-mosaic">
        ${SCENARIOS.map((sc, idx) => `
          <button type="button" class="scenario-tile" data-open-scenario="${sc.id}"><div class="scenario-tile-top"><span class="scenario-num">0${idx + 1}</span> <span class="caption-4">${esc(sc.tag)}</span> </div><div class="stack-xs"><strong class="heading-4">${esc(sc.title)}</strong> <p class="body-6 muted">${esc(sc.summary)}</p></div>
            <div class="scenario-tile-foot"><span class="caption-5">${sc.steps.length} 步核对清单</span> <span class="scenario-go">展开清单 ${iconSvg('arrow-right', 'sm')}</span> </div></button>
        `).join('')}
      </div>
      <div id="scenarioRunnerHost"></div>
    </div>
  `;
  container.querySelector('#scGoHandbookBtn')?.addEventListener('click', () => {
    bus.emit('navigate', { view: 'handbook' });
  });
  container.querySelectorAll('[data-rm-stage]').forEach(btn => {
    btn.addEventListener('click', () => { activeStageId = btn.getAttribute('data-rm-stage'); renderRoadmap(); });
  });
  container.querySelectorAll('[data-open-scenario]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeScenarioId = btn.getAttribute('data-open-scenario');
      activeStepIdx = 0;
      renderRunner();
      setTimeout(() => {
        container.querySelector('#scenarioRunnerHost')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    });
  });
  if (typeof IntersectionObserver === 'undefined') {
    renderRoadmap();
  } else {
    const rmSlot = container.querySelector('#roadmapStageSlot');
    if (rmSlot) rmSlot.innerHTML = `<div class="surface-paper caption-4">滚动至此处将自动加载本校四年校规防踩坑路线图…</div>`;
    roadmapIo = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting) && !hasLoadedRoadmap) renderRoadmap();
    }, { rootMargin: '280px' });
    roadmapIo.observe(container);
  }
  const offSchool = bus.on('school:change', () => { if (hasLoadedRoadmap) renderRoadmap(); if (activeScenarioId) renderRunner(); });
  return () => { roadmapSeq++; roadmapIo?.disconnect(); roadmapIo = null; offSchool(); };
}
