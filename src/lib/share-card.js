/* ==========================================================================
   WisdomCampus · 可转发批注卡片图生成器 (share-card.js)
   - 按需动态加载 html2canvas（零首屏开销、零新增第三方依赖）
   - 支持单校文章批注卡（mode: 'single'）与多校并排对比批注卡（mode: 'compare'）
   - 输出 2x 高清暖纸+朱砂印章 PNG，带弹窗预览与一键下载
   ========================================================================== */

import { openSheetDialog, showToast } from '../components/feedback.js';
import { esc } from './bus.js';
import { normalizeGrade } from './grading.js';
import { iconSvg } from './icons.js';

function domainFromUrl(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function buildSingleCardMarkup({ title, school, lead, steps = [], row = null }) {
  const grade = normalizeGrade(row?.effectiveGrade || row?.grade);
  const domain = domainFromUrl(row?.source_url || '') || row?.source_type || '高校公开信息';
  const dateStr = row?.source_date ? String(row.source_date).slice(0, 10) : '近期核验';
  const sealSub = row?.source_date ? String(row.source_date).slice(0, 7) : '官网原文';
  const shownSteps = (steps || []).slice(0, 4);

  return `
    <div style="width:720px;box-sizing:border-box;background:#F7F6F2;color:#1A1A18;font-family:'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif;padding:36px 40px 30px;border:1px solid #DFDDD5;border-top:5px solid #C23B22;position:relative;">
      <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:18px;border-bottom:1px solid #E5E2DA;margin-bottom:24px;">
        <div style="display:flex;align-items:center;gap:10px;">
          <div style="width:30px;height:30px;border-radius:7px;background:#1A1A18;color:#FFFFFF;display:flex;align-items:center;justify-content:center;font-family:'Noto Serif SC',Georgia,serif;font-weight:600;font-size:15px;">知</div>
          <div>
            <div style="font-size:15px;font-weight:700;letter-spacing:-0.01em;color:#1A1A18;">WisdomCampus · 智识校园</div>
            <div style="font-size:11px;color:#6B6A63;">365 所高校公开校规批注本 · 查不到就如实说明</div>
          </div>
        </div>
        <div style="font-size:12px;font-weight:600;color:#C23B22;background:rgba(194,59,34,0.08);padding:5px 12px;border-radius:999px;">
          ${esc(school || '全国高校')} · 来源 ${esc(grade)} 级
        </div>
      </div>

      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:20px;margin-bottom:16px;">
        <h1 style="margin:0;font-family:'Noto Serif SC','Songti SC',Georgia,serif;font-size:26px;line-height:1.35;font-weight:600;color:#1A1A18;flex:1;">
          ${esc(title)}
        </h1>
        <div style="width:62px;height:62px;flex-shrink:0;border-radius:50%;border:1.8px solid #C23B22;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#C23B22;transform:rotate(-8deg);background:rgba(194,59,34,0.03);">
          <span style="font-family:'Noto Serif SC',serif;font-size:11px;font-weight:700;line-height:1.2;">${grade === 'A' ? '官方核验' : '出处可查'}</span>
          <span style="font-family:Consolas,monospace;font-size:9px;margin-top:2px;">${esc(sealSub)}</span>
        </div>
      </div>

      <p style="margin:0 0 20px;font-size:14.5px;line-height:1.75;color:#2E2D29;background:#FFFFFF;border:1px solid #E5E2DA;border-left:3px solid #C23B22;border-radius:8px;padding:14px 16px;">
        ${esc(lead || '')}
      </p>

      ${shownSteps.length ? `
        <div style="display:flex;flex-direction:column;gap:12px;margin-bottom:22px;">
          ${shownSteps.map((s, idx) => `
            <div style="display:flex;align-items:flex-start;gap:12px;padding-bottom:10px;border-bottom:1px dashed #E5E2DA;">
              <span style="font-family:Consolas,monospace;font-size:13px;font-weight:700;color:#C23B22;width:24px;flex-shrink:0;padding-top:2px;">0${idx + 1}</span>
              <div style="flex:1;min-width:0;">
                <div style="font-size:14px;font-weight:700;color:#1A1A18;margin-bottom:3px;">${esc(s.title)}</div>
                <div style="font-size:13px;line-height:1.68;color:#52514A;">${esc(String(s.detail || '').slice(0, 170))}${String(s.detail || '').length > 170 ? '…' : ''}</div>
              </div>
            </div>
          `).join('')}
        </div>
      ` : ''}

      <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-top:16px;border-top:1px solid #D9D6CE;font-size:11.5px;color:#6B6A63;">
        <div>
          <strong style="color:#1A1A18;">官网出处：</strong>${esc(domain)} · 核验于 ${esc(dateStr)}
        </div>
        <div style="font-family:Consolas,monospace;color:#C23B22;font-weight:600;">37ni49zdkqqnbtrl1t7.traesite.cn</div>
      </div>
    </div>
  `;
}

function buildCompareCardMarkup({ title, topicLabel, items = [] }) {
  const cols = items.slice(0, 3);
  return `
    <div style="width:760px;box-sizing:border-box;background:#F7F6F2;color:#1A1A18;font-family:'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif;padding:34px 36px 28px;border:1px solid #DFDDD5;border-top:5px solid #C23B22;">
      <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:16px;border-bottom:1px solid #E5E2DA;margin-bottom:22px;">
        <div style="display:flex;align-items:center;gap:10px;">
          <div style="width:28px;height:28px;border-radius:7px;background:#1A1A18;color:#FFFFFF;display:flex;align-items:center;justify-content:center;font-family:'Noto Serif SC',Georgia,serif;font-weight:600;font-size:14px;">知</div>
          <div style="font-size:15px;font-weight:700;color:#1A1A18;">WisdomCampus · 跨校校规批注对照</div>
        </div>
        <span style="font-size:12px;font-weight:600;color:#C23B22;background:rgba(194,59,34,0.08);padding:4px 11px;border-radius:999px;">
          ${esc(topicLabel || '同题多校对照')}
        </span>
      </div>

      <h1 style="margin:0 0 18px;font-family:'Noto Serif SC','Songti SC',Georgia,serif;font-size:24px;line-height:1.35;font-weight:600;color:#1A1A18;">
        ${esc(title)}
      </h1>

      <div style="display:grid;grid-template-columns:repeat(${Math.max(2, cols.length)},minmax(0,1fr));gap:14px;margin-bottom:20px;">
        ${cols.map((it, idx) => {
          const row = it.row;
          const grade = row ? normalizeGrade(row.effectiveGrade || row.grade) : '';
          const domain = row ? (domainFromUrl(row.source_url || '') || row.source_type || '官网公开') : '未收录';
          const dateStr = row?.source_date ? String(row.source_date).slice(0, 10) : '';
          return `
            <div style="background:#FFFFFF;border:1px solid #E5E2DA;border-radius:10px;padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
              <div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #EFECE5;">
                  <strong style="font-size:16px;color:#1A1A18;">${idx + 1}. ${esc(it.school)}</strong>
                  ${row
                    ? `<span style="font-size:11px;font-weight:700;color:#C23B22;background:rgba(194,59,34,0.08);padding:2px 8px;border-radius:999px;">来源 ${esc(grade)} 级</span>`
                    : `<span style="font-size:11px;color:#6B6A63;background:#EFECE5;padding:2px 8px;border-radius:999px;">暂未收录</span>`}
                </div>
                <div style="font-size:13px;line-height:1.72;color:#3F3E38;">
                  ${row
                    ? esc(String(row.answer || '').slice(0, 210)) + (String(row.answer || '').length > 210 ? '…' : '')
                    : '公开条款库暂未收录该校此议题的官方文件，不编造外校口径。'}
                </div>
              </div>
              <div style="font-size:11px;color:#6B6A63;padding-top:8px;border-top:1px dashed #E5E2DA;">
                ${row ? `${esc(domain)}${dateStr ? ` · ${esc(dateStr)}` : ''}` : '建议核对本校教务处官网'}
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;padding-top:14px;border-top:1px solid #D9D6CE;font-size:11.5px;color:#6B6A63;">
        <span>所有校规条目均附官网出处与核验日期 · 严禁跨校编造</span>
        <span style="font-family:Consolas,monospace;color:#C23B22;font-weight:600;">37ni49zdkqqnbtrl1t7.traesite.cn</span>
      </div>
    </div>
  `;
}

export async function exportAnnotationShareCard(payload = {}) {
  const mode = payload.mode === 'compare' ? 'compare' : 'single';
  const stage = document.createElement('div');
  stage.style.cssText = 'position:fixed;left:-9999px;top:0;z-index:-1;pointer-events:none;';
  stage.innerHTML = mode === 'compare' ? buildCompareCardMarkup(payload) : buildSingleCardMarkup(payload);
  document.body.appendChild(stage);

  try {
    const mod = await import('html2canvas');
    const html2canvas = mod.default || mod;
    const cardEl = stage.firstElementChild;
    const canvas = await html2canvas(cardEl, {
      scale: 2,
      backgroundColor: '#F7F6F2',
      useCORS: true,
      logging: false
    });
    const dataUrl = canvas.toDataURL('image/png');
    const safeTag = String(payload.filenameTag || payload.school || '校规批注').replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]+/g, '-').slice(0, 28);
    const filename = `WisdomCampus-${safeTag}-批注卡.png`;

    const triggerDownload = () => {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    };

    openSheetDialog({
      id: 'wcShareCardDialog',
      title: '批注卡片图已生成',
      bodyHtml: `
        <div class="stack-sm">
          <p class="caption-4">带官网出处与核验日期，可直接下载或长按转发给同学群。</p>
          <div style="border-radius:var(--radius-md);overflow:hidden;border:1px solid var(--border);background:#F7F6F2;">
            <img src="${dataUrl}" alt="${esc(payload.title || '批注卡片')}" style="display:block;width:100%;height:auto;">
          </div>
        </div>
      `,
      footerHtml: `
        <form method="dialog"><button class="btn ghost sm" value="cancel">关闭</button></form>
        <button type="button" class="btn primary sm" id="shareCardDlBtn">${iconSvg('download', 'sm')} 下载高清 PNG</button>
      `,
      onMount(dlg) {
        dlg.querySelector('#shareCardDlBtn')?.addEventListener('click', () => {
          triggerDownload();
          showToast(`已保存 ${filename}`, 'success');
        });
      }
    });

    return { ok: true, filename, dataUrl };
  } finally {
    stage.remove();
  }
}
