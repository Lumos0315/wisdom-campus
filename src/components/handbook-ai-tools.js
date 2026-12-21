import { maskSensitiveInput } from '../lib/action-kit-engine.js';
import { streamAiCompletion } from '../lib/ai-stream.js';
import { appState, esc } from '../lib/bus.js';
import { downloadBlobFile, formatDateTime, readLS, sanitizeFilename, writeLS } from '../lib/format-utils.js';
import { iconSvg } from '../lib/icons.js';
import { openSheetDialog, showToast } from './feedback.js';

export const AI_TOOL_HISTORY_KEY = 'wc-ai-tool-history-v13';
const MAX_TOOL_HISTORY = 30;
export function loadToolHistory() {
  const arr = readLS(AI_TOOL_HISTORY_KEY, []);
  if (!Array.isArray(arr)) return [];
  return arr
    .filter(x => x && x.id && x.toolId)
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}
export function saveToolHistoryEntry({ toolId, toolName, input, output, mode = 'cloud', school = '' } = {}) {
  const safeInput = maskSensitiveInput(String(input || '').trim()).slice(0, 1000);
  const safeOutput = maskSensitiveInput(String(output || '').trim()).slice(0, 4000);
  const entry = {
    id: `th-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    toolId: String(toolId || ''),
    toolName: String(toolName || toolId || 'AI 专项工具'),
    input: safeInput,
    output: safeOutput,
    mode: mode === 'local' ? 'local' : 'cloud',
    school: String(school || '').trim(),
    createdAt: Date.now()
  };
  const next = [entry, ...loadToolHistory().filter(x => x.id !== entry.id)].slice(0, MAX_TOOL_HISTORY);
  writeLS(AI_TOOL_HISTORY_KEY, next);
  return entry;
}
export function clearToolHistory() {
  try { localStorage.removeItem(AI_TOOL_HISTORY_KEY); } catch {}
  return [];
}
export function buildLocalToolTemplate(toolId, userInput, school = '') {
  const raw = maskSensitiveInput(String(userInput || '').trim());
  const brief = raw.slice(0, 64) + (raw.length > 64 ? '…' : '');
  const schLabel = school ? `「${school}」` : '本校';
  if (toolId === 'feynman') {
    const hasAbsolute = /(?:一定|必然|直接|显然|就是|所有|永远)/.test(raw);
    return [
      `【费曼镜子 · 本地自检框架（0 联网）】`,
      `复述摘录：「${brief}」`,
      '',
      '1. 已建立的主干直觉',
      '   你已经尝试用自己的语言给出核心关系，下一步重点检查前提条件是否完整。',
      '',
      '2. 高频跳步警报',
      hasAbsolute
        ? '   - 检测到绝对化表达（如“一定/直接/所有/就是”），请确认它是否存在反例或适用前提。'
        : '   - 请检查定义里是否隐含了独立性、定义域、边界值或因果方向假设。',
      '',
      '3. 建议自测追问（逐条回答才算真懂）',
      '   - 如果把前提条件去掉或取极端值，你的结论还成立吗？',
      '   - 能否举出一个“看似符合直觉、实则失效”的反例？'
    ].join('\n');
  }
  if (toolId === 'mistake-gene') {
    const triggerHit = raw.match(/(?:极限|洛必达|静摩擦|受力|定义域|概率|条件|积分|矩阵|边界|正负)/g) || [];
    const uniqueTriggers = [...new Set(triggerHit)].slice(0, 4);
    return [
      `【错题基因库 · 本地诊断模板（0 联网）】`,
      `错题线索：「${brief}」`,
      '',
      '1. 思维惯性归类',
      '   优先排查是否属于「套公式跳过前提检查」或「凭生活直觉替代严谨条件判定」。',
      '',
      '2. 触发警报词',
      uniqueTriggers.length
        ? `   看到以下字眼立即停顿 3 秒：${uniqueTriggers.join('、')}`
        : '   建议圈出题干中的限定词（如：至少/仅当/连续/光滑/不计）。',
      '',
      '3. 考前 3 步防漏检清单',
      '   [ ] 动笔前写下公式或定理的 1–2 个适用前提；',
      '   [ ] 算出结果后代入定义域或边界条件反向验算；',
      '   [ ] 用一句话总结下次见到同类题的“第一检查动作”。'
    ].join('\n');
  }
  if (toolId === 'paper-debate') {
    const hasSurvey = /(?:问卷|横断面|相关|导致|证明|样本)/.test(raw);
    return [
      `【论文读后即辩 · 本地审稿框架（0 联网）】`,
      `主张摘要：「${brief}」`,
      '',
      '1. 证据链最脆弱一环',
      hasSurvey
        ? '   - 重点排查是否把「相关性/单次观测」直接升级为「因果结论」，并核查样本量与抽样偏差。'
        : '   - 核查是否缺少关键对照实验、消融实验、多数据集泛化或统计显著性说明。',
      '',
      '2. 替代解释核验',
      '   是否存在第三方混杂变量、数据泄漏或评估指标选择偏差，同样能产生当前结果？',
      '',
      '3. 组会/答辩高频追问',
      '   - 在什么数据分布或边界条件下，本文结论会失效？',
      '   - 如果只保留最核心的一个改动，性能提升还显著吗？'
    ].join('\n');
  }
  return [
    `【校园申请与申诉助手 · 本地书面草稿（0 联网）】`,
    `事项摘要：「${brief}」`,
    '',
    `1. 事项性质与受理部门`,
    `   请先区分「普通手续申请」与「正式复核/申诉」，建议优先联系${schLabel}学院教务办/学生工作办确认最新表格与截止节点。`,
    '',
    '2. 建议附带的客观材料',
    '   - 客观证明（如校医院/二级甲等以上医院病历、系统截图、平时成绩构成说明）；',
    '   - 本人书面情况说明（按时间线陈述，不带情绪化措辞）；',
    '   - 导师或辅导员签字意见（如流程要求）。',
    '',
    '3. 克制书面草稿模板',
    `   尊敬的[学院/教务办]老师：\n   您好！本人系[专业班级]学生[姓名]（学号：[学号占位]）。现就「${brief}」一事提交申请/核查请求。\n   事实经过：[按日期简述客观经过]。附件已整理相关证明材料，恳请老师协助审核并告知后续办理节点。\n   此致 敬礼！`
  ].join('\n');
}
export function formatToolReportMarkdown(entry) {
  if (!entry) return '';
  const modeLabel = entry.mode === 'local' ? '本地框架（0 联网）' : '云端 AI 流式分析';
  return [
    `# ${entry.toolName || 'AI 专项工具'} · 分析记录`,
    `- **生成模式**：${modeLabel}`,
    entry.school ? `- **关联高校**：${entry.school}` : '',
    `- **生成时间**：${formatDateTime(entry.createdAt)}`,
    '',
    '## 我的输入（已脱敏）',
    entry.input || '（空）',
    '',
    '## 分析结果',
    entry.output || '（空）',
    '',
    '> 说明：本记录来自 WisdomCampus 专项学习/事务辅助工具，涉及校规办理节点请以本校教务处/学生处最新官网公告为准。'
  ].filter(Boolean).join('\n');
}

