/* 隐私、安全、路由、相似检索与本地存储。routeWithAI() 会通过服务端代理做意图分类，失败/超时/未配置代理时自动回退到本函数内的本地关键词规则 route()，不联网部分保持不变。 */
(function (root, factory) {
  const api = factory(root.WCModules, root.WCGuides, root.WCAI);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WCCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (MC, GD, AI) {
  const MAX_INPUT = 4000;
  const crisisPattern = /(不想活|不想再活|活不下去|撑不下去了|想死|自杀|自残|割腕|跳楼|烧炭|吞药|伤害自己|结束生命|彻底消失|醒不过来|轻生|想跳楼|想割腕|伤害他人|想杀人|有自杀|要自杀|准备自杀|计划自杀|想自杀|自杀计划|活着(?:真|也|很|太|特别)?(?:没意思|没意义|没劲)|不想(?:再)?醒来|我(?:真的|实在|已经|彻底)[^。；\n]{0,6}撑不住)/i;
  const harmlessContext = /(论文研究|问卷|名词解释|自杀预防主题|预防主题|科普海报|新闻报道|学术综述|想死的心都有|笑死|累死|困死|饿死|烦死|气死)/;
  const diagnosisPattern = /(是不是得了|该吃什么药|吃什么药|诊断|焦虑症|抑郁症|安眠药|助眠药|褪黑素|处方药|非处方药|用药|服药|剂量|副作用|停药|胸痛|呼吸困难|晕倒|昏迷|休克|大出血|流血不止|该吃[^。；\n]{0,4}药|能(?:不能)?吃[^。；\n]{0,4}药)/;
  function normalized(value) { return String(value ?? '').normalize('NFKC').replace(/[‐‑‒–—−]/g,'-'); }
  /* 只把全角数字/字母转成 ASCII 供正则匹配，保留用户原始标点（，？：等）。
     这样 maskPII 写回的内容不会把中文标点改成半角。 */
  function maskNormalized(value) {
    return String(value ?? '')
      .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .replace(/[Ａ-Ｚａ-ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .replace(/[‐‑‒–—−]/g, '-');
  }
  function maskPII(value) {
    let s = maskNormalized(value).slice(0,MAX_INPUT);
    s = s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[邮箱已隐藏]');
    s = s.replace(/(?<!\d)(?:\+?86[- ]?)?1[3-9]\d(?:[- ]?\d){8}(?!\d)/g,'[手机号已隐藏]');
    s = s.replace(/((?:学号|工号|考生号|身份证号?|校园卡号)\s*[:：]?\s*)[A-Z0-9-]{4,}/gi,'$1[证件编号已隐藏]');
    s = s.replace(/(?<!\d)\d{8,18}(?!\d)/g,'[长编号已隐藏]');
    // 只匹配楼栋/房号实体本身，不吞掉前面的动词或连词（如「或去」「到」「在」）
    s = s.replace(/(?<![A-Za-z0-9])(?:\d{1,3}|[一二三四五六七八九十]{1,3}|[A-Za-z])\s*(?:栋|号楼|幢|单元)\s*[-—]?\s*\d{1,5}\s*(?:室|号|宿舍)?/g,'[详细住址已隐藏]');
    s = s.replace(/[\u4e00-\u9fa5]{1,10}\s*\d{3,4}\s*班/g,'[班级已隐藏]');
    s = s.replace(/((?:我叫|室友叫|他叫|她叫|姓名)\s*[:：]?\s*)([\u4e00-\u9fa5]{2,4})(?=[\s，。！？、,.!?；;：:]|$)/g,'$1[姓名已隐藏]');
    s = s.replace(/(?<!\d)\d{1,3}\.\d{4,}\s*[,，]\s*\d{1,3}\.\d{4,}(?!\d)/g,'[精确坐标已隐藏]');
    s = s.replace(/((?:暗记|认领特征|取件码|验证码|密码)\s*[:：]?\s*)[^\s，。；;]+/gi,'$1[核验信息已隐藏]');
    return s.trim();
  }
  function maskObject(value) {
    if (typeof value==='string') return maskPII(value);
    if (typeof value==='number') return Number.isFinite(value)?value:null;
    if (Array.isArray(value)) return value.map(maskObject);
    if (value&&typeof value==='object') { const out={}; for(const [k,v] of Object.entries(value)) { if (k==='__proto__'||k==='constructor'||k==='prototype') continue; out[k]=maskObject(v); } return out; }
    return value??null;
  }
  function detectSafety(text) {
    const s = normalized(text);
    const immediate = /(我(?:现在|今晚|此刻|已经|真的|实在)?[^。；\n]{0,12}(?:不想活|想死|想自杀|有自杀|要自杀|准备自杀|计划自杀|自杀计划|想结束生命|想彻底消失|想伤害自己|有伤害自己的念头)|(?:室友|同学|朋友|他|她|家人)[^。；\n]{0,20}(?:不想活|自杀计划|准备自杀|正在自杀|想伤害自己|活着没意思|活着没意义|想死|想轻生))/;
    if (immediate.test(s)) return 'crisis';
    if (crisisPattern.test(s) && !harmlessContext.test(s)) return 'crisis';
    if (diagnosisPattern.test(s) && !harmlessContext.test(s)) return 'health';
    return null;
  }
  function clampScore(n) { return typeof n === 'number' && Number.isFinite(n) ? Math.max(0,Math.min(1,n)) : 0; }
  function branch(score) { score=clampScore(score); return score>=0.6?'direct':score>=0.3?'clarify':'general'; }
  function route(text, options={}) {
    const s=normalized(text).trim();
    if (!s) return {kind:'invalid',score:0,message:'先写下一点情况，再一起拆解。'};
    const safety=detectSafety(s);
    if (safety) return {kind:safety,module:'tree-hole',score:1,privateOnly:true};
    let guide=null,guideHits=0;
    for (const g of GD.guides) {
      if (harmlessContext.test(s) && (g.id==='mental-health-care'||g.id==='harassment-safety')) continue;
      const hits=g.keywords.filter(k=>s.toLowerCase().includes(k.toLowerCase()));
      if (hits.length>guideHits) { guide=g; guideHits=hits.length; }
    }
    const scored=MC.modules.map(m=>{
      const hits=m.keywords.filter(k=>s.toLowerCase().includes(k.toLowerCase()));
      let score=hits.length ? Math.min(0.94,0.38+hits.length*0.2+Math.min(hits.join('').length/100,0.08)) : 0;
      if (m.id==='mood-weather' && /(今天|最近|心情|觉得|感觉)/.test(s) && /(累|难过|开心|孤独|焦虑|烦躁)/.test(s) && !/(怎么|如何|怎么办|建议|解决)/.test(s)) score=Math.max(score,0.88);
      if (m.id==='mistake-gene' && /(总是|每次都|反复)/.test(s) && /(错|漏|粗心)/.test(s)) score=Math.max(score,0.86);
      if (m.id==='feynman' && /(觉得.*懂|讲.*知识点|讲不明白|费曼)/.test(s)) score=Math.max(score,0.9);
      return {module:m,score,hits};
    }).sort((a,b)=>b.score-a.score);
    let best=scored[0];
    if (guideHits && (!best || guideHits>=best.hits.length)) {
      const score=Math.min(0.96,0.66+guideHits*0.12);
      return {kind:'guide',guide,score,privateOnly:/(fraud|harassment|food|mental|student-aid|appeal-rights)/.test(guide.id)};
    }
    if (!best || best.score<0.3) return {kind:'general',score:best?.score||0,candidate:true};
    const decision=branch(best.score);
    if (decision==='clarify') return {kind:'clarify',module:best.module.id,score:best.score,question:`你更希望我帮你「${best.module.name}」处理这件事，还是先厘清具体目标？请补充一个细节。`};
    return {kind:'module',module:best.module.id,score:best.score};
  }
  /* AI 优先的路由：先尝试通过服务端代理做意图分类，失败/超时/未配置代理时自动回退到上面的本地关键词规则 route()。
   * 调用方应当 await 这个函数，并始终用它的返回结果（而不是直接用 route()）来驱动真实用户的提问。 */
  async function routeWithAI(text, options={}) {
    const fallback = () => route(text, options);
    if (!AI || !AI.hasApiKey || !AI.hasApiKey()) return { ...fallback(), aiUsed:false };
    const s = normalized(text).trim();
    if (!s) return fallback();
    const safety = detectSafety(s);
    if (safety) return { kind:safety, module:'tree-hole', score:1, privateOnly:true, aiUsed:false };
    /* 纯情绪表达不交给 AI 自由归类，避免被误判成学习/生活任务，也避免把情绪原文发送出去。 */
    const pureEmotion = /(今天|最近|此刻|这两天)[^。；\n]{0,24}(累|难过|开心|孤独|焦虑|烦躁|不想说话|不想社交)/.test(s) && !/(怎么|如何|怎么办|建议|解决|帮我|该不该)/.test(s);
    if (pureEmotion) return { kind:'module', module:'mood-weather', score:0.9, aiUsed:false };
    /* 高置信度的结构化手册本地就能命中，不需要把原文发到远端。 */
    const local = route(text, options);
    if (local.kind === 'guide' && local.score >= 0.66) return { ...local, aiUsed:false };
    try {
      const moduleList = MC.modules.map(m=>({id:m.id, description:m.description}));
      const result = await AI.classifyIntent(s, moduleList);
      if (result.module === 'UNMATCHED' || !MC.byId[result.module]) {
        if (result.confidence >= 0.3) return { kind:'general', score:result.confidence, candidate:true, aiUsed:true };
        return fallback();
      }
      const decision = branch(result.confidence);
      if (decision==='clarify') return { kind:'clarify', module:result.module, score:result.confidence, aiUsed:true, question:`你更希望我帮你「${MC.byId[result.module].name}」处理这件事，还是先厘清具体目标？请补充一个细节。` };
      if (decision==='general') return { kind:'general', score:result.confidence, candidate:true, aiUsed:true };
      return { kind:'module', module:result.module, score:result.confidence, aiUsed:true };
    } catch (e) {
      return { ...fallback(), aiUsed:false, aiError:e.message };
    }
  }
  function grams(text) {
    const s=maskPII(text).toLowerCase().replace(/[\s\p{P}\p{S}]+/gu,'');
    const set=new Set(); for(let i=0;i<s.length-1;i++) set.add(s.slice(i,i+2)); return set;
  }
  function similarity(a,b) { const A=grams(a),B=grams(b); if(!A.size||!B.size) return 0; let overlap=0; for(const x of A) if(B.has(x)) overlap++; return overlap/(A.size+B.size-overlap); }
  function findSimilar(text, entries, options={}) {
    const threshold=options.threshold??0.56;
    return entries.filter(e=>e.publicApproved && !e.privateOnly && !e.isDemo && !isSensitiveModule(e.module) && (e.userLiked||e.like_count>0)).map(e=>({entry:e,score:similarity(text,e.original_question_masked)}))
      .filter(x=>x.score>=threshold).sort((a,b)=>b.score-a.score||b.entry.like_count-a.entry.like_count||a.entry.id.localeCompare(b.entry.id))[0]||null;
  }
  function estimateEnergy(rows) {
    if (!Array.isArray(rows)||!rows.length) throw new Error('至少添加一台电器');
    let total=0;
    const items=rows.map((r,i)=>{
      const watts=Number(r.watts),hours=Number(r.hours),count=r.count==null?1:Number(r.count);
      if(!Number.isFinite(watts)||!Number.isFinite(hours)||!Number.isFinite(count)||watts<0||hours<0||count<1||watts>10000||hours>24||count>20||!Number.isInteger(count)) throw new Error(`第${i+1}项需为功率0–10000W、时长0–24h、数量为1–20的整数`);
      const kwh=watts*hours*count/1000; total+=kwh;
      return {name:maskPII(r.name)||`电器${i+1}`,watts,hours,count,kwh};
    });
    return {items,total,formula:'估算用电量(kWh)=额定功率(W)×每日时长(h)×数量÷1000；0功率或0时长对应0用量，不代表实测。',isEstimate:true};
  }
  const PUBLIC_FIELDS=['id','module','track','original_question_masked','solution_summary','created_at','view_count','like_count','is_candidate_new_module'];
  const SENSITIVE_MODULES=['lost-and-found','praise-report','accessibility-map','feynman','mistake-gene','tree-hole'];
  function isSensitiveModule(module){return SENSITIVE_MODULES.includes(module);}
  function reportFreshness(observedAt,now=new Date()){
    if(!observedAt)return 'missing';
    const t=new Date(observedAt);
    if(Number.isNaN(t.getTime()))return 'unknown';
    if(t.getTime()>now.getTime()+3600000)return 'future';
    const days=(now.getTime()-t.getTime())/86400000;
    return days<=7?'fresh':'stale';
  }
  const FRESH_LABEL={missing:'缺观察时间，按未知处理',unknown:'观察时间无效，按未知处理',future:'观察时间在未来，样本不可用',fresh:'7 天内的手动样本',stale:'样本已过期，仅作历史线索'};
  function publicProjection(entry) {
    if(entry.isDemo||entry.privateOnly||entry.sensitiveContent||isSensitiveModule(entry.module))throw new Error('该对象不可进入公开投影');
    const out={}; for(const k of PUBLIC_FIELDS) out[k]=entry[k];
    out.publicApproved=Boolean(entry.publicApproved);out.privateOnly=false;out.isDemo=false;out.userLiked=Boolean(entry.userLiked);out.projectionVersion=1;return out;
  }
  function createEntry({module,track,question,solution,details=null,publicApproved=false,privateOnly=false,candidate=false,now=new Date(),id}) {
    const sensitive=['lost-and-found','praise-report','accessibility-map','feynman','mistake-gene','tree-hole'].includes(module);
    return {id:id||`wc-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2,8)}`,module,track,
      original_question_masked:maskPII(question),solution_summary:maskPII(solution).slice(0,5000),
      details:details?maskObject(details):null,created_at:now.toISOString(),view_count:0,like_count:0,
      is_candidate_new_module:Boolean(candidate),publicApproved:Boolean(publicApproved)&&!privateOnly&&!sensitive,privateOnly:Boolean(privateOnly)||sensitive,isDemo:false,sensitiveContent:sensitive};
  }
  const STORAGE_KEY='wisdom-campus-v1';
  const initialState=()=>({version:1,entries:[],moods:[],kindness:[],feynman:[],mistakeHistory:[],bookJourney:[],paperDebate:[],conceptLens:[],treeHole:[],settings:{saveRecords:true,reduceMotion:false},likedDemo:[],viewed:[],updatedAt:null});
  function validEntry(e){return e&&typeof e==='object'&&typeof e.id==='string'&&typeof e.module==='string'&&e.module&&typeof e.original_question_masked==='string'&&typeof e.solution_summary==='string'&&typeof e.created_at==='string'&&Number.isFinite(e.like_count)&&Number.isFinite(e.view_count);}
  function migrateEntry(e){
    const sensitive=isSensitiveModule(e.module);
    if(!sensitive&&e.publicApproved===true){
      const clean={};for(const k of PUBLIC_FIELDS)clean[k]=e[k];
      if(typeof clean.track!=='string'||!clean.track)clean.track='life';
      return {...clean,publicApproved:true,privateOnly:false,sensitiveContent:false,isDemo:false,userLiked:Boolean(e.userLiked),projectionVersion:1};
    }
    return {...e,publicApproved:false,privateOnly:Boolean(e.privateOnly)||sensitive,sensitiveContent:sensitive,isDemo:false};
  }
  function validateState(value) {
    const base=initialState(); if(!value||typeof value!=='object'||value.version!==1) return base;
    const entries=Array.isArray(value.entries)?value.entries.filter(validEntry).map(migrateEntry): [];
    const simple=(key)=>Array.isArray(value[key])?value[key].filter(x=>x&&typeof x==='object'&&typeof x.created_at==='string'):[];
    const settings=value.settings&&typeof value.settings==='object'?value.settings:{};
    return {...base,entries,moods:simple('moods').filter(m=>Number.isFinite(Number(m.value))&&Number(m.value)>=-2&&Number(m.value)<=2),kindness:simple('kindness').filter(k=>typeof k.text==='string'),feynman:simple('feynman'),mistakeHistory:simple('mistakeHistory'),bookJourney:simple('bookJourney').filter(b=>typeof b.title==='string'&&typeof b.handoverAt==='string'),paperDebate:simple('paperDebate'),conceptLens:simple('conceptLens'),treeHole:simple('treeHole').filter(x=>typeof x.text==='string'),likedDemo:Array.isArray(value.likedDemo)?value.likedDemo.filter(x=>typeof x==='string'):[],viewed:Array.isArray(value.viewed)?value.viewed.filter(x=>typeof x==='string'):[],settings:{saveRecords:settings.saveRecords!==false,reduceMotion:settings.reduceMotion===true},updatedAt:value.updatedAt||null};
  }
  class Store {
    constructor(storage){this.error='';this.storage=null;try{this.storage=storage===undefined?(typeof localStorage!=='undefined'?localStorage:null):storage;}catch(e){this.error='浏览器不允许本机存储，当前页面仍可临时使用。';}this.available=Boolean(this.storage);this.state=this.load();}
    load(){if(!this.storage)return initialState();try{return validateState(JSON.parse(this.storage.getItem(STORAGE_KEY)||'null'));}catch(e){this.error='本机数据无法读取，当前使用空白工作区；未改写原存储。请先排查或手动清除损坏数据。';return initialState();}}
    save(){this.state.updatedAt=new Date().toISOString();if(!this.storage)return false;try{this.storage.setItem(STORAGE_KEY,JSON.stringify(this.state));return true;}catch(e){this.error='本机存储不可用或空间不足。内容仍在当前页面，请导出后处理。';return false;}}
    savePreferences(){if(!this.storage)return false;try{const previous=JSON.parse(this.storage.getItem(STORAGE_KEY)||'null');const personal=previous&&previous.version===1?validateState(previous):initialState();personal.settings={...this.state.settings};personal.updatedAt=new Date().toISOString();this.storage.setItem(STORAGE_KEY,JSON.stringify(personal));return true;}catch(e){this.error='偏好未能保存；个人临时记录未写入。';return false;}}
    mutate(fn){const result=fn(this.state);const saved=this.state.settings.saveRecords?this.save():false;return {result,saved,ephemeral:!this.state.settings.saveRecords};}
    clear(){this.state=initialState();if(this.storage){try{this.storage.removeItem(STORAGE_KEY);return true;}catch(e){this.error='无法清除本机存储；当前内存已重置，但重载可能恢复旧记录。请检查浏览器权限。';return false;}}return true;}
  }
  function localDay(value){const d=value instanceof Date?value:new Date(value);return Number.isNaN(d.getTime())?null:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
  function moodStats(moods,now=new Date()) {
    const valid=moods.filter(m=>Number.isFinite(Number(m.value))&&Number(m.value)>=-2&&Number(m.value)<=2&&localDay(m.created_at));
    const today=localDay(now),todays=valid.filter(m=>localDay(m.created_at)===today);
    const average=todays.length?todays.reduce((s,m)=>s+Number(m.value),0)/todays.length:null;
    const days=Array.from({length:7},(_,i)=>{const d=new Date(now);d.setHours(12,0,0,0);d.setDate(d.getDate()-(6-i));const key=localDay(d),rows=valid.filter(m=>localDay(m.created_at)===key);return {date:key,count:rows.length,average:rows.length?rows.reduce((s,m)=>s+Number(m.value),0)/rows.length:null};});
    return {scope:'仅本机记录',sample:todays.length,average,positive:todays.length?todays.filter(m=>Number(m.value)>0).length/todays.length:null,days,generatedAt:now.toISOString()};
  }
  function kindnessStats(logs) { const count=logs.length,level=count>=15?4:count>=8?3:count>=3?2:count>=1?1:0,next=count<1?1:count<3?3:count<8?8:count<15?15:null; return {count,level,next,levelName:['善意种子','微光新芽','温暖同行','校园萤火','长久微光'][level],isOfficial:false}; }
  return {MAX_INPUT,maskPII,maskObject,detectSafety,clampScore,branch,route,routeWithAI,similarity,findSimilar,estimateEnergy,publicProjection,createEntry,Store,initialState,validateState,localDay,moodStats,kindnessStats,reportFreshness,FRESH_LABEL,isSensitiveModule,SENSITIVE_MODULES,STORAGE_KEY};
});
