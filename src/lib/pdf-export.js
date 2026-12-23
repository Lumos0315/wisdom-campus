import { drawEvidenceChainOnCanvas } from '../components/evidence-chain.js';
import { APP_VERSION } from '../data/metrics.js';
import { listBookmarks } from './bookmarks.js';
import { downloadBlobFile, extractDomain, sanitizeFilename } from './format-utils.js';
import { fetchHandbookPage, getActiveAnswers, getSchoolCompletenessList } from './handbook-db.js';
import { maskSensitiveInput } from './text-signals.js';
function safePdfHttpUrl(url) {
  const s = String(url || '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
}
export function filterFreshmanPackBookmarks(bookmarks = [], targetSchool = '', maxItems = 6) {
  const cleanTarget = String(targetSchool || '').trim();
  return (Array.isArray(bookmarks) ? bookmarks : [])
    .filter(bm => bm && typeof bm === 'object' && (!cleanTarget || !bm.school || String(bm.school).trim() === cleanTarget))
    .slice(0, maxItems);
}
export function formatPdfBookmarkNote(bm) {
  if (bm?.note && String(bm.note).trim()) return `我的批注：${maskSensitiveInput(String(bm.note).trim())}`;
  return truncateClean(maskSensitiveInput(bm?.answer || '（尚未填写个人批注）'), 120);
}
function wrapChineseLines(ctx, text, maxWidth) {
  const lines = [];
  const paragraphs = String(text || '').split(/\r?\n/);
  for (const para of paragraphs) {
    const clean = para.trim();
    if (!clean) continue;
    let line = '';
    for (const ch of clean) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else { line = test; }
    }
    if (line) lines.push(line);
  }
  return lines;
}
function clampLinesWithEllipsis(ctx, lines, maxLines, maxWidth) {
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1] || '';
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) { last = last.slice(0, -1); }
  kept[maxLines - 1] = `${last}…`;
  return kept;
}
export function truncateClean(text, maxLen) {
  const s = String(text || '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen).replace(/[，,、；;：:\s]+$/, '')}…`;
}
export function selectFreshmanPackRows(rows, maxItems = 48) {
  const list = (Array.isArray(rows) ? rows : []).filter(r => r && !r.superseded_by);
  const gradeOf = (r) => String(r?.trust?.grade || r?.effectiveGrade || r?.grade || '').toUpperCase();
  const byNo = (a, b) => (a.question_no || 0) - (b.question_no || 0);
  const abRows = list.filter(r => gradeOf(r) === 'A' || gradeOf(r) === 'B').sort(byNo);
  const usable = abRows.length ? abRows : list.filter(r => gradeOf(r) !== 'D').sort(byNo);
  return usable.slice(0, maxItems);
}
export function buildFreshmanPackMetadata(rows, targetSchool, schoolsMeta = [], maxItems = 48) {
  const cleanTarget = String(targetSchool || '').trim();
  const list = (Array.isArray(rows) ? rows : []).filter(r => r && !r.superseded_by && (!cleanTarget || !r.school || String(r.school).trim() === cleanTarget));
  const selectedItems = selectFreshmanPackRows(list, maxItems);
  const groups = new Map();
  selectedItems.forEach(r => {
    const cat = r.category || '校园生存指南';
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(r);
  });
  const withOfficial = selectedItems.find(r => extractDomain(safePdfHttpUrl(r.source_url)));
  const sampleDomain = extractDomain(safePdfHttpUrl(withOfficial?.source_url)) || `${maskSensitiveInput(cleanTarget || targetSchool)}官网`;
  const latestDate = selectedItems
    .map(r => String(r.source_date || '').trim().slice(0, 10))
    .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort((a, b) => b.localeCompare(a))[0] || new Date().toISOString().slice(0, 10);
  const meta = (Array.isArray(schoolsMeta) ? schoolsMeta : []).find(s => s?.school === cleanTarget);
  const effectiveCount = list.length;
  const guideCount = selectedItems.length;
  const computedLinkRatio = guideCount
    ? Math.round((selectedItems.filter(r => extractDomain(safePdfHttpUrl(r.source_url))).length / guideCount) * 100)
    : 0;
  return {
    selectedItems,
    groups,
    effectiveCount,
    guideCount,
    summaryText: `收录 ${effectiveCount} 条 · 整理为 ${guideCount} 条指南`,
    sampleDomain,
    latestDate,
    linkRatio: meta && Number.isFinite(Number(meta.linkRatio)) ? Number(meta.linkRatio) : computedLinkRatio
  };
}
function drawText(ctx, text, x, y, color, font) {
  if (color) ctx.fillStyle = color;
  if (font) ctx.font = font;
  ctx.fillText(text, x, y);
}
function drawLines(ctx, lines, x, y, lineH, color, font) {
  if (color) ctx.fillStyle = color;
  if (font) ctx.font = font;
  let cur = y;
  for (const line of lines) { ctx.fillText(line, x, cur); cur += lineH; }
  return cur;
}
function fillRectBox(ctx, x, y, w, h, fill, stroke, lineWidth = 2) {
  if (fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.strokeRect(x, y, w, h); }
}

export function paginatePdfBlocks(rawBlocks, pageTopY = 122, pageBottomLimit = 1658) {
  const blocks = (Array.isArray(rawBlocks) ? rawBlocks : []).filter(b => b && Number.isFinite(Number(b.boxH)));
  const pages = [];
  let curPage = [];
  let curY = pageTopY;
  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i];
    const nextBlk = blocks[i + 1];
    const needH = blk.type === 'cat' && nextBlk ? blk.boxH + (blk.marginBottom || 0) + nextBlk.boxH : blk.boxH;
    if (curPage.length > 0 && curY + needH > pageBottomLimit) { pages.push(curPage); curPage = []; curY = pageTopY; }
    curPage.push(blk);
    curY += blk.boxH + blk.marginBottom;
  }
  if (curPage.length) pages.push(curPage);
  const countCards = (pg) => pg.filter(b => b.type === 'card').length;
  const pageHeight = (pg, gapScale = 1) => pg.reduce((sum, b) => sum + b.boxH + Math.round(b.marginBottom * gapScale), 0);
  if (pages.length >= 2 && countCards(pages[pages.length - 1]) === 1) {
    const lastPage = pages[pages.length - 1];
    const prevPage = pages[pages.length - 2];
    if (pageHeight(prevPage, 0.4) + pageHeight(lastPage, 0.4) <= (pageBottomLimit - pageTopY) + 24) {
      prevPage.push(...lastPage);
      pages.pop();
    } else {
      let donorIdx = -1;
      for (let k = pages.length - 2; k >= 0; k--) { if (countCards(pages[k]) >= 3) { donorIdx = k; break; } }
      if (donorIdx >= 0) {
        for (let k = donorIdx; k < pages.length - 1; k++) {
          const fromPg = pages[k];
          const toPg = pages[k + 1];
          const movedCard = fromPg.pop();
          if (fromPg.length && fromPg[fromPg.length - 1].type === 'cat') { toPg.unshift(movedCard); toPg.unshift(fromPg.pop()); }
          else { toPg.unshift(movedCard); }
        }
      }
    }
  }
  return { pages, countCards, pageHeight };
}
export async function exportFreshmanPackPdf(schoolName, options = {}) {
  const targetSchool = String(schoolName || '').trim() || '清华大学';
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  const report = (stage, percent, label) => { if (onProgress) { try { onProgress({ stage, percent, label }); } catch {} } };
  const yieldToPaint = () => new Promise(resolve => setTimeout(resolve, 0));
  report('fetch', 5, '正在拉取本校公开条款…');
  let rows = [];
  try {
    for (let offset = 0; offset < 1000;) {
      const page = await fetchHandbookPage({ school: targetSchool, limit: 200, offset, bypassCache: true });
      if (page.error) break;
      const batch = Array.isArray(page.rows) ? page.rows : [];
      rows.push(...batch);
      if (batch.length < 200) break;
      offset += batch.length;
      report('fetch', 10, '正在继续拉取本校公开条款…');
    }
  } catch {}
  if (!rows.length) { try { rows = await getActiveAnswers(targetSchool); } catch { rows = []; } }
  report('layout', 14, '正在整理场景分类与版式…');
  const schoolsMeta = await getSchoolCompletenessList().catch(() => []);
  const pack = buildFreshmanPackMetadata(rows, targetSchool, schoolsMeta, 48);
  if (!pack.guideCount) throw new Error(`暂未找到「${targetSchool}」的可靠入库指南，请先切换其他学校`);
  const { groups, effectiveCount, guideCount, summaryText, sampleDomain, latestDate, linkRatio } = pack;
  const W = 1240; const H = 1754; const PAD = 100; const CONTENT_W = W - PAD * 2;
  const PAGE_TOP_Y = 122; const PAGE_BOTTOM_LIMIT = H - 96;
  const FONT = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
  const MONO = '"JetBrains Mono", "Consolas", monospace';
  const ACCENT = '#C23B22';
  const EXPORT_W = 992; const EXPORT_H = 1403;
  const exportCanvas = Object.assign(document.createElement('canvas'), { width: EXPORT_W, height: EXPORT_H });
  const exportCtx = exportCanvas.getContext('2d');
  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');
  if (!exportCtx || !measureCtx) throw new Error('浏览器 Canvas 上下文初始化失败，请刷新页面或关闭部分标签页后重试');
  try {
  report('render', 22, '正在加载 PDF 排版引擎…');
  const { jsPDF } = await import('jspdf');
  report('layout', 28, '正在规划分页与版式…');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  let pageNo = 0;
  const capturedPages = [];
  const newPageCanvas = () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
    const ctx = canvas.getContext('2d');
    fillRectBox(ctx, 0, 0, W, H, '#F7F6F2');
    return { canvas, ctx };
  };
  const commitPage = (canvas) => {
    if (pageNo > 0) doc.addPage();
    fillRectBox(exportCtx, 0, 0, EXPORT_W, EXPORT_H, '#F7F6F2');
    exportCtx.drawImage(canvas, 0, 0, EXPORT_W, EXPORT_H);
    canvas.width = 0;
    canvas.height = 0;
    doc.addImage(exportCanvas.toDataURL('image/jpeg', 0.78), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    if (options.capturePages || (typeof window !== 'undefined' && window.__WC_CAPTURE_PDF_SAMPLES__)) capturedPages.push(exportCanvas.toDataURL('image/png'));
    pageNo += 1;
  };
  const safeSchoolTitle = maskSensitiveInput(targetSchool);
  const drawHeaderFooter = (c, pNum, totalPages = 0) => {
    drawText(c, `${safeSchoolTitle} · 新生入学包（WisdomCampus v${APP_VERSION}）`, PAD, 64, '#6B6A63', `500 22px ${FONT}`);
    fillRectBox(c, PAD, 84, CONTENT_W, 2, '#E2E0D8');
    drawText(c, `WisdomCampus v${APP_VERSION} · ${summaryText}`, PAD, H - 48, '#6B6A63', `400 20px ${FONT}`);
    const pageStr = totalPages ? `第 ${pNum} / ${totalPages} 页` : `第 ${pNum} 页`;
    c.font = `500 20px ${MONO}`;
    c.fillText(pageStr, W - PAD - c.measureText(pageStr).width, H - 48);
  };
  const innerW = CONTENT_W - 44;
  const measureCard = (row) => {
    measureCtx.font = `600 25px ${FONT}`;
    const titleLines = clampLinesWithEllipsis(measureCtx, wrapChineseLines(measureCtx, maskSensitiveInput(`#${row.question_no} ${row.title}`), innerW - 84), 2, innerW - 84);
    measureCtx.font = `400 22px ${FONT}`;
    const ansLines = wrapChineseLines(measureCtx, truncateClean(maskSensitiveInput(row.answer), 330), innerW);
    measureCtx.font = `400 20px ${FONT}`;
    const cavLines = row.caveat ? wrapChineseLines(measureCtx, `边界提醒：${truncateClean(maskSensitiveInput(row.caveat), 130)}`, innerW) : [];
    measureCtx.font = `400 19px ${FONT}`;
    const srcLines = wrapChineseLines(measureCtx, `来源：${maskSensitiveInput(row.source_type || '高校官方渠道')}`, innerW).slice(0, 3);
    const domainTag = extractDomain(safePdfHttpUrl(row.source_url));
    measureCtx.font = `400 18px ${MONO}`;
    const domainLines = domainTag ? wrapChineseLines(measureCtx, `官网：${domainTag}`, innerW).slice(0, 2) : [];
    const metaLine2 = `日期：${row.source_date || '近期核验'}${row.trafficLight?.isHistorical ? '（历史版本，仅供对照）' : ''}   可信度：${row.trust?.score || row.trustScore || 85} 分`;
    const titleH = Math.max(42, titleLines.length * 33 + 10);
    const footH = srcLines.length * 25 + (domainLines.length ? domainLines.length * 24 : 0) + 44;
    const boxH = 48 + titleH + ansLines.length * 31 + (cavLines.length ? cavLines.length * 27 + 12 : 0) + footH;
    return { type: 'card', row, titleLines, ansLines, cavLines, srcLines, domainLines, metaLine2, titleH, boxH, marginBottom: 16 };
  };
  const rawBlocks = [];
  for (const [cat, items] of groups.entries()) {
    rawBlocks.push({ type: 'cat', cat, count: items.length, boxH: 48, marginBottom: 14 });
    for (const row of items) rawBlocks.push(measureCard(row));
  }
  const { pages, countCards, pageHeight } = paginatePdfBlocks(rawBlocks, PAGE_TOP_Y, PAGE_BOTTOM_LIMIT);
  const bookmarkRows = options.includeBookmarks === false ? [] : filterFreshmanPackBookmarks(listBookmarks(), targetSchool, 6);
  const totalPageCount = 2 + pages.length + (bookmarkRows.length ? 1 : 0);
  const lastPageCardCount = pages.length ? countCards(pages[pages.length - 1]) : 0;
  report('render', 32, '正在渲染封面与证据链…');
  {
    const { canvas, ctx } = newPageCanvas();
    const HEADER_H = 640;
    fillRectBox(ctx, 0, 0, W, HEADER_H, '#1A1A18');
    fillRectBox(ctx, PAD, 88, 96, 8, ACCENT);
    drawText(ctx, `WISDOMCAMPUS v${APP_VERSION} · 高校公开政策循证批注本`, PAD, 146, '#B8B5AC', `600 25px ${FONT}`);
    ctx.font = `600 72px ${FONT}`;
    const ty = drawLines(ctx, wrapChineseLines(ctx, safeSchoolTitle, CONTENT_W).slice(0, 2), PAD, 258, 88, '#F7F6F2');
    drawText(ctx, '新生入学与校园生存手册（官方核验版）', PAD, ty + 16, '#E8A598', `500 40px ${FONT}`);
    ctx.font = `400 24px ${FONT}`;
    const coverMetaLines = clampLinesWithEllipsis(ctx, wrapChineseLines(ctx, `生成日期：${new Date().toISOString().slice(0, 10)} · ${summaryText} · 共 ${totalPageCount} 页 · 场景分类：${groups.size} 类`, CONTENT_W), 2, CONTENT_W);
    drawLines(ctx, coverMetaLines, PAD, HEADER_H - 56 - (coverMetaLines.length - 1) * 34, 34, '#D2CFC6');
    fillRectBox(ctx, 0, HEADER_H - 6, W, 6, ACCENT);
    const stats = [
      { label: '本校有效条目数', val: `${effectiveCount} 条` },
      { label: '本册整理指南数', val: `${guideCount} 条` },
      { label: '官方外链覆盖率', val: `${linkRatio}%` }
    ];
    const cardW = (CONTENT_W - 48) / 3;
    stats.forEach((st, idx) => {
      const x = PAD + idx * (cardW + 24);
      fillRectBox(ctx, x, 694, cardW, 172, '#FFFFFF', '#E2E0D8');
      drawText(ctx, st.label, x + 26, 750, '#57554E', `500 23px ${FONT}`);
      drawText(ctx, st.val, x + 26, 822, '#1A1A18', `600 44px ${MONO}`);
    });
    drawText(ctx, '本册收录场景目录', PAD, 944, '#1A1A18', `600 32px ${FONT}`);
    let cy = 1004; let idx = 1;
    for (const [cat, items] of groups.entries()) {
      if (cy > 1490) break;
      drawText(ctx, `${String(idx).padStart(2, '0')}   ${cat}`, PAD, cy, '#1A1A18', `500 25px ${FONT}`);
      const cntStr = `${items.length} 条指南`;
      ctx.font = `400 23px ${MONO}`;
      drawText(ctx, cntStr, W - PAD - ctx.measureText(cntStr).width, cy, '#6B6A63');
      fillRectBox(ctx, PAD, cy + 18, CONTENT_W, 1, '#E8E6DF');
      cy += 54; idx += 1;
    }
    fillRectBox(ctx, PAD, H - 178, CONTENT_W, 2, '#E2E0D8');
    ctx.font = `400 21px ${FONT}`;
    const noteLines = clampLinesWithEllipsis(ctx, wrapChineseLines(ctx, `说明：本手册由 WisdomCampus v${APP_VERSION} 根据高校公开条款库生成（${summaryText}），每条均附来源日期与边界提示；关键政策请以${safeSchoolTitle}官网最新公告为准。`, CONTENT_W), 2, CONTENT_W);
    drawLines(ctx, noteLines, PAD, H - 134, 32, '#6B6A63');
    commitPage(canvas);
  }
  await yieldToPaint();
  report('render', 38, '正在渲染条款正文…');
  {
    const { canvas, ctx } = newPageCanvas();
    drawHeaderFooter(ctx, 2, totalPageCount);
    drawText(ctx, 'EVIDENCE CHAIN · 全站统一五步循证标准', PAD, 152, ACCENT, `600 22px ${MONO}`);
    drawText(ctx, '每一条校园答案如何核验得出', PAD, 208, '#1A1A18', `600 40px ${FONT}`);
    ctx.font = `400 23px ${FONT}`;
    const iy = drawLines(ctx, wrapChineseLines(ctx, '本手册严格沿用 WisdomCampus 首页、检索结果页统一的 5 步循证流程，所有条款均经过校名锁定、议题匹配、官网出处溯源与时效校验。', CONTENT_W), PAD, 254, 34, '#57554E');
    drawEvidenceChainOnCanvas(ctx, { pad: PAD, contentW: CONTENT_W, startY: iy + 28, font: FONT, monoFont: MONO, school: safeSchoolTitle, sampleDomain, sampleDate: latestDate, wrapFn: wrapChineseLines });
    commitPage(canvas);
  }
  await yieldToPaint();
  let renderedCount = 0;
  for (let pIdx = 0; pIdx < pages.length; pIdx += 1) {
    const pgBlocks = pages[pIdx];
    const { canvas, ctx } = newPageCanvas();
    drawHeaderFooter(ctx, 3 + pIdx, totalPageCount);
    const gapScale = pageHeight(pgBlocks, 1) > PAGE_BOTTOM_LIMIT - PAGE_TOP_Y ? 0.5 : 1;
    let y = PAGE_TOP_Y;
    for (const blk of pgBlocks) {
      if (blk.type === 'cat') {
        fillRectBox(ctx, PAD, y, CONTENT_W, blk.boxH, '#1A1A18');
        fillRectBox(ctx, PAD, y, 10, blk.boxH, ACCENT);
        drawText(ctx, `${blk.cat}（${blk.count} 条）`, PAD + 26, y + 32, '#F7F6F2', `600 24px ${FONT}`);
        y += blk.boxH + Math.round(blk.marginBottom * gapScale);
        continue;
      }
      const { row, titleLines, ansLines, cavLines, srcLines, domainLines, metaLine2, titleH, boxH } = blk;
      fillRectBox(ctx, PAD, y, CONTENT_W, boxH, '#FFFFFF', '#E2E0D8');
      const grade = String(row.trust?.grade || row.effectiveGrade || row.grade || 'B').toUpperCase();
      fillRectBox(ctx, PAD + 22, y + 18, 64, 32, grade === 'A' ? '#1D6B45' : ACCENT);
      drawText(ctx, `${grade} 级`, PAD + 35, y + 41, '#FFFFFF', `600 19px ${FONT}`);
      drawLines(ctx, titleLines, PAD + 102, y + 43, 31, '#1A1A18', `600 25px ${FONT}`);
      let curY = drawLines(ctx, ansLines, PAD + 22, y + 24 + titleH + 18, 31, '#2B2B26', `400 22px ${FONT}`);
      if (cavLines.length) curY = drawLines(ctx, cavLines, PAD + 22, curY + 5, 27, '#8A5A00', `400 20px ${FONT}`);
      curY += 8;
      fillRectBox(ctx, PAD + 22, curY, innerW, 1, '#ECEAE3');
      curY = drawLines(ctx, srcLines, PAD + 22, curY + 24, 25, '#57554E', `400 19px ${FONT}`);
      if (domainLines.length) curY = drawLines(ctx, domainLines, PAD + 22, curY, 24, ACCENT, `400 18px ${MONO}`);
      drawText(ctx, metaLine2, PAD + 22, curY + 2, '#6B6A63', `400 18px ${MONO}`);
      y += boxH + Math.round(blk.marginBottom * gapScale);
      renderedCount += 1;
    }
    commitPage(canvas);
    report('render', 40 + Math.round(((pIdx + 1) / Math.max(1, pages.length)) * 50), `正在渲染第 ${pIdx + 1}/${pages.length} 页…`);
    await yieldToPaint();
  }
  if (bookmarkRows.length) {
    const { canvas, ctx } = newPageCanvas();
    drawHeaderFooter(ctx, 3 + pages.length, totalPageCount);
    drawText(ctx, 'PERSONAL APPENDIX · 个人校规批注笔记', PAD, 152, ACCENT, `600 22px ${MONO}`);
    drawText(ctx, '附录 · 我的个人校规批注笔记', PAD, 208, '#1A1A18', `600 40px ${FONT}`);
    ctx.font = `400 22px ${FONT}`;
    let ay = drawLines(ctx, wrapChineseLines(ctx, `以下收录你本机收藏并批注的 ${bookmarkRows.length} 条校规（最多展示 6 条），私人批注已完成本地隐私脱敏。`, CONTENT_W), PAD, 252, 32, '#57554E') + 26;
    for (let i = 0; i < bookmarkRows.length; i += 1) {
      const bm = bookmarkRows[i];
      ctx.font = `600 23px ${FONT}`;
      const safeBmTitle = maskSensitiveInput(`0${i + 1} · ${bm.school || '高校'} · ${bm.title || '公开条文'}`);
      const titleLines = clampLinesWithEllipsis(ctx, wrapChineseLines(ctx, safeBmTitle, innerW), 2, innerW);
      ctx.font = `400 20px ${FONT}`;
      const noteText = formatPdfBookmarkNote(bm);
      const noteLines = clampLinesWithEllipsis(ctx, wrapChineseLines(ctx, noteText, innerW), 3, innerW);
      const dom = extractDomain(safePdfHttpUrl(bm.source_url)) || bm.source_type || '公开渠道';
      const boxH = 38 + titleLines.length * 30 + noteLines.length * 28 + 38;
      if (ay + boxH > PAGE_BOTTOM_LIMIT) break;
      fillRectBox(ctx, PAD, ay, CONTENT_W, boxH, '#FFFFFF', '#E2E0D8');
      fillRectBox(ctx, PAD, ay, 8, boxH, bm.note ? ACCENT : '#1A1A18');
      let ly = drawLines(ctx, titleLines, PAD + 26, ay + 36, 30, '#1A1A18', `600 23px ${FONT}`);
      ly = drawLines(ctx, noteLines, PAD + 26, ly + 8, 28, bm.note ? '#2E2D29' : '#57554E', `400 20px ${FONT}`);
      drawText(ctx, `出处：${dom}${bm.source_date ? ` · ${String(bm.source_date).slice(0, 10)}` : ''}`, PAD + 26, ay + boxH - 18, '#6B6A63', `400 18px ${MONO}`);
      ay += boxH + 18;
    }
    commitPage(canvas);
    await yieldToPaint();
  }
  const filename = `${sanitizeFilename(safeSchoolTitle, '校园')}-新生入学包-WisdomCampus-v${APP_VERSION}.pdf`;
  const pdfBlob = doc.output('blob');
  if (!options.skipSave) {
    report('save', 95, '正在生成文件并触发下载…');
    downloadBlobFile(filename, pdfBlob);
  }
  report('done', 100, '已生成并触发下载');
  const result = { filename, pages: pageNo, lastPageCardCount, byteLength: pdfBlob?.size || 0, count: renderedCount, effectiveCount, guideCount: renderedCount, bookmarkAppendixCount: bookmarkRows.length, summaryText, school: targetSchool, capturedPages };
  if (typeof window !== 'undefined') {
    window.__WC_LAST_PDF_META__ = {
      filename: result.filename, pages: result.pages, lastPageCardCount: result.lastPageCardCount, byteLength: result.byteLength, effectiveCount: result.effectiveCount, guideCount: result.guideCount,
      samplePages: capturedPages.length ? { p1: capturedPages[0] || '', p2: capturedPages[1] || '', p10: capturedPages[9] || '', last: capturedPages[capturedPages.length - 1] || '' } : null
    };
  }
  return result;
  } finally {
    exportCanvas.width = 0;
    exportCanvas.height = 0;
    measureCanvas.width = 0;
    measureCanvas.height = 0;
  }
}
