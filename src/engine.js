/**
 * 溯因推演台 - 统计方法逻辑推演规则引擎
 * 纯确定性“如果-那么”规则表 + 反方排除 + 审稿人风险预检。
 * 运行时不调用任何大模型，所有推荐路径可追溯、可审计。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SuyinEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 公开报告规范与统计原则（真实可查，不编造条目）
  const GUIDELINES = [
    { name: 'CONSORT 2010 随机试验报告声明（条目 12a：比较主要与次要结局所用的统计学方法）', url: 'https://www.consort-statement.org/' },
    { name: 'STROBE 观察性流行病学研究报告规范（条目 12：统计学方法，要求说明偏倚控制与分析前提处理）', url: 'https://www.strobe-statement.org/' },
    { name: 'ICH E9《临床试验的统计学原则》（国际协调指导原则，强调试验设计类型与预设分析一致性）', url: 'https://database.ich.org/sites/default/files/E9_Guideline.pdf' }
  ];

  const QUESTIONS = [
    {
      key: 'goal',
      title: '第 1 步：你的核心研究问题是什么？',
      hint: '先想清楚“要回答什么问题”，再看“手里是什么数据”——顺序反过来最容易选错检验。',
      options: [
        { value: 'diff', label: '比较组间/前后的差异', desc: '例如比较新药组与安慰剂组的降压幅度，或训练前后成绩变化' },
        { value: 'rel', label: '考察两个连续/等级变量的关联强度', desc: '例如探究年龄与骨密度的相关程度（注意：相关不等于因果）' },
        { value: 'freq', label: '比较两个/多个组在分类结局上的比例差异', desc: '例如比较两组的治愈率、不良反应发生率（结局是“发生/未发生”）' }
      ]
    },
    {
      key: 'varType',
      title: '第 2 步：结局指标（因变量 Y）是什么类型的数据？',
      hint: '只看“结局指标”，自变量（如分组标签）一般是分类变量，不影响参数/非参数的选择。',
      showIf: (a) => a.goal === 'diff' || a.goal === 'rel',
      options: [
        { value: 'continuous', label: '连续型数值（有单位和精确小数）', desc: '如收缩压 mmHg、血清指标浓度、体重 kg、反应时间 ms' },
        { value: 'ordinal', label: '有序等级 / 李克特量表打分', desc: '如疼痛轻中重分级、1–5 级满意度、排名名次' },
        { value: 'categorical', label: '无序分类标签', desc: '如血型、职业类别（若结局是发生比例请回上一步选“比例差异”）' }
      ]
    },
    {
      key: 'design',
      title: '第 3 步：组数与实验设计结构是什么关系？',
      hint: '核心分水岭：两组数据里的每一行“是不是同一个人（或配对个体）”？',
      showIf: (a) => a.goal === 'diff',
      options: [
        { value: 'one', label: '只有一组数据，想和一个已知参考值/理论均值比', desc: '如某地区青少年平均身高是否与全国标准均值 165cm 不同' },
        { value: 'two_indep', label: '两组互不相干的独立对象', desc: '如随机分成 A 药组 30 人、B 药组 32 人，两组是不同人' },
        { value: 'two_paired', label: '两组是同一批对象的前后两次测量（或一一配对）', desc: '如同 25 名患者服药前 vs 服药后的血压；或 20 对匹配小鼠' },
        { value: 'multi_indep', label: '三组或以上的互不相干独立组', desc: '如低剂量组、中剂量组、高剂量组、对照组共 4 组' },
        { value: 'multi_paired', label: '三组或以上的同一对象重复测量', desc: '如同 30 人在第 0、4、8、12 周反复测血压（注：重复测量 ANOVA 属进阶模块，当前版给出决策原则与替代建议）' }
      ]
    },
    {
      key: 'relType',
      title: '第 3 步：这两个关联变量都是连续数值且近似线性吗？',
      hint: '只有两变量近似直线关系且无双峰极端离群时才适合 Pearson；否则用等级相关。',
      showIf: (a) => a.goal === 'rel',
      options: [
        { value: 'both_normal_linear', label: '两变量均为连续型、近似正态且散点呈线性趋势', desc: '如身高与体重（去除了极端异常值，散点大致沿直线分布）' },
        { value: 'nonlinear_or_ordinal', label: '不满足正态/线性，或至少一个是等级评分', desc: '如满意度等级与年龄，或明显单调但弯曲的关系' }
      ]
    },
    {
      key: 'normality',
      title: '第 4 步：各组数据是否近似服从正态分布？（参数检验的核心前提）',
      hint: '“不知道”也没关系——到下方「数据本地体检」上传数据可自动算正态性与画 Q-Q 图。',
      showIf: (a) => a.goal === 'diff' && a.varType === 'continuous',
      options: [
        { value: 'normal', label: '近似正态（已检验 p≥0.05 或样本量大且 Q-Q 图大致成直线）', desc: '各组分布对称，无明显长尾或极端离群值' },
        { value: 'non_normal', label: '明显偏态 / 严重非正态 / 含未处理的极端离群值', desc: '如住院费用、炎症指标常呈右偏长尾；或样本小且 Q-Q 图明显弯曲' },
        { value: 'unknown', label: '不确定，想先看稳妥建议', desc: '未做检验，系统给出“常规路线 + 非参数备选”对照建议' }
      ]
    },
    {
      key: 'equalVar',
      title: '第 5 步：各独立组之间的方差（波动程度）是否齐性？',
      hint: '方差不齐时用普通等方差 t 检验/方差分析，p 值可能失真（Welch 校正就是为此而生）。',
      showIf: (a) => (a.goal === 'diff' && (a.design === 'two_indep' || a.design === 'multi_indep')) || (a.goal === 'freq'),
      options: [
        { value: 'equal', label: '基本齐性（Levene 检验 p≥0.05 或标准差倍数差<2倍）', desc: '两组标准差接近，例如 SD=2.1 与 SD=2.4' },
        { value: 'unequal', label: '明显不齐（Levene 检验 p<0.05，或 SD 相差两倍以上）', desc: '例如 A 组 SD=2.0，B 组 SD=6.5' },
        { value: 'unknown', label: '尚未检验，需要一并检查', desc: '系统默认给出更稳健的 Welch 校正作为优先或对照建议' }
      ]
    },
    {
      key: 'expected',
      title: '第 6 步：列联表的“期望频数”（理论格子数）是否充足？',
      hint: '经验准则：卡方检验要求期望频数不能太小，否则卡方近似失真（尤其 2×2 小样本）。',
      showIf: (a) => a.goal === 'freq' || (a.goal === 'diff' && a.varType === 'categorical'),
      options: [
        { value: 'ok', label: '充足（所有期望频数 E≥5，或 2×2 表中均≥5）', desc: '样本量较大，事件发生率不极端' },
        { value: 'small', label: '偏小（存在期望频数 E<5 的格子，或有格子理论数<1）', desc: '罕见事件、小样本预实验常见' },
        { value: 'unknown', label: '不会算期望频数', desc: '系统说明算法并默认推荐先做期望频数检查' }
      ]
    }
  ];

  function getVisibleQuestions(answers) {
    return QUESTIONS.filter((q) => !q.showIf || q.showIf(answers));
  }

  function recommend(rawAnswers) {
    const a = { ...rawAnswers };
    const steps = [];
    const excluded = [];
    const reviewerChecks = [];
    const refs = GUIDELINES;
    let methodId = null, methodName = '', summary = '', effectAdvice = '';

    // 1. 分类/频率结局路径
    if (a.goal === 'freq' || (a.goal === 'diff' && a.varType === 'categorical')) {
      steps.push({ rule: '结局为无序分类或发生比例', conclusion: '参数检验（t/F）针对连续均值，不能用于计数比例，排除均值比较家族。' });
      if (a.design === 'two_paired') {
        excluded.push({ method: 'Pearson 卡方独立性检验 / Fisher 精确检验（用于配对数据）', why: '前后或配对测量的两次分类结果不独立，直接做普通卡方违反独立性假设（此类设计应使用 McNemar 配对卡方检验，当前 MVP 暂未内置 McNemar 计算，建议记录为后续模块）。' });
        return buildResult({ methodId: 'not_yet_mcnemar', methodName: 'McNemar 配对卡方检验（进阶模块预告）', summary: '配对分类结局需采用 McNemar 检验，本工作台当前版本暂未内置其数值计算。', steps, excluded, reviewerChecks: ['核对四格表对角线（不一致对子 b 和 c）是否足够大'], refs });
      }
      steps.push({ rule: '设计为独立组分类比例比较', conclusion: '在列联表检验家族内按“期望频数 E”分流。' });
      if (a.expected === 'small') {
        methodId = 'fisher'; methodName = 'Fisher 精确概率检验（小样本 2×2 优先）';
        summary = '存在期望频数偏小的格子，卡方近似不再可靠，应使用基于超几何分布的精确概率检验。';
        steps.push({ rule: '期望频数不足（存在 E < 5 的格子）', conclusion: 'Pearson 卡方统计量分布偏离 χ² 分布，可能夸大或低估显著性，切换到 Fisher 精确概率检验。' });
        excluded.push({ method: 'Pearson 卡方独立性检验（直接套用）', why: '期望频数过小时，离散分布与连续卡方分布的近似误差大，易造成 I 类错误膨胀。' });
        reviewerChecks.push('报告精确检验的双侧 p 值与优势比 OR，说明采用 Fisher 精确检验的理由是“部分格子期望频数小于 5”。');
        effectAdvice = '报告优势比（OR）或各组率差及其置信区间，而不只给 p 值。';
      } else {
        methodId = 'chi2'; methodName = 'Pearson 卡方独立性检验';
        summary = '独立样本分类结局且期望频数满足要求，可采用 Pearson 卡方检验比较构成比/发生率差异。';
        steps.push({ rule: '期望频数充足', conclusion: 'χ² 近似条件成立，使用 Pearson 卡方检验。' });
        excluded.push({ method: '对两组率反复做多个 Fisher 或 t 检验拼比较', why: '多组（>2）或整体关联应先做一张总列联表的整体卡方检验，若直接拆成多对两两卡方会增加多重比较假阳性。' });
        reviewerChecks.push('若卡方显著且行数/列数 >2，审稿人常要求做两两事后比较并做 Bonferroni 校正（校正后 α = α / 比较次数），不能直接拿未校正的 p<0.05 下结论。');
        effectAdvice = "建议报告率差/相对危险度（RR）或 Cramér's V 及 95% 置信区间。";
      }
    } else if (a.goal === 'rel') {
      steps.push({ rule: '研究问题为变量间关联而非组间均值差', conclusion: '进入相关分析分支，按变量尺度与线性前提选择 Pearson 或 Spearman。' });
      if (a.relType === 'both_normal_linear') {
        methodId = 'pearson'; methodName = 'Pearson 线性相关分析';
        summary = '两变量均为连续型且近似正态、呈线性关系，适合用 Pearson 相关系数 r 度量线性关联强度。';
        steps.push({ rule: '连续尺度 + 双变量近似正态 + 散点线性', conclusion: 'Pearson 的矩估计与 t 分布检验前提成立。' });
        excluded.push({ method: '把两变量分组后做卡方检验', why: '将连续变量人为切成高低两组会丢失大量信息、降低统计功效，属于“人为离散化”常见误区。' });
        reviewerChecks.push('审稿人常问：“相关显著是否代表因果？”务必在文中说明 Pearson 只度量线性关联，不能排除混杂因素或反向因果；建议附散点图排查极端离群点拉高 r 的风险。');
        effectAdvice = '报告 r 与 95% 置信区间（Fisher z 变换法），并解释 r² 代表的共同变异解释比例。';
      } else {
        methodId = 'spearman'; methodName = 'Spearman 等级相关分析';
        summary = '存在非正态、单调非线性或等级评分数据时，基于秩次的 Spearman 相关比 Pearson 更稳健。';
        steps.push({ rule: '非正态 / 非线性单调 / 等级评分', conclusion: 'Pearson 对异常值敏感且假设直线关系，改用对原始数值大小做秩次变换的 Spearman。' });
        excluded.push({ method: 'Pearson 线性相关（强行用于强偏态或等级数据）', why: '极端离群值可使 r 严重失真；对离散等级变量（如 1–5 分）直接算 Pearson 难以解释。' });
        reviewerChecks.push('若变量关系是“先升后降”的非单调曲线（如倒 U 型），Spearman 同样会接近 0——应先在散点图上肉眼确认单调趋势。');
        effectAdvice = '报告 Spearman ρ 及样本量 n，必要时对多变量两两相关矩阵做多重检验校正。';
      }
    } else {
      // 差异比较家族
      steps.push({ rule: '研究问题为组间或前后差异比较', conclusion: '进入均值/分布差异检验家族，首先看“数据是否相互独立（配对结构）”再看“参数前提”。' });
      if (a.design === 'one') {
        methodId = 'one_t'; methodName = '单样本 t 检验';
        summary = '将一组样本均值与已知参考均值 μ₀ 比较。';
        if (a.normality === 'non_normal') {
          reviewerChecks.push('若数据严重偏态且样本量较小，t 检验对均值偏离敏感，可考虑对数变换后再做或采用非参数中位数检验（本版提供 t 检验并提示分布风险）。');
        }
        steps.push({ rule: '单组 vs 已知标准值', conclusion: '构造差值 d = x̄ - μ₀，按均值标准误检验是否显著偏离 0。' });
        excluded.push({ method: '拿这组数据去找另一组不相关的样本硬凑成两组 t 检验', why: '事后拼凑对照组引入选择偏倚；参考值 μ₀ 应是研究前就确定的公认标准/理论值。' });
        effectAdvice = "报告样本均值±标准差、与参考值的差值 95% 置信区间及 Cohen's d。";
      } else if (a.design === 'two_paired') {
        steps.push({ rule: '设计为同一对象前后测/配对', conclusion: '观测不独立！应计算每对差值 dᵢ = xᵢ - yᵢ，把“配对差异”转化为单样本检验问题。' });
        if (a.normality === 'non_normal') {
          methodId = 'wilcoxon'; methodName = 'Wilcoxon 符号秩检验';
          summary = '配对差值明显偏离正态分布时，对差值绝对值赋秩进行非参数检验更稳健。';
          excluded.push({ method: '配对样本 t 检验（用于严重非正态差值）', why: '配对 t 检验要求“差值 dᵢ 近似正态”，而不是要求原始值正态；差值本身严重偏态时小样本 p 值失真。' });
          reviewerChecks.push('务必写明“对前后测差值进行正态性检验发现偏离正态，故采用 Wilcoxon 符号秩检验”，并报告中位数（P25, P75）而非只用均值±SD 描述。');
        } else if (a.normality === 'normal') {
          methodId = 'paired_t'; methodName = '配对样本 t 检验';
          summary = '配对差值近似正态，使用配对 t 检验检验平均变化量是否显著异于 0。';
          excluded.push({ method: '独立样本 t 检验（用于同一人前后测）', why: '同一对象前后数据高度相关，用独立 t 检验忽略了配对内相关性，会错误放大标准误，损失统计功效。' });
          excluded.push({ method: '“服药前显著/服药后显著”或“单次与基线比显著”逻辑', why: '不能用“一次测出来变化、一次测不出来”推断存在差异，必须直接检验“差值的均值是否为 0”。' });
          reviewerChecks.push('只检验“差值”的正态性（很多人误检验原始值正态性）；同时报告配对相关系数或差值的 95% CI 以体现临床/实际意义。');
        } else {
          methodId = 'paired_t'; methodName = '配对样本 t 检验（前提待确认，附非参数对照）';
          summary = '尚不确定差值正态性：先检验差值的正态性；若正态用配对 t 检验，若不满足用 Wilcoxon 符号秩检验做稳健性对照。';
          excluded.push({ method: '独立样本 t 检验', why: '忽略配对相关性，膨胀标准误。' });
          reviewerChecks.push('在论文中说明选择参数或非参数的依据（差值正态性检验或 Q-Q 图），不要两套方法挑 p 值小的报（这叫 p-hacking）。');
        }
        effectAdvice = '报告平均差值（配对 t）或差值中位数（Wilcoxon）及 95% CI。';
      } else if (a.design === 'two_indep') {
        steps.push({ rule: '两组互不相干的独立对象', conclusion: '按连续变量正态性分派参数/非参数检验；参数检验内部再按方差齐性决定是否做 Welch 校正。' });
        if (a.varType === 'ordinal') {
          methodId = 'mw'; methodName = 'Mann-Whitney U 检验（Wilcoxon 秩和检验）';
          summary = '有序等级数据（如李克特量表）用基于秩次的 Mann-Whitney U 检验比较分布位置差异更合理。';
          excluded.push({ method: '直接做 t 检验把 1–5 级评分当精确连续值', why: '等级间距不一定相等（“非常满意”和“满意”的距离未必等于“一般”和“不满意”），强行算均值依赖主观假设。' });
          reviewerChecks.push('若同一量表有大量相同分数（ties），秩和检验近似方差需做并列校正（本内核已自动校正）。');
        } else if (a.normality === 'non_normal') {
          methodId = 'mw'; methodName = 'Mann-Whitney U 检验（Wilcoxon 秩和检验）';
          summary = '两组独立样本且结局明显非正态，采用秩和检验比较两组分布位置（或中位数差异）。';
          excluded.push({ method: '两组数据直接做普通 t 检验（小样本强偏态下）', why: 't 检验基于正态近似，小样本且分布严重右偏/偏态时，样本均值抽样分布不接近正态，I 类错误率偏离设定 α。' });
          reviewerChecks.push('注意：两组样本量差异很大且分布形状不同时，Mann-Whitney 显著不一定纯粹代表中位数不同，描述时用“两组分布位置存在差异”更严谨。');
        } else {
          if (a.equalVar === 'unequal' || a.equalVar === 'unknown') {
            methodId = 'welch_t'; methodName = a.equalVar === 'unequal' ? 'Welch t 检验（异方差校正）' : 'Welch t 检验（稳健首选，附等方差对照）';
            summary = a.equalVar === 'unequal'
              ? '两组独立且方差不齐（或尚未确认齐性），Welch 校正通过调整自由度消除方差不等带来的 p 值偏差。'
              : '方差齐性尚未确认：Welch t 检验在两组方差相等或不等时均表现稳健，常作为默认首选；可同时列出等方差 t 检验供对照。';
            steps.push({ rule: '正态性满足 + 方差不齐/未知', conclusion: '普通等方差 t 检验要求 σ₁² = σ₂²，前提不满足时改用 Welch 异方差校正（Welch–Satterthwaite 自由度）。' });
            excluded.push({ method: '先做 Levene 检验 p<0.05 再换非参数 Mann-Whitney', why: '方差不齐 ≠ 非正态！只是两组长短不同，用 Welch t 检验检验均值差依然准确，不必因方差不齐就放弃均值比较。' });
            excluded.push({ method: '只把普通 t 检验 p 值报出来而隐瞒方差齐性未通过', why: '审稿人若要求补做 Levene 检验或稳健性分析会被质疑选择性报告。' });
            reviewerChecks.push('交差稳妥策略：正文主报 Welch t 检验结果；若导师/课题组习惯报普通 t 检验，在补充材料附上 Levene 检验结果和两种方法一致/差异说明，证明结论对方法选择稳健。');
          } else {
            methodId = 'ind_t'; methodName = '独立样本 t 检验';
            summary = '两组独立、近似正态且方差齐性满足，经典独立样本 t 检验前提完整成立。';
            excluded.push({ method: '不查方差齐性直接默认等方差 t 检验', why: '当两组样本量不等且方差比大时，等方差 t 检验假阳性会明显偏离 α=0.05。' });
            reviewerChecks.push('在方法部分写明 Levene 方差齐性检验结果（如“Levene 检验 F=…，P=…，方差齐”）及统计量 t(df)、p 值、均值差 95% CI。');
          }
        }
        effectAdvice = "参数检验报告 Cohen's d（均值差/合并标准差）与均值差 95% CI；非参数报告 r（z/√N）与中位数（四分位数间距）。";
      } else if (a.design === 'multi_indep') {
        steps.push({ rule: '三组及以上独立对象比较', conclusion: '先做“整体是否有组间差异”的全局检验，再做事后两两比较，避免直接拆成多对 t 检验膨胀 α。' });
        excluded.push({ method: '直接把 3 组拆成 3 对 t 检验且不校正', why: '做 3 次 α=0.05 的检验，总体犯至少一次假阳性的概率升至 1-(1-0.05)³ ≈ 14.3%，远高于 5%。' });
        if (a.varType === 'ordinal' || a.normality === 'non_normal') {
          methodId = 'kw'; methodName = 'Kruskal-Wallis H 检验';
          summary = '多组独立样本不满足正态性或属于等级数据时，采用非参数的 Kruskal-Wallis H 检验做整体位置比较。';
          reviewerChecks.push('Kruskal-Wallis 显著后若要两两比较，需用 Dunn 事后检验并对 p 值做 Bonferroni 或 Holm 校正。');
        } else if (a.equalVar === 'unequal') {
          methodId = 'welch_anova'; methodName = 'Welch 单因素方差分析（异方差校正）';
          summary = '三组及以上、正态性满足但方差不齐，用 Welch ANOVA 替代经典单因素方差分析。';
          reviewerChecks.push('Welch ANOVA 显著后做事后两两比较应选用 Games-Howell 法（不要求方差齐性），而不是 Tukey HSD。');
        } else {
          methodId = 'anova'; methodName = '单因素方差分析（One-way ANOVA）';
          summary = '三组及以上独立样本、正态性与方差齐性满足时，用单因素方差分析检验组均值是否存在整体差异。';
          reviewerChecks.push('经典审稿必问三点：① 各组正态性；② Levene 方差齐性；③ ANOVA 整体显著后用了哪种事后检验（如方差齐用 Tukey HSD，若只与对照比可用 Dunnett），并说明多重比较校正。');
        }
        effectAdvice = "参数法报告 η²（或偏 η²）；非参数法报告 ε² 或 η²_H。事后比较报告校正后的 p 值。";
      } else if (a.design === 'multi_paired') {
        methodId = 'repeated_advice'; methodName = '重复测量方差分析 / 线性混合模型（设计原则指引）';
        summary = '同一对象 3 次及以上重复测量涉及“个体内部自相关”和“球形假设”，普通单因素 ANOVA 和 Friedman 检验都有特定边界。';
        steps.push({ rule: '重复测量设计（k≥3 时间点）', conclusion: '同一受试者多次观测间相关，普通独立样本 ANOVA 完全失效；需考虑受试者内效应与球形假设（Mauchly 检验）。' });
        excluded.push({ method: '把每个时间点和其他组当独立样本直接做单因素 ANOVA', why: '完全忽略个体内相关，标准误估计错误。' });
        excluded.push({ method: '对 4 个时间点做 6 次配对 t 检验', why: '错失时间趋势的整体检验，且未校正多重比较。' });
        reviewerChecks.push('当前开源 MVP 重点覆盖独立/配对两组与多组独立场景；重复测量 ANOVA（含 Mauchly 球形检验与 Greenhouse-Geisser 校正）已列入进阶迭代计划。若只有一个基线+一次随访，可用配对 t 检验或协方差分析（ANCOVA）思路。');
      }
    }

    if (a.normality === 'unknown' && (methodId === 'ind_t' || methodId === 'anova' || methodId === 'paired_t' || methodId === 'one_t')) {
      reviewerChecks.push('你当前选择了“正态性不确定”：建议在下方「数据本地体检」上传原始数据，先跑 Anderson-Darling 正态性检验并查看 Q-Q 图，再锁定参数检验。');
    }

    const refText = refs.map((r) => r.name).join('；');
    return buildResult({ methodId, methodName, summary, steps, excluded, reviewerChecks, refs, effectAdvice, guidelineText: refText });
  }

  function buildResult(obj) {
    return obj;
  }

  // 确定性论文“统计学方法”段落生成（纯模板填数，零 LLM）
  function buildMethodsParagraph(ctx) {
    const { methodId, pValue, statText, alpha = 0.05, softwareNote = '采用溯因推演台本地统计引擎（计算规则与 SciPy 标准数值算法对标）', extra = '' } = ctx;
    const pStr = Number.isFinite(pValue) ? (pValue < 0.001 ? 'P < 0.001' : `P = ${pValue.toFixed(3)}`) : '';
    const templates = {
      one_t: `采用单样本 t 检验比较样本均值与已知参考值（μ₀ = ${ctx.mu0 ?? 0}）的差异，结果以均数±标准差（x̄±s）表示，t 值为 ${statText}${pStr ? '，' + pStr : ''}。`,
      ind_t: `两组独立样本均数比较采用独立样本 t 检验（等方差假定），计量资料以均数±标准差（x̄±s）表示，检验结果为 ${statText}${pStr ? '，' + pStr : ''}，效应量报告 Cohen's d。`,
      welch_t: `考虑到两组方差可能存在不齐，组间均数比较采用 Welch 独立样本 t 检验（Welch–Satterthwaite 自由度校正），计量资料以均数±标准差（x̄±s）表示，检验结果为 ${statText}${pStr ? '，' + pStr : ''}。`,
      paired_t: `同一对象前后配对测量数据的比较采用配对样本 t 检验，以配对差值均数±标准差描述变化量，检验结果为 ${statText}${pStr ? '，' + pStr : ''}。`,
      mw: `非正态分布或等级计量资料以中位数（四分位数）[M（P₂₅，P₇₅）] 表示，两组独立样本分布位置比较采用 Mann-Whitney U 检验（Wilcoxon 秩和检验，并列校正正态近似），检验结果为 ${statText}${pStr ? '，' + pStr : ''}。`,
      wilcoxon: `配对设计差值不满足正态分布，前后变化比较采用 Wilcoxon 符号秩检验，差值以中位数（四分位数）表示，检验结果为 ${statText}${pStr ? '，' + pStr : ''}。`,
      anova: `多组独立样本均数比较采用单因素方差分析（One-way ANOVA），组间两两比较需经多重比较校正，检验结果为 ${statText}${pStr ? '，' + pStr : ''}。`,
      welch_anova: `多组独立样本方差不齐时采用 Welch 单因素方差分析进行组间整体比较，检验结果为 ${statText}${pStr ? '，' + pStr : ''}。`,
      kw: `三组及以上非正态分布或等级数据比较采用 Kruskal-Wallis H 检验（K 独立样本秩和检验），以 M（P₂₅，P₇₅）表示，检验结果为 ${statText}${pStr ? '，' + pStr : ''}。`,
      chi2: `计数资料以频数（百分比）[n（%）] 表示，组间构成比/率比较采用 Pearson 卡方独立性检验，检验结果为 ${statText}${pStr ? '，' + pStr : ''}。`,
      fisher: `对于存在期望频数小于 5 格子的 2×2 列联表，采用双侧 Fisher 精确概率检验比较组间率差异，检验结果为 ${pStr || '见统计量说明'}。`,
      pearson: `两连续变量间线性关联采用 Pearson 相关分析，报告相关系数 r 及其 95% 置信区间（Fisher z 变换法），检验结果为 ${statText}${pStr ? '，' + pStr : ''}。`,
      spearman: `非正态分布或等级变量的关联采用 Spearman 等级相关分析，报告 Spearman 相关系数 ρ，检验结果为 ${statText}${pStr ? '，' + pStr : ''}。`,
      repeated_advice: `重复测量资料建议采用重复测量方差分析或线性混合效应模型（本描述需根据具体模型补充球形假设检验结果）。`,
      not_yet_mcnemar: `配对分类资料建议采用 McNemar 配对卡方检验比较不一致对子比例。`
    };
    const main = templates[methodId] || `采用${ctx.methodName || '相应统计方法'}进行统计分析，${statText || ''}${pStr ? '，' + pStr : ''}。`;
    return `统计学方法：采用${softwareNote}进行数据分析。所有检验均为双侧检验，以 α = ${alpha} 作为检验水准（P < ${alpha} 认为差异具有统计学意义）。${main}${extra ? extra : ''}【注：本段落由确定性模板生成，正式投稿前请按目标期刊规范核对软件版本表述与具体统计量小数位】`;
  }

  return { QUESTIONS, GUIDELINES, getVisibleQuestions, recommend, buildMethodsParagraph };
});
