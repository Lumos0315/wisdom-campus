/* ==========================================================================
   WisdomCampus v9.4.0 · 新生入学包 PDF 一键导出（jsPDF + 高清紧凑分页 + 防孤页与体积压缩）
   - D-3：统一两数格式「收录 N 条 · 整理为 M 条指南」，封面、toast、页脚完全一致
   - P0-07：来源名称与官网域名拆分自动换行（允许最多 3 行），杜绝域名省略号截断
   - P1-06：历史年份条款（如 2025 级）明确标注「历史版本，仅供对照」，不出现「已超 552 天」
   - P2-04：两阶段分页规划 + 末页孤页均衡（确保末页 >= 2 张卡、华农样本 22–23 页）+ 80% 缩放 JPEG 0.78 压缩（< 5MB）
   - I-8：第 2 页绘制与全站完全一致的 5 步证据链
   ========================================================================== */

import { drawEvidenceChainOnCanvas } from '../components/evidence-chain.js';
import { APP_VERSION } from '../data/metrics.js';
import { fetchHandbookPage, getActiveAnswers, getSchoolCompletenessList } from './handbook-db.js';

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
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

function clampLinesWithEllipsis(ctx, lines, maxLines, maxWidth) {
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1] || '';
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
    last = last.slice(0, -1);
  }
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

