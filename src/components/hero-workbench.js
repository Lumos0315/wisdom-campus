/* ==========================================================================
   WisdomCampus · 首页第 2 屏：同一问题，三所学校并排批注对照 (hero-workbench.js)
   - 移除仿 macOS 三圆点窗口栏与内部术语
   - 每校一列，荧光笔标关键差异 + 引文角标 ¹（悬停弹出官网原文 Hovercard）
   - 高频议题先用本地真实快照 0 延迟渲染，再后台刷新云端最新条款
   - 内置慢网超时保护，绝不无限停在骨架屏
   ========================================================================== */

import { appState, bus, esc } from '../lib/bus.js';
import { getWorkbenchSnapshot } from '../data/demo-snapshots.js';
import { fetchTopicSliceFast, loadAllHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import {
  extractDomain,
  renderAnnotatedSkeleton,
  renderCitationMarker,
  renderHighlightText,
  wireCitationHovercards
} from './annotation-ui.js';
import { openEvidenceInspector } from './inspector-drawer.js';

const WORKBENCH_TOPICS = [
  { no: 44, label: '四六级报名' },
  { no: 14, label: '转专业门槛' },
  { no: 42, label: '缓考申请' },
  { no: 125, label: '换宿舍流程' }
];

const FIXED_THREE_SCHOOLS = ['湖南文理学院', '清华大学', '浙江大学'];
const FALLBACK_SCHOOLS = ['北京大学', '复旦大学', '武汉大学', '华南农业大学'];

function extractKeyTrait(answer = '') {
  const txt = String(answer || '');
  const fee = txt.match(/(\d{2,3}\s*元|免费)/);
  if (fee) return `费用：${fee[1]}`;
  const gpa = txt.match(/(绩点|GPA|前\s*\d+%|成绩排名)[^，。；]{0,10}/i);
  if (gpa) return `门槛：${gpa[0]}`;
  const examDate = txt.match(/(笔试\s*\d+月\d+日|口试\s*\d+月\d+日|\d+月\d+日)/);
  if (examDate) return `节点：${examDate[1]}`;
  const time = txt.match(/(考前\s*\d+[^，。；]{0,6}|开学第[^，。；]{0,6}|\d+\s*个工作日)/);
  if (time) return `时限：${time[0]}`;
  const domain = txt.match(/([a-z0-9.-]+\.(?:edu|org|gov)\.cn)/i);
  if (domain) return `入口：${domain[1]}`;
  const portal = txt.match(/(教务系统|学生处|学工系统|宿管|医院证明|本科教学管理信息服务平台)/);
  if (portal) return `办理：${portal[1]}`;
  return '本校公开细则';
}

export function mountHeroWorkbench(container) {
  if (!container) return () => {};

  let activeNo = 44;
  let disposed = false;
  let loadingTimeout = null;
  let paintSeq = 0;

  const paint = (topicRows, topicObj, topicNo, seq) => {
    const rows = Array.isArray(topicRows) ? topicRows : [];
    const picked = [];
    const wantList = [...FIXED_THREE_SCHOOLS, ...FALLBACK_SCHOOLS];

    for (const name of wantList) {
      if (picked.length >= 3) break;
      const found = rows.find(r => r.school === name);
      if (found) picked.push(found);
    }
    for (const r of rows) {
      if (picked.length >= 3) break;
      if (!picked.some(x => x.school === r.school)) picked.push(r);
    }

    const uniqueSchoolCount = new Set(rows.map(r => r.school).filter(Boolean)).size;
    const countLabel = uniqueSchoolCount > 0 ? `${uniqueSchoolCount} 所高校` : '多所高校';

    container.innerHTML = `
      <section class="compare-trio-wrap" id="heroWorkbench" aria-label="同题三校规定对照">
        <div class="wc-section-head">
          <div>
            <span class="editorial-kicker"><span class="editorial-kicker-dot"></span>跨校并排批注</span>
            <h2 class="heading-2 mt-xs">同一件事，三所学校的规定差在哪</h2>
            <p class="body-6 muted mt-xs">悬停或点击句末的朱砂角标，直接预览学校官网原文片段。</p>
          </div>
          <div class="seg" role="tablist" aria-label="切换对照议题">
            ${WORKBENCH_TOPICS.map(t => `
              <button type="button"
                class="${t.no === topicNo ? 'on' : ''}"
                data-wb-topic="${t.no}"
                role="tab"
                aria-selected="${t.no === topicNo ? 'true' : 'false'}">
                ${esc(t.label)}
              </button>
            `).join('')}
          </div>
        </div>

        ${picked.length ? `
          <div class="compare-trio-grid">
            ${picked.map((row, idx) => {
              const host = extractDomain(row.source_url) || row.source_type || '学校公开通知';
              const trait = extractKeyTrait(row.answer);
              const lightColor = row.trafficLight?.color || 'green';
              const citeHtml = renderCitationMarker({
                index: idx + 1,
                cardId: `wb-cite-${topicNo}-${idx}`,
                school: row.school,
                title: row.title,
                domain: host,
                date: row.source_date || '近期核验',
                snippet: row.answer,
                sourceUrl: row.source_url,
                rowId: row.id
              });

              return `
                <article class="compare-trio-col" data-wb-inspect="${esc(row.id)}" tabindex="0">
                  <header class="row-between">
                    <div class="row-sm min-w-0">
                      <strong class="title-2 truncate">${esc(row.school)}</strong>
                      <span class="caption-5 shrink-0">${esc(row.city || '')}</span>
                    </div>
                    <span class="fresh-dot ${esc(lightColor)}">${esc(row.source_date || '近期核验')}</span>
                  </header>

                  <div class="compare-trait-line">${esc(trait)}</div>

                  <p class="wb-excerpt">
                    ${renderHighlightText(row.answer, { maxLen: 142 })}
                    ${citeHtml}
                  </p>

                  <footer class="row-between mt-auto pt-sm border-t">
                    <span class="caption-5 mono truncate" title="${esc(host)}">${esc(host)}</span>
                    <span class="caption-4 text-accent shrink-0">查看原文 ${iconSvg('arrow-right', 'sm')}</span>
                  </footer>
                </article>
              `;
            }).join('')}
          </div>
        ` : `
          <div class="wc-empty">
            <div class="wc-empty-art">${iconSvg('book-open', 'lg')}</div>
            <div class="stack-xs" style="max-width:420px;">
              <h3 class="title-2">「${esc(topicObj.label)}」暂未拉取到多校记录</h3>
              <p class="body-6 muted">网络可能出现波动，可稍后重试或切换其他议题。</p>
            </div>
            <button type="button" class="btn primary sm" id="wbEmptyRetryBtn">重新读取</button>
          </div>
        `}

        <div class="compare-trio-foot">
          <span class="caption-3">
            「${esc(topicObj.label)}」已收录 <strong>${esc(countLabel)}</strong> 的公开规定，点击任意一列可展开完整原文与历史记录。
          </span>
          <div class="row-wrap">
            <button type="button" class="btn ghost sm" id="wbOpenDiffBtn">
              ${iconSvg('layers', 'sm')} 逐条对比细节
            </button>
            <button type="button" class="btn primary sm" id="wbOpenMapBtn">
              ${iconSvg('map', 'sm')} 看全国分布地图
            </button>
          </div>
        </div>
      </section>
    `;

    wireCitationHovercards(container, {
      onActivate: ({ rowId }) => {
        const row = picked.find(r => String(r.id) === String(rowId));
        if (row) openEvidenceInspector(row);
      }
    });

    container.querySelector('#wbEmptyRetryBtn')?.addEventListener('click', async () => {
      await loadAllHandbookAnswers(true);
      render();
    });

    container.querySelectorAll('[data-wb-topic]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextNo = Number(btn.getAttribute('data-wb-topic'));
        if (nextNo === activeNo) return;
        activeNo = nextNo;
        // 立即同步选中态与 aria-selected，辅助技术无需等待异步重绘
        container.querySelectorAll('[data-wb-topic]').forEach(b => {
          const on = Number(b.getAttribute('data-wb-topic')) === activeNo;
          b.classList.toggle('on', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        render();
      });
    });

    container.querySelectorAll('[data-wb-inspect]').forEach(card => {
      const open = (e) => {
        if (e?.target?.closest?.('.wc-cite')) return;
        const id = card.getAttribute('data-wb-inspect');
        const row = picked.find(r => r.id === id);
        if (row) openEvidenceInspector(row);
      };
      card.addEventListener('click', open);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      });
    });

    container.querySelector('#wbOpenDiffBtn')?.addEventListener('click', () => {
      bus.emit('navigate', {
        view: 'discover',
        tab: 'diff',
        questionNo: topicNo,
        schools: picked.map(r => r.school)
      });
    });

    container.querySelector('#wbOpenMapBtn')?.addEventListener('click', () => {
      bus.emit('navigate', { view: 'discover', tab: 'map', query: String(topicNo) });
    });

    return seq;
  };

  const render = async () => {
    clearTimeout(loadingTimeout);
    const topicObj = WORKBENCH_TOPICS.find(t => t.no === activeNo) || WORKBENCH_TOPICS[0];

    if (appState.dbStatus === 'offline') {
      container.innerHTML = `
        <section class="compare-trio-wrap" id="heroWorkbench">
          <div class="wc-empty">
            <div class="wc-empty-art">${iconSvg('warning', 'lg')}</div>
            <div class="stack-xs" style="max-width:440px;">
              <h3 class="title-2">当前离线，暂不展示未缓存的跨校对照</h3>
              <p class="body-6 muted">为确保每一条规定都可追溯至学校官网，断网时不会展示编造内容。恢复网络后点击重试即可。</p>
            </div>
            <button type="button" class="btn primary sm" id="wbOfflineRetryBtn">重新连接</button>
          </div>
        </section>
      `;
      container.querySelector('#wbOfflineRetryBtn')?.addEventListener('click', async () => {
        await loadAllHandbookAnswers(true);
        render();
      });
      return;
    }

    const seq = ++paintSeq;
    const snapRows = getWorkbenchSnapshot(activeNo);
    if (snapRows) {
      // 本地真实快照 0 延迟渲染，后台继续拉取云端最新条款
      paint(snapRows, topicObj, activeNo, seq);
    } else if (appState.dbStatus === 'loading' && !container.querySelector('#heroWorkbench')) {
      container.innerHTML = `
        <section class="compare-trio-wrap" id="heroWorkbench" aria-label="同题三校规定对照">
          <div class="wc-section-head">
            <div>
              <h2 class="heading-2">同一件事，三所学校的规定怎么写</h2>
              <p class="body-6 muted mt-xs">正在读取公开规定，悬停或点击角标即可查看对应官网原文。</p>
            </div>
          </div>
          <div id="wbSkeletonHost">${renderAnnotatedSkeleton('compare')}</div>
        </section>
      `;

      // 超时保护：6 秒仍未返回则给出明确提示与重试按钮，防止无限骨架屏
      loadingTimeout = setTimeout(() => {
        if (disposed) return;
        const sk = container.querySelector('#wbSkeletonHost');
        if (sk && !container.querySelector('[data-wb-inspect]')) {
          sk.innerHTML = `
            <div class="wc-empty">
              <div class="wc-empty-art">${iconSvg('clock', 'lg')}</div>
              <div class="stack-xs" style="max-width:420px;">
                <h3 class="title-2">连接高校规定库偏慢</h3>
                <p class="body-6 muted">当前网络响应较慢，你可以点击重试，或直接在上方输入具体问题查询。</p>
              </div>
              <button type="button" class="btn primary sm" id="wbSlowRetryBtn">重新加载</button>
            </div>
          `;
          sk.querySelector('#wbSlowRetryBtn')?.addEventListener('click', async () => {
            await loadAllHandbookAnswers(true);
            render();
          });
        }
      }, 6000);
    }

    const topicRows = await fetchTopicSliceFast(activeNo);
    clearTimeout(loadingTimeout);
    if (disposed || !container.isConnected || seq !== paintSeq) return;

    if (Array.isArray(topicRows) && topicRows.length) {
      paint(topicRows, topicObj, activeNo, seq);
    } else if (!snapRows) {
      paint([], topicObj, activeNo, seq);
    }
  };

  const offReady = bus.on('db:ready', render);
  const offStatus = bus.on('db:status', (payload) => {
    if (payload?.status === 'offline') render();
  });
  const offSchool = bus.on('school:change', render);
  render();

  return () => {
    disposed = true;
    clearTimeout(loadingTimeout);
    offReady();
    offStatus();
    offSchool();
  };
}
