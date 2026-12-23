import { openSheetDialog, showToast } from '../components/feedback.js';
import { esc } from './bus.js';
import { extractDomain as domainFromUrl } from './format-utils.js';
import { normalizeGrade } from './grading.js';
import { iconSvg } from './icons.js';
import { tryNativeSaveFile } from './native-bridge.js';
const FONT = "'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif";
const SERIF = "'Noto Serif SC','Songti SC',Georgia,serif";
const safeDomain = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? domainFromUrl(u) : '');
function cardFrame(width, badgeText, subtitle, innerHtml, footerLeft) {
  return `
    <div style="width:${width}px;box-sizing:border-box;background:#F7F6F2;color:#1A1A18;font-family:${FONT};padding:34px 38px 28px;border:1px solid #DFDDD5;border-top:5px solid #C23B22;"><div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:16px;border-bottom:1px solid #E5E2DA;margin-bottom:20px;">
        <div style="display:flex;align-items:center;gap:10px;"><div style="width:28px;height:28px;border-radius:7px;background:#1A1A18;color:#FFF;display:flex;align-items:center;justify-content:center;font-family:${SERIF};font-weight:600;font-size:14px;">知</div><div><div style="font-size:15px;font-weight:700;color:#1A1A18;">WisdomCampus · 智识校园</div>
            <div style="font-size:11px;color:#6B6A63;">${esc(subtitle)}</div></div></div><span style="font-size:12px;font-weight:600;color:#C23B22;background:rgba(194,59,34,0.08);padding:4px 12px;border-radius:999px;">${esc(badgeText)}</span> </div>
      ${innerHtml}
      <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-top:14px;border-top:1px solid #D9D6CE;font-size:11.5px;color:#6B6A63;"><div>${footerLeft}</div><span style="font-family:Consolas,monospace;color:#C23B22;font-weight:600;">37ni49zdkqqnbtrl1t7.traesite.cn</span> </div></div>
  `;
}
function buildSingleCard({ title, school, lead, steps = [], row = null }) {
  const grade = normalizeGrade(row?.effectiveGrade || row?.grade);
  const domain = safeDomain(row?.source_url) || row?.source_type || '高校公开信息';
  const dateStr = row?.source_date ? String(row.source_date).slice(0, 10) : '近期核验';
  const sealSub = row?.source_date ? String(row.source_date).slice(0, 7) : '官网原文';
  const shown = (steps || []).slice(0, 4);
  const inner = `
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:18px;margin-bottom:14px;"><h1 style="margin:0;font-family:${SERIF};font-size:25px;line-height:1.35;font-weight:600;flex:1;">${esc(title)}</h1>
      <div style="width:60px;height:60px;flex-shrink:0;border-radius:50%;border:1.8px solid #C23B22;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#C23B22;transform:rotate(-8deg);background:rgba(194,59,34,0.03);"><span style="font-family:${SERIF};font-size:11px;font-weight:700;">${grade === 'A' ? '官方核验' : '出处可查'}</span>
        <span style="font-family:Consolas,monospace;font-size:9px;margin-top:2px;">${esc(sealSub)}</span> </div></div><p style="margin:0 0 18px;font-size:14px;line-height:1.75;color:#2E2D29;background:#FFF;border:1px solid #E5E2DA;border-left:3px solid #C23B22;border-radius:8px;padding:13px 15px;">${esc(lead || '')}</p>
    ${shown.length ? `<div style="display:flex;flex-direction:column;gap:10px;margin-bottom:18px;">${shown.map((s, i) => `
      <div style="display:flex;gap:10px;padding-bottom:9px;border-bottom:1px dashed #E5E2DA;"><span style="font-family:Consolas,monospace;font-size:13px;font-weight:700;color:#C23B22;width:24px;flex-shrink:0;">0${i + 1}</span> <div><div style="font-size:14px;font-weight:700;margin-bottom:2px;">${esc(s.title)}</div>
        <div style="font-size:13px;line-height:1.65;color:#52514A;">${esc(String(s.detail || '').slice(0, 170))}${String(s.detail || '').length > 170 ? '…' : ''}</div></div>
      </div>`).join('')}</div>` : ''}`;
  return cardFrame(720, `${school || '全国高校'} · 来源 ${grade} 级`, '365 所高校公开校规批注本 · 查不到就如实说明', inner,
    `<strong style="color:#1A1A18;">官网出处：</strong>${esc(domain)} · 核验于 ${esc(dateStr)}`);
}
function buildCompareCard({ title, topicLabel, items = [] }) {
  const cols = items.slice(0, 3);
  const inner = `
    <h1 style="margin:0 0 16px;font-family:${SERIF};font-size:24px;line-height:1.35;font-weight:600;">${esc(title)}</h1><div style="display:grid;grid-template-columns:repeat(${Math.max(2, cols.length)},minmax(0,1fr));gap:14px;margin-bottom:18px;">
      ${cols.map((it, idx) => {
        const r = it.row;
        const g = r ? normalizeGrade(r.effectiveGrade || r.grade) : '';
        const d = r ? (safeDomain(r.source_url) || r.source_type || '官网公开') : '未收录';
        const dt = r?.source_date ? String(r.source_date).slice(0, 10) : '';
        return `<div style="background:#FFF;border:1px solid #E5E2DA;border-radius:10px;padding:15px;display:flex;flex-direction:column;justify-content:space-between;gap:10px;">
          <div><div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:9px;padding-bottom:8px;border-bottom:1px solid #EFECE5;"><strong style="font-size:15px;">${idx + 1}. ${esc(it.school)}</strong>
              <span style="font-size:11px;font-weight:700;color:${r ? '#C23B22' : '#6B6A63'};background:${r ? 'rgba(194,59,34,0.08)' : '#EFECE5'};padding:2px 8px;border-radius:999px;">${r ? `来源 ${esc(g)} 级` : '暂未收录'}</span>
            </div><div style="font-size:13px;line-height:1.7;color:#3F3E38;">${r ? esc(String(r.answer || '').slice(0, 210)) + (String(r.answer || '').length > 210 ? '…' : '') : '公开条款库暂未收录该校此议题的官方文件，不编造外校口径。'}</div></div>
          <div style="font-size:11px;color:#6B6A63;padding-top:8px;border-top:1px dashed #E5E2DA;">${r ? `${esc(d)}${dt ? ` · ${esc(dt)}` : ''}` : '建议核对本校教务处官网'}</div>
        </div>`;
      }).join('')}
    </div>`;
  return cardFrame(760, topicLabel || '同题多校对照', '跨校校规批注对照 · 严禁跨校张冠李戴', inner, '所有校规条目均附官网出处与核验日期 · 严禁跨校编造');
}
function buildFactCheckCard({ report }) {
  const scoreColor = report.trustScore >= 75 ? '#1D6B45' : (report.trustScore >= 45 ? '#B4690E' : '#C23B22');
  const inner = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;background:#FFF;border:1px solid #E5E2DA;border-left:4px solid ${scoreColor};border-radius:10px;padding:16px 18px;margin-bottom:16px;"><div><div style="font-size:12px;color:#6B6A63;">AI 幻觉照妖镜 · 综合可信度体检</div>
        <div style="font-size:17px;font-weight:700;margin-top:4px;color:#1A1A18;">${esc(report.headline)}</div></div><div style="text-align:right;flex-shrink:0;"><span style="font-family:Consolas,monospace;font-size:34px;font-weight:800;color:${scoreColor};">${report.trustScore}</span> <span style="font-size:13px;color:#6B6A63;">/100</span> </div></div>
    <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:18px;">
      ${(report.items || []).slice(0, 5).map((it, i) => {
        const c = it.status === 'verified' ? '#1D6B45' : (it.status === 'conflict' ? '#C23B22' : '#B4690E');
        return `<div style="background:#FFF;border:1px solid #E5E2DA;border-radius:8px;padding:12px 14px;">
          <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-bottom:5px;"><strong style="color:${c};">0${i + 1} · ${esc(it.label)}</strong> <span style="color:#6B6A63;">${esc(it.officialDomain || '')}</span> </div>
          <div style="font-size:13.5px;font-weight:600;margin-bottom:4px;${it.status === 'conflict' ? 'text-decoration:line-through;text-decoration-color:#C23B22;color:#7D7B73;' : ''}">「${esc(it.claim)}」</div>${it.numericDiff ? `<div style="display:inline-flex;align-items:center;gap:8px;margin-bottom:5px;padding:3px 9px;border-radius:6px;background:#F7F6F2;border:1px solid #DFDDD5;font-size:11.5px;font-family:Consolas,monospace;"><span style="color:#C23B22;text-decoration:line-through;font-weight:700;">原说法：${esc(it.numericDiff.claimed)}</span><span style="color:#6B6A63;">→</span><span style="color:#1D6B45;font-weight:700;">官网：${esc(it.numericDiff.official)}</span></div>` : ''}<div style="font-size:12.5px;line-height:1.6;color:#4B4A44;">${esc(it.reason)}</div>
        </div>`;
      }).join('')}
    </div>`;
  return cardFrame(720, `${report.targetSchool} · 朱砂辟谣卷`, '365 校官网真库逐句打假 · 拒绝通用 AI 胡编', inner,
    `证实 ${report.counts.verified} · 冲突 ${report.counts.conflict} · 串校 ${report.counts.crossSchool} · 无依据 ${report.counts.unverified}`);
}
function buildSimulatorCard({ result, pk = null }) {
  if (pk && pk.resA && pk.resB) {
    const sideBlock = (res, isWin) => {
      const vc = res.verdict === 'eligible' ? '#1D6B45' : (res.verdict === 'blocked' ? '#C23B22' : '#B4690E');
      return `<div style="background:#FFF;border:1px solid #E5E2DA;border-top:4px solid ${vc};border-radius:10px;padding:13px 15px;display:flex;flex-direction:column;gap:7px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;"><strong style="font-size:15px;color:#1A1A18;">${esc(res.school)}</strong><span style="font-size:10.5px;font-weight:700;color:${vc};background:#F7F6F2;border:1px solid #E5E2DA;padding:2px 8px;border-radius:999px;">${isWin ? '相对有利' : esc(res.verdictTitle)}</span></div>
        <div style="font-size:12px;line-height:1.55;color:#4B4A44;">${esc(res.verdictSummary)}</div>
        ${(res.checks || []).slice(0, 4).map(c => {
          const col = c.status === 'pass' ? '#1D6B45' : (c.status === 'blocker' ? '#C23B22' : '#B4690E');
          return `<div style="font-size:11.5px;padding:5px 8px;border-radius:6px;background:#F7F6F2;display:flex;justify-content:space-between;gap:8px;"><span style="color:#1A1A18;font-weight:600;">${esc(c.label)}</span><span style="color:${col};font-weight:700;flex-shrink:0;">${c.status === 'pass' ? '通过' : (c.status === 'blocker' ? '硬红线' : '需确认')}</span></div>`;
        }).join('')}
        <div style="font-size:10.5px;color:#6B6A63;margin-top:auto;padding-top:6px;border-top:1px dashed #E5E2DA;">${res.officialMeta ? `${esc(res.officialMeta.domain)} · ${esc(res.officialMeta.sourceDate)}` : '公开库未收录，不编造外校口径'}</div>
      </div>`;
    };
    const inner = `
      <div style="background:#FFF;border:1px solid #E5E2DA;border-left:4px solid #C23B22;border-radius:10px;padding:15px 18px;margin-bottom:14px;">
        <div style="font-size:11.5px;color:#6B6A63;">双校同条件沙盘裁决 · ${esc(pk.resA.scenario.label)}</div>
        <div style="font-family:${SERIF};font-size:21px;font-weight:700;margin:4px 0 6px;">${esc(pk.resA.school)} <span style="color:#C23B22;">vs</span> ${esc(pk.resB.school)}</div>
        <div style="font-size:13px;line-height:1.6;color:#3F3E38;">${esc(pk.summary || '')}</div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:16px;">${sideBlock(pk.resA, pk.advantageSchool === pk.resA.school)}${sideBlock(pk.resB, pk.advantageSchool === pk.resB.school)}</div>`;
    return cardFrame(760, '双校 PK 沙盘图', '同条件跨校资格与红线实时对决 · 绝不跨校编造', inner,
      `对照议题：${esc(pk.resA.scenario.label)} · 均源自各校公开条文`);
  }
  const vColor = result.verdict === 'eligible' ? '#1D6B45' : (result.verdict === 'blocked' ? '#C23B22' : '#B4690E');
  const inner = `
    <div style="background:#FFF;border:1px solid #E5E2DA;border-left:4px solid ${vColor};border-radius:10px;padding:16px 18px;margin-bottom:16px;"><div style="font-size:12px;color:#6B6A63;">${esc(result.school)} · ${esc(result.scenario.label)}决策推演结论</div>
      <div style="font-family:${SERIF};font-size:21px;font-weight:700;color:${vColor};margin:4px 0 6px;">${esc(result.verdictTitle)}</div><div style="font-size:13.5px;line-height:1.7;color:#2E2D29;">${esc(result.verdictSummary)}</div></div><div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px;">
      ${(result.checks || []).slice(0, 5).map(c => {
        const tag = c.status === 'pass' ? '通过' : (c.status === 'blocker' ? '硬性红线' : '需确认');
        const col = c.status === 'pass' ? '#1D6B45' : (c.status === 'blocker' ? '#C23B22' : '#B4690E');
        return `<div style="background:#FFF;border:1px solid #E5E2DA;border-radius:8px;padding:10px 13px;">
          <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:3px;"><strong>${esc(c.label)}</strong><span style="color:${col};font-weight:700;">${tag}</span></div><div style="font-size:12.5px;color:#52514A;">${esc(c.reason)}</div>
        </div>`;
      }).join('')}
    </div>
    ${result.benchmark?.totalPeers ? `<div style="font-size:12px;color:#52514A;background:#EFECE5;border-radius:8px;padding:10px 13px;margin-bottom:14px;">全国 ${result.benchmark.totalPeers} 校同题严苛度参考：较严格 ${result.benchmark.strictPct}% · 较宽松 ${result.benchmark.flexiblePct}%</div>` : ''}`;
  return cardFrame(720, `${result.school} · 沙盘体检卡`, '资格与流程决策沙盘 · 依据官网红线实时推演', inner,
    result.officialMeta ? `依据：${esc(result.officialMeta.domain)} · ${esc(result.officialMeta.sourceDate)}` : '诚实边界：未收录条款不套用外校规定');
}
function buildRadarCard({ schoolA = '', schoolB = '', dimensions = [], evalA = [], evalB = [], avgA = 0, avgB = 0 }) {
  const rowsHtml = dimensions.map((d, i) => {
    const a = evalA[i] || { score: 0, tag: '暂未收录' };
    const b = evalB[i] || { score: 0, tag: '暂未收录' };
    return `<div style="display:grid;grid-template-columns:108px 1fr 1fr;gap:10px;align-items:center;background:#FFF;border:1px solid #E5E2DA;border-radius:8px;padding:10px 14px;font-size:13px;"><strong style="color:#1A1A18;">0${i + 1} · ${esc(d.label)}</strong><span style="color:#2E2D29;">${esc(schoolA)} <strong style="font-family:Consolas,monospace;">${a.score || '—'}</strong> <span style="font-size:11.5px;color:#6B6A63;">(${esc(a.tag)})</span></span><span style="color:#C23B22;">${esc(schoolB)} <strong style="font-family:Consolas,monospace;">${b.score || '—'}</strong> <span style="font-size:11.5px;color:#6B6A63;">(${esc(b.tag)})</span></span></div>`;
  }).join('');
  const inner = `<div style="display:flex;align-items:center;justify-content:space-between;background:#FFF;border:1px solid #E5E2DA;border-left:4px solid #C23B22;border-radius:10px;padding:14px 18px;margin-bottom:14px;"><div><div style="font-size:12px;color:#6B6A63;">双校六维政策体检雷达 · 宽松与透明度评分（30–95）</div><div style="font-family:${SERIF};font-size:20px;font-weight:700;margin-top:3px;">${esc(schoolA)} <span style="color:#C23B22;">vs</span> ${esc(schoolB)}</div></div><div style="text-align:right;font-family:Consolas,monospace;font-size:14px;"><div><strong>${esc(schoolA)}</strong> 均分 ${avgA || '—'}</div><div style="color:#C23B22;"><strong>${esc(schoolB)}</strong> 均分 ${avgB || '—'}</div></div></div><div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px;">${rowsHtml}</div>`;
  return cardFrame(740, '六维政策体检卡', '365 校官网真库六维并行对照 · 未收录维度如实留白', inner, '每项评分均源自两校公开条文实测 · 绝不跨校编造');
}
function buildPassportCard({ passport }) {
  if (!passport) return '';
  const toneColor = passport.stamp.tone === 'safe' ? '#1D6B45' : (passport.stamp.tone === 'danger' ? '#C23B22' : (passport.stamp.tone === 'warn' ? '#B4690E' : '#6B6A63'));
  const itemsHtml = (passport.items || []).slice(0, 8).map((it, i) => {
    const col = it.severity === 'danger' ? '#C23B22' : (it.severity === 'safe' ? '#1D6B45' : (it.severity === 'warn' ? '#B4690E' : '#6B6A63'));
    return `<div style="background:#FFF;border:1px solid #E5E2DA;border-left:3px solid ${col};border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:4px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12px;">
        <strong style="color:#1A1A18;">0${i + 1} · ${esc(it.label)}</strong>
        <span style="font-size:10.5px;font-weight:700;color:${col};background:${it.severity === 'missing' ? '#EFECE5' : 'rgba(26,26,24,0.04)'};padding:1px 6px;border-radius:999px;">${esc(it.severityLabel)}</span>
      </div>
      <div style="font-size:11.5px;line-height:1.5;color:#3F3E38;">${esc(String(it.alertText || '').slice(0, 56))}${String(it.alertText || '').length > 56 ? '…' : ''}</div>
      <div style="font-size:10.5px;color:#6B6A63;">${it.domain ? `${esc(it.domain)}${it.sourceDate ? ` · ${esc(it.sourceDate)}` : ''}` : '公开库未收录，不编造外校口径'}</div>
    </div>`;
  }).join('');
  const inner = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:18px;background:#FFF;border:1px solid #E5E2DA;border-left:4px solid ${toneColor};border-radius:10px;padding:16px 18px;margin-bottom:14px;">
      <div style="flex:1;min-width:0;">
        <div style="font-size:11.5px;color:#6B6A63;">本科生校规护照 · ${esc(passport.profile?.label || '全维度体检')} · ${esc(passport.generatedAt || '')}</div>
        <div style="font-family:${SERIF};font-size:23px;font-weight:700;color:#1A1A18;margin:4px 0 6px;">${esc(passport.school)}</div>
        <div style="font-size:12.5px;line-height:1.6;color:#4B4A44;">${esc(passport.stamp.summary || '')}</div>
      </div>
      <div style="display:flex;align-items:center;gap:14px;flex-shrink:0;">
        <div style="text-align:right;">
          <div style="font-size:10.5px;color:#6B6A63;">透明指数</div>
          <div style="font-family:Consolas,monospace;font-size:32px;font-weight:800;line-height:1;color:${toneColor};">${passport.transparencyScore}</div>
          <div style="font-size:10.5px;color:#6B6A63;margin-top:2px;">官网 ${passport.directLinkCount}/${passport.totalDims} · 红线 ${passport.dangerCount}</div>
        </div>
        <div style="width:62px;height:62px;border-radius:50%;border:2px solid ${toneColor};display:flex;flex-direction:column;align-items:center;justify-content:center;color:${toneColor};transform:rotate(-8deg);background:rgba(194,59,34,0.03);">
          <span style="font-family:${SERIF};font-size:12px;font-weight:700;text-align:center;line-height:1.15;">${esc(passport.stamp.text)}</span>
          <span style="font-family:Consolas,monospace;font-size:8.5px;margin-top:2px;">WC PASS</span>
        </div>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:16px;">${itemsHtml}</div>`;
  return cardFrame(760, `${passport.school} · 校规护照`, '365 校官网真库 8 维并发体检 · 查不到如实留白', inner,
    `已收录 ${passport.coveredCount}/${passport.totalDims} 项 · 直链官网 ${passport.directLinkCount} 项 · 红线密集 ${passport.dangerCount} 项`);
}
function buildPassportPkCard({ pk }) {
  if (!pk) return '';
  const rowsHtml = (pk.diffs || []).slice(0, 8).map((d, i) => {
    const badgeCol = d.edge === 'a' ? '#1A1A18' : (d.edge === 'b' ? '#C23B22' : '#6B6A63');
    return `<div style="display:grid;grid-template-columns:108px 1fr 1fr;gap:10px;align-items:start;background:#FFF;border:1px solid #E5E2DA;border-radius:8px;padding:10px 12px;font-size:12px;">
      <div><strong style="color:#1A1A18;">0${i + 1} · ${esc(d.label)}</strong><div style="font-size:10.5px;font-weight:700;color:${badgeCol};margin-top:3px;">${esc(d.edgeLabel)}</div></div>
      <div style="color:#2E2D29;line-height:1.5;"><strong style="font-family:Consolas,monospace;">${d.a.score || '—'}</strong> · ${esc(String(d.a.alertText || '').slice(0, 44))}${String(d.a.alertText || '').length > 44 ? '…' : ''}</div>
      <div style="color:#52514A;line-height:1.5;"><strong style="font-family:Consolas,monospace;color:#C23B22;">${d.b.score || '—'}</strong> · ${esc(String(d.b.alertText || '').slice(0, 44))}${String(d.b.alertText || '').length > 44 ? '…' : ''}</div>
    </div>`;
  }).join('');
  const inner = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;background:#FFF;border:1px solid #E5E2DA;border-left:4px solid #C23B22;border-radius:10px;padding:16px 18px;margin-bottom:14px;">
      <div style="flex:1;">
        <div style="font-size:11.5px;color:#6B6A63;">双校 8 维校规护照巅峰 PK · ${esc(pk.generatedAt || '')}</div>
        <div style="font-family:${SERIF};font-size:22px;font-weight:700;margin:4px 0;">${esc(pk.schoolA)} <span style="color:#C23B22;">vs</span> ${esc(pk.schoolB)}</div>
        <div style="font-size:12.5px;line-height:1.6;color:#4B4A44;">${esc(pk.verdict.summary || '')}</div>
      </div>
      <div style="display:flex;align-items:center;gap:12px;flex-shrink:0;">
        <div style="text-align:right;font-family:Consolas,monospace;font-size:13px;">
          <div><strong>${esc(pk.schoolA)}</strong> ${pk.passA.transparencyScore}分</div>
          <div style="color:#C23B22;"><strong>${esc(pk.schoolB)}</strong> ${pk.passB.transparencyScore}分</div>
          <div style="font-size:11px;color:#6B6A63;margin-top:2px;">胜出 ${pk.winsA} : ${pk.winsB}</div>
        </div>
        <div style="width:62px;height:62px;border-radius:50%;border:2px solid #C23B22;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#C23B22;transform:rotate(-8deg);background:rgba(194,59,34,0.04);">
          <span style="font-family:${SERIF};font-size:11.5px;font-weight:700;text-align:center;line-height:1.15;">${esc(pk.verdict.badge)}</span>
          <span style="font-family:Consolas,monospace;font-size:8.5px;margin-top:2px;">8D PK</span>
        </div>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px;">${rowsHtml}</div>`;
  return cardFrame(780, '双校校规护照 PK', '365 校官网真库 8 维并排硬核对决 · 单方缺条文绝不跨校编造', inner,
    `${esc(pk.schoolA)} 官网直达 ${pk.passA.directLinkCount}/8 · ${esc(pk.schoolB)} 官网直达 ${pk.passB.directLinkCount}/8`);
}
function buildNoticeAuditCard({ parsed, audit, matchedRow = null }) {
  if (!parsed) return '';
  const col = audit?.status === 'verified' ? '#1D6B45' : (audit?.status === 'needs_attention' ? '#C23B22' : '#B4690E');
  const domain = matchedRow?.source_url ? safeDomain(matchedRow.source_url) : '';
  const inner = `
    <div style="background:#FFF;border:1px solid #E5E2DA;border-left:4px solid ${col};border-radius:10px;padding:15px 18px;margin-bottom:14px;">
      <div style="font-size:11.5px;font-weight:700;color:${col};">${esc(audit?.badge || '校园通知核验')}</div>
      <div style="font-family:${SERIF};font-size:21px;font-weight:700;margin:4px 0 6px;">${esc(parsed.school || '校园')} · ${esc(parsed.topic || '通知核验办事卡')}</div>
      <div style="font-size:13px;line-height:1.65;color:#4B4A44;">${esc(audit?.summary || '')}</div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:14px;font-size:12.5px;">
      <div style="background:#FFF;border:1px solid #E5E2DA;border-radius:8px;padding:10px 12px;"><strong style="color:#C23B22;">截止时间</strong><div style="margin-top:4px;color:#2E2D29;">${esc(parsed.deadlines?.length ? parsed.deadlines.join(' / ') : '通知未写明，务必向辅导员确认')}</div></div>
      <div style="background:#FFF;border:1px solid #E5E2DA;border-radius:8px;padding:10px 12px;"><strong>受理部门 / 地点</strong><div style="margin-top:4px;color:#2E2D29;">${esc(parsed.offices?.length ? parsed.offices.join(' · ') : '建议先问学院教务办')}</div></div>
      <div style="background:#FFF;border:1px solid #E5E2DA;border-radius:8px;padding:10px 12px;"><strong>所需材料 / 签章</strong><div style="margin-top:4px;color:#2E2D29;">${esc(parsed.materials?.length ? parsed.materials.join('、') : '通知未列明材料清单')}</div></div>
      <div style="background:#FFF;border:1px solid #E5E2DA;border-radius:8px;padding:10px 12px;"><strong style="color:#C23B22;">防跑空红线</strong><div style="margin-top:4px;color:#2E2D29;">${esc(parsed.risks?.length ? parsed.risks.join('；') : '建议提前 1 天提交')}</div></div>
    </div>
    <div style="display:flex;flex-direction:column;gap:7px;margin-bottom:16px;">
      ${(parsed.checklist || []).slice(0, 5).map((it, idx) => `<div style="background:#FFF;border:1px solid #E5E2DA;border-radius:8px;padding:9px 12px;font-size:12.5px;"><strong style="color:#C23B22;">0${idx + 1} · ${esc(it.phase)}</strong> <span style="color:#2E2D29;">${esc(it.text)}</span></div>`).join('')}
    </div>`;
  return cardFrame(740, `${parsed.school || '校园'} · 通知核验卡`, '对照 365 校官网真库查漏补缺 · 自动本地隐私脱敏', inner,
    domain ? `本校官网核验出处：${esc(domain)}` : '本地解析 · 公开库未收录条文绝不套用外校规定');
}
export const SHARE_CARD_MODES = ['single', 'compare', 'factcheck', 'simulator', 'radar', 'passport', 'passportPk', 'noticeAudit'];
export async function exportAnnotationShareCard(payload = {}) {
  const mode = payload.mode || 'single';
  const stage = document.createElement('div');
  stage.style.cssText = 'position:fixed;left:-9999px;top:0;z-index:-1;pointer-events:none;';
  const builders = { compare: buildCompareCard, factcheck: buildFactCheckCard, simulator: buildSimulatorCard, radar: buildRadarCard, passport: buildPassportCard, passportPk: buildPassportPkCard, noticeAudit: buildNoticeAuditCard };
  stage.innerHTML = (builders[mode] || buildSingleCard)(payload);
  document.body.appendChild(stage);
  try {
    if (!stage.firstElementChild) return { ok: false, error: '卡片内容为空' };
    const mod = await import('html2canvas');
    const html2canvas = mod.default || mod;
    const canvas = await html2canvas(stage.firstElementChild, { scale: 2, backgroundColor: '#F7F6F2', useCORS: true, logging: false });
    const dataUrl = canvas.toDataURL('image/png');
    const safeTag = String(payload.filenameTag || payload.school || '校规批注').replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]+/g, '-').slice(0, 28);
    const filename = `WisdomCampus-${safeTag}-批注卡.png`;
    openSheetDialog({
      id: 'wcShareCardDialog',
      title: '高清批注卡片图已生成',
      bodyHtml: `
        <div class="stack-sm"><p class="caption-4">2x 高清暖纸+朱砂排版，带官网出处与核验日期，可直接下载转发群聊。</p><div style="border-radius:var(--radius-md);overflow:hidden;border:1px solid var(--border);background:#F7F6F2;"><img src="${dataUrl}" alt="${esc(payload.title || '批注卡片')}" style="display:block;width:100%;height:auto;"></div>
        </div>`,
      footerHtml: `
        <form method="dialog"><button class="btn ghost sm" value="cancel">关闭</button></form>
        <button type="button" class="btn ghost sm" id="shareCardCopyImgBtn">${iconSvg('copy', 'sm')} 复制图片</button>
        <button type="button" class="btn primary sm" id="shareCardDlBtn">${iconSvg('download', 'sm')} 下载高清 PNG</button>`,
      onMount(dlg) {
        dlg.querySelector('#shareCardCopyImgBtn')?.addEventListener('click', async () => {
          try {
            if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
              throw new Error('unsupported');
            }
            const blob = await new Promise((resolve, reject) => {
              canvas.toBlob(b => (b ? resolve(b) : reject(new Error('blob'))), 'image/png');
            });
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            showToast('已复制高清图片，可直接粘贴到微信或文档', 'success');
          } catch {
            showToast('当前浏览器不支持直接复制图片，请点击「下载高清 PNG」', 'info', 3500);
          }
        });
        dlg.querySelector('#shareCardDlBtn')?.addEventListener('click', () => {
          if (tryNativeSaveFile({ filename, content: dataUrl, mimeType: 'image/png', share: true })) {
            showToast(`已调用系统分享 / 保存 ${filename}`, 'success');
            return;
          }
          const a = document.createElement('a');
          a.href = dataUrl; a.download = filename;
          document.body.appendChild(a); a.click(); a.remove();
          showToast(`已保存 ${filename}`, 'success');
        });
        dlg.addEventListener('close', () => {
          try { canvas.width = 0; canvas.height = 0; } catch {}
        }, { once: true });
      }
    });
    return { ok: true, filename, dataUrl };
  } finally { stage.remove(); }
}
