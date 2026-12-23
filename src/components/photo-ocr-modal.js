import { esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';
import { recognizeNoticePhoto } from '../lib/speech-ocr.js';
import { openSheetDialog, showToast } from './feedback.js';

export function openPhotoOcrDialog(file, { onAsk, onNoticeAudit, onFactCheck } = {}) {
  if (!file) return;
  const bodyHtml = `
    <div class="stack-md" id="wcPhotoOcrBody">
      <div class="surface-paper row-sm caption-4" id="ocrStatusLine">
        ${iconSvg('sparkles', 'sm')}
        <span>正在本地压缩并识别「${esc(file.name || '通知图片')}」…</span>
      </div>
      <div class="skeleton" style="height:180px;width:100%;" id="ocrSkeletonBox"></div>
    </div>
  `;

  openSheetDialog({
    id: 'wcPhotoOcrDialog',
    title: '拍图 / 截图识校规',
    bodyHtml,
    footerHtml: `
      <form method="dialog"><button class="btn ghost sm" value="cancel">关闭</button></form>
      <button type="button" class="btn ghost sm" id="ocrFactCheckBtn" disabled>${iconSvg('shield-check', 'sm')} 照妖镜打假</button>
      <button type="button" class="btn ghost sm" id="ocrNoticeBtn" disabled>${iconSvg('bell', 'sm')} 通知核验台</button>
      <button type="button" class="btn primary sm" id="ocrAskBtn" disabled>${iconSvg('search', 'sm')} 查官网原文</button>
    `,
    async onMount(dlg) {
      const bodyEl = dlg.querySelector('#wcPhotoOcrBody');
      const askBtn = dlg.querySelector('#ocrAskBtn');
      const noticeBtn = dlg.querySelector('#ocrNoticeBtn');
      const fcBtn = dlg.querySelector('#ocrFactCheckBtn');
      try {
        const res = await recognizeNoticePhoto(file);
        if (!dlg.isConnected || !bodyEl) return;
        const isVision = res.via === 'zhipu-vision';
        const safePreview = /^(?:data:image\/|blob:|https?:\/\/)/i.test(String(res.previewUrl || '').trim()) ? String(res.previewUrl).trim() : '';
        bodyEl.innerHTML = `
          <div class="row-between">
            <span class="badge ${isVision ? 'grade-a' : 'grade-b'}">${isVision ? '视觉模型识别成功' : '本机预览与关键词识别'}</span>
            <span class="caption-5 truncate">${esc(file.name || '粘贴截图')}</span>
          </div>
          ${safePreview ? `<img class="ocr-preview-img" src="${esc(safePreview)}" alt="待核验的校园通知图片预览">` : ''}
          <div class="stack-xs">
            <label class="caption-4 text-primary" for="ocrExtractedText"><strong>提取的通知正文（可手动修改）</strong></label>
            <textarea id="ocrExtractedText" class="field ak-textarea" rows="4" placeholder="补充或修正截图中的关键要求、功率、时间或条件…">${esc(res.extracted || '')}</textarea>
          </div>
          <div class="stack-xs">
            <label class="caption-4 text-primary" for="ocrQuestionInput"><strong>建议直接检索的校规问题</strong></label>
            <input id="ocrQuestionInput" class="field" type="text" value="${esc(res.question || '')}" placeholder="例如：转专业需要什么条件">
          </div>
        `;
        if (askBtn) askBtn.disabled = false;
        if (noticeBtn) noticeBtn.disabled = false;
        if (fcBtn) fcBtn.disabled = false;

        askBtn?.addEventListener('click', () => {
          const q = dlg.querySelector('#ocrQuestionInput')?.value?.trim() || dlg.querySelector('#ocrExtractedText')?.value?.trim() || '';
          if (!q) { showToast('请先填写要查询的问题', 'info'); return; }
          dlg.close();
          if (typeof onAsk === 'function') onAsk(q);
        });
        noticeBtn?.addEventListener('click', () => {
          const txt = dlg.querySelector('#ocrExtractedText')?.value?.trim() || dlg.querySelector('#ocrQuestionInput')?.value?.trim() || '';
          dlg.close();
          if (typeof onNoticeAudit === 'function') onNoticeAudit(txt);
        });
        fcBtn?.addEventListener('click', () => {
          const txt = dlg.querySelector('#ocrExtractedText')?.value?.trim() || dlg.querySelector('#ocrQuestionInput')?.value?.trim() || '';
          dlg.close();
          if (typeof onFactCheck === 'function') onFactCheck(txt);
        });
      } catch (err) {
        if (dlg.isConnected && bodyEl) {
          bodyEl.innerHTML = `<div class="surface-paper stack-xs"><strong class="title-4 text-danger">图片解析失败</strong><p class="caption-4 muted">${esc(err?.message || '请换一张清晰的 JPG/PNG 图片重试。')}</p></div>`;
        }
      }
    }
  });
}
