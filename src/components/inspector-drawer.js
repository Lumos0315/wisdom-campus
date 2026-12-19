/* ==========================================================================
   WisdomCampus · 批注本右侧原文抽屉 (inspector-drawer.js)
   - 不打断列表与地图上下文，点击任意条款即刻展开原文纸片、同题学校对比与历年记录
   - 彻底移除后端技术名词（Supabase / 真库 / 活跃行）
   ========================================================================== */

import { bus, esc } from '../lib/bus.js';
import { describeGradeBadge, normalizeGrade, sourceGradeTitle } from '../lib/grading.js';
import { fetchTopicSliceFast, getTimelineVersions } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { getVerificationInfo, isCloudSyncEnabled, submitVerification } from '../lib/supabase-extra.js';
import { describeSourceLink, describeSourceUnit, extractDomain, renderHighlightText, renderSeal, smartExcerpt } from './annotation-ui.js';
import { showToast } from './feedback.js';
import { renderLifespanNote, renderTrafficLight } from './traffic-light.js';
import { openCorrectionDialog } from './verify-crowd.js';

let escHandler = null;
let prevInspectorFocus = null;

export function closeEvidenceInspector() {
  const root = document.getElementById('wcInspectorRoot');
  if (root) root.innerHTML = '';
  document.body.style.overflow = '';
  if (escHandler) {
    window.removeEventListener('keydown', escHandler);
    escHandler = null;
  }
  if (prevInspectorFocus && document.contains(prevInspectorFocus)) {
    try { prevInspectorFocus.focus(); } catch {}
  }
  prevInspectorFocus = null;
}