export const AI_TOOLS = [
  {
    id: 'feynman', name: '费曼镜子', track: 'study', trackLabel: '学业科研', icon: 'sparkles',
    tagline: '用自己的话讲清一个概念，AI 专挑跳步和模糊处追问，帮你定位真正没懂的地方。',
    method: '先用大白话复述核心定义与推导过程，不要用“显然”“就是”跳过关键前提。',
    prompts: ['条件概率就是一件事发生后另一件事发生的概率，所以直接用两个概率相除。', '边际效用递减说明东西越多越不值钱，所以商家一定会降价。'],
    systemPrompt: '你是“费曼镜子”学习教练。学生会用自己的话解释一个概念。请严格用中文分三点回复：1) 肯定讲对的部分（1句）；2) 指出 1–2 处跳步、混淆或边界遗漏；3) 提出 2 个具体的追问让学生自测。总字数控制在 220 字内，不直接背教科书定义。'
  },
  {
    id: 'mistake-gene', name: '错题基因库', track: 'study', trackLabel: '学业科研', icon: 'fingerprint',
    tagline: '不只抄错题，从你的错误思路里提取反复触发的思维惯性与考前防漏检动作。',
    method: '写清题干考点、当时怎么想错的、正确判断缺少了什么条件。',
    prompts: ['高数求极限题每次直接洛必达，忘了先检查是不是 0/0 型以及定义域。', '物理受力分析总漏掉静摩擦力方向，习惯默认和运动方向相反。'],
    systemPrompt: '你是“错题基因诊断教练”。根据学生提供的错题与错误思路，严格用中文分三点输出：1) 思维惯性命名（一句话概括根因）；2) 触发警报词（看到哪类题干字眼必须停顿）；3) 考前 3 步防漏检清单。字数控制在 240 字内，结合学生具体题干，禁止套话。'
  },
  {
    id: 'paper-debate', name: '论文读后即辩', track: 'study', trackLabel: '学业科研', icon: 'book-open',
    tagline: '像一位挑剔但友善的审稿人，帮你在组会或开题前核验论文主张与证据是否咬合。',
    method: '写下论文的核心结论、研究方法和数据来源，AI 会提出反例与替代解释。',
    prompts: ['这篇论文对 180 名大学生做了一次横断面问卷，证明刷短视频导致睡眠焦虑。', '我们对比了新算法与旧基线在 1 个公开数据集上的准确率，提升了 1.8%，证明方法更优。'],
    systemPrompt: '你是严苛但友善的学术审稿人。针对用户提交的论文主张与方法，严格用中文给出：1) 证据链最脆弱的一环（区分相关/因果、样本偏差或消融缺失）；2) 一个合理的替代解释；3) 2 个组会或答辩时最可能被追问的问题。总字数 240 字内，紧密贴合原文内容。'
  },
  {
    id: 'appeal-helper', name: '校园申请与申诉助手', track: 'life', trackLabel: '校园生活', icon: 'flag',
    tagline: '帮你分清普通申请与正式申诉，梳理事实与证明材料，生成清晰克制的书面草稿。',
    method: '写明时间、涉及部门、具体诉求与手头已有材料（不要填写真实身份证号或手机号）。',
    prompts: ['因为突发急性肠胃炎错过期末实验课，有校医院病历，想向学院申请补做或缓考。', '选修课成绩登分比平时分加期末分低了 15 分，想向教务办申请复核试卷。'],
    systemPrompt: '你是高校事务写作助手。针对学生的具体情境，严格用中文输出：1) 事项性质判断（普通申请 vs 正式申诉）及对应受理部门建议；2) 需要附带的 2–3 项客观材料清单；3) 一份事实清楚、语气礼貌克制的书面草稿（用 [占位符] 代替隐私信息）。提醒以本校教务/学生处最新细则为准。'
  }
];

