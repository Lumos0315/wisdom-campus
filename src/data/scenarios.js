/* #10 场景化入口：面向评委和学生的零门槛分步引导工作流，直连 handbook_answers 真实 question_no */

export const SCENARIOS = [
  {
    id: 'freshman-checkin',
    title: '我是新生，要报到',
    summary: '从录取通知书到宿舍安顿、绿色通道、选课与防骗，一步步核对本校最新口径。',
    icon: 'compass',
    tag: '迎新必走',
    steps: [
      { questionNo: 1, title: '核对报到必带材料', tip: '确认身份证、录取通知书、档案与照片规格。' },
      { questionNo: 2, title: '确认到校路线与接站', tip: '只认学校官网公布的接站点与校车班次。' },
      { questionNo: 11, title: '了解学费缓缴与绿色通道', tip: '有经济压力可先线上预申请，报到当天直接走通道。' },
      { questionNo: 6, title: '看懂培养方案与新生选课', tip: '必修课优先排，别漏掉先修课程与学分下限。' },
      { questionNo: 12, title: '核对开学防骗清单', tip: '绝不向私人微信转账交班费或教材费。' }
    ]
  },
  {
    id: 'scholarship',
    title: '我要评奖学金',
    summary: '梳理国家奖学金、国家励志奖学金与综测细则，核对本校绩点与材料窗口。',
    icon: 'medal',
    tag: '评奖评优',
    steps: [
      { questionNo: 107, title: '确认国家奖学金门槛', tip: '核对年级排名比例、挂科一票否决与答辩时间。' },
      { questionNo: 108, title: '核对励志奖学金条件', tip: '确认家庭经济困难认定是否必须先完成入库。' },
      { questionNo: 29, title: '核准本校绩点与加权公式', tip: '明确选修课与重修成绩是否计入评奖绩点。' },
      { questionNo: 70, title: '整理大创与竞赛加分证明', tip: '提前盖章扫描证书原件，留意截止日期。' }
    ]
  },
  {
    id: 'change-major',
    title: '我想转专业',
    summary: '明确转出与转入门槛、降级规则、先修课要求及学分替代路径。',
    icon: 'arrows-left-right',
    tag: '学籍异动',
    steps: [
      { questionNo: 14, title: '查清转专业时间与门槛', tip: '确认大一还是大二申请、绩点要求及笔面试形式。' },
      { questionNo: 15, title: '对比辅修与双学位备选', tip: '热门专业竞争大，提前准备 B 方案。' },
      { questionNo: 18, title: '打印盖章官方成绩单', tip: '在教务大厅或自助机获取带章成绩排名证明。' },
      { questionNo: 27, title: '提前规划转入后补修课表', tip: '核对已修课程能否做学分替代。' }
    ]
  },
  {
    id: 'postgrad',
    title: '我要考研与保研',
    summary: '从夏令营申请、择校复习到报名确认，按时间节点逐项核验。',
    icon: 'graduation-cap',
    tag: '升学规划',
    steps: [
      { questionNo: 74, title: '保研夏令营入营准备', tip: '提前整理成绩单、排名证明、科研经历与推荐信。' },
      { questionNo: 77, title: '考研择校与报录比核验', tip: '核对目标院校专业课参考书与推免占比。' },
      { questionNo: 78, title: '制定分阶段复习排期', tip: '按公共课与专业课拆解每周验收节点。' },
      { questionNo: 79, title: '核对研招网预报名与确认', tip: '关注报考点户籍/学籍限制与材料审核截止日。' }
    ]
  },
  {
    id: 'exam-rescue',
    title: '挂科缓考怎么救',
    summary: '遇到考前突发状况或成绩不理想时，按合规程序完成缓考、查卷或补考报名。',
    icon: 'lifebuoy',
    tag: '学业止损',
    steps: [
      { questionNo: 42, title: '突发情况走缓考申请', tip: '必须在考前提交病历或证明，切勿直接缺考。' },
      { questionNo: 38, title: '挂科后第一时间核对安排', tip: '查看补考时间并联系任课老师明确失分点。' },
      { questionNo: 39, title: '确认补考与重修报名窗口', tip: '留意系统报名与缴费截止，避免错过学期窗口。' },
      { questionNo: 47, title: '评估对保研与毕业的影响', tip: '核查本校保研细则与重修覆盖规则。' }
    ]
  },
  {
    id: 'dorm-life',
    title: '宿舍生活与设施',
    summary: '换宿舍流程、限电与电器规范、快递外卖柜及场馆预约一站核对。',
    icon: 'buildings',
    tag: '校园生活',
    steps: [
      { questionNo: 125, title: '申请调换宿舍的标准流程', tip: '了解辅导员签字、宿管中心审批与空床位周期。' },
      { questionNo: 126, title: '核对宿舍电器与断电规范', tip: '查清功率上限、熄灯断电时段与违禁电器清单。' },
      { questionNo: 236, title: '快递驿站与外卖柜位置', tip: '避开晚间取件高峰，核对最晚营业时间。' },
      { questionNo: 238, title: '体育场馆与自习室预约', tip: '提前了解放号时间与爽约限制规则。' }
    ]
  }
];
