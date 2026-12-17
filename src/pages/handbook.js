/* ==========================================================================
   WisdomCampus · 政策手册与 4 个 AI 专项工具 (handbook.js)
   - 桌面端左侧固定目录栏 + 右侧卡片网格；移动端目录转为横向滚动条
   - 融合 v9.3 服务端分页 (fetchHandbookPage) + 轻量分类计数 (fetchCategoryCounts)
     + 247 条通用手册目录独立 Tab + 「展开其余 N 类」动态展开
   - 修复服务端分页下「全部」计数错显示为已加载条数的 Bug
   ========================================================================== */

import { renderEvidenceCardHtml, wireEvidenceCards } from '../components/evidence-card.js';
import { openSheetDialog, renderEmptyState, renderSkeletonCards, showToast } from '../components/feedback.js';
import { renderNLFilterBar } from '../components/nl-filter.js';
import { openSchoolSwitcherDialog } from '../components/school-switcher.js';
import { fmtCount, getMetrics } from '../data/metrics.js';
import { appState, bus, esc } from '../lib/bus.js';
import {
  applyNaturalFilters,
  currentSemesterStart,
  fetchCategoryCounts,
  fetchHandbookPage,
  getActiveAnswers,
  getCategoryByNo,
  getLocalGenericCatalog,
  getSeedRows,
  loadAllHandbookAnswers,
  searchHandbookAnswers
} from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { scrollToTopInstant, syncSegmentedIndicator } from '../lib/master-ux.js';
import { staggerCards } from '../lib/motion.js';

const AI_TOOLS = [
  {
    id: 'feynman',
    name: '费曼镜子',
    track: 'study',
    trackLabel: '学业科研',
    icon: 'sparkles',
    tagline: '用自己的话讲清一个概念，AI 专挑跳步和模糊处追问，帮你定位真正没懂的地方。',
    method: '先用大白话复述核心定义与推导过程，不要用“显然”“就是”跳过关键前提。',
    prompts: [
      '条件概率就是一件事发生后另一件事发生的概率，所以直接用两个概率相除。',
      '边际效用递减说明东西越多越不值钱，所以商家一定会降价。'
    ],
    systemPrompt: '你是“费曼镜子”学习教练。学生会用自己的话解释一个概念。请严格用中文分三点回复：1) 肯定讲对的部分（1句）；2) 指出 1–2 处跳步、混淆或边界遗漏；3) 提出 2 个具体的追问让学生自测。总字数控制在 220 字内，不直接背教科书定义。'
  },
  {
    id: 'mistake-gene',
    name: '错题基因库',
    track: 'study',
    trackLabel: '学业科研',
    icon: 'fingerprint',
    tagline: '不只抄错题，从你的错误思路里提取反复触发的思维惯性与考前防漏检动作。',
    method: '写清题干考点、当时怎么想错的、正确判断缺少了什么条件。',
    prompts: [
      '高数求极限题每次直接洛必达，忘了先检查是不是 0/0 型以及定义域。',
      '物理受力分析总漏掉静摩擦力方向，习惯默认和运动方向相反。'
    ],
    systemPrompt: '你是“错题基因诊断教练”。根据学生提供的错题与错误思路，严格用中文分三点输出：1) 思维惯性命名（一句话概括根因）；2) 触发警报词（看到哪类题干字眼必须停顿）；3) 考前 3 步防漏检清单。字数控制在 240 字内，结合学生具体题干，禁止套话。'
  },
  {
    id: 'paper-debate',
    name: '论文读后即辩',
    track: 'study',
    trackLabel: '学业科研',
    icon: 'book-open',
    tagline: '像一位挑剔但友善的审稿人，帮你在组会或开题前核验论文主张与证据是否咬合。',
    method: '写下论文的核心结论、研究方法和数据来源，AI 会提出反例与替代解释。',
    prompts: [
      '这篇论文对 180 名大学生做了一次横断面问卷，证明刷短视频导致睡眠焦虑。',
      '我们对比了新算法与旧基线在 1 个公开数据集上的准确率，提升了 1.8%，证明方法更优。'
    ],
    systemPrompt: '你是严苛但友善的学术审稿人。针对用户提交的论文主张与方法，严格用中文给出：1) 证据链最脆弱的一环（区分相关/因果、样本偏差或消融缺失）；2) 一个合理的替代解释；3) 2 个组会或答辩时最可能被追问的问题。总字数 240 字内，紧密贴合原文内容。'
  },
  {
    id: 'appeal-helper',
    name: '校园申请与申诉助手',
    track: 'life',
    trackLabel: '校园生活',
    icon: 'flag',
    tagline: '帮你分清普通申请与正式申诉，梳理事实与证明材料，生成清晰克制的书面草稿。',
    method: '写明时间、涉及部门、具体诉求与手头已有材料（不要填写真实身份证号或手机号）。',
    prompts: [
      '因为突发急性肠胃炎错过期末实验课，有校医院病历，想向学院申请补做或缓考。',
      '选修课成绩登分比平时分加期末分低了 15 分，想向教务办申请复核试卷。'
    ],
    systemPrompt: '你是高校事务写作助手。针对学生的具体情境，严格用中文输出：1) 事项性质判断（普通申请 vs 正式申诉）及对应受理部门建议；2) 需要附带的 2–3 项客观材料清单；3) 一份事实清楚、语气礼貌克制的书面草稿（用 [占位符] 代替隐私信息）。提醒以本校教务/学生处最新细则为准。'
  }
];

