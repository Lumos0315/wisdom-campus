/* 四个旗舰模块的可测试状态逻辑。 */
(function(root,factory){const api=factory(root.WCCore,root.WCAI);if(typeof module!=='undefined'&&module.exports)module.exports=api;root.WCFlagships=api;})(typeof globalThis!=='undefined'?globalThis:this,function(C,AI){
  function feynmanQuestion(topic,answer,round){
    const a=C.maskPII(answer),t=C.maskPII(topic)||'这个概念';
    const vague=/(就是|显然|很简单|理所当然|大家都知道)/.test(a);
    if(round===1) return vague?'你说“就是/显然”时，我还没跟上。能不使用原词，说说它为什么会发生吗？':`如果把“${t.slice(0,40)}”讲给完全没学过的同学，它为什么会这样，而不是相反？`;
    if(round===2) return /(例如|比如|举例|假设有|以.+为例)/.test(a)?'这个例子帮到我一点了。请再说一个在什么条件下它会不成立，或者一个容易混淆的反例。':'我有点记住说法了，但还不会用。请给一个贴近学习或生活的具体例子，并说明例子里的每一步。';
    return '最后确认一下：它和最容易混淆的概念有什么不同？有没有一个条件改变后，你的解释就不再适用？';
  }
  /* AI 优先版本：调用大模型动态生成追问，失败/超时/未配置Key时自动回退到上面的规则版 feynmanQuestion。
   * history 是迄今为止用户每一轮的讲解文本（已脱敏）。 */
  async function feynmanQuestionWithMeta(topic,answer,round,history=[]){
    const fallback=()=>({question:feynmanQuestion(topic,answer,round),aiUsed:false});
    if(!AI||!AI.hasApiKey||!AI.hasApiKey()) return fallback();
    try{
      const q=await AI.feynmanNextQuestion(C.maskPII(topic),[...history,C.maskPII(answer)]);
      return q?{question:q,aiUsed:true}:fallback();
    }catch(e){
      return fallback();
    }
  }
  async function feynmanQuestionWithAI(topic,answer,round,history=[]){
    return (await feynmanQuestionWithMeta(topic,answer,round,history)).question;
  }
  function feynmanDiagnosis(topic,answers){
    const all=answers.join(''),gaps=[];
    if(answers.some(a=>/(就是|显然|很简单|理所当然)/.test(a)))gaps.push('有跳步措辞：把需要解释的环节当成了前提。');
    if(!/(例如|比如|举例|假设有|以.+为例)/.test(all))gaps.push('具体例子不足：建议用一个例子走完因果或步骤。');
    if(!/(反例|不成立|条件|边界|区别|不同)/.test(all))gaps.push('适用边界未说明：需要补一个反例或易混概念。');
    if(answers.some(a=>a.trim().length<12))gaps.push('部分回答较短：尚不能据此确认因果链是否完整。');
    const strengths=[];if(/因为|所以|导致|因此/.test(all))strengths.push('你尝试建立了因果关系。');if(/(例如|比如|举例|假设有|以.+为例)/.test(all))strengths.push('你使用了例子帮助理解。');if(/条件|反例|边界|不同/.test(all))strengths.push('你注意到了适用条件或区别。');
    return {topic:C.maskPII(topic),strengths,gaps,next:gaps.length?'带着上述缺口回查教材，再用 100 字重新讲解，并向任课教师确认仍不确定的一处。':'已完成三轮自我解释；仍建议用教材和教师反馈核对，不把本流程换算成掌握率。',isScore:false};
  }
  function analyzeMistakes(records){
    if(!Array.isArray(records)||records.length<2)throw new Error('至少记录两道具体错题，才能比较重复模式。');
    if(records.some(r=>!r.question||!r.thought||!r.correct))throw new Error('每道错题都要填写题目、当时思路和正确依据');
    const definitions=[['条件遗漏',['漏看','漏掉','条件','单位','方向','定义域','正负'],'看到条件就先圈出限制词，作答后逐条回勾。'],['概念混淆',['混淆','概念','公式','定理','记错','分不清'],'把两个易混概念写成“条件—结论—反例”对照卡。'],['推理跳步',['跳步','没想到','推理','逻辑','直接写','假设'],'每一步写依据，尤其标记未经题目支持的假设。'],['计算与誊写',['粗心','算错','计算','誊错','符号','抄错'],'保留中间步骤，用逆运算或数量级做一次独立验算。'],['时间分配',['来不及','没时间','时间','慌张','最后'],'先设分段停止点，练习到点标记并跳过，再回补。']];
    const scores=definitions.map(([name,words,action])=>({name,action,score:records.reduce((n,r)=>n+words.filter(w=>`${r.question||''}${r.thought||''}${r.correct||''}`.includes(w)).length,0)})).sort((a,b)=>b.score-a.score);
    const shared=scores.filter(x=>x.score>=2).map(x=>({name:x.name,perRecord:records.map(r=>definitions.find(d=>d[0]===x.name)[1].filter(w=>`${r.question}${r.thought}${r.correct}`.includes(w)).length)})).filter(x=>x.perRecord.every(n=>n>=1));
    const weak=scores[0].score<2||!shared.some(x=>x.name===scores[0].name);
    const primary=shared.length?{name:scores.find(x=>x.name===shared[0].name).name,action:scores.find(x=>x.name===shared[0].name).action,score:shared[0].perRecord.reduce((a,b)=>a+b,0),shared:true}:{name:'共同证据不足，暂不贴标签',action:'两道题分别确认具体信号后，再比较共有步骤。',score:scores[0].score,shared:false};
    return {primary,alternatives:scores.slice(1,3).filter(x=>x.score>0),perRecord:shared,exercises:[`重做原题：遮住答案，执行“${primary.action}”，保留首次作答。`,`变式对照：找一道只改变一个条件的同类题，检查能否主动识别该条件。`,`延迟复测：隔 1–2 天独立重做，再对照首次错误；仍错就携两题向教师询问具体一步。`],disclaimer:'错因标签是复习假设，不是能力、人格或心理诊断。',confidence:shared.length?'两题共有信号':'证据不足'};
  }
  function validateMood(value,note){const n=Number(value);if(!Number.isInteger(n)||n< -2||n>2)throw new Error('请选择从“很低”到“很好”的心情。');return {value:n,note:C.maskPII(note).slice(0,500),created_at:new Date().toISOString(),privateOnly:true,scope:'本机'};}
  function validateKindness(text,category='日常互助'){const s=C.maskPII(text).trim();if(s.length<4)throw new Error('写下至少 4 个字的具体行为，不需要出现任何人的姓名。');return {text:s.slice(0,500),category,created_at:new Date().toISOString(),isOfficial:false};}
  return {feynmanQuestion,feynmanQuestionWithAI,feynmanQuestionWithMeta,feynmanDiagnosis,analyzeMistakes,validateMood,validateKindness};
});