export async function openEvidenceInspector(row, opts = {}) {
  const root = document.getElementById('wcInspectorRoot');
  if (!root || !row) return;
  prevInspectorFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  let activeTab = opts.tab || 'detail';
  let compareRow = null;
  let peerRows = [];
  let timelineData = null;

  document.body.style.overflow = 'hidden';

  if (escHandler) window.removeEventListener('keydown', escHandler);
  escHandler = (e) => { if (e.key === 'Escape') closeEvidenceInspector(); };
  window.addEventListener('keydown', escHandler);

  fetchTopicSliceFast(row.question_no).then(all => {
    peerRows = all
      .filter(r => r.school !== row.school)
      .sort((a, b) => (b.trustScore || 0) - (a.trustScore || 0));
    if (activeTab === 'spectrum') renderBody();
  }).catch(() => {});

  getTimelineVersions(row.question_no, row.school).then(res => {
    timelineData = res;
    if (activeTab === 'history') renderBody();
  }).catch(() => {});

  const drawShell = () => {
    const grade = normalizeGrade(row.effectiveGrade);
    const gradeBadge = describeGradeBadge(row);
    root.innerHTML = `
      <div class="inspector-backdrop" id="wcInspectorBackdrop" role="dialog" aria-modal="true" aria-label="官网原文与核验详情">
        <aside class="inspector-drawer" id="wcInspectorDrawer">
          <header class="inspector-head">
            <div class="min-w-0">
              <div class="meta-line">
                <span class="badge">${esc(row.school || '通用目录')}</span>
                <span class="grade-badge ${gradeBadge.cls}" title="${esc(gradeBadge.title)}">${esc(gradeBadge.text)}</span>
              </div>
              <h2 class="title-1 truncate mt-xs">${esc(row.title)}</h2>
            </div>
            <button type="button" class="btn quiet icon-only" id="inspCloseBtn" aria-label="关闭原文抽屉">
              ${iconSvg('x', 'sm')}
            </button>
          </header>

          <nav class="inspector-tabs" role="tablist" aria-label="抽屉分区">
            <button type="button" class="inspector-tab-btn ${activeTab === 'detail' ? 'is-active' : ''}" data-insp-tab="detail">官网原文</button>
            <button type="button" class="inspector-tab-btn ${activeTab === 'spectrum' ? 'is-active' : ''}" data-insp-tab="spectrum">其他学校怎么规定</button>
            <button type="button" class="inspector-tab-btn ${activeTab === 'history' ? 'is-active' : ''}" data-insp-tab="history">历年记录与纠错</button>
          </nav>

          <div class="inspector-body" id="inspBodySlot"></div>
        </aside>
      </div>
    `;

    root.querySelector('#inspCloseBtn')?.addEventListener('click', closeEvidenceInspector);
    root.querySelector('#wcInspectorBackdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'wcInspectorBackdrop') closeEvidenceInspector();
    });
    root.querySelectorAll('[data-insp-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeTab = btn.getAttribute('data-insp-tab');
        root.querySelectorAll('[data-insp-tab]').forEach(b => b.classList.toggle('is-active', b === btn));
        renderBody();
      });
    });

    renderBody();
  };

  const renderBody = () => {
    const slot = root.querySelector('#inspBodySlot');
    if (!slot) return;

    if (activeTab === 'detail') {
      const verif = getVerificationInfo(row);
      const hostDomain = extractDomain(row.source_url);

      slot.innerHTML = `
        <div class="row-between">
          ${renderTrafficLight(row.trafficLight)}
          <span class="caption-5 mono">${esc(row.city || '')} · 核验于 ${esc(row.source_date || '近期')}</span>
        </div>

        <section class="surface-paper stack-sm">
          <div class="row-between">
            <span class="caption-4 text-primary"><strong>条款原文摘录</strong></span>
            ${renderSeal({ text: '原文出处', sub: hostDomain || row.source_type || '公开渠道' })}
          </div>
          <div class="body-2" style="white-space:pre-line;">${renderHighlightText(row.answer)}</div>
          ${row.caveat ? `<div class="ev-card-caveat"><strong>适用范围：</strong>${esc(row.caveat)}</div>` : ''}
        </section>

        <section class="inspector-radar-row">
          <div class="inspector-metric-box">
            <span class="caption-5">来源渠道</span>
            <strong class="title-4 truncate">${esc(row.source_type || '学校官方公告')}</strong>
            <span class="caption-5 mono truncate" title="${esc(hostDomain || '')}">${esc(describeSourceUnit(row.source_url, row.school) || hostDomain || '公开页面')}</span>
          </div>
          <div class="inspector-metric-box">
            <span class="caption-5">时效状态</span>
            <div class="mt-xs">${renderLifespanNote(row.lifespan) || `<span class="caption-4">常规核验期</span>`}</div>
          </div>
        </section>

        <section class="stack-sm pt-sm border-t">
          <div class="row-wrap">
            ${(() => {
              const link = describeSourceLink(row);
              if (!link) return '';
              return `
                <a class="btn primary sm" href="${esc(link.href)}" target="_blank" rel="noopener noreferrer" title="${esc(link.title)}">
                  ${esc(link.label)} ${iconSvg('arrow-up-right', 'sm')}
                </a>
              `;
            })()}
            <button type="button" class="btn ghost sm" id="inspCopyBtn">${iconSvg('copy', 'sm')} 复制引用</button>
            <button type="button" class="btn ghost sm" id="inspJumpDiffBtn">${iconSvg('layers', 'sm')} 逐条对比其他学校</button>
          </div>

          <div class="row-between pt-sm border-t">
            <div class="row-sm">
              <button type="button" class="btn ghost sm" id="inspVoteUpBtn">
                ${iconSvg('thumbs-up', 'sm')} 核对准确 (${verif.up})
              </button>
              <button type="button" class="btn ghost sm" id="inspVoteDownBtn">
                ${iconSvg('thumbs-down', 'sm')} 有变动 (${verif.down})
              </button>
            </div>
            <span class="caption-5">${isCloudSyncEnabled() ? '已同步云端' : '仅保存在本机'}</span>
          </div>
        </section>
      `;

      slot.querySelector('#inspCopyBtn')?.addEventListener('click', async () => {
        const citation = `[${row.school}·${row.title}] ${row.answer}${row.source_url ? `\n官网原文：${row.source_url}` : ''}`;
        try {
          await navigator.clipboard.writeText(citation);
          showToast('已复制带官网链接的引用', 'success');
        } catch {
          showToast('复制失败，请手动复制', 'error');
        }
      });
      slot.querySelector('#inspJumpDiffBtn')?.addEventListener('click', () => {
        closeEvidenceInspector();
        bus.emit('navigate', {
          view: 'discover',
          tab: 'diff',
          questionNo: Number(row.question_no),
          schools: [row.school, peerRows[0]?.school || '清华大学', peerRows[1]?.school || '浙江大学'].filter((v, i, a) => v && a.indexOf(v) === i).slice(0, 3)
        });
      });
      slot.querySelector('#inspVoteUpBtn')?.addEventListener('click', async () => {
        const res = await submitVerification(row, 1);
        showToast(res.message, res.changed ? 'success' : 'info');
        renderBody();
      });
      slot.querySelector('#inspVoteDownBtn')?.addEventListener('click', async () => {
        const res = await submitVerification(row, -1);
        showToast(res.message, res.changed ? 'success' : 'info');
        renderBody();
      });
      return;
    }

    if (activeTab === 'spectrum') {
      slot.innerHTML = `
        <p class="caption-3">
          同一件事「<strong>${esc(row.title)}</strong>」还收录了 <strong class="tabular">${peerRows.length}</strong> 所其他学校的规定。点任意一所立即并排对照：
        </p>
        <p class="caption-5">
          来源等级（A/B/C/D）按出处类型判定，可信度分按官网权威度与时效计算，两者不是同一维度。
        </p>

        ${compareRow ? `
          <section class="surface-paper stack-sm">
            <div class="row-between">
              <strong class="title-4 text-accent">${esc(row.school)} vs ${esc(compareRow.school)}</strong>
              <button type="button" class="btn quiet sm" id="inspClearCmp">收起</button>
            </div>
            <div class="two-col-split">
              <div class="stack-xs">
                <strong class="caption-3 text-primary">${esc(row.school)}</strong>
                <p class="caption-4">${esc(smartExcerpt(row.answer, 140))}</p>
              </div>
              <div class="stack-xs">
                <strong class="caption-3 text-accent">${esc(compareRow.school)}</strong>
                <p class="caption-4">${esc(smartExcerpt(compareRow.answer, 140))}</p>
              </div>
            </div>
          </section>
        ` : ''}

        <div class="stack-xs">
          ${[row, ...peerRows.filter(p => String(p.id) !== String(row.id))].slice(0, 29).map(p => {
            const isCurrent = String(p.id) === String(row.id);
            const pg = normalizeGrade(p.effectiveGrade);
            return `
            <button type="button" class="switcher-school-btn ${compareRow?.id === p.id ? 'active' : ''}" ${isCurrent ? 'disabled' : `data-cmp-peer="${esc(p.id)}"`}>
              <div class="min-w-0 flex-1">
                <div class="row-sm">
                  <strong class="title-4">${esc(p.school)}</strong>
                  <span class="caption-5">${esc(p.city || '')}</span>
                  ${isCurrent ? '<span class="badge accent">当前查看</span>' : ''}
                </div>
                <div class="caption-5 truncate mt-xs">${esc(smartExcerpt(p.answer, 52))}</div>
              </div>
              <span class="caption-5 mono shrink-0" title="${esc(sourceGradeTitle(pg))}">来源 ${esc(pg)} · ${p.trustScore || 80} 分</span>
            </button>
          `;
          }).join('') || `<p class="body-6 muted">正在加载其他学校规定…</p>`}
        </div>
      `;

      slot.querySelector('#inspClearCmp')?.addEventListener('click', () => { compareRow = null; renderBody(); });
      slot.querySelectorAll('[data-cmp-peer]').forEach(btn => {
        btn.addEventListener('click', () => {
          compareRow = peerRows.find(p => String(p.id) === btn.getAttribute('data-cmp-peer')) || null;
          renderBody();
        });
      });
      return;
    }

    if (activeTab === 'history') {
      const years = timelineData?.yearGroups || [];
      slot.innerHTML = `
        <p class="caption-3">以下年份节点均来自各校实际公开文件的发布日期，绝不虚构历史版本。</p>
        <div class="stack-xs">
          ${years.slice(0, 8).map(g => `
            <div class="surface-flat stack-xs">
              <div class="row-between">
                <strong class="title-4 tabular">${esc(g.year)} 年</strong>
                <span class="caption-4">${g.count} 所学校</span>
              </div>
              <div class="caption-5">涉及学校：${esc(g.sampleSchools.join('、'))}</div>
            </div>
          `).join('') || `<p class="body-6 muted">暂无跨年度归档记录。</p>`}
        </div>

        <div class="row-between pt-sm border-t">
          <span class="caption-4">发现本校新学期规定有变化？</span>
          <button type="button" class="btn primary sm" id="inspCorrBtn">${iconSvg('flag', 'sm')} 提交纠错</button>
        </div>
      `;

      slot.querySelector('#inspCorrBtn')?.addEventListener('click', () => openCorrectionDialog(row));
    }
  };

  drawShell();
}