function getClientDeviceId() {
  const key = 'wc-device-id-v9';
  try {
    let id = localStorage.getItem(key);
    if (!id) {
      id = 'wc-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return 'wc-ephemeral';
  }
}

async function invokeToolAiStream(tool, userInput, { onDelta, externalSignal } = {}) {
  const proxyUrl = (typeof window !== 'undefined' && window.WC_AI_PROXY_URL) ? String(window.WC_AI_PROXY_URL).trim() : '';
  if (!proxyUrl) return { ok: false, reason: 'unconfigured', message: 'AI 服务暂未配置。' };

  const schoolHint = appState.school ? `（当前关注高校：${appState.school}）` : '';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 26000);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener?.('abort', onExternalAbort, { once: true });

  try {
    const res = await fetch(proxyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-wc-device': getClientDeviceId() },
      body: JSON.stringify({
        model: 'glm-4-flash',
        temperature: 0.45,
        max_tokens: 900,
        stream: true,
        messages: [
          { role: 'system', content: tool.systemPrompt },
          { role: 'user', content: `${userInput}${schoolHint}` }
        ]
      }),
      signal: controller.signal
    });

    if (res.status === 429) {
      clearTimeout(timer);
      return { ok: false, status: 429, reason: 'rate_limit', message: '今天的 AI 使用次数已经用完，请明天再来。站内公开条款仍可无限次免费查询。' };
    }
    if (!res.ok) {
      clearTimeout(timer);
      let serverMsg = 'AI 服务暂时繁忙，请稍后再试。';
      try {
        const errJson = await res.json();
        if (errJson?.error && typeof errJson.error === 'string') serverMsg = errJson.error;
      } catch {}
      return { ok: false, status: res.status, reason: 'http_error', message: serverMsg };
    }

    const ct = String(res.headers.get('content-type') || '').toLowerCase();
    // 兼容非流式 JSON 响应
    if (!ct.includes('text/event-stream') || !res.body?.getReader) {
      clearTimeout(timer);
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content?.trim() || '';
      if (!content) return { ok: false, reason: 'empty', message: 'AI 暂未返回有效内容，请调整描述后重试。' };
      onDelta?.(content);
      return { ok: true, content, streamed: false, model: data?.model || 'glm-4-flash' };
    }

    // 真 SSE 流式逐字解析（1 秒出首字，实时回调更新 UI）
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let fullText = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload);
          const delta = parsed?.choices?.[0]?.delta?.content ?? parsed?.choices?.[0]?.message?.content ?? '';
          if (delta) {
            fullText += delta;
            onDelta?.(fullText);
          }
        } catch {}
      }
    }
    clearTimeout(timer);
    if (!fullText.trim()) {
      return { ok: false, reason: 'empty', message: 'AI 暂未返回有效内容，请调整描述后重试。' };
    }
    return { ok: true, content: fullText.trim(), streamed: true, model: 'glm-4-flash' };
  } catch (err) {
    clearTimeout(timer);
    const abortedByUser = Boolean(externalSignal?.aborted);
    if (abortedByUser) return { ok: false, reason: 'user_cancelled', message: '已停止生成。' };
    const isAbort = err && err.name === 'AbortError';
    return {
      ok: false,
      reason: isAbort ? 'timeout' : 'network',
      message: isAbort ? 'AI 响应超时，请稍后再试。' : '当前网络环境暂无法连接 AI 服务，请稍后重试。'
    };
  } finally {
    externalSignal?.removeEventListener?.('abort', onExternalAbort);
  }
}

