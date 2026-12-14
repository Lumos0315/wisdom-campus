/* ==========================================================================
   WisdomCampus · 地图与热力图集中配色表（批注本 · 朱砂与暖墨系）
   ========================================================================== */

export const MAP_THEME_PALETTE = {
  light: {
    regionArea: '#EFECE4',
    regionBorder: '#CEC8BC',
    regionHover: '#F5E3DE',
    tooltipBg: '#FDFBF7',
    tooltipBorder: '#D5CFC3',
    tooltipText: '#161513',
    axisLabel: '#53514A',
    splitLine: 'rgba(22, 21, 19, 0.08)',
    flightLine: '#C23B22',
    choropleth: ['#F3F0E8', '#EBD5CE', '#DFAD9E', '#D17860', '#C23B22']
  },
  dark: {
    regionArea: '#1D1B18',
    regionBorder: '#35312C',
    regionHover: '#36241F',
    tooltipBg: '#1A1917',
    tooltipBorder: '#3A3631',
    tooltipText: '#F2EFE9',
    axisLabel: '#BEB9AF',
    splitLine: 'rgba(242, 239, 233, 0.08)',
    flightLine: '#E2634B',
    choropleth: ['#1E1C19', '#3D251F', '#6B3429', '#A84836', '#E2634B']
  }
};

/* 多校政策分簇配色（编辑刊物低饱和色系） */
export const CONFLICT_CLUSTER_COLORS = [
  '#C23B22', // 朱砂红
  '#1B6B46', // 松石绿
  '#9E5B08', // 琥珀棕
  '#2C5282', // 靛蓝
  '#6E4C7A', // 绛紫
  '#28666E'  // 青黛
];

/* 年份 × 问题类别密度热力色阶 */
export const HEATMAP_RAMP = {
  light: ['#F4F2EC', '#EED9D2', '#E2A998', '#D16C52', '#C23B22'],
  dark: ['#1A1917', '#3B231D', '#6E3529', '#AD4D39', '#E2634B']
};
