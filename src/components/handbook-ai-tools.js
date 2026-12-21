import { streamAiCompletion } from '../lib/ai-stream.js';
import { appState, esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';
import { openSheetDialog, showToast } from './feedback.js';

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
  openSheetDialog({
    id: 'wcModuleDialog',
    title: tool.name,
    bodyHtml: `<div class="stack-sm"><p class="body-3">${esc(tool.tagline)}</p><div class="ev-card-caveat"><strong>怎么用效果最好：</strong>${esc(tool.method)}</div><div><label class="caption-3" for="modInputArea">写下你的情况（自动隐藏隐私信息）</label> <textarea id="modInputArea" class="field mt-xs" rows="4" placeholder="${esc(prompts[0] || '')}"></textarea></div>${prompts.length ? `<div class="row-wrap">${prompts.map((p, i) => `<button type="button" class="wc-filter-chip" data-fill-prompt="${esc(p)}">填入示例 ${i + 1}</button>`).join('')}</div>` : ''}<div id="modOutBox" class="surface-paper" hidden></div></div>`,
    footerHtml: `<form method="dialog"><button class="btn ghost sm" value="cancel">关闭</button></form><button type="button" class="btn ghost sm" id="modClearBtn">清空</button> <button type="button" class="btn ghost sm" id="modStopBtn" hidden>${iconSvg('pause', 'sm')} 停止生成</button> <button type="button" class="btn primary sm" id="modRunBtn">${iconSvg(tool.icon, 'sm')} 开始分析</button>`,
    onMount(dlg) {
      const ta = dlg.querySelector('#modInputArea');
      const out = dlg.querySelector('#modOutBox');
      const runBtn = dlg.querySelector('#modRunBtn');
      const stopBtn = dlg.querySelector('#modStopBtn');
      const clearBtn = dlg.querySelector('#modClearBtn');
      let activeAbort = null;
      let runSeq = 0;
      dlg.addEventListener('close', () => { runSeq += 1; try { activeAbort?.abort(); } catch {} });
      dlg.querySelectorAll('[data-fill-prompt]').forEach(b => b.addEventListener('click', () => { ta.value = b.getAttribute('data-fill-prompt'); ta.focus(); }));
      stopBtn.addEventListener('click', () => {
        const titleEl = out.querySelector('#modStreamTitle');
        if (titleEl) titleEl.textContent = `${tool.name} · 已停止生成`;
        activeAbort?.abort();
      });
      clearBtn.addEventListener('click', () => {
        runSeq += 1;
        if (activeAbort) { try { activeAbort.abort(); } catch {} activeAbort = null; }
        ta.value = ''; out.hidden = true; out.innerHTML = ''; runBtn.disabled = false; stopBtn.hidden = true; ta.focus();
      });
      runBtn.addEventListener('click', async () => {
        const val = ta.value.trim();
        if (val.length < 4) { showToast('请先写下至少 4 个字', 'error'); ta.focus(); return; }
        const masked = window.WCCore?.maskPII ? window.WCCore.maskPII(val) : val;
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
          out.innerHTML = `<div class="row-between"><strong class="title-4 text-accent">${esc(tool.name)} · 分析结果</strong> <button type="button" class="btn quiet sm" id="modCopyOutBtn">${iconSvg('copy', 'sm')} 复制</button> </div><div class="ev-card-body mt-sm">${esc(res.content)}</div>`;
          out.querySelector('#modCopyOutBtn')?.addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(res.content); showToast('已复制分析结果', 'success'); }
            catch { showToast('请手动选中复制', 'info'); }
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
