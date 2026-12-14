/* ==========================================================================
   WisdomCampus · 首页第 3 屏：按身份找场景（非对称拼贴 + 零门槛分步核对）
   ========================================================================== */

import { SCENARIOS } from '../data/scenarios.js';
import { appState, bus, esc } from '../lib/bus.js';
import { fetchTopicSliceFast, getActiveAnswers, isHandbookCacheLive } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { renderEvidenceCardHtml, wireEvidenceCards } from './evidence-card.js';
import { showToast } from './feedback.js';

export function mountScenarioSection(container) {
  if (!container) return;
  let activeScenarioId = null;
  let activeStepIdx = 0;
  const completedSteps = new Set();

  const renderRunner = async () => {
    const runnerHost = container.querySelector('#scenarioRunnerHost');
    if (!runnerHost) return;
    const scenario = SCENARIOS.find(s => s.id === activeScenarioId);
    if (!scenario) {
      runnerHost.innerHTML = '';
      return;
    }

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
    if (!isHandbookCacheLive() && appState.dbStatus !== 'offline') {
      topicRows = await fetchTopicSliceFast(step.questionNo);
    }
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
      <div class="scenario-runner">
        <header class="row-between">
          <div>
            <span class="caption-4 text-accent">${esc(scenario.tag)} · 第 ${activeStepIdx + 1} / ${scenario.steps.length} 步</span>
            <h3 class="heading-4 mt-xs">${esc(scenario.title)}：${esc(step.title)}</h3>
            <p class="body-6 muted mt-xs">${esc(step.tip)}</p>
          </div>
          <div class="row-wrap">
            <button type="button" class="btn ghost sm" id="scCompareMapBtn">${iconSvg('map', 'sm')} 看各校差异</button>
            <button type="button" class="btn quiet sm" id="scCloseBtn">${iconSvg('x', 'sm')} 收起</button>
          </div>
        </header>

        <div class="scenario-stepper" role="tablist">
          ${scenario.steps.map((st, idx) => {
            const done = completedSteps.has(`${scenario.id}:${idx}`);
            return `
              <button type="button" class="scenario-step-btn ${idx === activeStepIdx ? 'active' : ''} ${done ? 'done' : ''}" data-sc-step="${idx}">
                <span class="mono">${done ? '✓' : `0${idx + 1}`}</span>
                <span>${esc(st.title)}</span>
              </button>
            `;
          }).join('')}
        </div>

        <div id="scEvidenceSlot" class="stack-sm">
          ${matched.map(r => `
            ${r.lifespan?.status === 'red' ? '<div class="caption-4" style="color:var(--status-amber);">历史版本，仅供参考 · 建议点开官网确认最新通知</div>' : ''}
            ${renderEvidenceCardHtml(r, { compact: true })}
          `).join('') || `<p class="body-6 muted">${appState.dbStatus === 'offline' ? '当前离线，恢复网络后即可查看本校具体规定。' : '当前议题暂未在本校收录专属条目。'}</p>`}
        </div>

        <div class="row-between mt-md pt-sm border-t">
          <button type="button" class="btn ghost sm" id="scPrevBtn" ${activeStepIdx === 0 ? 'disabled' : ''}>上一步</button>
          <button type="button" class="btn ${isDone ? 'ghost' : 'primary'} sm" id="scNextBtn">
            ${activeStepIdx < scenario.steps.length - 1 ? '已了解，看下一步' : '完成全部核对'} ${iconSvg('arrow-right', 'sm')}
          </button>
        </div>
      </div>
    `;

    wireEvidenceCards(runnerHost.querySelector('#scEvidenceSlot'), matched);

    runnerHost.querySelectorAll('[data-sc-step]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeStepIdx = Number(btn.getAttribute('data-sc-step'));
        renderRunner();
      });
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
    runnerHost.querySelector('#scCloseBtn')?.addEventListener('click', () => {
      activeScenarioId = null;
      renderRunner();
    });
  };

  container.innerHTML = `
    <div class="wc-section-head">
      <div>
        <span class="editorial-kicker"><span class="editorial-kicker-dot"></span>按身份找清单</span>
        <h2 class="heading-2 mt-xs">不知道怎么问？选一个你现在的状态</h2>
        <p class="body-6 muted mt-xs">直接把要查的几项关键校规串成清单，一步步对照本校官网核验。</p>
      </div>
      <button type="button" class="btn link caption-3" id="scGoHandbookBtn">浏览全部政策手册 ${iconSvg('arrow-right', 'sm')}</button>
    </div>

    <div class="scenario-mosaic">
      ${SCENARIOS.map((sc, idx) => `
        <button type="button" class="scenario-tile" data-open-scenario="${sc.id}">
          <div class="scenario-tile-top">
            <span class="scenario-num">0${idx + 1}</span>
            <span class="caption-4">${esc(sc.tag)}</span>
          </div>
          <div class="stack-xs">
            <strong class="heading-4">${esc(sc.title)}</strong>
            <p class="body-6 muted">${esc(sc.summary)}</p>
          </div>
          <div class="scenario-tile-foot">
            <span class="caption-5">${sc.steps.length} 步核对清单</span>
            <span class="scenario-go">展开清单 ${iconSvg('arrow-right', 'sm')}</span>
          </div>
        </button>
      `).join('')}
    </div>
    <div id="scenarioRunnerHost"></div>
  `;

  container.querySelector('#scGoHandbookBtn')?.addEventListener('click', () => {
    bus.emit('navigate', { view: 'handbook' });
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

  bus.on('school:change', () => { if (activeScenarioId) renderRunner(); });
}
