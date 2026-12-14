/* ==========================================================================
   A-5 议题识别词典（覆盖全部 114 个真实多校议题 + 互斥排斥词 + 未收录高危议题识别）
   - 严格区分语义相近但完全不同的议题：
     · 转专业 (#14) ≠ 转学 (#21)
     · 缓考 (#42) ≠ 补考/重修 (#38, #39)
     · 宿舍养宠物 (未收录 -> 拒答) ≠ 宿舍报修 (#131/#239) ≠ 宿舍电器 (#126) ≠ 换宿舍 (#125)
   ========================================================================== */

export const TOPIC_RULES = [
  /* ---------- 明确未收录但学生常问的高危议题（优先识别并阻止误匹配到其他宿舍/校园条目） ---------- */
  {
    id: 'dorm-pet',
    label: '宿舍养宠物',
    nos: [],
    unsupported: true,
    keywords: ['养猫', '养狗', '养宠物', '养仓鼠', '养兔子', '养蛇', '养龟', '养鱼', '宠物', '猫猫', '狗狗', '小猫', '小狗', '带猫', '带狗', '宿舍养', '养小动物'],
    excludes: ['动物医学', '兽医', '实验动物']
  },

  /* ---------- 高频核心与互斥议题（精准覆盖 A-5 / A-9 全部关键验收点） ---------- */
  {
    id: 'change-major',
    label: '转专业',
    nos: [14],
    keywords: ['转专业', '换专业', '跨专业转', '调专业', '大一转专业', '大二转专业', '转出门槛', '转专业绩点', '转专业考核', '转院系'],
    excludes: ['转学', '转到别的学校', '转去外校', '跨校转学', '跨校转']
  },
  {
    id: 'transfer-school',
    label: '转学',
    nos: [21],
    keywords: ['转学', '跨校转学', '转到别的学校', '转去外校', '转校', '换学校读书', '跨校转入', '转学手续', '转学条件'],
    excludes: ['转专业', '辅修', '双学位']
  },
  {
    id: 'deferred-exam',
    label: '缓考',
    nos: [42],
    keywords: ['缓考', '申请缓考', '缓考证明', '生病缓考', '考试撞车缓考', '延期考试', '缓考怎么申请', '缓考条件', '缓考流程'],
    excludes: ['补考', '重修', '清考']
  },
  {
    id: 'makeup-exam',
    label: '补考与重修',
    nos: [39, 38],
    keywords: ['补考', '重修', '补考报名', '重修报名', '挂科补考', '挂科了怎么办', '挂科', '不及格', '重修费', '重修选课', '清考', '刷新绩点'],
    excludes: ['缓考', '保研', '就业']
  },
  {
    id: 'cet-exam',
    label: '四六级报名',
    nos: [44],
    keywords: ['四六级', '英语四级', '英语六级', 'cet4', 'cet6', 'cet-4', 'cet-6', '四级报名', '六级报名', '四六级口试', '四六级什么时候', '四六级费'],
    excludes: ['教资', '计算机等级', '雅思', '托福']
  },
  {
    id: 'dorm-repair',
    label: '宿舍报修',
    nos: [131, 239],
    keywords: ['宿舍报修', '报修怎么催', '水电报修', '空调报修', '门锁坏了', '漏水', '修灯', '修马桶', '设施报修', '报修', '物业维修', '后勤维修'],
    excludes: ['养猫', '养狗', '养宠物', '养蛇', '换宿舍', '调宿', '违禁电器', '断电', '被盗']
  },
  {
    id: 'dorm-appliances',
    label: '宿舍用电与违禁电器',
    nos: [126],
    keywords: ['违禁电器', '宿舍电器', '大功率', '能用什么电器', '吹风机', '小锅', '电煮锅', '电磁炉', '电热毯', '冰箱', '洗衣机', '限电', '宿舍断电', '熄灯', '跳闸'],
    excludes: ['养猫', '养狗', '养宠物', '养蛇', '报修', '换宿舍', '被盗']
  },
  {
    id: 'change-dorm',
    label: '换宿舍',
    nos: [125],
    keywords: ['换宿舍', '调宿舍', '调宿', '换寝室', '换室友', '宿舍调换', '搬宿舍', '申请换寝', '住不惯换宿'],
    excludes: ['养猫', '养狗', '养宠物', '报修', '无障碍宿舍', '违禁电器', '断电']
  },
  {
    id: 'scholarship-aid',
    label: '奖学金与助学金',
    nos: [107, 108, 109, 113, 115, 117, 118, 201],
    keywords: ['奖学金', '国家奖学金', '励志奖学金', '助学金', '贫困认定', '家庭经济困难认定', '困难补助', '临时补助', '学费减免', '隐形资助', '饭卡资助', '综测', '评优', '评奖'],
    excludes: ['助学贷款', '生源地贷款', '校园地贷款', '勤工助学', '研究生补助']
  },

  /* ---------- 其余全部真实入库多校议题（补齐 114 题覆盖） ---------- */
  { id: 'freshman-docs', label: '报到材料', nos: [1], keywords: ['报到材料', '报到前要准备', '新生材料', '入学必带', '录取通知书', '档案袋'], excludes: ['离校', '毕业'] },
  { id: 'campus-route', label: '到校路线与接站', nos: [2], keywords: ['到校路线', '新生接站', '火车站接站', '迎新接站', '怎么去学校'], excludes: ['校车'] },
  { id: 'freshman-checkup', label: '入学体检与疫苗', nos: [9, 149], keywords: ['入学体检', '新生体检', '疫苗补种', '体检异常', '体检复查', '胸透'], excludes: ['校医院看病'] },
  { id: 'hukou-in', label: '入学迁户口', nos: [10], keywords: ['户口迁不迁', '新生迁户口', '集体户口', '迁移证', '入学户口'], excludes: ['毕业户口'] },
  { id: 'green-channel', label: '绿色通道与缓缴学费', nos: [11, 116], keywords: ['绿色通道', '缓缴学费', '缓交学费', '学费交不起', '入学缓缴'], excludes: ['学费减免'] },
  { id: 'student-info-fix', label: '学籍信息更正', nos: [13], keywords: ['学籍信息有误', '学籍更正', '改姓名', '学籍信息错', '身份证号有误'], excludes: ['学信网'] },
  { id: 'minor-double', label: '辅修与双学位', nos: [15], keywords: ['辅修', '双学位', '微专业', '第二学士学位', '辅修专业'], excludes: ['转专业', '转学'] },
  { id: 'suspend-study', label: '休学', nos: [16], keywords: ['休学', '办理休学', '因病休学', '创业休学', '申请休学'], excludes: ['复学', '保留入学资格'] },
  { id: 'resume-study', label: '复学', nos: [17], keywords: ['复学', '休学后复学', '复学衔接', '申请复学', '复学手续'], excludes: ['休学'] },
  { id: 'academic-warning', label: '学业预警', nos: [18], keywords: ['学业预警', '红牌预警', '黄牌预警', '退学警示', '学分不够预警'], excludes: ['补考'] },
  { id: 'retain-admission', label: '保留入学资格', nos: [19], keywords: ['保留入学资格', '入伍保留学籍', '新生保留资格', '推迟入学'], excludes: ['休学'] },
  { id: 'status-change-cert', label: '学籍异动证明', nos: [20], keywords: ['学籍异动证明', '休学证明', '复学证明', '转专业证明'], excludes: ['在读证明'] },
  { id: 'exchange-program', label: '交换生与联合培养', nos: [22], keywords: ['交换生', '联合培养', '公派交换', '海外交流', '校际交换'], excludes: ['转学'] },
  { id: 'external-credit', label: '校外课程学分认定', nos: [23], keywords: ['校外学分', '学分认定', '学分转换', '慕课学分', '交换学分'], excludes: ['选课'] },
  { id: 'transcript', label: '成绩单打印与盖章', nos: [24, 223], keywords: ['成绩单', '打印成绩单', '成绩单盖章', '英文成绩单', '自助打印成绩单'], excludes: ['在读证明', '复核'] },
  { id: 'chsi', label: '学信网学籍查询', nos: [25], keywords: ['学信网', '学籍在线验证', '学籍学历查询', '电子注册备案表'], excludes: ['毕业证'] },
  { id: 'grad-photo', label: '毕业图像采集', nos: [26, 229], keywords: ['图像采集', '毕业照采集', '新华社拍照', '学信网照片', '证件照'], excludes: ['答辩'] },
  { id: 'course-selection', label: '选课与调换班', nos: [27, 28, 29, 34], keywords: ['选课系统', '抢课', '选修课抢不到', '必修课冲突', '时间冲突', '调课', '换班', '退补选'], excludes: ['旁听'] },
  { id: 'audit-course', label: '旁听课程', nos: [35], keywords: ['旁听', '蹭课', '旁听课程', '能不能旁听'], excludes: ['补考', '重修'] },
  { id: 'grade-review', label: '成绩复核与查卷', nos: [40], keywords: ['成绩复核', '查卷', '成绩有疑问', '核查试卷', '分数算错'], excludes: ['补考', '缓考'] },
  { id: 'ntce-ncre', label: '教资与计算机等级考试', nos: [45], keywords: ['教资', '教师资格证', '计算机等级', '计算机二级', 'ncre'], excludes: ['四六级'] },
  { id: 'fail-impact', label: '挂科影响保研就业', nos: [47], keywords: ['挂科影响保研', '挂科影响就业', '挂科能不能保研', '挂科影响推免'], excludes: ['缓考'] },
  { id: 'library-seat', label: '图书馆占座', nos: [52], keywords: ['图书馆占座', '占座', '图书馆座位', '自习室占座', '研修间预约'], excludes: [] },
  { id: 'dachuang', label: '大创项目', nos: [70], keywords: ['大创', '大学生创新创业', '大创申报', '大创结题', '国创', '省创'], excludes: ['专利'] },
  { id: 'patent-soft', label: '专利与软著', nos: [71], keywords: ['专利', '软著', '软件著作权', '发明专利', '实用新型'], excludes: ['大创'] },
  { id: 'baoyan-qual', label: '保研资格', nos: [73], keywords: ['保研资格', '推免资格', '保研怎么算', '推免条件', '保研排名', '保研加分'], excludes: ['夏令营', '考研'] },
  { id: 'summer-camp', label: '保研夏令营', nos: [74], keywords: ['夏令营', '保研夏令营', '优营', '夏令营申请', '夏令营入营'], excludes: ['九推'] },
  { id: 'pre-tuimian', label: '预推免与九推', nos: [75], keywords: ['预推免', '九推', '推免系统', '推免复试', '9月推免'], excludes: ['夏令营'] },
  { id: 'kaoyan', label: '考研报名与确认', nos: [79], keywords: ['考研报名', '研招网', '网上确认', '报考点', '考研预报名', '考研现场确认'], excludes: ['保研', '推免'] },
  { id: 'internship-cert', label: '实习证明', nos: [89], keywords: ['实习证明', '开实习证明', '实习盖章', '实习介绍信'], excludes: ['三方协议'] },
  { id: 'tripartite', label: '三方协议与违约', nos: [90, 91], keywords: ['三方协议', '就业协议', '签三方', '三方违约', '违约金', '解约三方'], excludes: ['实习证明'] },
  { id: 'thesis-defense', label: '毕业论文与答辩', nos: [97, 98], keywords: ['毕业论文', '毕业设计', '论文答辩', '答辩材料', '查重', '盲审', '开题报告'], excludes: ['延迟毕业'] },
  { id: 'grad-archive', label: '档案去向与查询', nos: [99, 228], keywords: ['毕业档案', '档案去哪', '档案转递', '档案查询', '调档函', '档案里有什么'], excludes: ['心理咨询'] },
  { id: 'dispatch-cert', label: '报到证取消后就业手续', nos: [100], keywords: ['报到证', '就业报到证', '取消报到证', '去向登记'], excludes: ['新生报到'] },
  { id: 'hukou-out', label: '毕业迁户口', nos: [101], keywords: ['毕业户口', '户口迁出', '毕业迁户口', '落户迁移'], excludes: ['新生迁户口'] },
  { id: 'party-league', label: '党团关系转接', nos: [102], keywords: ['党组织关系', '团组织关系', '党团关系', '智慧团建', '党员转接'], excludes: [] },
  { id: 'leave-school', label: '离校清单与手续', nos: [103], keywords: ['离校清单', '离校手续', '毕业离校', '退宿离校'], excludes: ['新生报到'] },
  { id: 'delay-grad', label: '延迟/延期毕业与结业转毕业', nos: [105, 106, 221], keywords: ['延迟毕业', '延期毕业', '延毕', '结业转毕业', '结业证换毕业证', '学分不够毕业'], excludes: [] },
  { id: 'student-loan', label: '助学贷款与还款', nos: [110, 111, 112], keywords: ['生源地贷款', '校园地贷款', '助学贷款', '国家开发银行', '贷款还款', '毕业确认还款', '回执单'], excludes: ['奖学金', '助学金'] },
  { id: 'work-study', label: '勤工助学', nos: [114], keywords: ['勤工助学', '勤工俭学', '校内兼职', '助管岗位'], excludes: ['助教', '助研'] },
  { id: 'dorm-theft', label: '宿舍被盗与防盗', nos: [127, 169], keywords: ['宿舍被盗', '东西被偷', '偷盗', '丢电脑', '寝室失窃', '校园防盗'], excludes: ['丢失身份证', '学生证'] },
  { id: 'dorm-infection', label: '宿舍传染病与隔离', nos: [130], keywords: ['传染病', '水痘', '肺结核', '诺如', '宿舍隔离', '甲流隔离'], excludes: [] },
  { id: 'canteen-foreign', label: '食堂异物与食品安全', nos: [133], keywords: ['食堂吃到异物', '食堂吃出', '饭菜异物', '食堂投诉', '食物中毒'], excludes: ['食堂几点', '开门', '关门'] },
  { id: 'campus-hospital', label: '校医院看病与医保报销', nos: [143, 144, 145], keywords: ['校医院', '看病', '医保报销', '大学生医保', '转诊单', '公费医疗', '异地就医', '医保备案'], excludes: ['体检'] },
  { id: 'counseling', label: '心理中心预约与隐私', nos: [147, 161], keywords: ['心理中心', '心理咨询预约', '心理辅导', '心理咨询记入档案', '心理档案'], excludes: ['失眠', '好焦虑'] },
  { id: 'crisis-help', label: '危机热线', nos: [166], keywords: ['危机热线', '心理援助热线', '24小时求助热线'], excludes: [] },
  { id: 'anti-fraud', label: '电信诈骗', nos: [167], keywords: ['电信诈骗', '被骗钱', '刷单被骗', '反诈', '校园诈骗'], excludes: [] },
  { id: 'harassment', label: '尾随骚扰与维权', nos: [170, 171], keywords: ['尾随', '骚扰', '性骚扰', '性侵', '咸猪手', '跟踪报警'], excludes: [] },
  { id: 'lost-id', label: '丢失身份证与学生证', nos: [176], keywords: ['丢身份证', '补办身份证', '丢学生证', '补办学生证', '学生证挂失', '校园卡补办'], excludes: ['被盗'] },
  { id: 'bullying', label: '校园霸凌与排挤', nos: [177], keywords: ['校园霸凌', '冷暴力', '宿舍排挤', '被孤立欺负'], excludes: [] },
  { id: 'legal-aid', label: '法律援助', nos: [179], keywords: ['法律援助', '免费法律咨询', '校内法援'], excludes: [] },
  { id: 'clubs', label: '社团加入与报销', nos: [192, 194], keywords: ['加入社团', '百团大战', '社团招新', '社团经费', '社团报销'], excludes: [] },
  { id: 'volunteer', label: '志愿时长与社会实践', nos: [196, 198], keywords: ['志愿时长', '志愿服务', '志愿汇', '三下乡', '社会实践', '支教报名'], excludes: [] },
  { id: 'accessibility', label: '无障碍设施与考试便利', nos: [202, 203, 209], keywords: ['无障碍设施', '残障考试便利', '无障碍宿舍', '盲文试卷', '轮椅通道'], excludes: ['换宿舍'] },
  { id: 'pregnancy', label: '孕期与哺乳期学生', nos: [210], keywords: ['孕期', '怀孕', '哺乳期', '产假', '在校生育'], excludes: [] },
  { id: 'veteran', label: '退役军人政策', nos: [211], keywords: ['退役军人', '退伍复学', '大学生入伍', '退役士兵专项', '学费补偿代偿'], excludes: [] },
  { id: 'advisor', label: '选导师', nos: [212], keywords: ['选导师', '联系导师', '套磁', '换导师', '双选导师'], excludes: [] },
  { id: 'postgrad-degree', label: '硕博毕业与直博', nos: [218, 219], keywords: ['硕士毕业要求', '研究生毕业', '小论文要求', '博士申请', '申请考核制', '直博', '硕博连读'], excludes: [] },
  { id: 'postgrad-stipend', label: '研究生补助与三助', nos: [220], keywords: ['研究生补助', '国家助学金研究生', '助教', '助研', '助管', '三助岗位', '研补'], excludes: ['勤工助学'] },
  { id: 'enrollment-cert', label: '在读/学历/毕业证明与盖章代办', nos: [222, 224, 225, 227, 230, 231], keywords: ['在读证明', '学历证明', '学位证明', '证明盖章', '委托代办', '委托书', '公证翻译', '毕业证明', '结业证明'], excludes: ['成绩单'] },
  { id: 'campus-bus', label: '校车时刻与乘坐', nos: [232], keywords: ['校车', '班车', '校园巴士', '摆渡车', '跨校区班车'], excludes: ['接站'] },
  { id: 'ebike', label: '自行车与电动车停放充电', nos: [234], keywords: ['电动车', '电瓶车', '自行车停放', '电动车充电', '上牌校园'], excludes: [] },
  { id: 'campus-net', label: '校园网与网络故障', nos: [235], keywords: ['校园网', '连不上网', '网费', '宽带报修', 'ipv6', 'eduroam', '断网'], excludes: ['宿舍断电'] },
  { id: 'express-locker', label: '快递与外卖柜', nos: [236], keywords: ['快递柜', '外卖柜', '菜鸟驿站', '收快递', '寄快递', '快递地址'], excludes: [] },
  { id: 'printing', label: '打印复印自助设备', nos: [237], keywords: ['打印', '复印', '自助打印机', '自助盖章机', '云打印'], excludes: ['成绩单'] },
  { id: 'sports-venue', label: '体育场馆预约', nos: [238], keywords: ['体育场馆', '羽毛球馆', '游泳馆', '健身房预约', '操场预约', '体育馆'], excludes: [] }
];

