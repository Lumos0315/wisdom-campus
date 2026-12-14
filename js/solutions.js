/* 模块专属规则与内容生成。每项都含输入校验和适用边界。 */
(function(root,factory){const api=factory(root.WCModules,root.WCCore);if(typeof module!=='undefined'&&module.exports)module.exports=api;root.WCSolutions=api;})(typeof globalThis!=='undefined'?globalThis:this,function(MC,C){
  const clean=s=>C.maskPII(s).trim();
  const has=(s,words)=>words.some(w=>s.includes(w));
  function numbered(items){return items.map((text,i)=>({number:i+1,text}));}
  function standard(moduleId,input,fields={}){
    const m=MC.byId[moduleId],s=clean(input||fields.notes||'');
    if(!s&&moduleId!=='reverse-tutor'&&moduleId!=='spare-time') throw new Error('请补充具体情况；不需要写姓名、学号或联系方式。');
    let title=m.name,summary='',actions=[],note=m.boundary,tags=[],data={};
    switch(moduleId){
      case 'paper-debate':{
        const locate=clean(fields.paperLocate||''),claim=clean(fields.paperClaim||''),evidence=clean(fields.paperEvidence||''),doubt=clean(fields.paperDoubt||input),alt=clean(fields.paperAlt||'');
        if(!locate)throw new Error('请填写文献定位（页码/段落/章节），先能回到具体位置再讨论');
        if(!claim)throw new Error('请用自己的话写作者核心主张');
        if(!evidence)throw new Error('请指出支持该主张的证据及其位置');
        title=`读后即辩：${locate}`;
        summary=`【核心主张】${claim}\n【对应证据】${evidence}\n【我的质疑】${doubt}\n【替代解释】${alt||'尚未写出替代解释；相关不等于因果，先找替代解释再决定是否接受结论。'}\n尚未重读原文确认前，此卡不代替你判断论文是否成立。`;
        actions=numbered(['回到上述定位重读：先核对主张是否被证据支持，再核对样本/测量/对照。','把“相关 vs 因果”标清楚：若原文只显示相关，记录一个替代解释。','重读后更新结论：接受/存疑/反驳 + 理由和页码。','把仍无法回答的一条问题带去与导师/课程讨论。']);
        tags=['定位已保存','待重读'];data={locate,claim,evidence,doubt,alt,stage:'pending-reread'};break;}
      case 'failure-museum':
        title='失败经验卡：先保全记录，再改变一个条件';
        summary='失败本身不是原因标签。先记录可复现要素；若存在安全风险，停止普通排查并联系现场负责人。';
        actions=numbered(['冻结原始数据、仪器日志和记录本，不覆盖异常结果。','按时间、样品、设备、环境、步骤列出当时实际发生的情况。','与导师/安全责任人确定一个待验证条件，每次只改一项并保留版本。','公开经验前移除受试者、未公开配方、危险操作细节和可定位信息。']);tags=['待复现','原始记录'];break;
      case 'concept-lens':{
        const prior=clean(fields.priorUnderstanding||input),example=clean(fields.conceptExample||''),counter=clean(fields.conceptCounter||''),condition=clean(fields.conceptCondition||''),revised=clean(fields.conceptRevised||'');
        if(!prior)throw new Error('先写“我原以为它是……”，否则没有纠偏对象');
        title='概念显微镜：先固定原有理解，再纠偏';
        summary=`【原有理解】${prior}\n【支持例】${example||'未填写；请在教材中找一个支持例'}\n【反例/易混】${counter||'未填写；反例会暴露理解缺了哪个条件'}\n【适用条件】${condition||'未填写'}${revised?`\n【修订后】${revised}`:'\n【修订后】待填写；完成例子、反例与条件后再修订。'}`;
        actions=numbered(['对照指定教材核对适用条件，写“在……条件下，它是……”。','用修订句替换原有理解，再重新检查支持例和反例是否都成立。','仍有歧义时带具体条件去课堂答疑；一次误解不是能力标签。']);
        tags=['前概念','待修订'];data={prior,example,counter,condition,revised,stage:revised?'revised':'pending'};break;}
      case 'knowledge-relay':
        title='课程心得接力卡';
        summary='心得只有写清适用版本，才不会把往届经验误当本学期政策。';
        actions=numbered(['补充课程名称、学期、教材/大纲版本；教师姓名不必写入。','写“对我有效的一步”和“可能不适合谁”，区分个人经验与课程要求。','标出来源和待更新日期；不上传完整课件、试题、付费资料或他人成绩。','检索同课程新条目，发现冲突时以课程组最新正式说明为准。']);tags=['个人经验','版本待核'];break;
      case 'reverse-tutor':{
        const topic=clean(fields.topic)||s||'一个你最近学过的重要概念';
        title='闭卷自测：先作答，再打开提示';summary=`题目：请不看资料，用三句话解释“${topic.slice(0,80)}”，并举一个适用例与一个反例。`;
        actions=numbered(['先写下完整答案，特别标出猜测和跳步处。','再对照可靠教材：定义、机制、边界各核一项。','只针对未答出的部分找一道变式，隔天再做一次；本练习不预测考试成绩。']);tags=['提取练习','非教师命题'];data={topic};break;}
      case 'team-roles':{
        const n=Number(fields.members);
        if(!Number.isInteger(n)||n<1||n>12)throw new Error('成员人数需为 1–12 的整数');
        const base=[['内容与证据负责人','提交论证提纲和来源清单','交付前核对事实与引用'],['结构与视觉负责人','提交可阅读的故事线和展示稿','保持模板、图表与版本一致'],['表达与协调负责人','组织彩排、时间分配和问题清单','记录分工确认及待补接口']];
        const roles=Array.from({length:n},(_,i)=>({member:`成员 ${i+1}`,...base[i%3]}));
        title='按交付物分工，而不是贴“人设”';summary=`按 ${n} 位成员生成一版可讨论分工。请先填各自真实强项，再由全组确认；循环角色不是能力定论。`;
        actions=numbered(['把最终任务拆成可验收交付物，每项写责任人和截止时间。','标出依赖接口：谁提供内容、谁整合、谁最终检查。','彩排后根据实际贡献调整，不用性格标签固定成员。']);tags=['责任清单','组内确认'];data={roles};break;}
      case 'seat-radar':{
        const observedAt=fields.observedAt||null;
        title='占座手动上报卡';summary=observedAt?'这是一条需要现场复核的线索，不代表当前空位或占用状态。':'尚未填写实际观察时间；只能保存问题草稿，不能生成“当前占用”提示。';
        actions=numbered(['只记录公共场馆、楼层/区域和实际观察时间，不拍人脸或证件。','先查看场馆占座与物品留置规则，区分短暂离席与长时间占用。','有争议时联系图书馆/场馆管理人员，不移动、藏起或损坏他人物品。']);tags=['手动上报','非实时地图'];data={observedAt,recordedAt:new Date().toISOString(),sample:observedAt?1:0};break;}
      case 'club-check':{
        const participation=Number(fields.participation);
        if(!Number.isFinite(participation)||participation<0||participation>100)throw new Error('参与比例需为 0–100 的有效数字');
        const health=participation<40?'先修复参与理由':participation<70?'继续观察参与与交接':'保持反馈并检查交接';
        title='社团活力：从一个小指标开始';summary=`本次参与反馈为 ${participation}%（你手动填写的局部样本），提示：${health}。不是学校年审结论。`;
        actions=numbered(['匿名询问新成员“没来”的真实障碍：时间、信息、融入还是活动内容。','选一个下场活动做可验证改变，例如提前说明新手任务与结束时间。','活动后比较到场和反馈，同时核对交接、财务与指导教师要求。']);tags=['局部样本','待验证改进'];data={participation,health};break;}
      case 'spare-time':{
        const mins=Number(fields.minutes),energy=fields.energy||'中等';
        if(!Number.isFinite(mins)||mins<5||mins>240)throw new Error('空闲时长需为 5–240 分钟');
        title=`${mins} 分钟的可中断行动`;
        summary=`按 ${mins} 分钟、${energy}精力生成；不依赖虚构场馆或活动名额。`;
        const acts=mins<=15?['写下当前最卡的一步，只处理一个最小动作。','离开屏幕做一次短走动和喝水，结束时重新评估精力。','整理一页笔记的标题与待问问题，不求一次学完。']:['用25分钟完成一个小闭环，余下时间检查并安排下次。','整理一组资料并写三条待确认问题，向教师一次问清。','选择可退出的轻量活动；先核实地点、开放和安全，不默认有名额。'];
        actions=numbered(acts);tags=['可中断','低负担'];data={minutes:mins,energy};break;}
      case 'errand-together':
        title='顺路互助话术（尚未发送或匹配）';summary=`“我计划在【时间】去【公开集合点/目的地】。如果恰好同路，可以在【安全集合点】交接一件普通小物品。请先自行确认，不方便完全没关系；不代领证件、不代转账，也不发送取件码。”`;
        actions=numbered(['补上大致时间与公开集合点，删掉宿舍、手机号等定位信息。','只发给你选择且可信任的联系人/合规群组，由对方主动确认。','线下交接普通低风险物品；物品、费用和边界提前说清。']);tags=['仅生成话术','未匹配'];break;
      case 'social-battery':{
        const value=Number(fields.battery);
        if(!Number.isFinite(value)||value<0||value>100)throw new Error('社交电量需为 0–100 的有效数字');
        title=`社交电量 ${value}%：主观记录，不是量表`;
        summary=value<30?'先减少非必要刺激，安排一个不需要回应他人的恢复时段。':'保留可选择的社交，把边界说在具体安排上。';
        actions=numbered(['确认今晚一个可取消或缩短的社交安排，不必向所有人解释情绪细节。','发一句边界话术：“我今天需要休息一下，明天再回复你。”','做一项低负担恢复活动；若持续痛苦或影响生活，联系学校心理中心或正规专业支持。']);tags=['主观精力','非诊断'];data={battery:value};break;}
      case 'class-icebreaker':
        title='三种不拿同学开涮的救场方式';
        summary='先降低回答风险，再给同学思考时间；不强迫点名，不依赖尴尬玩笑。';
        actions=numbered(['澄清式：“我理解这一步的前提是……，如果条件变了，结论还成立吗？”','选择式：“大家更接近 A 还是 B？可以先写一句理由，不必马上举手。”','停顿式：“这个问题值得想半分钟，我先写下两个关键词，等会儿请愿意的同学补充。”']);tags=['低风险提问','尊重退出'];break;
      case 'graduation-countdown':{
        const raw=fields.graduationDate;
        if(!/^\d{4}-\d{2}-\d{2}$/.test(raw||'')) throw new Error('请选择有效的预计毕业日期');
        const [year,month,day]=raw.split('-').map(Number),date=new Date(year,month-1,day,12);
        if(Number.isNaN(date.getTime())||date.getFullYear()!==year||date.getMonth()!==month-1||date.getDate()!==day)throw new Error('日期不存在，请重新选择');
        const now=new Date(),today=new Date(now.getFullYear(),now.getMonth(),now.getDate(),12),days=Math.round((date-today)/86400000);
        title=`距离预计毕业日 ${days>=0?days+' 天':'已过 '+Math.abs(days)+' 天'}`;
        summary='以下仅是准备清单；资格、材料、时间与档案去向均以本校最新通知为准。';
        actions=numbered(['现在：核对培养方案、学分和毕业材料清单，标记本校正式截止日。','去向：分别核对就业协议、劳动合同和毕业去向登记，不混为一份文件。','档案：确认接收单位和登记去向，保存转递回执；档案严禁个人自带。','离校前：完成费用、图书、住宿与账号资料交接，保留必要回执。']);tags=['本校日期待核','档案不得自带'];data={graduationDate:raw,days};break;}
      case 'appeal-helper':
        title='申请/申诉草稿（未提交，不构成审批）';
        summary='【事项】我希望申请/反映……\n【事实与时间】在……时间发生……，相关课程/场馆安排为……\n【已做沟通】我已通过……咨询，结果为……\n【具体诉求】希望核对……并在可行时协助……\n【附件】相关通知、记录与回执。\n请本人核对事实和受理机构后，通过本校正式渠道提交。';
        actions=numbered(['先分清普通换座/调课申请、成绩复核和处理处分申诉，不共用一个期限。','核对规则、受理部门、截止日及送达日期，避免只写情绪而没有具体诉求。','只向受理方提交必要材料，保存提交回执；重大权益期限临近时立即正式咨询。']);tags=['草稿未提交','本校程序待核'];break;
      case 'class-summary':{
        const sentences=s.split(/[。！？!?\n]/).map(x=>x.trim()).filter(Boolean);
        title='课堂笔记三句卡';
        summary=`1. 主题：${(sentences[0]||s).slice(0,120)}。\n2. 依据：${(sentences[1]||'原文未提供足够依据，请回查课件对应页码')}。\n3. 待确认：${(sentences[2]||'哪些条件是结论成立的必要前提？请向教师核对')}。`;
        actions=numbered(['把三句卡与正式课件/教材逐项核对，不将同学评论当教师结论。','给没有原文依据的句子标“待确认”，不要补造成确定事实。','保留自己的原始笔记；未经授权不上传录音和同学发言。']);tags=['三句摘要','待原文核对'];break;}
      case 'reuse-guide':
        title='旧物去向决策卡';
        summary=has(s,['灯','电器','手机','电脑','电池'])?'含电器/电池时优先考虑数据清除、用电安全和正规回收，不做带电拆解。':'先确认物品属于自己、清洁安全且接收方确实需要，再选择继续使用、转让、捐赠或回收。';
        actions=numbered(['核权属：校产、馆藏书、实验室物品不能私自处置。','查安全与卫生：清除个人数据；电器、化学品、药品不做普通改造或捐赠。','问接收方需求与标准，再比较自用/转让/捐赠/正规回收的成本和去向。','保留必要交接记录；慈善公开募捐与普通商业回收分别核验。']);tags=['先核权属','安全卫生'];break;
      case 'accessibility-map':{
        const observedAt=fields.observedAt||null;
        title='无障碍问题点（待现场复核）';summary=observedAt?'仅记录公共点位、障碍与观察时间；这不是实时通行保证，也不公开报送人精确位置。':'尚未填写实际观察时间；只可先保存问题草稿，不生成待复核点位。';
        actions=numbered(['写公共区域和障碍类型，例如“某食堂东侧坡道被占”，不要写个人日常轨迹。','记录实际观察时间，向场馆/后勤询问替代路线和恢复安排。','保存报修工单；人员被困或其他迫切危险时立即联系现场救援，不等待众包回复。']);tags=['众包线索','观察时间必需'];data={observedAt,recordedAt:new Date().toISOString(),sample:observedAt?1:0};break;}
      case 'lost-and-found':
        title='规范化失物条目（公开版已隐藏核验信息）';
        summary=has(s,['捡到','拾到'])?'【拾获物品】在某公共场馆/大致区域拾获一类物品。已于【时间】交至【官方失物点】。认领者请到失物点描述未公开特征并按要求核验。':'【遗失物品】于【大致时段/公共区域】遗失一类物品，外观只写必要公共特征。请通过官方失物点联系；证件号、联系方式和独有暗记不在公开条目展示。';
        actions=numbered(['证件、手机、银行卡和贵重物品交保卫处/场馆官方失物点。','公开描述只保留类别和大致公共区域，独有暗记留给线下核验。','保存移交时间与地点；冒领、威胁或疑似违法及时联系管理方或警方。']);tags=['暗记未公开','未验证认领'];break;
      case 'clothing-sort':
        title='旧衣新途：先清洁，再核接收标准';
        summary=has(s,['霉','污','破损','贴身'])?'存在明显污损、霉变或贴身卫生顾虑时，不默认适合捐赠；先询问正规回收方能否处理。':'干净、干燥且功能完好的衣物可询问接收方需求；不合适捐赠的可比较改造或正规回收。';
        actions=numbered(['按清洁、干燥、完好程度和用途分类，不把“旧”直接等于“可捐”。','先问接收方品类、季节、卫生和包装要求，不强行投放。','慈善公开募捐先核主体和项目资格；普通商业回收与慈善项目不混称。']);tags=['接收标准待核','卫生边界'];break;
      case 'praise-report':
        title='今天被温暖了（匿名公开版）';
        summary='“今天遇到一个小小的善意：有人在我需要帮助时耐心伸手。没有留下姓名，却让这个普通的日子亮了一下。也想把这份温柔继续传给下一个人。”';
        actions=numbered(['未经对方适当同意，不写姓名、班级、宿舍、照片或可识别细节。','只描述真实发生的行为，不夸大为官方表彰或公开他人经历。','若取得公开同意，也保留撤回与停止后续公开的入口。']);tags=['匿名表扬','未公开身份'];break;
      case 'book-drift':
        title='这本书的旅程：等待下一次真实交接';
        summary='“这本书从一位读者手中出发，带着一张不署名的阅读卡。下一站在哪里，不由系统预设，而由每一次真实交接继续写下。”';
        actions=numbered(['确认书属于本人；馆藏书、校产或受限制资料不擅自漂流。','登记公共交接点、时间和书本状态，不公开读者个人信息。','下一任读者确认后才新增旅程；本页面不显示实时库存、物流或匹配成功。']);tags=['本机叙事','非实时库存'];break;
      case 'general-good':
        title='公益想法先做四项核对';
        summary='先确认真实需求、合格主体、受益人隐私和交接责任，再决定是捐赠、志愿服务、无障碍报修还是普通互助。';
        actions=numbered(['问清接收方真正需要什么，避免“我觉得有用”替代需求。','核主体与项目：公开募捐、商业回收、个人互助的责任链不同。','最小化受益人身份、健康、困境和位置，不用他人故事换流量。','保留协议、交接和反馈；无法核实时不公开募集或承诺去向。']);tags=['需求优先','主体待核'];break;
      case 'dorm-energy':{
        const watts=Number(fields.watts??800),hours=Number(fields.hours??4),count=Number(fields.count??1);
        const result=C.estimateEnergy([{name:fields.appliance||'电器',watts,hours,count}]);
        title='宿舍用电结构：手动输入估算';summary=`${result.items[0].name}：${watts}W × ${hours}h × ${count} ÷ 1000 = ${result.items[0].kwh.toFixed(3)} kWh/日。仅为额定功率粗估，实际待机、变频和使用习惯会改变结果。`;
        actions=numbered(['记录多台电器后比较占比，不把估算当电表实测或收费依据。','先减少不必要待机与长时间空转，不拔他人电器、不私拆线路。','账单异常保存账单并向宿管/后勤查询；焦味、发热或火花先远离并报紧急维修。']);tags=['估算','非实测'];data=result;break;}
      case 'study-environment':{
        const observedAt=fields.observedAt||null,people=fields.people||'',noise=fields.noise||'';
        if(!observedAt||!people||!noise){title='自习室主观上报草稿';summary='还需填写公共区域、实际观察时间、人数档和噪音档；当前样本量 0，不能显示“现在吵不吵”。';actions=numbered(['补公共区域与实际观察时间。','选择主观人数档和噪音档，不录对话、不拍人脸。','补全后才形成 1 条本机上报；无新样本时显示未知。']);tags=['草稿','样本0','非实时'];data={observedAt:null,recordedAt:new Date().toISOString(),sample:0};break;}
        title='自习室主观上报（本机 1 条）';summary=`仅表示你在 ${observedAt} 对${people}、${noise}的主观感受；不能回答“现在实时吵不吵”，也不生成最佳自习室推荐。`;
        actions=numbered(['记录公共区域、观察时间、主观人数档和噪音档，不录对话、不拍人脸。','把记录作为自己选地点的参考；无新样本时标“未知”，不显示空位。','持续噪音或冲突交现场管理人员，不在线曝光个人。']);tags=['主观上报','样本1','非实时'];data={observedAt,people,noise,recordedAt:new Date().toISOString(),sample:1};break;}
      case 'study-light':{
        const count=Number(fields.reports),watts=Number(fields.watts??32),hours=Number(fields.hours??8);
        if(!Number.isInteger(count)||count<1||count>50)throw new Error('上报条数需为 1–50 的整数');
        const result=C.estimateEnergy([{name:'灯具（估算）',watts,hours,count}]);
        title='灯未关上报与粗估';
        summary=`你填写的上报数量为 ${count} 条（未逐条核验，也非本机已保存明细）。若按每盏 ${watts}W、约 ${hours}h 估算，对应 ${result.total.toFixed(3)} kWh；灯具数量、功率和未关时长均未实测，因此不是“本周实际浪费电量”。`;
        actions=numbered(['记录公共区域和观察时间，安全且获允许时才关闭灯具。','照明故障向后勤报修；裸露电线、火险或触电风险立即远离并紧急报告。','积累上报时保留每条原始参数，不用最新参数重算历史。']);tags=['手动上报','参数假设','非实测'];data={...result,reports:count};break;}
      default: throw new Error('该模块需要专属交互流程');
    }
    return {moduleId,title,summary,actions,note,tags,data,engine:'本地结构化规则',isGenerated:true};
  }
  function general(input){return {moduleId:'general',title:'先把难题拆成能走的一小步',summary:'没有命中足够明确的专属模块，但仍可以先梳理目标、限制和可求助的人；这是一条新词条候选，不表示系统已理解你的全部处境。',actions:numbered(['用一句话写清你希望改变的结果，以及最担心的限制。','列出已经尝试过的一步和它的结果，避免重复无效努力。','找一个与事项直接相关的正式渠道：任课教师、学院、场馆管理或学校官方服务。','只保留不含身份信息的通用经验；涉及安全、健康或权益时优先正式求助。']),note:'通用建议不替代专业意见；如有迫切危险请立即联系当地紧急服务。',tags:['新词条候选','待人工归类'],data:{},engine:'本地通用拆解规则',candidate:true};}
  return {standard,general,numbered};
});
