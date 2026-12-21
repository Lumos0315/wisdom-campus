import * as echarts from 'echarts/lib/export/core.js';
import { install as GeoComponent } from 'echarts/lib/component/geo/install.js';
import { install as TooltipComponent } from 'echarts/lib/component/tooltip/install.js';
import { install as VisualMapComponent } from 'echarts/lib/component/visualMap/install.js';
import { install as GridComponent } from 'echarts/lib/component/grid/install.js';
import { install as ScatterChart } from 'echarts/lib/chart/scatter/install.js';
import { install as LinesChart } from 'echarts/lib/chart/lines/install.js';
import { install as HeatmapChart } from 'echarts/lib/chart/heatmap/install.js';
import { install as CanvasRenderer } from 'echarts/lib/renderer/installCanvasRenderer.js';

echarts.use([
  GeoComponent,
  TooltipComponent,
  VisualMapComponent,
  GridComponent,
  ScatterChart,
  LinesChart,
  HeatmapChart,
  CanvasRenderer
]);

export default echarts;
