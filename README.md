# 溯因推演台（Suyin Stats Lab）

> 实验设计与统计方法**逻辑校验**工作台 —— 不替你黑箱“算命”，而是把选方法的推理链、易误选排除理由与审稿人风险摊开给你看。

- **线上公开仓库**：https://github.com/AAArrrthur/suyin-stats-lab
- **运行成本**：纯静态 HTML/CSS/JavaScript，**0 大模型 API 调用、0 后端服务器、0 数据库**
- **数据隐私**：所有 CSV 解析、正态性/方差齐性体检、假设检验与三线表生成**全部在用户浏览器本地执行**，原始数据不上传任何服务器
- **AI 合规友好**：输出段落为确定性规则模板填数值（非生成式 AI），规避《生成式人工智能服务管理暂行办法》针对公众生成式 AI 服务的监管负担

---

## 一、产品三大核心模块

### 1. 统计方法逻辑推演器（`src/engine.js`）
通过结构化问答（研究问题 → 结局变量类型 → 组数/配对设计 → 正态性/方差齐性/期望频数）给出：
- **推荐检验方法 + 分步推理链**（每一步遵循哪条统计原则）
- **2–3 个最容易误选的方法与明确排除理由**（如：“一组显著一组不显著”不等于组间差异显著；配对数据误用独立 t 检验会膨胀标准误）
- **审稿人风险预检**：提供“常规惯例 vs 严格稳健”双口径应对话术（定位是**审稿预检与交差助手**，而不是“统计警察”）
- 引用真实公开报告规范：**CONSORT 2010（条目 12a）**、**STROBE（条目 12）**、**ICH E9** 临床试验统计原则

### 2. 数据本地体检 · 检验执行 · 三线表导出
- **CSV 本地导入 / 粘贴 / 内置 4 组典型示例**：两组正态齐、方差不齐 Welch、前后测配对、偏态秩和
- **前提自动体检**：Anderson-Darling 正态性检验（含 Stephens 调整公式）+ 偏度 + **Q-Q 图 SVG 可视化** + **Levene（Brown-Forsythe）方差齐性检验**
- **双口径对照表**：同时计算“常规习惯方法”（如普通 t 检验）与“前提推荐稳健方法”（如 Welch t / Mann-Whitney），若显著性结论冲突会明确预警并给出解释模板
- **分类与相关模块**：Pearson 卡方（自动检查期望频数 E）、2×2 Fisher 精确检验、Pearson / Spearman 相关
- **论文三线表**：标准顶线 1.5pt / 栏目线 0.75pt / 底线 1.5pt 无竖线排版，支持**一键复制粘贴进 Word/WPS**、**导出 Word 可直接打开的 `.doc` 报告**与**确定性“统计学方法”中文段落模板**
- 当前内置 12 种可执行检验方法：单样本 t、独立 t、Welch t、配对 t、Mann-Whitney U、Wilcoxon 符号秩、单因素 ANOVA、Welch ANOVA、Kruskal-Wallis H、Pearson 卡方、Fisher 精确、Pearson/Spearman 相关
- 边界说明：配对分类 McNemar 检验与 k≥3 重复测量方差分析在规则引擎中作为“原则指引 + 进阶迭代规划”展示，UI 不会假装已执行未实现的算法

### 3. 样本量与功效计算器（`src/power.js`）
- 覆盖两独立样本均值差、单样本/配对差值、两独立率比较（Cohen's h 公式）、单因素方差分析 4 种模式
- 基于**精确非中心 t 分布（自适应 Simpson 积分）**与**精确非中心 F 分布（泊松加权不完全 Beta 级数）**
- 支持 α、单双侧、目标功效、脱落率放大 `n_招募 = ⌈n_基础 / (1 − 脱落率)⌉`

### 4. 搜索获客落地页矩阵（`pages/`）
已内置 6 个独立标题、独立内容、自带小工具的 SEO 专题页（纯静态、无需数据库）：
1. `cohens-d-calculator.html` — Cohen's d 效应量速算与判读
2. `sample-size-two-sample.html` — 两样本样本量计算
3. `one-significant-other-not.html` — “一组显著、一组不显著”逻辑误区（附模拟演示）
4. `t-test-vs-mann-whitney.html` — 独立 t vs Mann-Whitney（附异方差假阳性模拟器）
5. `chi-square-expected-count.html` — 卡方期望频数 <5 与 Fisher 精确检验
6. `paired-vs-independent.html` — 配对 vs 独立设计判断（附功效对比模拟）

配套 `robots.txt` 与 `sitemap.xml`（站点地图前缀指向 GitHub Pages 默认地址 `https://aaarrrthur.github.io/suyin-stats-lab/`，开启 Pages 后即可被抓取）。

---

## 二、如何本地运行

无需安装 Node、无需 `npm install`、无任何第三方依赖：

- **方式 A（最简单）**：用现代浏览器（Edge / Chrome）直接双击打开 `index.html`。
- **方式 B（本地 HTTP 服务）**：在仓库根目录运行 `python -m http.server 8080`，然后访问 `http://localhost:8080`。

