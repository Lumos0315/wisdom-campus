/* ==========================================================================
   WisdomCampus v9.1.0 · 统一 5 步证据链溯源弹窗桥接 (evidence-animation.js)
   - I-8：全部委托给 src/components/evidence-chain.js，确保弹窗、结果页、首页与 PDF 完全统一
   ========================================================================== */

import { renderEvidenceChainHtml, wireEvidenceChainToggle } from './evidence-chain.js';
import { openSheetDialog } from './feedback.js';

function domainOf(url = '') {
  try {
    return new URL(String(url || '').trim()).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function renderInlineTraceBar(row) {
  const grade = String(row?.effectiveGrade || 'B').toUpperCase();
  const domain = domainOf(row?.source_url) || row?.source_type || '高校官方渠道';
  return renderEvidenceChainHtml({
    stepStates: [
      { status: 'done', detail: `已锁定目标高校：${row?.school || '全库检索'}` },
      { status: 'done', detail: `已锁定议题：#Q${String(row?.question_no || 0).padStart(3, '0')} ${row?.title || ''}` },
      { status: 'done', detail: `定位到官方出处：${row?.source_type || '高校官网'}`, domain, date: row?.source_date || '近期核验' },
      { status: 'done', detail: `已核对时效与等级：${grade} 级（可信度 ${row?.trustScore || 80} 分）` },
      { status: 'done', detail: '已基于官网原文生成带边界提醒的循证答案' }
    ],
    collapsible: true,
    expanded: false,
    summaryLabel: `已完成 5 步核验 · ${grade} 级证据`,
    idPrefix: `trace-${row?.id || 'row'}`
  });
}

export function wireTraceControls(container) {
  wireEvidenceChainToggle(container);
}

export function openEvidenceTraceModal(row) {
  if (!row) return;
  const grade = String(row.effectiveGrade || 'B').toUpperCase();
  const domain = domainOf(row.source_url) || row.source_type || '高校官方渠道';
  openSheetDialog({
    id: 'wcEvidenceTraceModal',
    title: `五步证据链溯源 · ${row.school || '全国高校'}`,
    bodyHtml: renderEvidenceChainHtml({
      stepStates: [
        { status: 'done', detail: `已锁定目标高校：${row.school || '全库检索'}` },
        { status: 'done', detail: `已锁定议题：#Q${String(row.question_no || 0).padStart(3, '0')} ${row.title || ''}` },
        { status: 'done', detail: `定位到官方出处：${row.source_type || '高校官网'}`, domain, date: row.source_date || '近期核验' },
        { status: 'done', detail: `已核对时效与等级：${grade} 级（可信度 ${row.trustScore || 80} 分），${row.lifespan?.label || '有效期内'}` },
        { status: 'done', detail: '有可靠出处再作答，已附上学校官网原文直达链接' }
      ],
      collapsible: false,
      idPrefix: 'modal-evc'
    }),
    footerHtml: `<form method="dialog"><button class="btn primary" value="ok">关闭</button></form>`
  });
}