export function renderHandbookPage(host, routeParams = {}) {
  let subTab = routeParams.subTab || 'answers'; // 'answers' | 'catalog' | 'tools'
  let searchQ = routeParams.q || '';
  let activeCategory = routeParams.category || 'ALL';
  let pageSize = 18;
  let catExpanded = false;
  let activeToolTrack = 'all';

  const getHeaderMetaText = () => {
    const m = getMetrics();
    const schoolStr = appState.school || (m.totalSchools ? `全国 ${m.totalSchools} 所高校` : '全部高校');
    const topicStr = m.totalTopics ? `收录 ${fmtCount(m.totalTopics)} 个常见校园议题` : '正在同步议题目录';
    return { schoolStr, topicStr, toolCount: AI_TOOLS.length };
  };

  const initMeta = getHeaderMetaText();

  host.innerHTML = `
    <div class="wc-page page-enter page-shell-pad">
      <div class="wc-container stack-lg">
        <header class="row-end">
          <div>
            <span class="editorial-kicker"><span class="editorial-kicker-dot"></span>高校政策手册与学习工具</span>
            <h1 class="heading-2 mt-xs">政策手册与 ${initMeta.toolCount} 个 AI 工具</h1>
            <p class="body-6 muted mt-xs">
              当前范围：<strong id="hbSchoolLabel" class="text-primary">${esc(initMeta.schoolStr)}</strong> · <span id="hbTopicMeta">${esc(initMeta.topicStr)}</span>
            </p>
            <p class="caption-5 mt-xs">
              口径说明：<strong>来源等级</strong>（来源 A/B/C/D）按出处类型划分，<strong>可信度分</strong>按官网权威度与时效综合计算，两者不是同一维度。
            </p>
          </div>
          <div class="row-wrap">
            <button type="button" class="btn ghost sm" id="hbSwitchSchoolBtn">${iconSvg('map-pin', 'sm')} 切换学校</button>
            <button type="button" class="btn primary sm" id="hbExportPdfBtn">${iconSvg('file-pdf', 'sm')} 导出新生入学包 PDF</button>
          </div>
        </header>

        <div id="hbPdfProgress" class="pdf-progress" hidden role="status" aria-live="polite">
          <div class="pdf-progress-head">
            <span id="hbPdfProgressText">正在生成新生入学包 PDF…</span>
            <span id="hbPdfProgressPct" class="mono">0%</span>
          </div>
          <div class="pdf-progress-track"><div class="pdf-progress-fill" id="hbPdfProgressFill"></div></div>
        </div>

        <div class="seg" id="hbTabSeg" role="tablist" aria-label="手册与工具切换">
          <button type="button" class="${subTab === 'answers' ? 'on' : ''}" data-hb-tab="answers" role="tab">全部公开规定</button>
          <button type="button" class="${subTab === 'catalog' ? 'on' : ''}" data-hb-tab="catalog" role="tab">247 条通用目录</button>
          <button type="button" class="${subTab === 'tools' ? 'on' : ''}" data-hb-tab="tools" role="tab">${initMeta.toolCount} 个 AI 工具</button>
        </div>

        <div id="hbContentSlot"></div>
      </div>
    </div>
  `;

  const contentSlot = host.querySelector('#hbContentSlot');
  const schoolLabel = host.querySelector('#hbSchoolLabel');
  const topicMetaEl = host.querySelector('#hbTopicMeta');
  const tabSeg = host.querySelector('#hbTabSeg');

  const syncHeaderMeta = () => {
    const info = getHeaderMetaText();
    if (schoolLabel) schoolLabel.textContent = info.schoolStr;
    if (topicMetaEl) topicMetaEl.textContent = info.topicStr;
  };

  const renderAnswersTab = async () => {
    contentSlot.innerHTML = `
      <div class="handbook-shell">
        <aside class="handbook-sidebar" aria-label="按分类浏览">
          <div class="caption-5 hb-sidebar-title">分类目录</div>
          <nav class="hb-cat-list" id="hbCatRow"></nav>
        </aside>

        <div class="stack-md min-w-0">
          <div class="wc-card stack-sm">
            <div class="row-wrap">
              <input type="search" id="hbSearchInput" class="field flex-1" style="min-width:200px;" value="${esc(searchQ)}" placeholder="搜关键词、标题或学校，例如：补考、转专业、宿舍、清华大学">
              <button type="button" class="btn ghost sm" id="hbResetBtn">重置</button>
            </div>
            <div id="hbNlFilterSlot"></div>
          </div>

          <div class="caption-4" id="hbResultCount">正在读取公开规定…</div>
          <div id="hbListSlot"></div>
          <div class="row" style="justify-content:center;" id="hbMoreWrap"></div>
        </div>
      </div>
    `;

    const inputEl = contentSlot.querySelector('#hbSearchInput');
    const listSlot = contentSlot.querySelector('#hbListSlot');
    const countEl = contentSlot.querySelector('#hbResultCount');
    const catRow = contentSlot.querySelector('#hbCatRow');
    const moreWrap = contentSlot.querySelector('#hbMoreWrap');

    const categoryNosFor = (category) => {
      const seeds = getSeedRows();
      const nos = [];
      seeds.forEach((s, idx) => {
        const cat = (s.tags && (s.tags[2] || s.tags[1])) || '校园通用';
        if (cat === category) nos.push(idx + 1);
      });
      return nos;
    };

    let serverRows = [];
    let renderSeq = 0;
    let loadingTimer = 0;

    const refreshList = async (append = false) => {
      const seq = ++renderSeq;
      const filters = appState.filters || {};
      const needsFullLoad = Boolean(filters.officialOnly || filters.crossVerifiedOnly);
      const catNos = activeCategory === 'ALL' ? null : categoryNosFor(activeCategory);
      let serverPaged = false;
      let rows = [];
      let total = 0;

      // 加载保护：请求返回前保留上一次列表并轻微降透明度；若上一次是空状态，则先撤掉「0 条 / 没有匹配」改为加载态
      clearTimeout(loadingTimer);
      if (!append) {
        const prevGrid = listSlot.querySelector('.handbook-grid');
        if (prevGrid) {
          prevGrid.style.opacity = '0.55';
        } else if (listSlot.querySelector('.wc-empty')) {
          listSlot.innerHTML = '';
        }
        if (!listSlot.querySelector('.ev-card')) {
          countEl.textContent = '正在更新筛选结果…';
          catRow.querySelectorAll('.hb-cat-item .tabular').forEach(el => { el.textContent = '…'; });
          loadingTimer = setTimeout(() => {
            if (seq === renderSeq && !listSlot.querySelector('.ev-card')) listSlot.innerHTML = renderSkeletonCards(4);
          }, 150);
        }
      }

      if (!needsFullLoad) {
        const page = await fetchHandbookPage({
          school: appState.school,
          keyword: searchQ,
          categoryNos: catNos,
          gradeAB: Boolean(filters.gradeABOnly),
          hasLink: Boolean(filters.hasLinkOnly),
          semesterOnly: Boolean(filters.semesterOnly),
          offset: append ? serverRows.length : 0,
          limit: 18
        });
        if (!page.error) {
          rows = append ? [...serverRows, ...page.rows] : page.rows;
          total = page.total;
          serverPaged = true;
        }
      }

      if (!serverPaged) {
        serverRows = [];
        if (searchQ.trim()) {
          rows = await searchHandbookAnswers(searchQ, { school: appState.school, filters, limit: 200 });
        } else {
          rows = applyNaturalFilters(await getActiveAnswers(appState.school), filters);
        }
        if (activeCategory !== 'ALL') {
          rows = rows.filter(r => (String(r.category || '').trim() || '未分类') === activeCategory);
        }
        total = rows.length;
      }

      if (seq !== renderSeq) return;
      clearTimeout(loadingTimer);
      listSlot.style.opacity = '';
      if (serverPaged) serverRows = rows;

      // 分类计数：服务端分页时用轻量 RPC，避免为了统计再下载整张 4 万行表
      const exactCounts = serverPaged
        && !searchQ.trim()
        && !filters.officialOnly && !filters.crossVerifiedOnly
        && !filters.gradeABOnly && !filters.hasLinkOnly && !filters.semesterOnly;
      let catCounts = new Map();
      let allCatTotal = total;
      if (exactCounts) {
        const counts = await fetchCategoryCounts(appState.school);
        if (counts && counts.size) {
          let sum = 0;
          counts.forEach((n, no) => {
            const cat = getCategoryByNo(no);
            catCounts.set(cat, (catCounts.get(cat) || 0) + n);
            sum += n;
          });
          if (sum > 0) allCatTotal = sum;
        }
      }
      if (!catCounts.size) {
        rows.forEach(r => {
          const key = String(r.category || '').trim() || '未分类';
          catCounts.set(key, (catCounts.get(key) || 0) + 1);
        });
      }
      if (seq !== renderSeq) return;

      const catPool = serverPaged
        ? Array.from(new Set(getSeedRows().map(s => (s.tags && (s.tags[2] || s.tags[1])) || '校园通用')))
        : Array.from(catCounts.keys());
      const sortedCats = catPool.map(c => [c, catCounts.get(c) || 0]).sort((a, b) => b[1] - a[1]);
      const visibleCats = catExpanded ? sortedCats : sortedCats.slice(0, 10);
      const hiddenCats = catExpanded ? [] : sortedCats.slice(10);
      const otherTotal = hiddenCats.reduce((sum, [, n]) => sum + n, 0);

      if (exactCounts && activeCategory !== 'ALL' && !catCounts.has(activeCategory)) {
        activeCategory = 'ALL';
      }

      // 修复 Bug 3：顶部「全部」始终显示真实总条数，不再错显成当前页 18 条
      const allBadgeNum = exactCounts ? allCatTotal : total;
      catRow.innerHTML = `
        <button type="button" class="hb-cat-item ${activeCategory === 'ALL' ? 'is-active' : ''}" data-hb-cat="ALL">
          <span>全部</span><span class="caption-5 tabular">${allBadgeNum.toLocaleString('zh-CN')}</span>
        </button>
        ${visibleCats.map(([c, n]) => `
          <button type="button" class="hb-cat-item ${activeCategory === c ? 'is-active' : ''}" data-hb-cat="${esc(c)}">
            <span class="truncate">${esc(c)}</span>
            ${exactCounts || !serverPaged ? `<span class="caption-5 tabular">${n.toLocaleString('zh-CN')}</span>` : ''}
          </button>
        `).join('')}
        ${hiddenCats.length ? `
          <button type="button" class="hb-cat-item" data-hb-cat-expand="1" title="${esc(hiddenCats.map(([c, n]) => `${c} ${n}`).join('、'))}">
            <span class="text-accent">展开其余 ${hiddenCats.length} 类</span>
            ${exactCounts || !serverPaged ? `<span class="caption-5 tabular">${otherTotal.toLocaleString('zh-CN')}</span>` : ''}
          </button>
        ` : ''}
        ${catExpanded && sortedCats.length > 10 ? `
          <button type="button" class="hb-cat-item" data-hb-cat-collapse="1">
            <span class="muted">收起分类</span>
          </button>
        ` : ''}
      `;

      catRow.querySelectorAll('[data-hb-cat]').forEach(btn => {
        btn.addEventListener('click', () => {
          activeCategory = btn.getAttribute('data-hb-cat');
          pageSize = 18;
          refreshList();
        });
      });
      catRow.querySelector('[data-hb-cat-expand]')?.addEventListener('click', () => {
        catExpanded = true;
        refreshList();
      });
      catRow.querySelector('[data-hb-cat-collapse]')?.addEventListener('click', () => {
        catExpanded = false;
        refreshList();
      });

      const visible = serverPaged
        ? rows
        : (activeCategory === 'ALL'
          ? rows
          : rows.filter(r => (String(r.category || '').trim() || '未分类') === activeCategory));

      const filterHint = filters.semesterOnly
        ? ` · 已筛选：只看本学期（来源日期 ≥ ${currentSemesterStart()}）`
        : '';
      countEl.innerHTML = serverPaged
        ? `找到 <strong class="tabular">${total.toLocaleString('zh-CN')}</strong> 条公开规定（已加载 <span class="tabular">${rows.length}</span> 条）${filterHint}`
        : `找到 <strong class="tabular">${visible.length.toLocaleString('zh-CN')}</strong> 条公开规定（当前展示前 <span class="tabular">${Math.min(pageSize, visible.length)}</span> 条）${filterHint}`;

      if (!visible.length) {
        if (appState.dbStatus === 'offline') {
          const generic = getLocalGenericCatalog().slice(0, 12);
          const m = getMetrics();
          listSlot.innerHTML = `
            <div class="offline-banner">
              <div>
                <strong class="title-4 text-danger">当前离线（不编造单校规定）</strong>
                <p class="caption-4 mt-xs">以下仅展示内置的 ${m.catalogTopics} 篇通用参考目录；联网后点击重试即可恢复各校官网规定。</p>
              </div>
              <button type="button" class="btn primary sm" id="hbRetryCloudBtn">重新连接</button>
            </div>
            <div class="handbook-grid mt-md">
              ${generic.map(g => `
                <article class="ev-card">
                  <div class="meta-line">
                    <span class="badge">通用参考</span>
                    <span>非单校官网</span>
                  </div>
                  <h3 class="ev-card-title title-2">${esc(g.title)}</h3>
                  <p class="ev-card-body">${esc(g.answer.slice(0, 160))}…</p>
                  <p class="ev-card-caveat">${esc(g.caveat)}</p>
                </article>
              `).join('')}
            </div>
          `;
          listSlot.querySelector('#hbRetryCloudBtn')?.addEventListener('click', async () => {
            await loadAllHandbookAnswers(true);
            refreshList();
          });
          moreWrap.innerHTML = '';
          return;
        }
        listSlot.innerHTML = renderEmptyState({
          icon: 'book-open',
          title: '没有匹配的政策条目',
          desc: '放宽筛选条件，或切回「全部高校」查看更多学校的公开规定。',
          actionLabel: '重置筛选',
          actionId: 'hbEmptyResetBtn'
        });
        listSlot.querySelector('#hbEmptyResetBtn')?.addEventListener('click', () => {
          searchQ = '';
          activeCategory = 'ALL';
          Object.keys(appState.filters).forEach(k => { appState.filters[k] = false; });
          bus.emit('filters:change', { ...appState.filters });
          inputEl.value = '';
          refreshList();
        });
        moreWrap.innerHTML = '';
        return;
      }

      const slice = serverPaged ? rows : visible.slice(0, pageSize);
      listSlot.innerHTML = `<div class="handbook-grid">${slice.map(r => renderEvidenceCardHtml(r, { compact: true })).join('')}</div>`;
      wireEvidenceCards(listSlot, slice);
      staggerCards(listSlot, '.ev-card');

      const remaining = serverPaged ? Math.max(0, total - rows.length) : Math.max(0, visible.length - pageSize);
      if (remaining > 0) {
        moreWrap.innerHTML = `<button type="button" class="btn ghost sm" id="hbLoadMoreBtn">再加载 18 条（还剩 ${remaining.toLocaleString('zh-CN')} 条）</button>`;
        moreWrap.querySelector('#hbLoadMoreBtn').addEventListener('click', () => {
          if (serverPaged) {
            refreshList(true);
          } else {
            pageSize += 18;
            refreshList();
          }
        });
      } else {
        moreWrap.innerHTML = '';
      }
    };

    renderNLFilterBar(contentSlot.querySelector('#hbNlFilterSlot'), () => {
      // 手册页内切换筛选时路由始终锁定在 #handbook，不被其它页面状态改写
      try {
        if (!window.location.hash.startsWith('#handbook')) {
          history.replaceState(null, '', '#handbook');
        }
      } catch {}
      pageSize = 18;
      refreshList();
    });

    let debounce = 0;
    inputEl.addEventListener('input', () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => { searchQ = inputEl.value; pageSize = 18; refreshList(); }, 180);
    });
    contentSlot.querySelector('#hbResetBtn').addEventListener('click', () => {
      // 一键重置关键词、分类与全部筛选条件（与筛选栏「清除」统一）
      searchQ = '';
      activeCategory = 'ALL';
      inputEl.value = '';
      pageSize = 18;
      Object.keys(appState.filters).forEach(k => { appState.filters[k] = false; });
      bus.emit('filters:change', { ...appState.filters });
      refreshList();
    });

    await refreshList();
  };

  /* 247 条通用手册目录独立浏览入口（明确标注非单校官方，一键直查各校官网原文） */
  const renderCatalogTab = () => {
    let catalogQ = '';
    let catalogCat = 'ALL';
    let catalogLimit = 24;
    const all = getLocalGenericCatalog();
    const catCounts = new Map();
    all.forEach(r => catCounts.set(r.category, (catCounts.get(r.category) || 0) + 1));
    const sortedCats = Array.from(catCounts.entries()).sort((a, b) => b[1] - a[1]);

    const render = () => {
      const kw = catalogQ.trim().toLowerCase();
      const filtered = all.filter(r => {
        if (catalogCat !== 'ALL' && r.category !== catalogCat) return false;
        if (!kw) return true;
        return `${r.title} ${r.answer}`.toLowerCase().includes(kw);
      });
      const shown = filtered.slice(0, catalogLimit);

      contentSlot.innerHTML = `
        <div class="handbook-shell">
          <aside class="handbook-sidebar" aria-label="通用目录分类">
            <div class="caption-5 hb-sidebar-title">目录分类</div>
            <nav class="hb-cat-list">
              <button type="button" class="hb-cat-item ${catalogCat === 'ALL' ? 'is-active' : ''}" data-cat-cat="ALL">
                <span>全部</span><span class="caption-5 tabular">${all.length}</span>
              </button>
              ${sortedCats.map(([c, n]) => `
                <button type="button" class="hb-cat-item ${catalogCat === c ? 'is-active' : ''}" data-cat-cat="${esc(c)}">
                  <span class="truncate">${esc(c)}</span><span class="caption-5 tabular">${n}</span>
                </button>
              `).join('')}
            </nav>
          </aside>

          <div class="stack-md min-w-0">
            <div class="wc-card stack-xs">
              <input type="search" id="hbCatSearch" class="field" value="${esc(catalogQ)}" placeholder="搜索 247 条通用目录，例如：报到、补考、医保、社团">
              <p class="caption-5">以下 ${all.length} 条为通用指引目录，<strong>不是任何一所学校的官方规定</strong>；点击「查各校原文」即可检索对应高校官网条款。</p>
            </div>
            <div class="caption-4">命中 <strong class="tabular">${filtered.length}</strong> 条</div>
            <div class="handbook-grid">
              ${shown.map((r, idx) => `
                <article class="ev-card">
                  <div class="meta-line">
                    <span class="badge">通用目录</span>
                    <span>${esc(r.category)}</span>
                  </div>
                  <h3 class="ev-card-title title-2">${esc(r.title)}</h3>
                  <p class="ev-card-body">${esc(String(r.answer || '').slice(0, 160))}…</p>
                  <div class="pt-sm border-t">
                    <button type="button" class="btn ghost sm" data-cat-ask="${idx}">${iconSvg('search', 'sm')} 查各校官网原文</button>
                  </div>
                </article>
              `).join('') || `<p class="body-6 muted">没有匹配的目录条目，换个关键词试试。</p>`}
            </div>
            ${filtered.length > catalogLimit ? `
              <div class="row" style="justify-content:center;">
                <button type="button" class="btn ghost sm" id="hbCatMoreBtn">再加载 24 条（还剩 ${filtered.length - catalogLimit} 条）</button>
              </div>
            ` : ''}
          </div>
        </div>
      `;

      contentSlot.querySelectorAll('[data-cat-cat]').forEach(btn => {
        btn.addEventListener('click', () => { catalogCat = btn.getAttribute('data-cat-cat'); catalogLimit = 24; render(); });
      });
      const catInput = contentSlot.querySelector('#hbCatSearch');
      let catTimer = 0;
      catInput?.addEventListener('input', () => {
        clearTimeout(catTimer);
        catTimer = setTimeout(() => {
          catalogQ = catInput.value;
          catalogLimit = 24;
          render();
          const next = contentSlot.querySelector('#hbCatSearch');
          if (next) { next.focus(); next.setSelectionRange(next.value.length, next.value.length); }
        }, 200);
      });
      contentSlot.querySelector('#hbCatMoreBtn')?.addEventListener('click', () => { catalogLimit += 24; render(); });
      contentSlot.querySelectorAll('[data-cat-ask]').forEach(btn => {
        btn.addEventListener('click', () => {
          const item = shown[Number(btn.getAttribute('data-cat-ask'))];
          if (item) bus.emit('navigate', { view: 'ask', q: item.title });
        });
      });
    };

    render();
  };

  const renderToolsTab = () => {
    const tracks = [
      { id: 'all', label: `全部 (${AI_TOOLS.length})` },
      { id: 'study', label: `学业科研 (${AI_TOOLS.filter(t => t.track === 'study').length})` },
      { id: 'life', label: `校园生活 (${AI_TOOLS.filter(t => t.track === 'life').length})` }
    ];
    const shown = activeToolTrack === 'all' ? AI_TOOLS : AI_TOOLS.filter(t => t.track === activeToolTrack);

    contentSlot.innerHTML = `
      <div class="stack-md">
        <div class="row-between">
          <div class="row-wrap">
            ${tracks.map(t => `<button type="button" class="wc-filter-chip" data-ttrack="${t.id}" aria-pressed="${activeToolTrack === t.id ? 'true' : 'false'}">${esc(t.label)}</button>`).join('')}
          </div>
          <span class="caption-5">输入内容发送前会自动隐藏手机号与学号</span>
        </div>
        <div class="tools-grid" id="wcToolsGrid">
          ${shown.map(m => `
            <article class="tool-card surface-lift">
              <div class="stack-xs">
                <div class="row-between">
                  <span class="caption-4 text-accent">${esc(m.trackLabel)}</span>
                  <span class="text-accent">${iconSvg(m.icon)}</span>
                </div>
                <h3 class="heading-4 mt-xs">${esc(m.name)}</h3>
                <p class="body-6 muted">${esc(m.tagline)}</p>
              </div>
              <div class="pt-sm border-t">
                <button type="button" class="btn ghost sm" data-open-mod="${esc(m.id)}">开始使用 ${iconSvg('arrow-right', 'sm')}</button>
              </div>
            </article>
          `).join('')}
        </div>
      </div>
    `;

    contentSlot.querySelectorAll('[data-ttrack]').forEach(btn => {
      btn.addEventListener('click', () => { activeToolTrack = btn.getAttribute('data-ttrack'); renderToolsTab(); });
    });
    contentSlot.querySelectorAll('[data-open-mod]').forEach(btn => {
      btn.addEventListener('click', () => {
        const tool = AI_TOOLS.find(x => x.id === btn.getAttribute('data-open-mod'));
        if (tool) openModuleInteractiveDialog(tool);
      });
    });
  };

  const openModuleInteractiveDialog = (tool) => {
    const prompts = Array.isArray(tool.prompts) ? tool.prompts : [];
    openSheetDialog({
      id: 'wcModuleDialog',
      title: tool.name,
      bodyHtml: `
        <div class="stack-sm">
          <p class="body-3">${esc(tool.tagline)}</p>
          <div class="ev-card-caveat"><strong>怎么用效果最好：</strong>${esc(tool.method)}</div>
          <div>
            <label class="caption-3" for="modInputArea">写下你的情况（自动隐藏隐私信息）</label>
            <textarea id="modInputArea" class="field mt-xs" rows="4" placeholder="${esc(prompts[0] || '')}"></textarea>
          </div>
          ${prompts.length ? `
            <div class="row-wrap">
              ${prompts.map((p, i) => `<button type="button" class="wc-filter-chip" data-fill-prompt="${esc(p)}">填入示例 ${i + 1}</button>`).join('')}
            </div>
          ` : ''}
          <div id="modOutBox" class="surface-paper" hidden></div>
        </div>
      `,
      footerHtml: `
        <form method="dialog"><button class="btn ghost sm" value="cancel">关闭</button></form>
        <button type="button" class="btn ghost sm" id="modClearBtn">清空</button>
        <button type="button" class="btn ghost sm" id="modStopBtn" hidden>${iconSvg('pause', 'sm')} 停止生成</button>
        <button type="button" class="btn primary sm" id="modRunBtn">${iconSvg(tool.icon, 'sm')} 开始分析</button>
      `,
      onMount(dlg) {
        const ta = dlg.querySelector('#modInputArea');
        const out = dlg.querySelector('#modOutBox');
        const runBtn = dlg.querySelector('#modRunBtn');
        const stopBtn = dlg.querySelector('#modStopBtn');
        const clearBtn = dlg.querySelector('#modClearBtn');
        let activeAbort = null;
        let runSeq = 0;

        dlg.addEventListener('close', () => {
          runSeq += 1;
          try { activeAbort?.abort(); } catch {}
        });
        dlg.querySelectorAll('[data-fill-prompt]').forEach(b => {
          b.addEventListener('click', () => { ta.value = b.getAttribute('data-fill-prompt'); ta.focus(); });
        });
        stopBtn.addEventListener('click', () => {
          const titleEl = out.querySelector('#modStreamTitle');
          if (titleEl) titleEl.textContent = `${tool.name} · 已停止生成`;
          if (activeAbort) activeAbort.abort();
        });
        clearBtn.addEventListener('click', () => {
          runSeq += 1;
          if (activeAbort) { try { activeAbort.abort(); } catch {} activeAbort = null; }
          ta.value = '';
          out.hidden = true;
          out.innerHTML = '';
          runBtn.disabled = false;
          stopBtn.hidden = true;
          ta.focus();
        });
        runBtn.addEventListener('click', async () => {
          const val = ta.value.trim();
          if (val.length < 4) { showToast('请先写下至少 4 个字', 'error'); ta.focus(); return; }
          const masked = window.WCCore?.maskPII ? window.WCCore.maskPII(val) : val;
          const myRun = ++runSeq;
          const controller = new AbortController();
          activeAbort = controller;
          runBtn.disabled = true;
          stopBtn.hidden = false;
          out.hidden = false;
          out.innerHTML = `
            <div class="row-between">
              <strong class="title-4 text-accent" id="modStreamTitle">${esc(tool.name)} · 实时流式生成中</strong>
              <span class="caption-5 mono" id="modStreamStatus">SSE</span>
            </div>
            <div class="ev-card-body mt-sm" id="modStreamBody"><span class="caption-4 muted">正在连接服务端 AI…</span><span class="ai-stream-caret"></span></div>
          `;
          const bodyEl = out.querySelector('#modStreamBody');
          const statusEl = out.querySelector('#modStreamStatus');
          let streamedSnapshot = '';

          const res = await invokeToolAiStream(tool, masked, {
            externalSignal: controller.signal,
            onDelta(text) {
              if (myRun !== runSeq) return;
              streamedSnapshot = text;
              if (bodyEl) bodyEl.innerHTML = `${esc(text)}<span class="ai-stream-caret"></span>`;
            }
          });
          if (myRun !== runSeq) return;
          activeAbort = null;
          runBtn.disabled = false;
          stopBtn.hidden = true;

          if (res.ok) {
            out.innerHTML = `
              <div class="row-between">
                <strong class="title-4 text-accent">${esc(tool.name)} · 分析结果</strong>
                <button type="button" class="btn quiet sm" id="modCopyOutBtn">${iconSvg('copy', 'sm')} 复制</button>
              </div>
              <div class="ev-card-body mt-sm">${esc(res.content)}</div>
            `;
            out.querySelector('#modCopyOutBtn')?.addEventListener('click', async () => {
              try {
                await navigator.clipboard.writeText(res.content);
                showToast('已复制分析结果', 'success');
              } catch { showToast('请手动选中复制', 'info'); }
            });
            return;
          }
          if (res.reason === 'user_cancelled') {
            const titleEl = out.querySelector('#modStreamTitle');
            if (titleEl) titleEl.textContent = `${tool.name} · 已停止生成`;
            if (statusEl) statusEl.textContent = '已停止';
            if (bodyEl) bodyEl.textContent = streamedSnapshot || '已停止生成（尚未收到内容）';
            return;
          }
          showToast(res.message, 'error', 4000);
          out.innerHTML = `<strong class="title-4 text-danger">暂未获得回复</strong><p class="body-6 muted mt-xs">${esc(res.message)}</p>`;
        });
      }
    });
  };

  const renderActive = () => {
    syncHeaderMeta();
    host.querySelectorAll('[data-hb-tab]').forEach(b => b.classList.toggle('on', b.getAttribute('data-hb-tab') === subTab));
    requestAnimationFrame(() => syncSegmentedIndicator(tabSeg));
    if (subTab === 'tools') renderToolsTab();
    else if (subTab === 'catalog') renderCatalogTab();
    else renderAnswersTab();
  };

  host.querySelectorAll('[data-hb-tab]').forEach(btn => {
    btn.addEventListener('click', () => { subTab = btn.getAttribute('data-hb-tab'); scrollToTopInstant(); renderActive(); });
  });
  host.querySelector('#hbSwitchSchoolBtn').addEventListener('click', () => openSchoolSwitcherDialog(() => renderActive()));
  const exportBtn = host.querySelector('#hbExportPdfBtn');
  const pdfProgress = host.querySelector('#hbPdfProgress');
  const pdfProgressText = host.querySelector('#hbPdfProgressText');
  const pdfProgressPct = host.querySelector('#hbPdfProgressPct');
  const pdfProgressFill = host.querySelector('#hbPdfProgressFill');
  let pdfExporting = false;

  const setPdfProgress = (percent, label) => {
    if (!pdfProgress) return;
    pdfProgress.hidden = false;
    const p = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
    if (pdfProgressText) pdfProgressText.textContent = label || '正在生成新生入学包 PDF…';
    if (pdfProgressPct) pdfProgressPct.textContent = `${p}%`;
    if (pdfProgressFill) pdfProgressFill.style.width = `${p}%`;
  };

  exportBtn?.addEventListener('click', async () => {
    if (pdfExporting) return;
    const doExport = async (sch) => {
      if (pdfExporting) return;
      pdfExporting = true;
      exportBtn.disabled = true;
      setPdfProgress(4, `正在准备「${sch}」新生入学包 PDF…`);
      try {
        const { exportFreshmanPackPdf } = await import('../lib/pdf-export.js');
        const res = await exportFreshmanPackPdf(sch, {
          onProgress: ({ percent, label }) => setPdfProgress(percent, label)
        });
        setPdfProgress(100, '已触发下载，请查看浏览器下载列表');
        showToast(`已导出 ${res.filename}（${res.summaryText}，共 ${res.pages} 页）`, 'success', 5000);
        setTimeout(() => { if (pdfProgress) pdfProgress.hidden = true; }, 2600);
      } catch (err) {
        if (pdfProgress) pdfProgress.hidden = true;
        showToast(err.message || '导出失败', 'error');
      } finally {
        pdfExporting = false;
        exportBtn.disabled = false;
      }
    };
    if (appState.school) doExport(appState.school);
    else openSchoolSwitcherDialog((picked) => doExport(picked || '清华大学'));
  });

  const offSchool = bus.on('school:change', renderActive);
  const offQuick = bus.on('stats:quick', syncHeaderMeta);
  const offReady = bus.on('db:ready', syncHeaderMeta);
  renderActive();

  return () => { offSchool(); offQuick(); offReady(); };
}
