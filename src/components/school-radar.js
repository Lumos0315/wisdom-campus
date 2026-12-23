import { appState, bus, esc } from '../lib/bus.js';
import { normalizeGrade } from '../lib/grading.js';
import { searchHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { maskSensitiveInput } from '../lib/text-signals.js';
import { copyTextWithToast, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
import { openSchoolSwitcherDialog } from './school-switcher-opener.js';
export const RADAR_DIMENSIONS = [
  { id: 'transfer', label: '转专业', query: '转专业', simId: 'transfer' },
  { id: 'cet', label: '四六级', query: '四六级', simId: 'cet' },
  { id: 'defer', label: '缓考', query: '缓考', simId: 'defer' },
  { id: 'dorm', label: '宿舍电器', query: '违章电器 功率', simId: 'dorm' },
  { id: 'scholarship', label: '奖学金', query: '奖学金 评定', simId: 'scholarship' },
  { id: 'pe', label: '体测免测', query: '体测 免测', simId: 'pe' }
];
const RADAR_PRESETS = [
  ['清华大学', '北京大学'],
  ['复旦大学', '上海交通大学'],
  ['武汉大学', '华中科技大学'],
  ['湖南文理学院', '华南农业大学']
];
const STRICT_RE = /严禁|禁止|不得|一票否决|取消资格|通报批评|纪律处分|前\s*[1-5]\s*%|不允许/g;
const FLEX_RE = /不设门槛|零门槛|无限制|允许|可申请|免测|降级|补考|放宽|自主选择|不挂科即可/g;
const isSafeHttpUrl = (u) => /^https?:\/\//i.test(String(u || '').trim());
export function scorePolicyDimension(row) {
  if (!row || !row.answer || row.superseded_by) return { score: 0, tag: '暂未收录', grade: '—', tone: 'muted' };
  const grade = normalizeGrade(row.trust?.grade || row.effectiveGrade || row.grade);
  if (grade === 'D') return { score: 0, tag: '暂未收录', grade: '—', tone: 'muted' };
  const txt = `${row.title || ''} ${row.answer || ''}`;
  const strictHits = (txt.match(STRICT_RE) || []).length;
  const flexHits = (txt.match(FLEX_RE) || []).length;
  const score = Math.max(30, Math.min(95, 65 + flexHits * 8 - strictHits * 7 + (grade === 'A' ? 5 : 0)));
  const tag = score >= 75 ? '较宽松透明' : (score <= 52 ? '红线较严' : '常规口径');
  const tone = score >= 75 ? 'safe' : (score <= 52 ? 'danger' : 'warn');
  return { score, tag, grade, tone };
}
export function summarizeRadarComparison(schoolA, schoolB, evalA = [], evalB = []) {
  const stats = (arr) => {
    const valid = (Array.isArray(arr) ? arr : []).filter(x => x && x.score > 0);
    return { covered: valid.length, avg: valid.length ? Math.round(valid.reduce((s, x) => s + x.score, 0) / valid.length) : 0 };
  };
  const a = stats(evalA);
  const b = stats(evalB);
  const leadGap = Math.abs(a.avg - b.avg);
  if (!a.covered && !b.covered) return { avgA: 0, avgB: 0, coveredA: 0, coveredB: 0, leadGap: 0, winner: '', headline: '两校暂无已核验条款可比，均如实留空' };
  if (a.avg === b.avg) return { avgA: a.avg, avgB: b.avg, coveredA: a.covered, coveredB: b.covered, leadGap: 0, winner: '', headline: `两校公开口径均分持平（${a.avg} 分），细节红线各有侧重` };
  const winner = a.avg > b.avg ? schoolA : schoolB;
  const winCov = a.avg > b.avg ? a.covered : b.covered;
  return { avgA: a.avg, avgB: b.avg, coveredA: a.covered, coveredB: b.covered, leadGap, winner, headline: `${winner} 公开口径宽松度领先 ${leadGap} 分（已核验 ${winCov}/${RADAR_DIMENSIONS.length} 维）` };
}
export function findRadarKeyDifferences(schoolA, schoolB, evalA = [], evalB = []) {
  const divergentIndices = [];
  let maxGapDim = null;
  let oneSidedCount = 0;
  RADAR_DIMENSIONS.forEach((d, i) => {
    const a = evalA[i]?.score || 0;
    const b = evalB[i]?.score || 0;
    if ((a > 0) !== (b > 0)) { oneSidedCount += 1; divergentIndices.push(i); return; }
    if (a > 0 && b > 0 && a !== b) {
      const gap = Math.abs(a - b);
      divergentIndices.push(i);
      if (!maxGapDim || gap > maxGapDim.gap) {
        maxGapDim = { index: i, id: d.id, label: d.label, gap, leader: a > b ? schoolA : schoolB, scoreA: a, scoreB: b };
      }
    }
  });
  return { maxGapDim, divergentIndices, oneSidedCount };
}
export function formatRadarMarkdownReport(schoolA, schoolB, rowsA = [], rowsB = []) {
  const safeA = maskSensitiveInput(schoolA || '');
  const safeB = maskSensitiveInput(schoolB || '');
  const evalA = RADAR_DIMENSIONS.map((_, i) => scorePolicyDimension(rowsA[i]));
  const evalB = RADAR_DIMENSIONS.map((_, i) => scorePolicyDimension(rowsB[i]));
  const summary = summarizeRadarComparison(safeA, safeB, evalA, evalB);
  const lines = [`【WisdomCampus · ${safeA} vs ${safeB} 六维校规对比简报】`, `综合结论：${summary.headline}`];
  RADAR_DIMENSIONS.forEach((d, i) => {
    lines.push(`${i + 1}. ${d.label}：${safeA} ${evalA[i].score || '未收录'}(${evalA[i].tag}) vs ${safeB} ${evalB[i].score || '未收录'}(${evalB[i].tag})`);
    if (evalA[i].score > 0 && isSafeHttpUrl(rowsA[i]?.source_url)) lines.push(`   · ${safeA}官网：${String(rowsA[i].source_url).trim()}`);
    if (evalB[i].score > 0 && isSafeHttpUrl(rowsB[i]?.source_url)) lines.push(`   · ${safeB}官网：${String(rowsB[i].source_url).trim()}`);
  });
  lines.push('来源：WisdomCampus 365 校公开校规批注本（未收录维度如实标注，绝不编造）');
  return lines.join('\n');
}
function buildRadarSvg(schoolA, schoolB, scoresA, scoresB) {
  const cx = 170; const cy = 155; const maxR = 104;
  const n = RADAR_DIMENSIONS.length;
  const pt = (idx, ratio) => { const a = -Math.PI / 2 + (idx * 2 * Math.PI) / n; return [cx + Math.cos(a) * maxR * ratio, cy + Math.sin(a) * maxR * ratio]; };
  const poly = (vals) => vals.map((v, i) => pt(i, v / 100).map(x => x.toFixed(1)).join(',')).join(' ');
  const rings = [0.25, 0.5, 0.75, 1].map(r =>
    `<polygon points="${RADAR_DIMENSIONS.map((_, i) => pt(i, r).map(x => x.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="var(--border)" stroke-dasharray="${r === 1 ? 'none' : '3 3'}" stroke-width="1"/>`
  ).join('');
  const axes = RADAR_DIMENSIONS.map((d, i) => {
    const [x, y] = pt(i, 1);
    const [lx, ly] = pt(i, 1.2);
    return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-width="1"/>
      <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="var(--text-secondary)" font-size="11.5" font-weight="600">${esc(d.label)}</text>`;
  }).join('');
  const dots = (vals, color) => vals.map((v, i) => {
    const [x, y] = pt(i, v / 100);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.6" fill="${color}" stroke="var(--bg-secondary)" stroke-width="1.5"/>`;
  }).join('');
  return `
    <svg viewBox="0 0 340 310" class="radar-svg" role="img" aria-label="${esc(schoolA)}与${esc(schoolB)}六维校规对比雷达图">
      ${rings}${axes}
      <polygon points="${poly(scoresA)}" fill="rgba(26,26,24,0.14)" stroke="var(--text-primary)" stroke-width="2"/><polygon points="${poly(scoresB)}" fill="rgba(194,59,34,0.16)" stroke="var(--accent)" stroke-width="2"/>
      ${dots(scoresA, 'var(--text-primary)')}${dots(scoresB, 'var(--accent)')}
    </svg>`;
}
export function mountSchoolRadar(host, initial = {}) {
  let schoolA = initial.schoolA || appState.school || '清华大学';
  let schoolB = initial.schoolB || (schoolA === '北京大学' ? '清华大学' : '北京大学');
  let loadSeq = 0;
  let diffOnly = false;
  let passportTimer = null;
  host.innerHTML = `
    <div class="stack-md"><div class="surface-paper stack-sm"><div class="row-between"><div class="stack-xs"><strong class="title-4">${iconSvg('sparkles', 'sm')} 双校六维政策体检雷达</strong> <span class="caption-5">并行拉取 365 校真库 6 大高频政策，一眼看清两校严苛度与透明度差异（未收录维度如实标 0）。</span> </div><div class="row-sm">
            <button type="button" class="btn ghost sm" id="radarPickA">${iconSvg('map-pin', 'sm')} <span id="radarLabelA">${esc(schoolA)}</span></button> <button type="button" class="btn quiet sm" id="radarSwapBtn" title="互换左右对比高校" aria-label="互换左右对比高校">${iconSvg('arrows-left-right', 'xs')} VS</button> <button type="button" class="btn ghost sm" id="radarPickB">${iconSvg('map-pin', 'sm')} <span id="radarLabelB">${esc(schoolB)}</span></button> </div></div>
        <div class="row-wrap"><span class="caption-5">热门双校对决：</span>
          ${RADAR_PRESETS.map(([a, b], i) => `<button type="button" class="wc-filter-chip" data-radar-preset="${i}">${esc(a)} vs ${esc(b)}</button>`).join('')}
        </div></div><div id="radarBody" class="stack-md" aria-live="polite"></div>
    </div>`;
  const bodyEl = host.querySelector('#radarBody');
  const labelA = host.querySelector('#radarLabelA');
  const labelB = host.querySelector('#radarLabelB');
  const runLoad = async () => {
    const seq = ++loadSeq;
    if (labelA) labelA.textContent = schoolA;
    if (labelB) labelB.textContent = schoolB;
    bodyEl.innerHTML = `<div class="surface-paper caption-4">正在并行核验「${esc(schoolA)}」与「${esc(schoolB)}」6 大政策维度真库条文…</div>`;
    const fetchDim = async (school, dim) => {
      const hits = await searchHandbookAnswers(`${school} ${dim.query}`, { school, strictSchool: true, noFullFallback: true, limit: 3 }).catch(() => []);
      return (Array.isArray(hits) && hits.find(r => r && !r.superseded_by && normalizeGrade(r.trust?.grade || r.effectiveGrade || r.grade) !== 'D')) || null;
    };
    const [rowsA, rowsB] = await Promise.all([Promise.all(RADAR_DIMENSIONS.map(d => fetchDim(schoolA, d))), Promise.all(RADAR_DIMENSIONS.map(d => fetchDim(schoolB, d)))]);
    if (seq !== loadSeq || !host.isConnected) return;
    const evalA = rowsA.map(scorePolicyDimension);
    const evalB = rowsB.map(scorePolicyDimension);
    const summary = summarizeRadarComparison(schoolA, schoolB, evalA, evalB);
    const keyDiff = findRadarKeyDifferences(schoolA, schoolB, evalA, evalB);
    const resolveSide = (raw) => {
      const [side, idx] = String(raw || '').split('-');
      const i = Number(idx);
      return { i, hit: (side === 'a' ? rowsA : rowsB)[i], sch: side === 'a' ? schoolA : schoolB };
    };
    const dimSet = new Set(keyDiff.divergentIndices);
    const renderDimCards = () => RADAR_DIMENSIONS.map((d, i) => {
      if (diffOnly && dimSet.size && !dimSet.has(i)) return '';
      const isTopGap = keyDiff.maxGapDim && keyDiff.maxGapDim.index === i;
      return `<article class="wc-card stack-xs"><div class="row-between"><div class="row-sm"><strong class="title-4">0${i + 1} · ${esc(d.label)}</strong>${isTopGap ? `<span class="badge accent">最大分差 · ${keyDiff.maxGapDim.gap} 分</span>` : ''}</div>
                ${d.simId ? `<div class="row-sm">
                  <button type="button" class="btn quiet sm" data-radar-sim="${esc(d.simId)}" data-radar-sch="${esc(schoolA)}">沙盘测${esc(schoolA)}</button> <button type="button" class="btn quiet sm" data-radar-sim="${esc(d.simId)}" data-radar-sch="${esc(schoolB)}">沙盘测${esc(schoolB)}</button>
                </div>` : ''}
              </div><div class="radar-pair-grid">
                ${[{ sch: schoolA, row: rowsA[i], ev: evalA[i], k: 'a' }, { sch: schoolB, row: rowsB[i], ev: evalB[i], k: 'b' }].map(side => `
                  <div class="radar-side-box"><div class="row-between"><strong class="caption-3 text-primary">${esc(side.sch)}</strong> <span class="sim-pill is-${side.ev.tone === 'safe' ? 'pass' : (side.ev.tone === 'danger' ? 'blocker' : 'warn')}">${esc(side.ev.tag)}</span> </div>
                    <p class="caption-4 muted mt-xs">${side.ev.score > 0 && side.row ? esc(String(side.row.answer).slice(0, 140)) + (side.row.answer.length > 140 ? '…' : '') : '公开条款库暂未收录该校此维度官方文件，不跨校猜测。'}</p>
                    ${side.ev.score > 0 && side.row ? `<div class="row-sm mt-xs">
                      <button type="button" class="btn link caption-5" data-radar-inspect="${side.k}-${i}">看条文全文</button>
                      <button type="button" class="btn link caption-5" data-radar-kit="${side.k}-${i}">生成办事包</button>
                      ${isSafeHttpUrl(side.row.source_url) ? `<a class="btn link caption-5" href="${esc(String(side.row.source_url).trim())}" target="_blank" rel="noopener noreferrer">官网原文 ${iconSvg('arrow-up-right', 'xs')}</a>` : ''}
                    </div>` : ''}
                  </div>`).join('')}
              </div></article>`;
    }).join('');
    bodyEl.innerHTML = `
      <section class="radar-hero-grid"><div class="wc-card radar-chart-box">
          ${buildRadarSvg(schoolA, schoolB, evalA.map(x => x.score), evalB.map(x => x.score))}
          <div class="row-between caption-5 pt-xs border-t"><span><strong style="color:var(--text-primary);">● ${esc(schoolA)}</strong> · 均分 ${summary.avgA}（${summary.coveredA}/6）</span> <span><strong style="color:var(--accent);">● ${esc(schoolB)}</strong> · 均分 ${summary.avgB}（${summary.coveredB}/6）</span> </div></div><div class="wc-card stack-sm"><div class="row-between"><strong class="title-4">六维政策差异速览</strong><span class="sim-pill is-${summary.winner ? 'pass' : 'warn'}">${esc(summary.headline)}</span></div>
          <p class="caption-4 muted">${keyDiff.maxGapDim ? `最大差异在「<strong>${esc(keyDiff.maxGapDim.label)}</strong>」（${esc(keyDiff.maxGapDim.leader)}领先 ${keyDiff.maxGapDim.gap} 分）；` : ''}分数反映公开条文宽松与清晰度（30–95，未收录为 0）。</p><div class="radar-mini-list">
            ${RADAR_DIMENSIONS.map((d, i) => `
              <div class="radar-mini-row"><span class="caption-4 text-primary"><strong>${esc(d.label)}</strong></span> <span class="caption-5 tabular">${esc(schoolA)} <strong>${evalA[i].score || '—'}</strong> (${esc(evalA[i].tag)})</span> <span class="caption-5 tabular text-accent">${esc(schoolB)} <strong>${evalB[i].score || '—'}</strong> (${esc(evalB[i].tag)})</span>
              </div>`).join('')}
          </div><div class="row-wrap pt-xs">${dimSet.size && dimSet.size < RADAR_DIMENSIONS.length ? `<button type="button" class="wc-filter-chip" id="radarDiffOnlyBtn" aria-pressed="${diffOnly ? 'true' : 'false'}">仅看有差异维度（${dimSet.size}）</button>` : ''}<button type="button" class="btn ghost sm" id="radarCopyBtn">${iconSvg('copy', 'sm')} 复制对比简报</button> <button type="button" class="btn ghost sm" id="radarShareBtn">${iconSvg('download', 'sm')} 导出对比批注图</button> <button type="button" class="btn ghost sm" id="radarOpenReportBtn">${iconSvg('file-text', 'sm')} 升级深度研报</button> <button type="button" class="btn primary sm" id="radarOpenPassportPkBtn">${iconSvg('sparkles', 'sm')} 升级 8 维护照 PK</button> </div></div></section><section class="stack-sm" id="radarDimsHost">${renderDimCards()}</section>`;
    const wireDimCards = () => {
      bodyEl.querySelectorAll('[data-radar-inspect]').forEach(btn => btn.addEventListener('click', () => { const { hit } = resolveSide(btn.getAttribute('data-radar-inspect')); if (hit) openEvidenceInspector(hit); }));
      bodyEl.querySelectorAll('[data-radar-kit]').forEach(btn => btn.addEventListener('click', async () => {
        const { i, hit, sch } = resolveSide(btn.getAttribute('data-radar-kit'));
        if (!hit) return;
        try {
          const { openActionKitDialog } = await import('./action-kit.js');
          if (!host.isConnected) return;
          openActionKitDialog({ school: sch, topicLabel: RADAR_DIMENSIONS[i].label, query: `${sch} ${RADAR_DIMENSIONS[i].query}`, leadText: hit.answer || '', row: hit });
        } catch { if (host.isConnected) showToast('办事包模块加载失败，请稍后重试', 'error'); }
      }));
      bodyEl.querySelectorAll('[data-radar-sim]').forEach(btn => btn.addEventListener('click', async () => {
        try {
          const { openPolicySimulatorDialog } = await import('./policy-simulator.js');
          if (!host.isConnected) return;
          openPolicySimulatorDialog({ initialSchool: btn.getAttribute('data-radar-sch'), initialScenario: btn.getAttribute('data-radar-sim') });
        } catch { if (host.isConnected) showToast('资格沙盘模块加载失败，请稍后重试', 'error'); }
      }));
    };
    wireDimCards();
    const onBodyClick = (id, fn) => bodyEl.querySelector(`#${id}`)?.addEventListener('click', fn);
    onBodyClick('radarDiffOnlyBtn', () => {
      diffOnly = !diffOnly;
      const btn = bodyEl.querySelector('#radarDiffOnlyBtn');
      if (btn) btn.setAttribute('aria-pressed', diffOnly ? 'true' : 'false');
      const dimsHost = bodyEl.querySelector('#radarDimsHost');
      if (dimsHost) { dimsHost.innerHTML = renderDimCards(); wireDimCards(); }
    });
    onBodyClick('radarCopyBtn', () => copyTextWithToast(formatRadarMarkdownReport(schoolA, schoolB, rowsA, rowsB), '六维对比简报已复制，可直接发群'));
    onBodyClick('radarShareBtn', async () => {
      try {
        showToast('正在生成双校六维雷达批注图…', 'info', 2200);
        const { exportAnnotationShareCard } = await import('../lib/share-card.js');
        if (!host.isConnected) return;
        const safeA = maskSensitiveInput(schoolA);
        const safeB = maskSensitiveInput(schoolB);
        await exportAnnotationShareCard({ mode: 'radar', title: `${safeA} vs ${safeB} 六维政策体检`, schoolA: safeA, schoolB: safeB, dimensions: RADAR_DIMENSIONS, evalA, evalB, avgA: summary.avgA, avgB: summary.avgB, filenameTag: `${safeA}-${safeB}-六维雷达` });
      } catch (err) { if (host.isConnected) showToast(err?.message || '生成批注图失败', 'error'); }
    });
    onBodyClick('radarOpenReportBtn', async () => {
      try {
        const { openResearchReportDialog } = await import('./research-report-modal.js');
        if (!host.isConnected) return;
        openResearchReportDialog({ initialSchools: [schoolA, schoolB] });
      } catch { if (host.isConnected) showToast('多校深度研报模块加载失败，请稍后重试', 'error'); }
    });
    onBodyClick('radarOpenPassportPkBtn', () => {
      if (passportTimer) clearTimeout(passportTimer);
      bus.emit('navigate', { view: 'ask' });
      passportTimer = setTimeout(() => { passportTimer = null; bus.emit('passport:open-pk', { schoolA, schoolB }); }, 120);
    });
  };
  host.querySelector('#radarPickA')?.addEventListener('click', () => openSchoolSwitcherDialog(p => {
    if (!p) return;
    if (p === schoolB) { showToast(`「${p}」已是右侧对比高校，请选择另一所`, 'info'); return; }
    schoolA = p; runLoad();
  }));
  host.querySelector('#radarPickB')?.addEventListener('click', () => openSchoolSwitcherDialog(p => {
    if (!p) return;
    if (p === schoolA) { showToast(`「${p}」已是左侧对比高校，请选择另一所`, 'info'); return; }
    schoolB = p; runLoad();
  }));
  host.querySelector('#radarSwapBtn')?.addEventListener('click', () => { [schoolA, schoolB] = [schoolB, schoolA]; runLoad(); });
  host.querySelectorAll('[data-radar-preset]').forEach(btn => btn.addEventListener('click', () => {
    const pair = RADAR_PRESETS[Number(btn.getAttribute('data-radar-preset'))];
    if (pair) { [schoolA, schoolB] = pair; runLoad(); }
  }));
  runLoad();
  return () => { loadSeq++; if (passportTimer) { clearTimeout(passportTimer); passportTimer = null; } };
}
