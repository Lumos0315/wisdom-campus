import { appState, bus, esc } from '../lib/bus.js';
import { downloadBlobFile, readLS, sanitizeFilename, writeLS } from '../lib/format-utils.js';
import { fetchSchoolRowsFast } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import {
  CALENDAR_EVENTS,
  POLICY_CALENDAR_STORAGE_KEY,
  buildPolicyCalendarIcs,
  buildSchoolPolicyCalendar,
  formatPolicyCalendarMarkdown
} from '../lib/policy-calendar-engine.js';
import { copyTextWithToast, openSheetDialog, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
import { openSchoolSwitcherDialog } from './school-switcher-opener.js';

const buildFilterTabs = () => [
  { id: 'all', label: `全部 ${CALENDAR_EVENTS.length} 项` },
  { id: 'upcoming', label: '本月紧迫' },
  { id: 'pending', label: '未核对' },
  { id: 'official', label: '仅官网直链' }
];

const GROUP_META = [
  { key: 'upcoming', title: '本月及下月紧迫必办', hint: '建议优先核查并导入手机日历' },
  { key: 'later', title: '本学年后续节点', hint: '提前了解门槛、避免临时凑材料' },
  { key: 'next-cycle', title: '下学年提前参考', hint: '跨年节点，已自动推算至下一周期' }
];

function readDoneMap() {
  const raw = readLS(POLICY_CALENDAR_STORAGE_KEY, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

function writeDoneIds(school, ids) {
  const map = readDoneMap();
  map[school] = Array.from(new Set((Array.isArray(ids) ? ids : []).map(String)));
  writeLS(POLICY_CALENDAR_STORAGE_KEY, map);
  bus.emit('profiles:change', { source: 'policy-calendar' });
}

export function openPolicyCalendarDialog({ initialSchool = '', focusMonth = 0 } = {}) {
  let activeSchool = String(initialSchool || appState.school || '湖南文理学院').trim() || '湖南文理学院';
  let curMonth = (Number(focusMonth) >= 1 && Number(focusMonth) <= 12) ? Math.floor(Number(focusMonth)) : (new Date().getMonth() + 1);
  let activeFilter = 'all';
  let rowsCache = [];
  let calendar = null;
  let loadSeq = 0;

  const bodyHtml = `
    <div class="pc-shell stack-md">
      <div class="pc-head-controls surface-paper">
        <div class="row-wrap">
          <button type="button" class="btn ghost sm" id="pcSchoolBtn">${iconSvg('map-pin', 'sm')} <span id="pcSchoolLabel">${esc(activeSchool)}</span></button>
          <label class="row-sm caption-4" for="pcMonthSelect">
            <span>参考月份</span>
            <select id="pcMonthSelect" class="field filter-select" aria-label="切换参考月份">
              ${Array.from({ length: 12 }, (_, i) => i + 1).map(m => `<option value="${m}" ${m === curMonth ? 'selected' : ''}>${m} 月</option>`).join('')}
            </select>
          </label>
        </div>
        <div class="row-wrap" role="group" aria-label="筛选政策节点">
          ${buildFilterTabs().map(t => `<button type="button" class="wc-filter-chip" data-pc-filter="${t.id}" aria-pressed="${t.id === 'all' ? 'true' : 'false'}">${esc(t.label)}</button>`).join('')}
        </div>
      </div>
      <div id="pcProgressSlot"></div>
      <div id="pcBodySlot" class="stack-md">
        <div class="surface-paper caption-4">正在拉取「${esc(activeSchool)}」官网条款并生成学年政策日历…</div>
      </div>
    </div>
  `;

  openSheetDialog({
    id: 'wcPolicyCalendarDialog',
    title: '高校学年政策日历 & 死线提醒',
    bodyHtml,
    footerHtml: `
      <form method="dialog"><button class="btn quiet sm" value="cancel">关闭</button></form>
      <button type="button" class="btn ghost sm" id="pcCopyUpcomingBtn" disabled>${iconSvg('copy', 'xs')} 复制本月提醒</button>
      <button type="button" class="btn ghost sm" id="pcExportMdBtn" disabled>${iconSvg('download', 'xs')} 下载清单 .md</button>
      <button type="button" class="btn primary sm" id="pcExportIcsBtn" disabled>${iconSvg('calendar', 'xs')} 导出全年日历 .ics</button>
    `,
    onMount(dlg) {
      const q = (sel) => dlg.querySelector(sel);
      const progressSlot = q('#pcProgressSlot');
      const bodySlot = q('#pcBodySlot');
      const exportIcsBtn = q('#pcExportIcsBtn');
      const exportMdBtn = q('#pcExportMdBtn');
      const copyUpcomingBtn = q('#pcCopyUpcomingBtn');

      const setActionsDisabled = (disabled) => {
        if (exportIcsBtn) exportIcsBtn.disabled = disabled;
        if (exportMdBtn) exportMdBtn.disabled = disabled;
        if (copyUpcomingBtn) copyUpcomingBtn.disabled = disabled;
      };

      const renderCalendar = () => {
        const doneIds = readDoneMap()[activeSchool] || [];
        calendar = buildSchoolPolicyCalendar({
          school: activeSchool,
          rows: rowsCache,
          currentMonth: curMonth,
          completedIds: doneIds
        });
        setActionsDisabled(false);

        if (progressSlot) {
          const nextPending = calendar.items.find(it => !it.done);
          progressSlot.innerHTML = `
            <div class="pc-progress-card surface-paper stack-xs">
              <div class="row-between">
                <div class="meta-line">
                  <strong class="title-4">${esc(calendar.school)} · 核对进度 ${calendar.doneCount}/${calendar.total}（${calendar.pct}%）</strong>
                  <span class="meta-sep">·</span>
                  <span class="caption-4 text-accent">紧迫必办 ${calendar.upcomingCount} 项</span>
                </div>
                <span class="caption-5 mono">官网直链 ${calendar.officialCount}/${calendar.total}（${calendar.officialRate}%）</span>
              </div>
              <div class="pc-progress-bar" aria-hidden="true"><div class="pc-progress-fill" style="width:${calendar.pct}%"></div></div>
              <div class="row-between pc-next-row">
                <span class="caption-5">${nextPending ? `下一待办：${esc(nextPending.windowLabel)} · ${esc(nextPending.title)}` : '全部政策节点已核对完成，可导出日历留档。'}</span>
                <span class="caption-5 mono">已覆盖 ${calendar.coveredCount}/${calendar.total} 项条文</span>
              </div>
            </div>
          `;
        }

        const filtered = calendar.items.filter(it => {
          if (activeFilter === 'upcoming') return it.phase === 'upcoming';
          if (activeFilter === 'pending') return !it.done;
          if (activeFilter === 'official') return it.hasOfficialLink;
          return true;
        });

        if (!filtered.length) {
          bodySlot.innerHTML = `<div class="surface-paper caption-4">当前筛选条件下暂无政策节点，可切回「全部 ${CALENDAR_EVENTS.length} 项」查看完整学年日历。</div>`;
          return;
        }

        const sectionsHtml = GROUP_META.map(g => {
          const list = filtered.filter(it => it.phase === g.key);
          if (!list.length) return '';
          return `
            <section class="stack-xs">
              <div class="pc-group-title row-between">
                <strong class="title-4">${esc(g.title)}（${list.length}）</strong>
                <span class="caption-5">${esc(g.hint)}</span>
              </div>
              <div class="pc-event-list">
                ${list.map(it => {
                  const badgeCls = it.priority === 'critical' ? 'is-blocker' : (it.priority === 'high' ? 'is-warn' : 'is-pass');
                  const pills = [];
                  if (it.deadlines?.length) pills.push(`<span class="pc-signal-pill">${iconSvg('clock', 'xs')} ${esc(it.deadlines[0])}</span>`);
                  if (it.offices?.length) pills.push(`<span class="pc-signal-pill">${esc(it.offices[0])}</span>`);
                  if (it.risks?.length) pills.push(`<span class="pc-signal-pill is-risk">${iconSvg('warning', 'xs')} ${esc(it.risks[0])}</span>`);
                  return `
                    <article class="pc-event-card ${it.phase === 'upcoming' ? 'is-upcoming' : ''} ${it.done ? 'is-done' : ''} ${it.covered ? '' : 'is-missing'}">
                      <div class="row-between">
                        <label class="pc-event-check">
                          <input type="checkbox" data-pc-done="${esc(it.id)}" ${it.done ? 'checked' : ''}>
                          <span class="caption-5 mono text-accent">${esc(it.windowLabel)}</span>
                          <strong class="title-4">${esc(it.title)}</strong>
                        </label>
                        <div class="row-sm shrink-0">
                          <span class="sim-pill ${badgeCls}">${esc(it.priorityLabel)}</span>
                          ${it.covered ? `<span class="badge grade-${esc(String(it.grade || 'b').toLowerCase())}">${esc(it.grade)} 级</span>` : `<span class="badge">暂未收录</span>`}
                        </div>
                      </div>
                      <p class="caption-4 muted">${esc(it.summary)}</p>
                      ${pills.length ? `<div class="pc-signal-row">${pills.join('')}</div>` : ''}
                      <div class="row-between pt-xs border-t">
                        <span class="caption-5 mono truncate">${esc(it.domain ? `${it.domain}${it.sourceDate ? ` · ${it.sourceDate}` : ''}` : '不拼凑外校条款')}</span>
                        <div class="row-sm shrink-0">
                          ${it.row ? `<button type="button" class="btn link caption-5" data-pc-inspect="${esc(it.id)}">查看原文</button>` : ''}
                          ${it.row ? `<button type="button" class="btn link caption-5" data-pc-kit="${esc(it.id)}">办事包</button>` : ''}
                          ${it.simId ? `<button type="button" class="btn link caption-5" data-pc-sim="${esc(it.simId)}">沙盘</button>` : ''}
                        </div>
                      </div>
                    </article>
                  `;
                }).join('')}
              </div>
            </section>
          `;
        }).join('');

        bodySlot.innerHTML = sectionsHtml;

        bodySlot.querySelectorAll('[data-pc-done]').forEach(cb => {
          cb.addEventListener('change', () => {
            const id = cb.getAttribute('data-pc-done');
            const cur = new Set(readDoneMap()[activeSchool] || []);
            if (cb.checked) cur.add(id);
            else cur.delete(id);
            writeDoneIds(activeSchool, Array.from(cur));
            renderCalendar();
          });
        });
        bodySlot.querySelectorAll('[data-pc-inspect]').forEach(btn => {
          btn.addEventListener('click', () => {
            const hit = calendar?.items.find(x => x.id === btn.getAttribute('data-pc-inspect'))?.row;
            if (hit) openEvidenceInspector(hit);
          });
        });
        bodySlot.querySelectorAll('[data-pc-kit]').forEach(btn => {
          btn.addEventListener('click', async () => {
            const it = calendar?.items.find(x => x.id === btn.getAttribute('data-pc-kit'));
            if (!it?.row) return;
            try {
              const { openActionKitDialog } = await import('./action-kit.js');
              openActionKitDialog({ school: activeSchool, topicLabel: it.title, query: `${activeSchool} ${it.query}`, leadText: it.row.answer || '', row: it.row });
            } catch { showToast('办事包模块加载失败，请检查网络后重试', 'error'); }
          });
        });
        bodySlot.querySelectorAll('[data-pc-sim]').forEach(btn => {
          btn.addEventListener('click', async () => {
            try {
              const { openPolicySimulatorDialog } = await import('./policy-simulator.js');
              dlg.close();
              openPolicySimulatorDialog({ initialSchool: activeSchool, initialScenario: btn.getAttribute('data-pc-sim') });
            } catch { showToast('政策沙盘模块加载失败，请检查网络后重试', 'error'); }
          });
        });
      };

      const loadSchoolRows = async () => {
        const seq = ++loadSeq;
        setActionsDisabled(true);
        if (q('#pcSchoolLabel')) q('#pcSchoolLabel').textContent = activeSchool;
        bodySlot.innerHTML = `<div class="surface-paper caption-4">正在拉取「${esc(activeSchool)}」官网条款并生成学年政策日历…</div>`;
        try {
          const rows = await fetchSchoolRowsFast(activeSchool);
          if (seq !== loadSeq || !dlg.isConnected) return;
          rowsCache = Array.isArray(rows) ? rows : [];
          renderCalendar();
        } catch {
          if (seq !== loadSeq || !dlg.isConnected) return;
          rowsCache = [];
          renderCalendar();
          showToast('联网获取条款失败，已按诚实留白模式展示学年节点框架', 'warning', 3200);
        }
      };

      q('#pcSchoolBtn')?.addEventListener('click', () => {
        openSchoolSwitcherDialog((picked) => {
          if (!picked || picked === activeSchool) return;
          activeSchool = picked;
          loadSchoolRows();
        });
      });
      q('#pcMonthSelect')?.addEventListener('change', (e) => {
        curMonth = Number(e.target.value) || curMonth;
        renderCalendar();
      });
      dlg.querySelectorAll('[data-pc-filter]').forEach(btn => {
        btn.addEventListener('click', () => {
          activeFilter = btn.getAttribute('data-pc-filter') || 'all';
          dlg.querySelectorAll('[data-pc-filter]').forEach(b => {
            b.setAttribute('aria-pressed', b.getAttribute('data-pc-filter') === activeFilter ? 'true' : 'false');
          });
          renderCalendar();
        });
      });
      exportIcsBtn?.addEventListener('click', () => {
        if (!calendar) return;
        const { content, eventCount } = buildPolicyCalendarIcs(calendar, { onlyPending: false });
        if (!eventCount) { showToast('暂无可导出的日历节点', 'warning'); return; }
        const fname = `${sanitizeFilename(`${calendar.school}-学年政策日历`)}.ics`;
        if (downloadBlobFile(fname, content, 'text/calendar;charset=utf-8')) {
          showToast(`已导出 ${eventCount} 个政策提醒节点（含提前 3 天通知）`, 'success', 3500);
        }
      });
      exportMdBtn?.addEventListener('click', () => {
        if (!calendar) return;
        const md = formatPolicyCalendarMarkdown(calendar);
        if (!md) return;
        const fname = `${sanitizeFilename(`${calendar.school}-学年政策日历`)}.md`;
        if (downloadBlobFile(fname, md, 'text/markdown;charset=utf-8')) {
          showToast(`已下载 ${fname}`, 'success', 2600);
        }
      });
      copyUpcomingBtn?.addEventListener('click', async () => {
        if (!calendar) return;
        const upcoming = calendar.items.filter(it => it.phase === 'upcoming');
        const list = upcoming.length ? upcoming : calendar.items.slice(0, 3);
        const text = [
          `【${calendar.school} · ${calendar.currentMonth}月校规节点提醒】`,
          ...list.map((it, idx) => {
            const safeUrl = /^https?:\/\//i.test(String(it.sourceUrl || '').trim()) ? String(it.sourceUrl).trim() : '';
            return `${idx + 1}. ${it.windowLabel} · ${it.title}${it.deadlines?.[0] ? `（${it.deadlines[0]}）` : ''}${safeUrl ? ` ${safeUrl}` : ''}`;
          })
        ].join('\n');
        await copyTextWithToast(text, '已复制本月紧迫节点提醒', '复制失败，请手动导出 .md');
      });
      dlg.addEventListener('close', () => { loadSeq += 1; }, { once: true });

      loadSchoolRows();
    }
  });
}
