/* ==========================================================================
   WisdomCampus · 覆盖密度热力图 (heatmap.js)
   - 使用朱砂暖纸双主题色阶，点击色块直达该分类政策手册
   ========================================================================== */

import { HEATMAP_RAMP, MAP_THEME_PALETTE } from '../data/map-palette.js';
import { appState, bus, esc } from '../lib/bus.js';
import { getRealYearCategoryHeatmap } from '../lib/handbook-db.js';
import { getSessionHeatMap } from '../lib/supabase-extra.js';
import { renderEmptyState } from './feedback.js';

let echartsMod = null;

export function mountHeatmap(container) {
  if (!container) return () => {};
  let chart = null;
  let disposed = false;

  const draw = async () => {
    if (disposed || !container.isConnected) return;
    if (!echartsMod) echartsMod = await import('echarts');
    const echarts = echartsMod;
    const sessionHeat = getSessionHeatMap();
    const matrix = await getRealYearCategoryHeatmap(sessionHeat);
    if (disposed || !container.isConnected) return;

    const isLight = appState.theme !== 'dark';

    if (!container.querySelector('#wcHeatmapCanvas')) {
      container.innerHTML = `
        <div class="wc-card stack-sm">
          <header class="row-between">
            <div>
              <h2 class="heading-4">各年份与分类覆盖密度</h2>
              <p class="caption-3 mt-xs">统计 ${matrix.totalDated.toLocaleString('zh-CN')} 条带发布日期的公开规定，点击色块直达对应分类手册。</p>
            </div>
          </header>
          <div class="heatmap-box" id="wcHeatmapCanvas" role="img" aria-label="年份与分类覆盖密度图"></div>
        </div>
      `;
    }

    const canvasEl = container.querySelector('#wcHeatmapCanvas');
    if (!matrix.categories.length) {
      canvasEl.innerHTML = renderEmptyState({
        icon: 'flame',
        title: '暂无可展示的覆盖分布',
        desc: '当前处于离线状态，恢复网络后即可查看各年份分类覆盖密度。'
      });
      return;
    }

    if (!chart) chart = echarts.init(canvasEl);
    const pal = isLight ? MAP_THEME_PALETTE.light : MAP_THEME_PALETTE.dark;

    chart.setOption({
      backgroundColor: 'transparent',
      tooltip: {
        position: 'top',
        backgroundColor: pal.tooltipBg,
        borderColor: pal.tooltipBorder,
        textStyle: { color: pal.tooltipText, fontSize: 13 },
        formatter(p) {
          const [x, y, val] = p.data;
          return `<strong>${esc(matrix.categories[y])}</strong><br/>${esc(matrix.years[x])} 年收录：<b style="color:${pal.flightLine};">${val} 条</b><br/><span style="opacity:.75;font-size:12px;">点击查看该分类</span>`;
        }
      },
      grid: { top: 20, right: 20, bottom: 48, left: 130 },
      xAxis: {
        type: 'category',
        data: matrix.years.map(y => y + '年'),
        axisLine: { lineStyle: { color: pal.regionBorder } },
        axisLabel: { color: pal.axisLabel, fontSize: 12 }
      },
      yAxis: {
        type: 'category',
        data: matrix.categories,
        axisLine: { lineStyle: { color: pal.regionBorder } },
        axisLabel: { color: pal.tooltipText, fontSize: 12 }
      },
      visualMap: {
        min: 0,
        max: matrix.maxVal,
        orient: 'horizontal',
        left: 'center',
        bottom: 0,
        itemWidth: 10,
        itemHeight: 140,
        textStyle: { color: pal.axisLabel, fontSize: 12 },
        inRange: { color: isLight ? HEATMAP_RAMP.light : HEATMAP_RAMP.dark }
      },
      series: [{
        name: '收录条数',
        type: 'heatmap',
        data: matrix.data,
        label: {
          show: true,
          fontSize: 11,
          color: (p) => {
            const ratio = p.data[2] / Math.max(1, matrix.maxVal);
            if (isLight) return ratio > 0.55 ? '#FFFFFF' : '#161513';
            return ratio > 0.55 ? '#121210' : '#F2EFE9';
          }
        },
        itemStyle: {
          borderColor: isLight ? '#F7F6F2' : '#121210',
          borderWidth: 2,
          borderRadius: 3
        }
      }]
    });

    chart.off('click');
    chart.on('click', (p) => {
      const cat = matrix.categories[p.data?.[1]];
      if (cat) bus.emit('navigate', { view: 'handbook', category: cat });
    });
  };

  draw();
  const onResize = () => { if (!disposed && chart) chart.resize(); };
  window.addEventListener('resize', onResize);
  const offTheme = bus.on('theme:change', draw);
  const offHeat = bus.on('heat:updated', draw);

  return () => {
    disposed = true;
    window.removeEventListener('resize', onResize);
    offTheme();
    offHeat();
    if (chart) { try { chart.dispose(); } catch {} chart = null; }
  };
}
