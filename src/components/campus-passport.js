import { appState, bus, esc } from '../lib/bus.js';
import {
  PASSPORT_DIMENSIONS,
  PASSPORT_PK_PAIRS,
  PASSPORT_PROFILES,
  auditCampusPassport,
  compareCampusPassports,
  formatPassportMarkdown,
  formatPassportPkMarkdown
} from '../lib/campus-passport-engine.js';
import { searchHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { copyTextWithToast, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
import { openSchoolSwitcherDialog } from './school-switcher-opener.js';
const QUICK_SCHOOLS = ['湖南文理学院', '清华大学', '复旦大学', '武汉大学'];
function buildCompassSvg(passport, passportB = null) {
  const cx = 150; const cy = 150; const maxR = 96;
  const items = passport.items || [];
  const n = items.length || 8;
  const pt = (i, r) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [cx + Math.cos(a) * maxR * r, cy + Math.sin(a) * maxR * r];
  };
  const rings = [0.33, 0.66, 1].map(r => `<polygon points="${items.map((_, i) => pt(i, r).map(x => x.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="var(--border)" stroke-dasharray="${r === 1 ? 'none' : '3 3'}" stroke-width="1"/>`).join('');
  const axes = items.map((it, i) => {
    const [x, y] = pt(i, 1);
    const [lx, ly] = pt(i, 1.24);
    const short = it.label.replace(/门槛|规则|红线|评定|预约|与补考|与自习/, '');
    return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-width="1"/><text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="var(--text-secondary)" font-size="11" font-weight="600">${esc(short)}</text>`;
  }).join('');
  const valsA = items.map((it, i) => pt(i, Math.max(0.08, it.score / 100)));
  const polyA = valsA.map(p => p.map(x => x.toFixed(1)).join(',')).join(' ');
  if (passportB) {
    const mapB = new Map((passportB.items || []).map(x => [x.id, x]));
    const valsB = items.map((it, i) => pt(i, Math.max(0.08, (mapB.get(it.id)?.score || 0) / 100)));
    const polyB = valsB.map(p => p.map(x => x.toFixed(1)).join(',')).join(' ');
    const dotsA = valsA.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.8" fill="var(--text-primary)" stroke="var(--bg-elevated)" stroke-width="1.4"/>`).join('');
    const dotsB = valsB.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.8" fill="var(--accent)" stroke="var(--bg-elevated)" stroke-width="1.4"/>`).join('');
    return `<svg viewBox="0 0 300 300" class="passport-compass-svg" role="img" aria-label="${esc(passport.school)}与${esc(passportB.school)}双校八维指南针">${rings}${axes}<polygon points="${polyA}" fill="rgba(22,21,19,0.12)" stroke="var(--text-primary)" stroke-width="2"/><polygon points="${polyB}" fill="rgba(194,59,34,0.16)" stroke="var(--accent)" stroke-width="2" stroke-dasharray="5 2.5"/>${dotsA}${dotsB}</svg>`;
  }
  const dots = valsA.map((p, i) => {
    const col = items[i].severity === 'danger' ? 'var(--accent)' : (items[i].severity === 'safe' ? 'var(--status-green)' : 'var(--status-yellow)');
    return `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4.2" fill="${col}" stroke="var(--bg-elevated)" stroke-width="1.5"/>`;
  }).join('');
  return `<svg viewBox="0 0 300 300" class="passport-compass-svg" role="img" aria-label="${esc(passport.school)}八维校规指南针">${rings}${axes}<polygon points="${polyA}" fill="rgba(194,59,34,0.14)" stroke="var(--accent)" stroke-width="2"/>${dots}</svg>`;
}
async function fetchSchoolPassportRows(schoolName) {
  const entries = await Promise.all(PASSPORT_DIMENSIONS.map(async (d) => {
    const hits = await searchHandbookAnswers(`${schoolName} ${d.query}`, { school: schoolName, strictSchool: true, noFullFallback: true, limit: 2 }).catch(() => []);
    return [d.id, (Array.isArray(hits) && hits[0]) || null];
  }));
  return Object.fromEntries(entries);
}
export function mountCampusPassport(host, initial = {}) {
  if (!host) return () => {};
  let mode = initial.mode === 'pk' ? 'pk' : 'single';
  let school = initial.school || appState.school || '湖南文理学院';
  let schoolB = initial.schoolB || (school === '清华大学' ? '北京大学' : '清华大学');
  let profileId = initial.profileId || 'freshman';
  let loadSeq = 0;
  let lastPassport = null;
  let lastPk = null;
  let hasStartedAudit = false;
  let lazyIo = null;
  host.innerHTML = `
    <div class="passport-shell stack-md" id="campusPassportCard">
      <div class="wc-section-head">
        <div>
          <span class="editorial-kicker"><span class="editorial-kicker-dot"></span>一站式决策驾驶舱 · 支持双校 8 维 PK</span>
          <h2 class="heading-2 mt-xs">我的本科生校规护照</h2>
          <p class="body-6 muted mt-xs">一次点击并行体检 8 大高频校规，或拉起双校 8 维叠加指南针同屏 PK；未收录维度如实留白，绝不编造。</p>
        </div>
        <div class="row-wrap">
          <div class="seg" role="tablist" aria-label="护照模式">
            <button type="button" class="on" data-pp-mode="single" role="tab" aria-selected="true">单校体检</button>
            <button type="button" data-pp-mode="pk" role="tab" aria-selected="false">双校 8 维 PK</button>
          </div>
          <button type="button" class="btn ghost sm" id="ppCopyBtn">${iconSvg('copy', 'sm')} 复制档案</button>
          <button type="button" class="btn primary sm" id="ppExportPngBtn">${iconSvg('download', 'sm')} 导出高清图</button>
        </div>
      </div>
      <div class="passport-toolbar" id="ppSingleBar">
        <div class="seg" role="tablist" aria-label="学生身份视角">
          ${PASSPORT_PROFILES.map(p => `<button type="button" class="${p.id === profileId ? 'on' : ''}" data-pp-profile="${p.id}" role="tab" aria-selected="${p.id === profileId ? 'true' : 'false'}">${esc(p.label)}</button>`).join('')}
        </div>
        <div class="row-wrap">
          <button type="button" class="btn ghost sm" id="ppSwitchSchoolBtn">${iconSvg('map-pin', 'sm')} <span id="ppSchoolLabel">${esc(school)}</span></button>
          ${QUICK_SCHOOLS.map(s => `<button type="button" class="wc-filter-chip" data-pp-school="${esc(s)}" aria-pressed="${s === school ? 'true' : 'false'}">${esc(s)}</button>`).join('')}
        </div>
      </div>
      <div class="passport-toolbar" id="ppPkBar" hidden>
        <div class="row-wrap">
          <button type="button" class="btn ghost sm" id="ppPickABtn"><span class="pp-legend-dot is-a"></span> <span id="ppLabelA">${esc(school)}</span></button>
          <strong class="caption-3 text-accent">VS</strong>
          <button type="button" class="btn ghost sm" id="ppPickBBtn"><span class="pp-legend-dot is-b"></span> <span id="ppLabelB">${esc(schoolB)}</span></button>
        </div>
        <div class="row-wrap">
          <span class="caption-5">热门对决：</span>
          ${PASSPORT_PK_PAIRS.map((p, i) => `<button type="button" class="wc-filter-chip" data-pp-pair="${i}">${esc(p.label)}</button>`).join('')}
        </div>
      </div>
      <div id="ppStage" aria-live="polite"></div>
    </div>`;
  const stageEl = host.querySelector('#ppStage');
  const singleBar = host.querySelector('#ppSingleBar');
  const pkBar = host.querySelector('#ppPkBar');
  const syncControls = () => {
    singleBar.hidden = mode !== 'single';
    pkBar.hidden = mode !== 'pk';
    host.querySelectorAll('[data-pp-mode]').forEach(b => {
      const on = b.getAttribute('data-pp-mode') === mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const sl = host.querySelector('#ppSchoolLabel');
    if (sl) sl.textContent = school;
    const la = host.querySelector('#ppLabelA');
    if (la) la.textContent = school;
    const lb = host.querySelector('#ppLabelB');
    if (lb) lb.textContent = schoolB;
    host.querySelectorAll('[data-pp-profile]').forEach(b => {
      const on = b.getAttribute('data-pp-profile') === profileId;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    host.querySelectorAll('[data-pp-school]').forEach(b => {
      b.setAttribute('aria-pressed', b.getAttribute('data-pp-school') === school ? 'true' : 'false');
    });
  };
  const renderSingle = (passport) => {
    lastPassport = passport;
    lastPk = null;
    const stampCls = passport.stamp.tone === 'danger' ? 'is-danger' : (passport.stamp.tone === 'safe' ? 'is-safe' : 'is-warn');
    stageEl.innerHTML = `
      <div class="passport-dossier">
        <div class="passport-hero-panel surface-paper">
          <div class="passport-hero-top">
            <div class="stack-xs">
              <div class="meta-line"><strong class="title-2">${esc(passport.school)}</strong><span class="meta-sep">·</span><span class="caption-4 text-accent">${esc(passport.profile.label)}</span></div>
              <p class="caption-4 muted">${esc(passport.stamp.summary)}</p>
            </div>
            <div class="passport-stamp ${stampCls}" aria-label="体检结论印章">
              <span class="passport-stamp-txt">${esc(passport.stamp.text)}</span>
              <span class="passport-stamp-sub mono">${passport.generatedAt}</span>
            </div>
          </div>
          <div class="passport-kpi-row">
            <div class="passport-kpi"><span class="caption-5">透明可核验指数</span><strong class="heading-2 tabular text-accent">${passport.transparencyScore}<small class="caption-4 muted">/100</small></strong></div>
            <div class="passport-kpi"><span class="caption-5">官网原文直达</span><strong class="heading-2 tabular">${passport.directLinkCount}<small class="caption-4 muted">/${passport.totalDims}</small></strong></div>
            <div class="passport-kpi"><span class="caption-5">红线密集维度</span><strong class="heading-2 tabular">${passport.dangerCount}<small class="caption-4 muted"> 项</small></strong></div>
          </div>
          <div class="passport-compass-wrap">${buildCompassSvg(passport)}</div>
        </div>
        <div class="passport-grid">
          ${passport.items.map((it, idx) => `
            <article class="passport-item-card is-${esc(it.severity)}">
              <div class="row-between">
                <div class="meta-line"><span class="caption-5 mono text-accent">0${idx + 1}</span><strong class="title-4">${esc(it.label)}</strong></div>
                <span class="sim-pill is-${it.severity === 'danger' ? 'blocker' : (it.severity === 'safe' ? 'pass' : 'warn')}">${esc(it.severityLabel)}</span>
              </div>
              <p class="passport-alert-line">${esc(it.alertText)}</p>
              ${it.covered ? `
                <div class="row-between pt-xs border-t mt-auto">
                  <span class="caption-5 mono truncate">${esc(it.domain || '校内公开')}${it.sourceDate ? ` · ${esc(it.sourceDate)}` : ''}</span>
                  <div class="row-sm shrink-0">
                    <button type="button" class="btn link caption-5" data-pp-inspect="${it.id}">原文</button>
                    <button type="button" class="btn link caption-5" data-pp-kit="${it.id}">办事包</button>
                    ${it.simId ? `<button type="button" class="btn link caption-5" data-pp-sim="${it.simId}">沙盘</button>` : ''}
                  </div>
                </div>` : ''}
            </article>`).join('')}
        </div>
      </div>`;
    stageEl.querySelectorAll('[data-pp-inspect]').forEach(btn => btn.addEventListener('click', () => {
      const hit = passport.items.find(x => x.id === btn.getAttribute('data-pp-inspect'))?.row;
      if (hit) openEvidenceInspector(hit);
    }));
    stageEl.querySelectorAll('[data-pp-kit]').forEach(btn => btn.addEventListener('click', async () => {
      const it = passport.items.find(x => x.id === btn.getAttribute('data-pp-kit'));
      if (!it?.row) return;
      try {
        const { openActionKitDialog } = await import('./action-kit.js');
        openActionKitDialog({ school: passport.school, topicLabel: it.label, query: `${passport.school} ${it.query}`, leadText: it.row.answer || '', row: it.row });
      } catch { showToast('办事包模块加载失败，请检查网络后重试', 'error'); }
    }));
    stageEl.querySelectorAll('[data-pp-sim]').forEach(btn => btn.addEventListener('click', async () => {
      try {
        const { openPolicySimulatorDialog } = await import('./policy-simulator.js');
        openPolicySimulatorDialog({ initialSchool: passport.school, initialScenario: btn.getAttribute('data-pp-sim') });
      } catch { showToast('沙盘推演模块加载失败，请检查网络后重试', 'error'); }
    }));
  };
  const renderPk = (pk) => {
    lastPk = pk;
    lastPassport = pk.passA;
    stageEl.innerHTML = `
      <div class="passport-dossier">
        <div class="passport-hero-panel surface-paper">
          <div class="passport-hero-top">
            <div class="stack-xs">
              <div class="meta-line"><strong class="title-3">${esc(pk.schoolA)}</strong><span class="caption-4 text-accent">VS</span><strong class="title-3 text-accent">${esc(pk.schoolB)}</strong></div>
              <p class="caption-4 muted">${esc(pk.verdict.summary)}</p>
            </div>
            <div class="passport-stamp is-danger" aria-label="双校PK裁决">
              <span class="passport-stamp-txt">${esc(pk.verdict.badge)}</span>
              <span class="passport-stamp-sub mono">8D PK</span>
            </div>
          </div>
          <div class="passport-kpi-row">
            <div class="passport-kpi"><span class="caption-5">${esc(pk.schoolA.slice(0, 5))}</span><strong class="heading-2 tabular">${pk.passA.transparencyScore}<small class="caption-4 muted">分</small></strong></div>
            <div class="passport-kpi"><span class="caption-5">${esc(pk.schoolB.slice(0, 5))}</span><strong class="heading-2 tabular text-accent">${pk.passB.transparencyScore}<small class="caption-4 muted">分</small></strong></div>
            <div class="passport-kpi"><span class="caption-5">维度胜出比</span><strong class="heading-2 tabular">${pk.winsA}<small class="caption-4 muted">:${pk.winsB}</small></strong></div>
          </div>
          <div class="pp-pk-legend">
            <span class="caption-5"><i class="pp-legend-dot is-a"></i> ${esc(pk.schoolA)}（实线）</span>
            <span class="caption-5"><i class="pp-legend-dot is-b"></i> ${esc(pk.schoolB)}（朱砂虚线）</span>
          </div>
          <div class="passport-compass-wrap">${buildCompassSvg(pk.passA, pk.passB)}</div>
        </div>
        <div class="passport-grid">
          ${pk.diffs.map((d, idx) => `
            <article class="passport-item-card is-${d.edge === 'b' ? 'danger' : (d.edge === 'a' ? 'safe' : 'warn')}">
              <div class="row-between">
                <div class="meta-line"><span class="caption-5 mono text-accent">0${idx + 1}</span><strong class="title-4">${esc(d.label)}</strong></div>
                <span class="sim-pill is-${d.edge === 'b' ? 'blocker' : (d.edge === 'a' ? 'pass' : 'warn')}">${esc(d.edgeLabel)}</span>
              </div>
              <div class="pp-pk-side">
                <div class="row-between"><strong class="caption-4">${esc(pk.schoolA)}</strong><span class="caption-5 mono">${d.a.score ? `${d.a.score}分` : '未收录'}</span></div>
                <p class="passport-alert-line">${esc(d.a.alertText)}</p>
              </div>
              <div class="pp-pk-side is-b">
                <div class="row-between"><strong class="caption-4 text-accent">${esc(pk.schoolB)}</strong><span class="caption-5 mono text-accent">${d.b.score ? `${d.b.score}分` : '未收录'}</span></div>
                <p class="passport-alert-line">${esc(d.b.alertText)}</p>
              </div>
              <div class="row-between pt-xs border-t mt-auto">
                <div class="row-sm">
                  ${d.a.row ? `<button type="button" class="btn link caption-5" data-pk-inspect-a="${d.id}">${esc(pk.schoolA.slice(0, 4))}原文</button>` : ''}
                  ${d.b.row ? `<button type="button" class="btn link caption-5" data-pk-inspect-b="${d.id}">${esc(pk.schoolB.slice(0, 4))}原文</button>` : ''}
                </div>
                ${d.simId ? `<button type="button" class="btn link caption-5" data-pp-sim="${d.simId}">沙盘对比</button>` : ''}
              </div>
            </article>`).join('')}
        </div>
      </div>`;
    stageEl.querySelectorAll('[data-pk-inspect-a]').forEach(btn => btn.addEventListener('click', () => {
      const hit = pk.diffs.find(x => x.id === btn.getAttribute('data-pk-inspect-a'))?.a?.row;
      if (hit) openEvidenceInspector(hit);
    }));
    stageEl.querySelectorAll('[data-pk-inspect-b]').forEach(btn => btn.addEventListener('click', () => {
      const hit = pk.diffs.find(x => x.id === btn.getAttribute('data-pk-inspect-b'))?.b?.row;
      if (hit) openEvidenceInspector(hit);
    }));
    stageEl.querySelectorAll('[data-pp-sim]').forEach(btn => btn.addEventListener('click', async () => {
      try {
        const { openPolicySimulatorDialog } = await import('./policy-simulator.js');
        openPolicySimulatorDialog({ initialSchool: pk.schoolA, initialScenario: btn.getAttribute('data-pp-sim') });
      } catch { showToast('沙盘推演模块加载失败，请检查网络后重试', 'error'); }
    }));
  };
  const runAudit = async () => {
    hasStartedAudit = true;
    if (lazyIo) { lazyIo.disconnect(); lazyIo = null; }
    const seq = ++loadSeq;
    syncControls();
    try {
      if (mode === 'pk') {
        stageEl.innerHTML = `<div class="surface-paper caption-4">正在并行核验「${esc(school)}」vs「${esc(schoolB)}」16 条核心校规真库条文…</div>`;
        const [rowsA, rowsB] = await Promise.all([fetchSchoolPassportRows(school), fetchSchoolPassportRows(schoolB)]);
        if (seq !== loadSeq || !host.isConnected) return;
        const passA = auditCampusPassport({ school, profileId, rowsByDim: rowsA });
        const passB = auditCampusPassport({ school: schoolB, profileId, rowsByDim: rowsB });
        renderPk(compareCampusPassports(passA, passB));
        return;
      }
      stageEl.innerHTML = `<div class="surface-paper caption-4">正在并行核验「${esc(school)}」8 大核心校规真库条文…</div>`;
      const rows = await fetchSchoolPassportRows(school);
      if (seq !== loadSeq || !host.isConnected) return;
      renderSingle(auditCampusPassport({ school, profileId, rowsByDim: rows }));
    } catch (err) {
      if (seq === loadSeq && host.isConnected) {
        stageEl.innerHTML = `<div class="surface-paper caption-4 text-danger">校规护照核验失败：${esc(err?.message || '网络波动，请稍后重试')}</div>`;
      }
    }
  };
  host.querySelectorAll('[data-pp-mode]').forEach(btn => btn.addEventListener('click', () => { mode = btn.getAttribute('data-pp-mode'); runAudit(); }));
  host.querySelectorAll('[data-pp-profile]').forEach(btn => btn.addEventListener('click', () => { profileId = btn.getAttribute('data-pp-profile'); runAudit(); }));
  host.querySelectorAll('[data-pp-school]').forEach(btn => btn.addEventListener('click', () => { school = btn.getAttribute('data-pp-school'); runAudit(); }));
  host.querySelectorAll('[data-pp-pair]').forEach(btn => btn.addEventListener('click', () => {
    const p = PASSPORT_PK_PAIRS[Number(btn.getAttribute('data-pp-pair'))];
    if (!p) return;
    school = p.a; schoolB = p.b; mode = 'pk'; runAudit();
  }));
  host.querySelector('#ppSwitchSchoolBtn')?.addEventListener('click', () => openSchoolSwitcherDialog(p => { if (p) { school = p; runAudit(); } }));
  host.querySelector('#ppPickABtn')?.addEventListener('click', () => openSchoolSwitcherDialog(p => {
    if (!p) return;
    if (p === schoolB) { showToast(`「${p}」已是右侧对比高校，请选择其他高校`, 'info', 2200); return; }
    school = p; runAudit();
  }));
  host.querySelector('#ppPickBBtn')?.addEventListener('click', () => openSchoolSwitcherDialog(p => {
    if (!p) return;
    if (p === school) { showToast(`「${p}」已是左侧对比高校，请选择其他高校`, 'info', 2200); return; }
    schoolB = p; runAudit();
  }));
  host.querySelector('#ppCopyBtn')?.addEventListener('click', () => {
    const txt = mode === 'pk' ? formatPassportPkMarkdown(lastPk) : formatPassportMarkdown(lastPassport);
    if (!txt) { showToast('体检数据加载中，请稍候再复制', 'info', 1800); return; }
    copyTextWithToast(txt, mode === 'pk' ? '双校 PK 护照简报已复制' : '校规护照摘要已复制');
  });
  host.querySelector('#ppExportPngBtn')?.addEventListener('click', async () => {
    try {
      const { exportAnnotationShareCard } = await import('../lib/share-card.js');
      if (mode === 'pk' && lastPk) {
        showToast('正在生成高清双校护照 PK 海报 PNG…', 'info', 2200);
        await exportAnnotationShareCard({ mode: 'passportPk', title: `${lastPk.schoolA} vs ${lastPk.schoolB} · 校规护照 PK`, pk: lastPk, filenameTag: `${lastPk.schoolA}-vs-${lastPk.schoolB}-校规PK` });
      } else if (lastPassport) {
        showToast('正在生成高清校规护照 PNG…', 'info', 2200);
        await exportAnnotationShareCard({ mode: 'passport', title: `${lastPassport.school} · 本科生校规护照`, passport: lastPassport, filenameTag: `${lastPassport.school}-校规护照` });
      }
    } catch (err) { showToast(err?.message || '导出高清图失败', 'error'); }
  });
  const offOpenPk = bus.on('passport:open-pk', (opts = {}) => {
    if (opts.schoolA) school = opts.schoolA;
    if (opts.schoolB) schoolB = opts.schoolB;
    mode = 'pk';
    runAudit();
  });
  syncControls();
  if (mode === 'pk' || typeof IntersectionObserver === 'undefined') {
    runAudit();
  } else {
    stageEl.innerHTML = `<div class="surface-paper caption-4">滚动至此处将自动并行核验「${esc(school)}」8 大核心校规真库条文…</div>`;
    lazyIo = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting) && !hasStartedAudit) runAudit();
    }, { rootMargin: '280px' });
    lazyIo.observe(host);
  }
  return () => { loadSeq++; lazyIo?.disconnect(); lazyIo = null; offOpenPk(); };
}
