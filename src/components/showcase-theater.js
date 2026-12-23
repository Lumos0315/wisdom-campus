import { appState, bus, esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';
import { scrollToElement } from '../lib/master-ux.js';
import { showToast } from './feedback.js';
export const SHOWCASE_ACTS = [
  {
    id: 'act-refusal',
    step: '01',
    durationSec: 12,
    tag: '反幻觉底线',
    title: '诚实拒答虚构高校',
    desc: '输入虚构校「北冥大学」，展示 0 编造红线与 5 步透明检索轨迹',
    cta: '演示拒答'
  },
  {
    id: 'act-factcheck',
    step: '02',
    durationSec: 16,
    tag: 'AI 幻觉照妖镜',
    title: '朱砂逐句现场打假',
    desc: '注入「复旦宿舍允许 2000W 吹风机 + 大一免考四级」谣言，现场抓数值与极性冲突',
    cta: '演示打假'
  },
  {
    id: 'act-passport-pk',
    step: '03',
    durationSec: 16,
    tag: '双校 8 维护照 PK',
    title: '清华 vs 北大 8 维指南针',
    desc: '在首页直接拉起双校 8 维叠加指南针 PK，逐项亮出官网直达率与红线差异',
    cta: '演示双校 PK'
  },
  {
    id: 'act-simulator',
    step: '04',
    durationSec: 16,
    tag: '资格决策沙盘',
    title: '0ms 本地红线推演',
    desc: '依据本校官网硬性红线实时判定转专业资格，并对照全国 365 校严苛度分位',
    cta: '演示沙盘'
  }
];
let mountedDock = null;
export function mountShowcaseTheater() {
  if (typeof document === 'undefined') return () => {};
  if (mountedDock) return () => {};
  const dock = document.createElement('aside');
  dock.id = 'wcShowcaseDock';
  dock.className = 'showcase-dock is-collapsed';
  dock.setAttribute('aria-label', '60 秒沉浸式实测剧场');
  document.body.appendChild(dock);
  mountedDock = dock;
  let expanded = false;
  let activeIdx = 0;
  let playing = false;
  let disposed = false;
  let timer = null;
  let tickTimer = null;
  let actTimer = null;
  let remainingSec = 0;
  const clearTimer = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (actTimer) { clearTimeout(actTimer); actTimer = null; }
    remainingSec = 0;
  };
  const syncCountdownText = () => {
    const playBtn = dock.querySelector('#scDockPlayBtn');
    if (playBtn) playBtn.textContent = playing ? (remainingSec > 0 ? `暂停连播 (${remainingSec}s)` : '暂停连播') : '自动连播';
  };
  const closeOpenDialogs = () => {
    document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch {} });
  };
  const executeAct = async (idx) => {
    if (disposed) return;
    const act = SHOWCASE_ACTS[idx] || SHOWCASE_ACTS[0];
    activeIdx = idx;
    render();
    closeOpenDialogs();
    if (actTimer) { clearTimeout(actTimer); actTimer = null; }
    if (act.id === 'act-refusal') {
      if (appState.view !== 'ask') bus.emit('navigate', { view: 'ask' });
      actTimer = setTimeout(() => { if (!disposed) bus.emit('home:trigger-ask', '北冥大学 研究生保研加分细则'); }, 120);
    } else if (act.id === 'act-factcheck') {
      try {
        const { openFactCheckArenaDialog } = await import('./factcheck-arena.js');
        if (!disposed) openFactCheckArenaDialog({
          initialSchool: '复旦大学',
          initialText: '听说复旦大学宿舍允许使用 2000W 大功率吹风机，而且大一上学期可以直接免考四级。'
        });
      } catch { showToast('谣言照妖镜模块加载失败，请检查网络后重试', 'error'); }
    } else if (act.id === 'act-passport-pk') {
      if (appState.view !== 'ask') bus.emit('navigate', { view: 'ask' });
      actTimer = setTimeout(() => {
        if (disposed) return;
        bus.emit('passport:open-pk', { schoolA: '清华大学', schoolB: '北京大学' });
        const el = document.getElementById('campusPassportHost');
        if (el) scrollToElement(el, -76);
      }, 140);
    } else if (act.id === 'act-simulator') {
      try {
        const { openPolicySimulatorDialog } = await import('./policy-simulator.js');
        if (!disposed) openPolicySimulatorDialog({ initialSchool: appState.school || '湖南文理学院', initialScenario: 'transfer' });
      } catch { showToast('政策沙盘模块加载失败，请检查网络后重试', 'error'); }
    }
  };
  const scheduleNext = () => {
    clearTimer();
    if (!playing) return;
    const act = SHOWCASE_ACTS[activeIdx];
    const totalSec = act?.durationSec || 14;
    remainingSec = totalSec;
    syncCountdownText();
    tickTimer = setInterval(() => {
      if (!playing) { clearTimer(); return; }
      remainingSec = Math.max(0, remainingSec - 1);
      syncCountdownText();
    }, 1000);
    timer = setTimeout(() => {
      if (!playing) return;
      if (activeIdx < SHOWCASE_ACTS.length - 1) {
        executeAct(activeIdx + 1);
        scheduleNext();
      } else {
        playing = false;
        clearTimer();
        render();
        showToast('60 秒核心实测演示已完成，可点击任意幕自由复测', 'success');
      }
    }, totalSec * 1000);
  };
  const startTour = (startIdx = 0) => {
    expanded = true;
    playing = true;
    executeAct(startIdx);
    scheduleNext();
  };
  const render = () => {
    dock.classList.toggle('is-collapsed', !expanded);
    if (!expanded) {
      dock.innerHTML = `
        <button type="button" class="showcase-pill" id="scDockExpandBtn" aria-label="展开 60 秒实测剧场">
          <span class="showcase-live-dot" aria-hidden="true"></span>
          <strong>60 秒实测剧场</strong>
          <span class="showcase-pill-meta">4 幕直击 365 校真库</span>
        </button>`;
      dock.querySelector('#scDockExpandBtn')?.addEventListener('click', () => { expanded = true; render(); });
      return;
    }
    const cur = SHOWCASE_ACTS[activeIdx] || SHOWCASE_ACTS[0];
    const pct = Math.round(((activeIdx + 1) / SHOWCASE_ACTS.length) * 100);
    dock.innerHTML = `
      <div class="showcase-bar">
        <div class="showcase-progress-rail"><span class="showcase-progress-fill" style="width:${pct}%"></span></div>
        <div class="showcase-bar-top">
          <div class="showcase-trust-badge">
            <span class="showcase-live-dot" aria-hidden="true"></span>
            <span>本机 0 隐私上传 · 365 校真库</span>
          </div>
          <div class="showcase-steps" role="tablist" aria-label="演示幕次">
            ${SHOWCASE_ACTS.map((a, i) => `
              <button type="button" role="tab" aria-selected="${i === activeIdx ? 'true' : 'false'}" class="showcase-step-chip ${i === activeIdx ? 'is-active' : ''}" data-act-idx="${i}">
                <span class="mono">${a.step}</span> <span>${esc(a.tag)}</span>
              </button>
            `).join('')}
          </div>
          <button type="button" class="btn quiet icon-only sm" id="scDockCollapseBtn" aria-label="收起剧场">${iconSvg('x', 'sm')}</button>
        </div>
        <div class="showcase-bar-body">
          <div class="showcase-copy">
            <strong class="title-4">${esc(cur.step)} · ${esc(cur.title)}</strong>
            <span class="caption-4 muted">${esc(cur.desc)}</span>
          </div>
          <div class="showcase-actions">
            <button type="button" class="btn primary sm" id="scDockRunBtn">${iconSvg('sparkles', 'sm')} ${esc(cur.cta)}</button>
            <button type="button" class="btn ghost sm" id="scDockPlayBtn">${playing ? (remainingSec > 0 ? `暂停连播 (${remainingSec}s)` : '暂停连播') : '自动连播'}</button>
            <button type="button" class="btn ghost sm" id="scDockNextBtn">${activeIdx < SHOWCASE_ACTS.length - 1 ? '下一幕' : '重播第 1 幕'}</button>
          </div>
        </div>
      </div>`;
    dock.querySelector('#scDockCollapseBtn')?.addEventListener('click', () => { playing = false; clearTimer(); expanded = false; render(); });
    dock.querySelector('#scDockRunBtn')?.addEventListener('click', () => { playing = false; clearTimer(); executeAct(activeIdx); });
    dock.querySelector('#scDockPlayBtn')?.addEventListener('click', () => {
      if (playing) { playing = false; clearTimer(); render(); }
      else { playing = true; executeAct(activeIdx); scheduleNext(); }
    });
    dock.querySelector('#scDockNextBtn')?.addEventListener('click', () => {
      playing = false; clearTimer();
      const next = activeIdx < SHOWCASE_ACTS.length - 1 ? activeIdx + 1 : 0;
      executeAct(next);
    });
    dock.querySelectorAll('[data-act-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        playing = false; clearTimer();
        executeAct(Number(btn.getAttribute('data-act-idx')));
      });
    });
  };
  const onEsc = (e) => {
    if (e.key !== 'Escape' || !expanded) return;
    if (document.querySelector('dialog[open]') || document.getElementById('wcInspectorBackdrop')) return;
    playing = false;
    clearTimer();
    expanded = false;
    render();
  };
  window.addEventListener('keydown', onEsc);
  const offStart = bus.on('showcase:start', (opts) => startTour(opts?.step || 0));
  const offOpen = bus.on('showcase:open', () => { expanded = true; render(); });
  render();
  return () => {
    disposed = true;
    window.removeEventListener('keydown', onEsc);
    clearTimer();
    offStart();
    offOpen();
    dock.remove();
    mountedDock = null;
  };
}