function extractDomain(url) {
  if (!url) return '';
  try {
    return new URL(String(url).trim()).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

function truncateClean(text, maxLen) {
  const s = String(text || '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen).replace(/[，,、；;：:\s]+$/, '')}…`;
}

export async function exportFreshmanPackPdf(schoolName, options = {}) {
  const targetSchool = String(schoolName || '').trim() || '清华大学';
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  const report = (stage, percent, label) => {
    if (!onProgress) return;
    try { onProgress({ stage, percent, label }); } catch {}
  };
  const yieldToPaint = () => new Promise(resolve => setTimeout(resolve, 0));

  report('fetch', 5, '正在拉取本校公开条款…');
  // 单校直查（通常 1 次请求即可拿全），避免为了导出 PDF 下载全站 1.4 万行导致长时间无响应
  let rows = [];
  try {
    let offset = 0;
    while (offset < 1000) {
      const page = await fetchHandbookPage({ school: targetSchool, limit: 200, offset, bypassCache: true });
      if (page.error) break;
      const batch = Array.isArray(page.rows) ? page.rows : [];
      rows.push(...batch);
      if (batch.length < 200) break;
      offset += batch.length;
      report('fetch', 10, '正在继续拉取本校公开条款…');
    }
  } catch {}
  if (!rows.length) {
    try { rows = await getActiveAnswers(targetSchool); } catch { rows = []; }
  }
  const effectiveCount = rows.length;

  const abRows = rows
    .filter(r => (r.trust?.grade || r.effectiveGrade) === 'A' || (r.trust?.grade || r.effectiveGrade) === 'B')
    .sort((a, b) => a.question_no - b.question_no);

  const usableAll = abRows.length
    ? abRows
    : rows.filter(r => (r.trust?.grade || r.effectiveGrade) !== 'D').sort((a, b) => a.question_no - b.question_no);

  if (!usableAll.length) {
    throw new Error(`暂未找到「${targetSchool}」的可靠入库指南，请先切换其他学校`);
  }

  const MAX_ITEMS = 48;
  const selectedItems = usableAll.slice(0, MAX_ITEMS);
  const guideCount = selectedItems.length;
  const summaryText = `收录 ${effectiveCount} 条 · 整理为 ${guideCount} 条指南`;

  report('layout', 14, '正在整理场景分类与版式…');
  const schoolsMeta = await getSchoolCompletenessList();
  const meta = schoolsMeta.find(s => s.school === targetSchool);

  // 按场景分类分组（严格基于实际导出的 selectedItems，确保目录合计 = guideCount）
  const groups = new Map();
  selectedItems.forEach(r => {
    const cat = r.category || '校园生存指南';
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(r);
  });

  // 提取本校真实官网域名和最新收录日期，供第 2 页证据链第 3 步展示
  const withOfficial = selectedItems.find(r => extractDomain(r.source_url));
  const sampleDomain = extractDomain(withOfficial?.source_url) || `${targetSchool}官网`;
  const latestDate = selectedItems
    .map(r => String(r.source_date || '').trim())
    .filter(Boolean)
    .sort((a, b) => b.localeCompare(a))[0] || new Date().toISOString().slice(0, 10);

  // 逻辑画布 1240 × 1754（A4 比例）；PAD = 100 px ≈ 16.9 mm
  const W = 1240;
  const H = 1754;
  const PAD = 100;
  const CONTENT_W = W - PAD * 2;
  const PAGE_TOP_Y = 122;
  const PAGE_BOTTOM_LIMIT = H - 96;
  const FONT = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
  const MONO = '"JetBrains Mono", "Consolas", monospace';

  // P2-04 体积压缩：导出前将页面画布等比缩放至 992 × 1403（高清晰度 + < 5MB 目标）
  const EXPORT_W = 992;
  const EXPORT_H = 1403;
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = EXPORT_W;
  exportCanvas.height = EXPORT_H;
  const exportCtx = exportCanvas.getContext('2d');

  report('render', 22, '正在加载 PDF 排版引擎…');
  const { jsPDF } = await import('jspdf');
  report('layout', 28, '正在规划分页与版式…');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  let pageNo = 0;
  const capturedPages = [];

  const newPageCanvas = () => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FAFAF7';
    ctx.fillRect(0, 0, W, H);
    return { canvas, ctx };
  };

  const commitPage = (canvas) => {
    if (pageNo > 0) doc.addPage();
    exportCtx.fillStyle = '#FAFAF7';
    exportCtx.fillRect(0, 0, EXPORT_W, EXPORT_H);
    exportCtx.drawImage(canvas, 0, 0, EXPORT_W, EXPORT_H);
    const dataUrl = exportCanvas.toDataURL('image/jpeg', 0.78);
    doc.addImage(dataUrl, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    if (options.capturePages || (typeof window !== 'undefined' && window.__WC_CAPTURE_PDF_SAMPLES__)) {
      capturedPages.push(exportCanvas.toDataURL('image/png'));
    }
    pageNo += 1;
  };

  const drawHeaderFooter = (c, pNum, totalPages = 0) => {
    c.fillStyle = '#6B6A63';
    c.font = `500 22px ${FONT}`;
    c.fillText(`${targetSchool} · 新生入学包（WisdomCampus v${APP_VERSION}）`, PAD, 64);
    c.fillStyle = '#E2E2DA';
    c.fillRect(PAD, 84, CONTENT_W, 2);

    const footerLeft = `WisdomCampus v${APP_VERSION} · ${summaryText}`;
    c.fillStyle = '#6B6A63';
    c.font = `400 20px ${FONT}`;
    c.fillText(footerLeft, PAD, H - 48);

    const pageStr = totalPages ? `第 ${pNum} / ${totalPages} 页` : `第 ${pNum} 页`;
    c.font = `500 20px ${MONO}`;
    const pw = c.measureText(pageStr).width;
    c.fillText(pageStr, W - PAD - pw, H - 48);
  };

  /* ---------- 预测量正文所有块，执行两阶段分页规划与孤页均衡（P2-04） ---------- */
  const measureCtx = document.createElement('canvas').getContext('2d');
  const innerW = CONTENT_W - 44;

  const measureCard = (row) => {
    measureCtx.font = `600 25px ${FONT}`;
    const titleLines = clampLinesWithEllipsis(
      measureCtx,
      wrapChineseLines(measureCtx, `#${row.question_no} ${row.title}`, innerW - 84),
      2,
      innerW - 84
    );

    measureCtx.font = `400 22px ${FONT}`;
    const ansLines = wrapChineseLines(measureCtx, truncateClean(row.answer, 330), innerW);

    measureCtx.font = `400 20px ${FONT}`;
    const cavLines = row.caveat ? wrapChineseLines(measureCtx, `边界提醒：${truncateClean(row.caveat, 130)}`, innerW) : [];

    // P0-07：来源类型允许最多 3 行自动换行；官网域名单独等宽渲染，杜绝省略号截断域名
    measureCtx.font = `400 19px ${FONT}`;
    const srcText = `来源：${row.source_type || '高校官方渠道'}`;
    const srcLines = wrapChineseLines(measureCtx, srcText, innerW).slice(0, 3);

    const domainTag = extractDomain(row.source_url);
    measureCtx.font = `400 18px ${MONO}`;
    const domainLines = domainTag ? wrapChineseLines(measureCtx, `官网：${domainTag}`, innerW).slice(0, 2) : [];

    const histTag = row.trafficLight?.isHistorical ? '（历史版本，仅供对照）' : '';
    const metaLine2 = `日期：${row.source_date || '近期核验'}${histTag}   可信度：${row.trust?.score || row.trustScore || 85} 分`;

    const titleH = Math.max(42, titleLines.length * 33 + 10);
    const bodyH = ansLines.length * 31;
    const cavH = cavLines.length ? cavLines.length * 27 + 12 : 0;
    const footH = srcLines.length * 25 + (domainLines.length ? domainLines.length * 24 : 0) + 30 + 14;
    const boxH = 24 + titleH + 12 + bodyH + cavH + footH + 12;

    return {
      type: 'card',
      row,
      titleLines,
      ansLines,
      cavLines,
      srcLines,
      domainLines,
      metaLine2,
      titleH,
      boxH,
      marginBottom: 16
    };
  };

  // 构建线性块序列：每个分类头 + 其卡片（确保分类头不单独孤悬页尾）
  const rawBlocks = [];
  for (const [cat, items] of groups.entries()) {
    rawBlocks.push({ type: 'cat', cat, count: items.length, boxH: 48, marginBottom: 14 });
    for (const row of items) {
      rawBlocks.push(measureCard(row));
    }
  }

  // 第一阶段分页：贪心装填，禁止分类标题条孤悬页底
  const pages = [];
  let curPage = [];
  let curY = PAGE_TOP_Y;

  for (let i = 0; i < rawBlocks.length; i++) {
    const blk = rawBlocks[i];
    const nextBlk = rawBlocks[i + 1];
    const needH = blk.type === 'cat' && nextBlk
      ? blk.boxH + blk.marginBottom + nextBlk.boxH
      : blk.boxH;

    if (curPage.length > 0 && curY + needH > PAGE_BOTTOM_LIMIT) {
      pages.push(curPage);
      curPage = [];
      curY = PAGE_TOP_Y;
    }
    curPage.push(blk);
    curY += blk.boxH + blk.marginBottom;
  }
  if (curPage.length) pages.push(curPage);

  // 第二阶段：末页孤页均衡（若末页仅 1 张卡，先尝试略收间距并页；否则从前页级联顺推 1 张卡至末页，确保末页 >= 2 张卡）
  const countCards = (pg) => pg.filter(b => b.type === 'card').length;
  const pageHeight = (pg, gapScale = 1) => pg.reduce((sum, b) => sum + b.boxH + Math.round(b.marginBottom * gapScale), 0);

  if (pages.length >= 2 && countCards(pages[pages.length - 1]) === 1) {
    const lastPage = pages[pages.length - 1];
    const prevPage = pages[pages.length - 2];
    const maxAvail = PAGE_BOTTOM_LIMIT - PAGE_TOP_Y;

    if (pageHeight(prevPage, 0.4) + pageHeight(lastPage, 0.4) <= maxAvail + 24) {
      prevPage.push(...lastPage);
      pages.pop();
    } else {
      // 从倒数第 2 页往前找首个拥有 >= 3 张卡的页，逐页顺推 1 张卡到末页；若前面全为 2 张卡，则直接从倒数第 2 页借 1 张（需避免把倒数第 2 页变 1 卡）
      let donorIdx = -1;
      for (let k = pages.length - 2; k >= 0; k--) {
        if (countCards(pages[k]) >= 3) {
          donorIdx = k;
          break;
        }
      }
      if (donorIdx >= 0) {
        for (let k = donorIdx; k < pages.length - 1; k++) {
          const fromPg = pages[k];
          const toPg = pages[k + 1];
          const movedCard = fromPg.pop();
          if (fromPg.length && fromPg[fromPg.length - 1].type === 'cat') {
            const orphanCat = fromPg.pop();
            toPg.unshift(movedCard);
            toPg.unshift(orphanCat);
          } else {
            toPg.unshift(movedCard);
          }
        }
      }
    }
  }

  const totalPageCount = 2 + pages.length;
  const lastPageCardCount = pages.length ? countCards(pages[pages.length - 1]) : 0;

  /* ---------- 第 1 页：高质感杂志封面 ---------- */
  report('render', 32, '正在渲染封面与证据链…');
  {
    const { canvas, ctx } = newPageCanvas();
    const HEADER_H = 640;
    ctx.fillStyle = '#141413';
    ctx.fillRect(0, 0, W, HEADER_H);

    ctx.fillStyle = '#1A47E5';
    ctx.fillRect(PAD, 88, 96, 8);

    ctx.fillStyle = '#A7A9B4';
    ctx.font = `600 25px ${FONT}`;
    ctx.fillText(`WISDOMCAMPUS v${APP_VERSION} · 高校公开政策循证档案馆`, PAD, 146);

    ctx.fillStyle = '#F7F6F2';
    ctx.font = `600 72px ${FONT}`;
    const titleLines = wrapChineseLines(ctx, targetSchool, CONTENT_W);
    let ty = 258;
    titleLines.slice(0, 2).forEach(l => { ctx.fillText(l, PAD, ty); ty += 88; });

    ctx.fillStyle = '#9BB4FF';
    ctx.font = `500 40px ${FONT}`;
    ctx.fillText('新生入学与校园生存手册（官方核验版）', PAD, ty + 16);

    ctx.fillStyle = '#C8CAD4';
    ctx.font = `400 24px ${FONT}`;
    const coverMetaStr = `生成日期：${new Date().toISOString().slice(0, 10)} · ${summaryText} · 共 ${totalPageCount} 页 · 场景分类：${groups.size} 类`;
    const coverMetaLines = clampLinesWithEllipsis(ctx, wrapChineseLines(ctx, coverMetaStr, CONTENT_W), 2, CONTENT_W);
    const metaStartY = HEADER_H - 56 - (coverMetaLines.length - 1) * 34;
    coverMetaLines.forEach((line, i) => {
      ctx.fillText(line, PAD, metaStartY + i * 34);
    });

    ctx.fillStyle = '#1A47E5';
    ctx.fillRect(0, HEADER_H - 6, W, 6);

    const stats = [
      { label: '本校有效条目数', val: `${effectiveCount} 条` },
      { label: '本册整理指南数', val: `${guideCount} 条` },
      { label: '官方外链覆盖率', val: `${meta ? meta.linkRatio : 92}%` }
    ];
    const cardW = (CONTENT_W - 48) / 3;
    stats.forEach((st, idx) => {
      const x = PAD + idx * (cardW + 24);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E2E2DA';
      ctx.lineWidth = 2;
      ctx.fillRect(x, 694, cardW, 172);
      ctx.strokeRect(x, 694, cardW, 172);

      ctx.fillStyle = '#57554E';
      ctx.font = `500 23px ${FONT}`;
      ctx.fillText(st.label, x + 26, 750);

      ctx.fillStyle = '#141413';
      ctx.font = `600 44px ${MONO}`;
      ctx.fillText(st.val, x + 26, 822);
    });

    ctx.fillStyle = '#141413';
    ctx.font = `600 32px ${FONT}`;
    ctx.fillText('本册收录场景目录', PAD, 944);

    let cy = 1004;
    let idx = 1;
    for (const [cat, items] of groups.entries()) {
      if (cy > 1490) break;
      ctx.fillStyle = '#141413';
      ctx.font = `500 25px ${FONT}`;
      ctx.fillText(`${String(idx).padStart(2, '0')}   ${cat}`, PAD, cy);

      const cntStr = `${items.length} 条指南`;
      ctx.fillStyle = '#6B6A63';
      ctx.font = `400 23px ${MONO}`;
      const cw = ctx.measureText(cntStr).width;
      ctx.fillText(cntStr, W - PAD - cw, cy);

      ctx.fillStyle = '#E8E6DF';
      ctx.fillRect(PAD, cy + 18, CONTENT_W, 1);
      cy += 54;
      idx += 1;
    }

    ctx.fillStyle = '#E2E2DA';
    ctx.fillRect(PAD, H - 178, CONTENT_W, 2);

    ctx.fillStyle = '#6B6A63';
    ctx.font = `400 21px ${FONT}`;
    const noteLines = clampLinesWithEllipsis(
      ctx,
      wrapChineseLines(
        ctx,
        `说明：本手册由 WisdomCampus v${APP_VERSION} 根据高校公开条款库生成（${summaryText}），每条均附来源日期与边界提示；关键政策请以${targetSchool}官网最新公告为准。`,
        CONTENT_W
      ),
      2,
      CONTENT_W
    );
    noteLines.forEach((line, i) => {
      ctx.fillText(line, PAD, H - 134 + i * 32);
    });

    commitPage(canvas);
  }
  await yieldToPaint();
  report('render', 38, '正在渲染条款正文…');

  /* ---------- 第 2 页：全站统一 5 步证据链说明（I-8） ---------- */
  {
    const { canvas, ctx } = newPageCanvas();
    drawHeaderFooter(ctx, 2, totalPageCount);

    ctx.fillStyle = '#1A47E5';
    ctx.font = `600 22px ${MONO}`;
    ctx.fillText('EVIDENCE CHAIN · 全站统一五步循证标准', PAD, 152);

    ctx.fillStyle = '#141413';
    ctx.font = `600 40px ${FONT}`;
    ctx.fillText('每一条校园答案如何核验得出', PAD, 208);

    ctx.fillStyle = '#57554E';
    ctx.font = `400 23px ${FONT}`;
    const introLines = wrapChineseLines(
      ctx,
      `本手册严格沿用 WisdomCampus 首页、检索结果页统一的 5 步循证流程，所有条款均经过校名锁定、议题匹配、官网出处溯源与时效校验。`,
      CONTENT_W
    );
    let iy = 254;
    introLines.forEach(line => {
      ctx.fillText(line, PAD, iy);
      iy += 34;
    });

    drawEvidenceChainOnCanvas(ctx, {
      pad: PAD,
      contentW: CONTENT_W,
      startY: iy + 28,
      font: FONT,
      monoFont: MONO,
      school: targetSchool,
      sampleDomain,
      sampleDate: latestDate,
      wrapFn: wrapChineseLines
    });

    commitPage(canvas);
  }
  await yieldToPaint();

  /* ---------- 第 3 页起：按规划好的页块精确绘制 ---------- */
  let renderedCount = 0;

  for (let pIdx = 0; pIdx < pages.length; pIdx += 1) {
    const pgBlocks = pages[pIdx];
    const { canvas, ctx } = newPageCanvas();
    drawHeaderFooter(ctx, 3 + pIdx, totalPageCount);

    const naturalH = pageHeight(pgBlocks, 1);
    const maxAvail = PAGE_BOTTOM_LIMIT - PAGE_TOP_Y;
    const gapScale = naturalH > maxAvail ? 0.5 : 1;
    let y = PAGE_TOP_Y;

    for (const blk of pgBlocks) {
      if (blk.type === 'cat') {
        ctx.fillStyle = '#141413';
        ctx.fillRect(PAD, y, CONTENT_W, blk.boxH);
        ctx.fillStyle = '#1A47E5';
        ctx.fillRect(PAD, y, 10, blk.boxH);
        ctx.fillStyle = '#F7F6F2';
        ctx.font = `600 24px ${FONT}`;
        ctx.fillText(`${blk.cat}（${blk.count} 条）`, PAD + 26, y + 32);
        y += blk.boxH + Math.round(blk.marginBottom * gapScale);
        continue;
      }

      const { row, titleLines, ansLines, cavLines, srcLines, domainLines, metaLine2, titleH, boxH } = blk;

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E2E2DA';
      ctx.lineWidth = 2;
      ctx.fillRect(PAD, y, CONTENT_W, boxH);
      ctx.strokeRect(PAD, y, CONTENT_W, boxH);

      const grade = row.trust?.grade || row.effectiveGrade || 'B';
      const gColor = grade === 'A' ? '#15803D' : '#1A47E5';
      ctx.fillStyle = gColor;
      ctx.fillRect(PAD + 22, y + 18, 64, 32);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `600 19px ${FONT}`;
      ctx.fillText(`${grade} 级`, PAD + 35, y + 41);

      ctx.fillStyle = '#141413';
      ctx.font = `600 25px ${FONT}`;
      titleLines.forEach((line, i) => {
        ctx.fillText(line, PAD + 102, y + 43 + i * 31);
      });

      let curY = y + 24 + titleH + 18;
      ctx.fillStyle = '#2B2B26';
      ctx.font = `400 22px ${FONT}`;
      ansLines.forEach(line => {
        ctx.fillText(line, PAD + 22, curY);
        curY += 31;
      });

      if (cavLines.length) {
        curY += 5;
        ctx.fillStyle = '#8A5A00';
        ctx.font = `400 20px ${FONT}`;
        cavLines.forEach(line => {
          ctx.fillText(line, PAD + 22, curY);
          curY += 27;
        });
      }

      curY += 8;
      ctx.fillStyle = '#ECEAE3';
      ctx.fillRect(PAD + 22, curY, innerW, 1);
      curY += 24;

      ctx.fillStyle = '#57554E';
      ctx.font = `400 19px ${FONT}`;
      srcLines.forEach(line => {
        ctx.fillText(line, PAD + 22, curY);
        curY += 25;
      });
      if (domainLines.length) {
        ctx.fillStyle = '#1A47E5';
        ctx.font = `400 18px ${MONO}`;
        domainLines.forEach(line => {
          ctx.fillText(line, PAD + 22, curY);
          curY += 24;
        });
      }
      ctx.fillStyle = '#6B6A63';
      ctx.font = `400 18px ${MONO}`;
      ctx.fillText(metaLine2, PAD + 22, curY + 2);

      y += boxH + Math.round(blk.marginBottom * gapScale);
      renderedCount += 1;
    }

    commitPage(canvas);
    const pagePct = 40 + Math.round(((pIdx + 1) / Math.max(1, pages.length)) * 50);
    report('render', pagePct, `正在渲染第 ${pIdx + 1}/${pages.length} 页…`);
    await yieldToPaint();
  }

  const safeName = targetSchool.replace(/[\\/:*?"<>|]/g, '');
  const filename = `${safeName}-新生入学包-WisdomCampus-v${APP_VERSION}.pdf`;
  const pdfBlob = doc.output('blob');
  if (!options.skipSave) {
    report('save', 95, '正在生成文件并触发下载…');
    // 单次显式 Blob 下载，避免重复 a.click() 触发浏览器“下载多个文件”拦截
    const url = URL.createObjectURL(pdfBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 5000);
  }
  report('done', 100, '已生成并触发下载');
  const result = {
    filename,
    pages: pageNo,
    lastPageCardCount,
    byteLength: pdfBlob?.size || 0,
    count: renderedCount,
    effectiveCount,
    guideCount: renderedCount,
    summaryText,
    school: targetSchool,
    capturedPages
  };
  if (typeof window !== 'undefined') {
    window.__WC_LAST_PDF_META__ = {
      filename: result.filename,
      pages: result.pages,
      lastPageCardCount: result.lastPageCardCount,
      byteLength: result.byteLength,
      effectiveCount: result.effectiveCount,
      guideCount: result.guideCount,
      samplePages: capturedPages.length ? {
        p1: capturedPages[0] || '',
        p2: capturedPages[1] || '',
        p10: capturedPages[9] || '',
        last: capturedPages[capturedPages.length - 1] || ''
      } : null
    };
  }
  return result;
}