export function invokeToolAiStream(tool, userInput, { onDelta, externalSignal, stream = true } = {}) {
  const schoolHint = appState.school ? `（当前关注高校：${appState.school}）` : '';
  return streamAiCompletion({
    temperature: 0.45,
    stream,
    onDelta,
    externalSignal,
    messages: [{ role: 'system', content: tool.systemPrompt }, { role: 'user', content: `${userInput}${schoolHint}` }]
  });
}

function openModuleInteractiveDialog(tool, { stream = true } = {}) {
  const prompts = Array.isArray(tool.prompts) ? tool.prompts : [];
  let lastEntry = null;
  openSheetDialog({
    id: 'wcModuleDialog',
    title: tool.name,
    bodyHtml: `<div class="stack-sm"><p class="body-3">${esc(tool.tagline)}</p><div class="ev-card-caveat"><strong>怎么用效果最好：</strong>${esc(tool.method)}</div><div><div class="row-between"><label class="caption-3" for="modInputArea">写下你的情况（自动隐藏隐私信息）</label><span class="caption-5 mono" id="modCharCount">0 字</span></div> <textarea id="modInputArea" class="field mt-xs" rows="4" placeholder="${esc(prompts[0] || '')}"></textarea></div>${prompts.length ? `<div class="row-wrap">${prompts.map((p, i) => `<button type="button" class="wc-filter-chip" data-fill-prompt="${esc(p)}">填入示例 ${i + 1}</button>`).join('')}</div>` : ''}<div id="modOutBox" class="surface-paper" hidden></div><details class="mod-history-details" id="modHistoryDetails"><summary class="caption-3">本机最近记录（<span id="modHistoryCount">0</span>）</summary><div id="modHistoryList" class="stack-xs mt-xs"></div></details></div>`,
    footerHtml: `<form method="dialog"><button class="btn ghost sm" value="cancel">关闭</button></form><button type="button" class="btn ghost sm" id="modClearBtn">清空</button> <button type="button" class="btn ghost sm" id="modLocalBtn">${iconSvg('file-text', 'sm')} 本地框架（0 联网）</button> <button type="button" class="btn ghost sm" id="modStopBtn" hidden>${iconSvg('pause', 'sm')} 停止生成</button> <button type="button" class="btn primary sm" id="modRunBtn">${iconSvg(tool.icon, 'sm')} 云端 AI 分析</button>`,
    onMount(dlg) {
      const ta = dlg.querySelector('#modInputArea');
      const charEl = dlg.querySelector('#modCharCount');
      const out = dlg.querySelector('#modOutBox');
      const runBtn = dlg.querySelector('#modRunBtn');
      const localBtn = dlg.querySelector('#modLocalBtn');
      const stopBtn = dlg.querySelector('#modStopBtn');
      const clearBtn = dlg.querySelector('#modClearBtn');
      const histCountEl = dlg.querySelector('#modHistoryCount');
      const histListEl = dlg.querySelector('#modHistoryList');
      let activeAbort = null;
      let runSeq = 0;
      const syncChars = () => { if (charEl) charEl.textContent = `${ta.value.trim().length} 字`; };
      const renderResultEntry = (entry) => {
        lastEntry = entry;
        out.hidden = false;
        const badgeLabel = entry.mode === 'local' ? '本地框架 · 0 联网' : '分析结果';
        out.innerHTML = `<div class="row-between"><strong class="title-4 text-accent">${esc(entry.toolName || tool.name)} · ${badgeLabel}</strong> <div class="row-sm"><button type="button" class="btn quiet sm" id="modExportMdBtn">${iconSvg('download', 'sm')} 导出 .md</button><button type="button" class="btn quiet sm" id="modCopyOutBtn">${iconSvg('copy', 'sm')} 复制</button></div> </div><div class="ev-card-body mt-sm" style="white-space:pre-wrap;">${esc(entry.output)}</div>`;
        out.querySelector('#modCopyOutBtn')?.addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(entry.output); showToast('已复制分析结果', 'success'); }
          catch { showToast('请手动选中复制', 'info'); }
        });
        out.querySelector('#modExportMdBtn')?.addEventListener('click', () => {
          const md = formatToolReportMarkdown(entry);
          const fname = `${sanitizeFilename(tool.name, 'ai-tool')}-记录.md`;
          downloadBlobFile(fname, md, 'text/markdown;charset=utf-8');
          showToast(`已导出 ${fname}`, 'success');
        });
      };
      const renderHistory = () => {
        const list = loadToolHistory().filter(x => x.toolId === tool.id);
        if (histCountEl) histCountEl.textContent = String(list.length);
        if (!histListEl) return;
        if (!list.length) {
          histListEl.innerHTML = `<p class="caption-5 muted">暂无本机记录；使用本地框架或云端分析后会自动脱敏留存。</p>`;
          return;
        }
        histListEl.innerHTML = `${list.slice(0, 8).map(it => `<div class="mod-history-row"><button type="button" class="mod-history-btn" data-hist-id="${esc(it.id)}"><span class="caption-4 truncate"><strong>${it.mode === 'local' ? '[本地]' : '[云端]'}</strong> ${esc(it.input.slice(0, 42))}</span><span class="caption-5 mono shrink-0">${esc(formatDateTime(it.createdAt).slice(5))}</span></button></div>`).join('')}<div style="display:flex;justify-content:flex-end;"><button type="button" class="btn quiet sm" id="modClearHistBtn">清空全部历史</button></div>`;
        histListEl.querySelectorAll('[data-hist-id]').forEach(btn => {
          btn.addEventListener('click', () => {
            const hit = list.find(x => x.id === btn.getAttribute('data-hist-id'));
            if (!hit) return;
            ta.value = hit.input;
            syncChars();
            renderResultEntry(hit);
          });
        });
        histListEl.querySelector('#modClearHistBtn')?.addEventListener('click', () => {
          clearToolHistory();
          renderHistory();
          showToast('已清空本机 AI 工具历史', 'info');
        });
      };
      const runLocalTemplate = () => {
        const val = ta.value.trim();
        if (val.length < 4) { showToast('请先写下至少 4 个字', 'error'); ta.focus(); return; }
        const output = buildLocalToolTemplate(tool.id, val, appState.school || '');
        const entry = saveToolHistoryEntry({ toolId: tool.id, toolName: tool.name, input: val, output, mode: 'local', school: appState.school || '' });
        renderResultEntry(entry);
        renderHistory();
        showToast('已生成本地结构化框架（已自动留存）', 'success');
      };
      dlg.addEventListener('close', () => { runSeq += 1; try { activeAbort?.abort(); } catch {} });
      ta.addEventListener('input', syncChars);
      dlg.querySelectorAll('[data-fill-prompt]').forEach(b => b.addEventListener('click', () => { ta.value = b.getAttribute('data-fill-prompt'); syncChars(); ta.focus(); }));
      localBtn?.addEventListener('click', runLocalTemplate);
      stopBtn.addEventListener('click', () => {
        const titleEl = out.querySelector('#modStreamTitle');
        if (titleEl) titleEl.textContent = `${tool.name} · 已停止生成`;
        activeAbort?.abort();
      });
      clearBtn.addEventListener('click', () => {
        runSeq += 1;
        if (activeAbort) { try { activeAbort.abort(); } catch {} activeAbort = null; }
        ta.value = ''; syncChars(); out.hidden = true; out.innerHTML = ''; runBtn.disabled = false; stopBtn.hidden = true; lastEntry = null; ta.focus();
      });
      runBtn.addEventListener('click', async () => {
        const val = ta.value.trim();
        if (val.length < 4) { showToast('请先写下至少 4 个字', 'error'); ta.focus(); return; }
        const masked = window.WCCore?.maskPII ? window.WCCore.maskPII(val) : maskSensitiveInput(val);
        const myRun = ++runSeq;
        const controller = new AbortController();
        activeAbort = controller;
        runBtn.disabled = true; stopBtn.hidden = false; out.hidden = false;
        out.innerHTML = `<div class="row-between"><strong class="title-4 text-accent" id="modStreamTitle">${esc(tool.name)} · 实时流式生成中</strong> <span class="caption-5 mono" id="modStreamStatus">SSE</span> </div><div class="ev-card-body mt-sm" id="modStreamBody"><span class="caption-4 muted">正在连接服务端 AI…</span><span class="ai-stream-caret"></span></div>`;
        const bodyEl = out.querySelector('#modStreamBody');
        const statusEl = out.querySelector('#modStreamStatus');
        let streamedSnapshot = '';
        const res = await invokeToolAiStream(tool, masked, {
          stream,
          externalSignal: controller.signal,
          onDelta(text) {
            if (myRun !== runSeq) return;
            streamedSnapshot = text;
            if (bodyEl) bodyEl.innerHTML = `${esc(text)}<span class="ai-stream-caret"></span>`;
          }
        });
        if (myRun !== runSeq) return;
        activeAbort = null; runBtn.disabled = false; stopBtn.hidden = true;
        if (res.ok) {
          const entry = saveToolHistoryEntry({ toolId: tool.id, toolName: tool.name, input: masked, output: res.content, mode: 'cloud', school: appState.school || '' });
          renderResultEntry(entry);
          renderHistory();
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
        out.innerHTML = `<div class="stack-xs"><strong class="title-4 text-danger">暂未获得云端回复</strong><p class="body-6 muted">${esc(res.message)}</p><div><button type="button" class="btn primary sm" id="modFallbackLocalBtn">${iconSvg('file-text', 'sm')} 改用本地结构化框架继续</button></div></div>`;
        out.querySelector('#modFallbackLocalBtn')?.addEventListener('click', runLocalTemplate);
      });
      syncChars();
      renderHistory();
    }
  });
}