## 三、数值正确性验证（SciPy 对拍）

仓库在 `tests/` 下附带对拍测试，**51 项断言全部通过，最大绝对误差约 \(7 \times 10^{-12}\)**：

| 验证项 | 对拍基准 | 结果 |
| --- | --- | --- |
| 独立 t（Welch / Student）、单样本 t、配对 t、ANOVA、卡方、相关 | SciPy `stats.ttest_*`, `f_oneway`, `chi2_contingency` | 误差 < \(10^{-13}\) |
| Mann-Whitney U、Wilcoxon、Kruskal-Wallis | SciPy 同名检验 | 误差 < \(10^{-14}\) |
| 逆分布函数 `tInv` / `chi2Inv` / `fInv` | SciPy `ppf` | 误差 < \(10^{-12}\) |
| 非中心 t / 非中心 F CDF 与功效 | SciPy `stats.nct.cdf` / `ncf.cdf` | 误差约 \(10^{-12}\) |
| 最小整数样本量反解 | SciPy 精确解（两组 d=0.5 → 每组 64；单样本 d=0.4, power=0.85 → 59） | **整数完全一致** |
| Anderson-Darling 原始 A² | SciPy `stats.anderson` | 误差约 \(3.55 \times 10^{-15}\) |

本地一键复跑（只需安装 Node.js，无需 SciPy）：
```bash
node tests/crosscheck.cjs      # 数值对拍（51 项）
node tests/engine_smoke.cjs    # 规则引擎与数据模块冒烟测试
node tests/verify_site.cjs     # 7 个网页内联脚本语法与本地死链自检
```
如需重新生成 `reference.json`（需 Python + scipy + numpy）：`python tests/gen_reference.py`。

## 四、开源仓库如何变成线上正式产品（后续商业化路线说明）

当前仓库是**功能完整可体验的原型（MVP）**，未加任何收费墙，便于直接验证需求。若要走向「月卡 ¥39 / 季卡 ¥99 / 年卡 ¥199」的商业订阅模式，需要补齐的工程边界如下（保持 0 大模型运行成本不变）：

1. **静态站点托管与域名备案**：
   - 海外低成本起步：直接开启 GitHub Pages（Settings → Pages → Branch: `main` / root）或 Cloudflare Pages，无需服务器。
   - 中国内地长期获客（百度收录友好、访问快）：买一个 `.com` 域名，放在阿里云/腾讯云轻量应用服务器或对象存储 OSS 静态网站托管，做**个人非经营性 ICP 备案**（约 5–10 个工作日）。个人非经营性备案网站做内购会员需注意经营性合规边界，规模化收款时建议注册个体工商户（可办经营性 ICP 许可证或合规微信商户）。
2. **登录与会员鉴权 + 微信支付 Native 扫码**：
   - 纯前端仓库无法安全校验“谁付过钱”（任何纯前端付费墙都能被改代码绕过），所以真实收费需要一个极简后端（或云开发 CloudBase / 云函数）做三件事：账号登录（邮箱验证码即可）、生成微信支付 Native 收款码回调核验、签发会员凭证解锁 Word 导出。
   - 个体工商户属于微信支付官方主体类型 `SUBJECT_TYPE_INDIVIDUAL`，支持 Native 扫码支付，结算到经营者本人国内银行卡（无需港卡，港卡留作以后做海外版外币收款）。
   - 后续若上线正式收费，把 `index.html` 里导出的按钮加上会员令牌校验即可，计算核心 `src/stats.js` 与 `src/engine.js` 一行都不用改。
3. **服务边界纪律**：页面页脚已写明“提供标准化计算与方法选择规则参考，不构成针对具体课题的一对一统计咨询意见”，与 SPSSAU 官方会员协议“不提供用户自身数据专业角度或研究方法角度咨询”的免责边界一致，避免陷入无限免费答疑。

## 五、目录结构

```
suyin-stats-lab/
├── index.html              # 主工作台页面
├── styles.css              # 全站样式（无外部 CDN）
├── src/
│   ├── stats.js            # 统计分布特殊函数与 12+ 假设检验内核（UMD）
│   ├── power.js            # 非中心分布功效与最小样本量内核（UMD）
│   ├── engine.js           # 0 LLM 逻辑推演规则引擎与论文段落模板
│   ├── dataio.js           # 本地 CSV 解析、三线表与 Word 导出
│   └── app.js              # 主页面交互与双口径对照逻辑
├── pages/                  # 6 个搜索获客 SEO 专题页（各带独立小工具）
├── tests/
│   ├── gen_reference.py    # 生成 SciPy 参考基准 JSON 的脚本
│   ├── reference.json      # 固定随机种子基准数据（可直接离线对拍）
│   ├── crosscheck.cjs      # Node 对拍测试（51 项）
│   └── engine_smoke.cjs    # 规则引擎与数据模块冒烟测试
├── robots.txt
├── sitemap.xml
└── LICENSE                 # MIT License
```

## License

MIT License © 2026 AAArrrthur
