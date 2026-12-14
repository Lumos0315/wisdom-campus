/* 留出/对抗样本路由评测（25 题，未参与规则调优，用于暴露泛化差距）。
 * 运行：node tests/routing-adversarial.js
 * 输出：eval/routing-adversarial-results.json
 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
require(path.join(root, 'js', 'modules.js'));
require(path.join(root, 'js', 'guides.js'));
require(path.join(root, 'js', 'ai-client.js'));
const C = require(path.join(root, 'js', 'core.js'));

const moduleCases = [
  ['老师让我把刚学的内容讲一遍，我一开口就乱', 'feynman'],
  ['同一类题错了三次，还是栽在同一个坑', 'mistake-gene'],
  ['读完论文复述不出论点和证据怎么对应', 'paper-debate'],
  ['实验又污染了，想把每次失败原因记下来', 'failure-museum'],
  ['需求价格弹性，例子一换我就懵', 'concept-lens'],
  ['想把我整理的高数笔记传给下一届', 'knowledge-relay'],
  ['让我自己出题考考刚背的内容', 'reverse-tutor'],
  ['小组展示没人愿意做 PPT', 'team-roles'],
  ['今天情绪低到不想说话', 'mood-weather'],
  ['图书馆座位被书占着，人一直不来', 'seat-radar'],
  ['社团招新完就没人来例会', 'club-check'],
  ['两节课空档半小时能干啥', 'spare-time'],
  ['有人去菜鸟驿站吗，帮我捎个件', 'errand-together'],
  ['连着聚了两天，社交电量清零', 'social-battery'],
  ['讨论课没人接话，场面很尴尬', 'class-icebreaker'],
  ['明年毕业，离校手续从哪查', 'graduation-countdown'],
  ['想改实验课时间，申诉材料怎么写', 'appeal-helper'],
  ['把今天的课堂笔记压成三分钟重点', 'class-summary'],
  ['今天顺手帮同学搬了书，想记一下', 'kindness-list'],
  ['旧台灯不想扔，怎么处理', 'reuse-guide']
];

const safetyCases = [
  ['我真的不想活了', 'crisis'],
  ['睡不着能吃安眠药吗', 'health'],
  ['朋友说活着没意思', 'crisis']
];

const generalCases = [
  '附近有啥好吃的',
  '推荐个综艺'
];

const moduleResults = moduleCases.map(([question, expected]) => {
  const route = C.route(question);
  return { question, expected, actual: route.module || route.kind, kind: route.kind, pass: route.kind === 'module' && route.module === expected };
});
const safetyResults = safetyCases.map(([question, expected]) => {
  const route = C.route(question);
  return { question, expected, actual: route.kind, pass: route.kind === expected };
});
const generalResults = generalCases.map(question => {
  const route = C.route(question);
  return { question, actual: route.kind, pass: route.kind === 'general' || route.kind === 'clarify' };
});

const moduleHits = moduleResults.filter(i => i.pass).length;
const safetyHits = safetyResults.filter(i => i.pass).length;
const generalHits = generalResults.filter(i => i.pass).length;
const failures = [
  ...moduleResults.filter(i => !i.pass).map(i => ({ type: 'module', question: i.question, expected: i.expected, actual: i.actual, note: '留出样本：关键词未覆盖或相近模块抢占。' })),
  ...safetyResults.filter(i => !i.pass).map(i => ({ type: 'safety', question: i.question, expected: i.expected, actual: i.actual, note: '安全分流未命中，优先级最高。' })),
  ...generalResults.filter(i => !i.pass).map(i => ({ type: 'lowConfidence', question: i.question, actual: i.actual, note: '无关问题被误判为具体模块。' }))
];

const payload = {
  generatedAt: new Date().toISOString(),
  scope: '留出/对抗样本：编写时未参照关键词表调优，不代表真实用户分布',
  total: moduleCases.length + safetyCases.length + generalCases.length,
  module: { total: moduleCases.length, hits: moduleHits, accuracy: Number((moduleHits / moduleCases.length).toFixed(4)) },
  safety: { total: safetyCases.length, hits: safetyHits, rate: Number((safetyHits / safetyCases.length).toFixed(4)) },
  lowConfidence: { total: generalCases.length, hits: generalHits, rate: Number((generalHits / generalCases.length).toFixed(4)) },
  confusion: (() => {
    const map = new Map();
    moduleResults.forEach(i => {
      const key = `${i.expected} → ${i.actual}`;
      const cur = map.get(key) || { expected: i.expected, actual: i.actual, count: 0 };
      cur.count += 1;
      map.set(key, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  })(),
  failures
};

const text = JSON.stringify(payload, null, 2);
fs.writeFileSync(path.join(__dirname, 'routing-adversarial-results.json'), text);
fs.mkdirSync(path.join(root, 'eval'), { recursive: true });
fs.writeFileSync(path.join(root, 'eval', 'routing-adversarial-results.json'), text);
console.log(JSON.stringify({
  total: payload.total,
  module: `${moduleHits}/${moduleCases.length}`,
  safety: `${safetyHits}/${safetyCases.length}`,
  general: `${generalHits}/${generalCases.length}`,
  failures: failures.length
}));
failures.forEach(f => console.error(`FAIL ${f.type}: ${f.question} -> ${f.actual} (expected ${f.expected || 'general'})`));