export function renderHandbookToolsTab(contentSlot, { activeTrack = 'all', onTrackChange, stream = true } = {}) {
  const tracks = [
    { id: 'all', label: `全部 (${AI_TOOLS.length})` },
    { id: 'study', label: `学业科研 (${AI_TOOLS.filter(t => t.track === 'study').length})` },
    { id: 'life', label: `校园生活 (${AI_TOOLS.filter(t => t.track === 'life').length})` }
  ];
  const shown = activeTrack === 'all' ? AI_TOOLS : AI_TOOLS.filter(t => t.track === activeTrack);
  contentSlot.innerHTML = `<div class="stack-md"><div class="row-between"><div class="row-wrap">${tracks.map(t => `<button type="button" class="wc-filter-chip" data-ttrack="${t.id}" aria-pressed="${activeTrack === t.id ? 'true' : 'false'}">${esc(t.label)}</button>`).join('')}</div><span class="caption-5">输入内容发送前会自动隐藏手机号与学号</span> </div><div class="tools-grid" id="wcToolsGrid">${shown.map(m => `<article class="tool-card surface-lift"><div class="stack-xs"><div class="row-between"><span class="caption-4 text-accent">${esc(m.trackLabel)}</span> <span class="text-accent">${iconSvg(m.icon)}</span> </div><h3 class="heading-4 mt-xs">${esc(m.name)}</h3><p class="body-6 muted">${esc(m.tagline)}</p></div><div class="pt-sm border-t"><button type="button" class="btn ghost sm" data-open-mod="${esc(m.id)}">开始使用 ${iconSvg('arrow-right', 'sm')}</button> </div></article>`).join('')}</div></div>`;
  contentSlot.querySelectorAll('[data-ttrack]').forEach(btn => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-ttrack');
      onTrackChange?.(next);
      renderHandbookToolsTab(contentSlot, { activeTrack: next, onTrackChange, stream });
    });
  });
  contentSlot.querySelectorAll('[data-open-mod]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tool = AI_TOOLS.find(x => x.id === btn.getAttribute('data-open-mod'));
      if (tool) openModuleInteractiveDialog(tool, { stream });
    });
  });
}
