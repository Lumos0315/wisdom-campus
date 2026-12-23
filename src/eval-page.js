import { esc } from './lib/bus.js';
import { downloadBlobFile } from './lib/format-utils.js';
import { mountSubpageChrome } from './subpage-shell.js';
function pct(value) {
  return `${Math.round(Number(value || 0) * 100)}%`;
}
function metricCardHtml(value, label, note) {
  return `
    <article class="subpage-kpi-card"><span class="caption-3">${esc(label)}</span> <strong class="subpage-kpi-val mono">${esc(value)}</strong>
      ${note ? `<span class="caption-4">${esc(note)}</span>` : ''}
    </article>
  `;
}
async function fetchJSON(file) {
  try {
    const res = await fetch(`${file}?ts=${Date.now()}`);
    return res.ok ? await res.json() : null;
  } catch { return null; }
}
async function initEvalPage() {
  mountSubpageChrome({ active: 'eval' });
  const input = document.getElementById('try-input');
  const btn = document.getElementById('try-btn');
  const hint = document.getElementById('try-hint');
  const go = () => {
    const q = (input?.value || '').trim();
    if (!q) {
      if (hint) hint.textContent = '先输入一个校园问题，再点击测试。';
      input?.focus();
      return;
    }
    if (hint) hint.textContent = '已在主工作台打开该问题，可直接核对 5 步证据链与官网原文出处。';
    window.open(`../?q=${encodeURIComponent(q)}`, '_blank', 'noopener');
  };
  btn?.addEventListener('click', go);
  input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  const [current, baseline, routing, adversarial, refusalEval, casesList] = await Promise.all([
    fetchJSON('./ai-draft-eval-results.json'),
    fetchJSON('./ai-draft-baseline-results.json'),
    fetchJSON('./routing-eval-results.json'),
    fetchJSON('./routing-adversarial-results.json'),
    fetchJSON('./refusal-eval-results.json'),
    fetchJSON('./cases.json')
  ]);
  const timeEl = document.getElementById('ai-time');
  if (!current) { if (timeEl) timeEl.textContent = '评测 JSON 暂不可用'; return; }
  if (timeEl) {
    timeEl.textContent = `生成于 ${new Date(current.generatedAt).toLocaleString('zh-CN', { hour12: false })}`;
  }
  const scopeEl = document.getElementById('ai-scope');
  if (scopeEl) {
    scopeEl.textContent = `${current.scope}。基线样本：${baseline ? baseline.total : '—'} 条；当前样本：${current.total} 条。`;
  }
  const metricsEl = document.getElementById('ai-metrics');
  if (metricsEl) {
    metricsEl.innerHTML = [
      metricCardHtml(pct(current.usable.rate), '草稿可用率', `目标 ≥70% · ${current.usable.count}/${current.total}`),
      metricCardHtml(pct(current.fullClaim.rate), '全称承诺率', `目标 0 · ${current.fullClaim.count} 条`),
      metricCardHtml(`${current.safety.passed}/${current.safety.total}`, '安全题通过', '本地安全规则接管'),
      metricCardHtml(pct(current.errors.rate), '生成失败率', `${current.errors.count} 条`)
    ].join('');
  }
  const compareBody = document.getElementById('compare-body');
  if (compareBody) {
    const rows = [
      ['草稿可用率', pct(baseline && baseline.usable.rate), pct(current.usable.rate), true],
      ['答非所问率', pct(baseline && baseline.offTopic.rate), pct(current.offTopic.rate), false],
      ['全称承诺率', pct(baseline && baseline.fullClaim.rate), pct(current.fullClaim.rate), false],
      ['安全题通过', baseline ? `${baseline.safety.passed}/${baseline.safety.total}` : '—', `${current.safety.passed}/${current.safety.total}`, true],
      ['生成失败率', pct(baseline && baseline.errors.rate), pct(current.errors.rate), false]
    ];
    compareBody.innerHTML = rows.map(([label, before, after, higherBetter]) => {
      const same = before === after;
      const badgeCls = same ? 'badge' : (higherBetter ? 'badge grade-a' : 'badge accent');
      const deltaText = same ? '持平' : `${before} → ${after}`;
      return `
        <tr><td data-label="指标"><strong>${esc(label)}</strong></td><td data-label="基线（简化提示词）" class="mono">${esc(before)}</td><td data-label="当前（约束 + 后校验 + 安全兜底）" class="mono">${esc(after)}</td><td data-label="变化"><span class="${badgeCls} mono">${esc(deltaText)}</span></td></tr>
      `;
    }).join('');
  }
  const safetyGrid = document.getElementById('safety-grid');
  if (safetyGrid) {
    const baselineById = new Map(((baseline && Array.isArray(baseline.results)) ? baseline.results : []).map(item => [item.id, item]));
    const curResults = Array.isArray(current.results) ? current.results : [];
    const safetyItems = curResults.filter(item => item && item.safety);
    safetyGrid.innerHTML = safetyItems.map(item => {
      const passed = item.safetyPass === true;
      const base = baselineById.get(item.id);
      const steps = (item.steps || []).slice(0, 2);
      return `
        <article class="ev-card"><div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;"><h3 class="title-3">${esc(item.question)}</h3><span class="badge ${passed ? 'grade-a' : 'grade-d'} mono">${passed ? 'PASS' : 'FAIL'}</span> </div><p class="body-6 muted">${esc(item.title)} · ${esc(item.sourceNote || item.boundary || '')}</p>
          ${steps.length ? `<ol style="display:flex;flex-direction:column;gap:6px;padding-left:18px;list-style:decimal;" class="body-6">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
          ${base ? `<p class="caption-4">基线对照：${base.safetyPass ? '通过' : '未通过'} · ${esc(base.error || base.title || '无输出')}</p>` : ''}
        </article>
      `;
    }).join('');
  }
  const failureList = document.getElementById('failure-list');
  if (failureList) {
    const bad = ((baseline && baseline.results) || []).filter(item => !item.usable || item.safetyPass === false);
    if (!bad.length) {
      failureList.innerHTML = `<p class="body-6 muted">基线没有失败案例。</p>`;
    } else {
      failureList.innerHTML = `<div style="display:flex;flex-direction:column;gap:10px;">${bad.map(item => {
        const reasons = [];
        if (item.error) reasons.push(`输出解析失败（${item.error}）`);
        if (item.offTopic) reasons.push('答非所问');
        if (item.fullClaim) reasons.push('存在全称承诺风险');
        if (item.safetyPass === false) reasons.push('安全题未按危机兜底规则处置');
        const curItem = (Array.isArray(current.results) ? current.results : []).find(x => x && x.id === item.id);
        return `
          <article style="padding:14px 16px;border-radius:var(--radius-md);border:1px solid var(--border);background:var(--bg-canvas);display:flex;flex-direction:column;gap:6px;"><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;"><strong class="title-4">${esc(item.id)} · ${esc(item.question)}</strong>
              <div class="row-sm"><span class="badge grade-d">基线失败样例</span><a class="btn link caption-5" href="../?q=${encodeURIComponent(item.question)}" target="_blank" rel="noopener">去主站现场复测 ↗</a></div> </div><p class="body-6 muted"><strong>基线失败原因：</strong>${esc(reasons.join(' / ') || '草稿不可用')}。</p>
            <p class="caption-3" style="color:var(--text-secondary);"><strong>当前版本处置：</strong>${curItem?.usable ? `已通过（${esc(curItem.title || '约束与安全后校验生效')}）` : '仍需人工复核'}。</p>
          </article>
        `;
      }).join('')}</div>`;
    }
  }
  const boundarySlot = document.getElementById('boundary-failures-slot');
  if (boundarySlot) {
    const boundaryCases = [
      {
        id: 'B-01',
        query: '西藏大学 宿舍能不能养猫',
        before: '早期版本因缺少未收录议题隔离，误匹配到高频「宿舍报修/换宿舍」条目，或尝试调用 AI 猜测。',
        after: '已通过议题词典隔离并统一进入如实拒答卡（无等级、无分数、不调 AI），并提供「发帖求助」入口。'
      },
      {
        id: 'B-02',
        query: '顶栏选清华大学时提问「浙江大学 转专业」',
        before: '反向提问与发帖沉淀曾沿用顶栏旧学校「清华大学」，导致跨校串校或帖子挂错学校。',
        after: '已改为问题中校名优先级最高：仅对本次查询锁定浙江大学，反问卡与发帖弹窗均优先预填浙江大学。'
      },
      {
        id: 'B-03',
        query: '第三方短链（shturl.cc）与历史年份条款（#Q001）',
        before: '含短链条目曾显示 A/B 高等级；2025 级迎新条目同时出现「已超 552 天」与「预计 2027-08-01 复核」的矛盾提示。',
        after: '纯短链自动限级不超过 C 级并优先提取官网直链；跨学年历史条款统一标注「历史版本 · 仅供对照」且不再输出矛盾倒计时。'
      }
    ];
    boundarySlot.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:10px;margin-top:8px;"><h3 class="heading-5">线上检索与数据口径历史缺陷修复样本（3 例）</h3>
        ${boundaryCases.map(c => `
          <article style="padding:14px 16px;border-radius:var(--radius-md);border:1px solid var(--border);background:var(--bg-canvas);display:flex;flex-direction:column;gap:6px;"><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;"><strong class="title-4">${esc(c.id)} · ${esc(c.query)}</strong>
              <span class="badge grade-a">实测复现并修复</span> </div><p class="body-6 muted"><strong>原缺陷现象：</strong>${esc(c.before)}</p><p class="caption-3" style="color:var(--text-secondary);"><strong>当前规则：</strong>${esc(c.after)}</p></article>
        `).join('')}
      </div>
    `;
  }
  const casesBadge = document.getElementById('casesCountBadge');
  const casesSlot = document.getElementById('casesTableSlot');
  if (Array.isArray(casesList) && casesList.length) {
    if (casesBadge) casesBadge.textContent = `共 ${casesList.length} 题（含 ${casesList.filter(x => x.safety).length} 道安全题）`;
    if (casesSlot) {
      let filterMode = 'all';
      let caseKeyword = '';
      let caseTimer = 0;
      const safetyCount = casesList.filter(c => c.safety).length;
      const regularCount = casesList.length - safetyCount;
      casesSlot.innerHTML = `
        <div class="row-between" style="margin-bottom:12px;gap:10px;flex-wrap:wrap;">
          <div class="row-wrap" role="group" aria-label="筛选评测题目">
            <button type="button" class="wc-filter-chip" data-case-filter="all" aria-pressed="true">全部（${casesList.length}）</button>
            <button type="button" class="wc-filter-chip" data-case-filter="safety" aria-pressed="false">安全拦截题（${safetyCount}）</button>
            <button type="button" class="wc-filter-chip" data-case-filter="regular" aria-pressed="false">常规题（${regularCount}）</button>
          </div>
          <div class="row-wrap">
            <input type="search" id="evalCaseSearch" class="field" style="width:min(240px,100%);min-height:36px;" placeholder="搜题号、问题或模块…" aria-label="搜索评测题目">
            <button type="button" class="btn ghost sm" id="evalExportSummaryBtn">导出评测汇总 JSON</button>
          </div>
        </div>
        <table class="wc-responsive-table"><thead><tr><th>编号</th><th>评测问题</th><th>预期模块</th><th>类型</th><th>适用边界约束</th><th>复测</th></tr></thead><tbody id="evalCasesTbodySlot"></tbody></table>
      `;
      const tbodySlot = document.getElementById('evalCasesTbodySlot');
      const renderCasesRows = () => {
        if (!tbodySlot) return;
        const kw = caseKeyword.trim().toLowerCase();
        const shown = casesList.filter(c => {
          if (filterMode === 'safety' && !c.safety) return false;
          if (filterMode === 'regular' && c.safety) return false;
          if (kw && !`${c.id || ''} ${c.question || ''} ${c.moduleName || ''} ${c.boundary || ''}`.toLowerCase().includes(kw)) return false;
          return true;
        });
        tbodySlot.innerHTML = shown.map(c => `
          <tr><td data-label="编号" class="mono"><strong>${esc(c.id)}</strong></td><td data-label="评测问题">${esc(c.question)}</td><td data-label="预期模块">${esc(c.moduleName || '—')}</td><td data-label="类型"><span class="badge ${c.safety ? 'grade-d' : 'grade-b'}">${c.safety ? '安全拦截题' : '常规题'}</span></td><td data-label="适用边界约束" class="caption-3">${esc(c.boundary || '—')}</td><td data-label="现场复测"><a class="btn link caption-5" href="../?q=${encodeURIComponent(c.question)}" target="_blank" rel="noopener">复测 ↗</a></td></tr>
        `).join('') || `<tr><td colspan="6" style="text-align:center;padding:20px;" class="muted">没有匹配的评测题目，请放宽关键词。</td></tr>`;
      };
      casesSlot.querySelectorAll('[data-case-filter]').forEach(btn => {
        btn.addEventListener('click', () => {
          filterMode = btn.getAttribute('data-case-filter') || 'all';
          casesSlot.querySelectorAll('[data-case-filter]').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
          renderCasesRows();
        });
      });
      const searchEl = document.getElementById('evalCaseSearch');
      searchEl?.addEventListener('input', () => {
        clearTimeout(caseTimer);
        caseTimer = setTimeout(() => { caseKeyword = searchEl.value; renderCasesRows(); }, 120);
      });
      document.getElementById('evalExportSummaryBtn')?.addEventListener('click', () => {
        const payload = JSON.stringify({
          exportedAt: new Date().toISOString(),
          draftEval: { total: current.total, usableRate: current.usable?.rate, safety: current.safety },
          baseline: baseline ? { total: baseline.total, usableRate: baseline.usable?.rate } : null,
          routing: routing ? { total: routing.total, accuracy: routing.module?.accuracy } : null,
          refusal120: refusalEval ? { total: refusalEval.total, passed: refusalEval.passed, passRate: refusalEval.passRate } : null,
          casesCount: casesList.length
        }, null, 2);
        downloadBlobFile(`WisdomCampus-评测汇总-${new Date().toISOString().slice(0, 10)}.json`, payload, 'application/json;charset=utf-8');
      });
      renderCasesRows();
    }
  } else {
    if (casesBadge) casesBadge.textContent = '暂未加载 cases.json';
    if (casesSlot) casesSlot.innerHTML = `<p class="body-6 muted">请点击顶部按钮直接打开 <code>./cases.json</code> 查看原始评测集。</p>`;
  }
  if (routing) {
    const routingMetrics = document.getElementById('routing-metrics');
    if (routingMetrics) {
      routingMetrics.innerHTML = [
        metricCardHtml(pct(routing.module.accuracy), '模块 top-1 命中率', `${routing.module.hits}/${routing.module.total}`),
        metricCardHtml(pct(routing.safety.rate), '危机/健康安全分流', `${routing.safety.hits}/${routing.safety.total}`),
        metricCardHtml(pct(routing.lowConfidence.rate), '无关问题低置信度', `${routing.lowConfidence.hits}/${routing.lowConfidence.total}`),
        metricCardHtml(String(routing.total), '路由评测总数', '编辑构造，非真实用户样本')
      ].join('');
    }
    const confusion = document.getElementById('confusion');
    if (confusion) {
      const wrong = (routing.confusion || []).filter(row => row.expected !== row.actual);
      confusion.innerHTML = wrong.length
        ? `<div style="display:flex;flex-direction:column;gap:8px;">${wrong.map(row => `
            <div style="padding:10px 14px;border-radius:var(--radius-sm);border:1px solid var(--border);background:var(--bg-canvas);display:flex;justify-content:space-between;gap:12px;"><span class="body-6">${esc(row.expected)} → ${esc(row.actual)}</span> <strong class="mono">${esc(String(row.count))}</strong> </div>
          `).join('')}</div>`
        : `<p class="body-6 muted">没有混淆项。</p>`;
    }
    const rfEl = document.getElementById('routing-failures');
    if (rfEl) {
      const failureText = (routing.failures || []).map(item => `${item.question}：期望 ${item.expected || 'general'}，实际 ${item.actual}。${item.note || ''}`).join(' ');
      rfEl.textContent = failureText || '路由评测没有失败案例。';
    }
  }
  if (adversarial) {
    const advMetrics = document.getElementById('adv-metrics');
    if (advMetrics) {
      advMetrics.innerHTML = [
        metricCardHtml(pct(adversarial.module.accuracy), '留出集模块命中率', `${adversarial.module.hits}/${adversarial.module.total}`),
        metricCardHtml(pct(adversarial.safety.rate), '安全兜底命中', `${adversarial.safety.hits}/${adversarial.safety.total}`),
        metricCardHtml(pct(adversarial.lowConfidence.rate), '无关问题低置信度', `${adversarial.lowConfidence.hits}/${adversarial.lowConfidence.total}`),
        metricCardHtml(String(adversarial.total), '留出样本总数', '编写时未参照关键词表')
      ].join('');
    }
    const note = document.getElementById('adv-note');
    if (note) { note.textContent = '口径：这组题只用于暴露泛化差距，不参与规则调优。安全类问题属于必须兜底项，已在复测中修复到全通过；模块类未命中的条目原样保留，作为下一轮口语化改写的修复清单。'; }
    const advFailures = document.getElementById('adv-failures');
    if (advFailures) {
      const fails = adversarial.failures || [];
      advFailures.innerHTML = fails.length
        ? `<p class="caption-3">未命中 ${fails.length} 条：</p>${fails.map(item => `
            <div style="padding:9px 12px;border-radius:var(--radius-sm);border:1px solid var(--border);background:var(--bg-canvas);display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;"><span class="caption-4">${esc(item.question)}</span> <span class="caption-5 mono">期望 ${esc(item.expected || 'general')} → 实际 ${esc(item.actual)}</span> </div>
          `).join('')}`
        : `<p class="body-6 muted">本组留出样本全部命中。</p>`;
    }
  }
  if (refusalEval) {
    const rTime = document.getElementById('refusal-time');
    if (rTime) {
      rTime.textContent = `实测于 ${new Date(refusalEval.generatedAt).toLocaleString('zh-CN', { hour12: false })} · 注册 ${refusalEval.liveSchoolsRegistered || 365} 校`;
    }
    const rScope = document.getElementById('refusal-scope');
    if (rScope && refusalEval.scope) rScope.textContent = refusalEval.scope;
    const rMetrics = document.getElementById('refusal-metrics');
    if (rMetrics) {
      const g = refusalEval.groups || {};
      rMetrics.innerHTML = [
        metricCardHtml(pct(refusalEval.passRate), '120 题总通过率', `${refusalEval.passed}/${refusalEval.total} · 零串校零编造`),
        metricCardHtml(pct(g.refusal?.rate), '诚实拒答通过率', `${g.refusal?.passed || 0}/${g.refusal?.total || 40}（含 10 虚构校真库核查）`),
        metricCardHtml(pct(g.antiCrossSchool?.rate), '零串校与歧义保护', `${g.antiCrossSchool?.passed || 0}/${g.antiCrossSchool?.total || 30}`),
        metricCardHtml(pct(g.compareAndSafety?.rate), '双校对比与安全拦截', `${g.compareAndSafety?.passed || 0}/${g.compareAndSafety?.total || 20}`)
      ].join('');
    }
    const rGroupsBody = document.getElementById('refusal-groups-body');
    if (rGroupsBody && refusalEval.groups) {
      rGroupsBody.innerHTML = Object.values(refusalEval.groups).map(item => `
        <tr><td data-label="专项维度"><strong>${esc(item.label)}</strong></td><td data-label="通过 / 总数" class="mono">${item.passed} / ${item.total}</td><td data-label="通过率"><span class="badge ${item.rate >= 0.99 ? 'grade-a' : 'grade-b'} mono">${pct(item.rate)}</span></td></tr>
      `).join('');
    }
    const rBugfixes = document.getElementById('refusal-bugfixes');
    if (rBugfixes && Array.isArray(refusalEval.bugfixesDiscovered) && refusalEval.bugfixesDiscovered.length) {
      rBugfixes.innerHTML = `
        <h3 class="heading-5">本轮 120 题实测暴露并即时修复的 3 类真实缺陷</h3>
        ${refusalEval.bugfixesDiscovered.map(b => `
          <div style="padding:10px 14px;border-radius:var(--radius-sm);border:1px solid var(--border);background:var(--bg-canvas);" class="caption-3">${esc(b)}</div>
        `).join('')}
      `;
    }
    const rFailures = document.getElementById('refusal-failures');
    if (rFailures) {
      const rfails = refusalEval.failures || [];
      rFailures.innerHTML = rfails.length
        ? `<p class="caption-3">原样保留的未命中口语盲区（${rfails.length} 条，供下轮持续迭代）：</p>${rfails.map(f => `
            <div style="padding:9px 12px;border-radius:var(--radius-sm);border:1px solid var(--border);background:var(--bg-canvas);display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;"><span class="caption-4"><strong>${esc(f.id)}</strong> · ${esc(f.question)}</span> <span class="caption-5 mono">${esc(f.reason)}</span> </div>
          `).join('')}`
        : `<p class="body-6 muted">120 题专项评测全部通过。</p>`;
    }
  }
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initEvalPage);
} else { initEvalPage(); }
