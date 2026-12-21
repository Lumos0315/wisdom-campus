import { loadChinaProvincesGeo } from '../data/city-coords.js';

let echartsPromise = null;
let chinaMapPromise = null;
let chinaMapRegistered = false;

export function getEchartsLite() {
  if (!echartsPromise) {
    echartsPromise = import('./echarts-bundle.js').then(mod => mod.default || mod).catch((err) => {
      echartsPromise = null;
      throw err;
    });
  }
  return echartsPromise;
}

export async function getEchartsWithChinaMap() {
  const echarts = await getEchartsLite();
  if (!chinaMapRegistered && !echarts.getMap('wc_china_provinces')) {
    if (!chinaMapPromise) {
      chinaMapPromise = loadChinaProvincesGeo().then((geo) => {
        if (!echarts.getMap('wc_china_provinces')) {
          echarts.registerMap('wc_china_provinces', geo);
        }
        chinaMapRegistered = true;
        return geo;
      }).catch((err) => {
        chinaMapPromise = null;
        throw err;
      });
    }
    await chinaMapPromise;
  } else {
    chinaMapRegistered = true;
  }
  return echarts;
}
