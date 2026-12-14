/* ==========================================================================
   D-2 & D-4 全站数字与版本号单一真相源 (metrics.js)
   - 顶栏、首页副标题、信任行、数据碑、页脚、手册页、404 提示、透明账本全部从此处读取
   - 严禁在页面代码中写死具体数据量；数据尚未加载完成时统一返回空/同步中
   ========================================================================== */

import pkg from '../../package.json' with { type: 'json' };
import { SCENARIOS } from './scenarios.js';

export const APP_VERSION = String(pkg?.version || '9.1.0');

const state = {
  ready: false,
  quickReady: false,
  totalAnswers: null,
  totalSchools: null,
  totalTopics: null,
  totalCities: null,
  abRatio: null,
  linkRatio: null,
  linkCount: null,
  homepageOnlyCount: null,
  catalogTopics: 247,
  scenarioCount: SCENARIOS.length,
  toolCount: 4 // G-1 精简后保留的真实 AI 专项工具数量
};

function readLiveCatalogCount() {
  const rows = (typeof window !== 'undefined' && window.WCHandbookSeed && Array.isArray(window.WCHandbookSeed.rows))
    ? window.WCHandbookSeed.rows
    : [];
  return rows.length || state.catalogTopics;
}

export function setMetricsFromQuickStats(quick) {
  if (!quick) return getMetrics();
  if (Number.isFinite(Number(quick.answers)) && Number(quick.answers) > 0) {
    state.totalAnswers = Number(quick.answers);
  }
  if (Number.isFinite(Number(quick.schools)) && Number(quick.schools) > 0) {
    state.totalSchools = Number(quick.schools);
  }
  if (Number.isFinite(Number(quick.topics)) && Number(quick.topics) > 0) {
    state.totalTopics = Number(quick.topics);
  }
  state.catalogTopics = readLiveCatalogCount();
  state.quickReady = Boolean(state.totalAnswers && state.totalSchools);
  return getMetrics();
}

export function setMetricsFromLiveStats(stats) {
  if (!stats) return getMetrics();
  state.totalAnswers = Number(stats.totalAnswers) || 0;
  state.totalSchools = Number(stats.totalSchools) || 0;
  state.totalTopics = Number(stats.totalTopics) || 0;
  state.totalCities = Number(stats.totalCities) || 0;
  state.abRatio = Number(stats.abRatio) || 0;
  state.linkRatio = Number(stats.linkRatio) || 0;
  state.linkCount = Number(stats.linkCount) || 0;
  state.homepageOnlyCount = Number(stats.homepageOnlyCount) || 0;
  state.catalogTopics = Number(stats.catalogTopics) || readLiveCatalogCount();
  state.ready = true;
  state.quickReady = true;
  return getMetrics();
}

export function resetMetricsOffline() {
  state.ready = false;
  state.quickReady = false;
  state.totalAnswers = null;
  state.totalSchools = null;
  state.totalTopics = null;
  state.totalCities = null;
  state.abRatio = null;
  state.linkRatio = null;
  state.linkCount = null;
  state.homepageOnlyCount = null;
}

export function getMetrics() {
  return {
    ...state,
    version: APP_VERSION,
    catalogTopics: readLiveCatalogCount(),
    scenarioCount: SCENARIOS.length
  };
}

export function fmtCount(n) {
  return Number.isFinite(Number(n)) && Number(n) > 0 ? Number(n).toLocaleString('zh-CN') : '';
}