/* A-5 主导出函数：返回命中的议题列表、有效议题编号数组、及是否命中未收录议题 */
export function detectTopics(text) {
  const raw = String(text || '').trim().toLowerCase();
  if (!raw) return { matched: [], topicNos: [], unsupportedTopic: null };

  const scored = [];
  for (const rule of TOPIC_RULES) {
    // 命中排斥词直接排除该议题（防止"转学"进"转专业"、"养猫"进"宿舍报修"）
    const excluded = (rule.excludes || []).some(ex => ex && raw.includes(ex.toLowerCase()));
    if (excluded) continue;

    let score = 0;
    const hitKws = [];
    for (const kw of rule.keywords || []) {
      const kLow = kw.toLowerCase();
      if (raw.includes(kLow)) {
        score += kLow.length >= 4 ? 14 : (kLow.length === 3 ? 10 : 7);
        hitKws.push(kw);
      }
    }

    if (score > 0) {
      scored.push({
        id: rule.id,
        label: rule.label,
        nos: rule.nos || [],
        unsupported: Boolean(rule.unsupported),
        score,
        hitKws
      });
    }
  }

  scored.sort((a, b) => {
    // 若同时命中明确未收录议题（如宿舍养猫）与泛化宿舍词，优先高分；若未收录议题明确命中（score>=7），置顶
    if (a.unsupported !== b.unsupported && Math.abs(a.score - b.score) <= 4) {
      return a.unsupported ? -1 : 1;
    }
    return b.score - a.score;
  });

  if (!scored.length) {
    return { matched: [], topicNos: [], unsupportedTopic: null };
  }

  const top = scored[0];
  if (top.unsupported) {
    return {
      matched: [top],
      topicNos: [],
      unsupportedTopic: { id: top.id, label: top.label }
    };
  }

  // 只采纳与最高分接近的相关议题（防止低分弱匹配污染结果）
  const kept = scored.filter(x => !x.unsupported && x.score >= Math.max(7, top.score * 0.65));
  const topicNos = [];
  for (const item of kept) {
    for (const no of item.nos) {
      if (!topicNos.includes(no)) topicNos.push(no);
    }
  }

  return {
    matched: kept,
    topicNos,
    unsupportedTopic: null
  };
}
