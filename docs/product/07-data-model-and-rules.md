# 数据模型与规则库设计

本文件定义构建轮要落地的数据结构与判定逻辑。所有规则必须先有 `citation` 与 `tests`，才允许进入 `active` 状态。

---

## 一、实体清单

| 实体 | 说明 | 关键字段 |
|---|---|---|
| `Standard` | 标准/规范性文件 | id、编号、名称、发布日、实施日、状态、来源链接、核验状态 |
| `Clause` | 标准中的条款 | id、standardId、条款号、原文摘录、适用条件、链接锚点 |
| `ClaimRule` | 声称规则 | id、版本、状态、声称模式、适用品类、条件、依据、输出模板、测试用例 |
| `Product` | 商品 | id、名称、品牌、品类、净含量、条码、包装照片、`source`（photo/off/synthetic/crowd）、`license`、`synthetic`、状态 |
| `LabelVersion` | 标签版本 | id、productId、版本号、录入时间、录入人、复核人、规则版本、变更摘要 |
| `NutritionFact` | 营养成分 | labelVersionId、成分、数值、单位、基准（每 100 g / 100 mL / 每份）、NRV% |
| `IngredientItem` | 配料节点 | labelVersionId、顺序、原文、规范化名、是否添加剂、是否致敏、词条 id |
| `Claim` | 包装上的声称 | labelVersionId、原文、位置、类型、抽取方式、置信度 |
| `Evaluation` | 判定结果 | id、labelVersionId、claimId、规则 id、规则版本、状态、说明、缺失字段、依据 |
| `Business` | 商家 | id、visitorId、昵称、店名（自述）、业态、创建时间 |
| `PublicPage` | 公示载荷 | payload（短键 JSON：名称/规格/配料/营养/基准/声称/致敏/校验）、生成时间、版本 |
| `Note` | 核验笔记 | id、productId、作者昵称、关联项、正文、图片、时间、状态 |
| `Question` / `Answer` | 问答 | id、productId、作者、作者类型（user/merchant）、正文、时间、状态 |
| `Feedback` | 纠错/反馈 | id、targetType、targetId、原因分类、说明、状态、处理结果 |
| `AllergyProfile` | 忌口档案 | id、visitorId、名称、八类勾选、自定义关键词 |
| `AdditiveEntry` | 添加剂词条 | id、名称、别名、CNS 号、INS 号、功能类别、GB 2760 条目引用、核验状态 |
| `ScanRecord` | 核验历史 | id、visitorId、productId 或临时核验 id、来源（photo/barcode/merchant）、结论摘要、时间 |
| `LabelDiff` | 标签变更 | id、productId、fromVersion、toVersion、差异项、影响提示 |
| `Contribution` | 众包贡献 | id、visitorId、images、fields、状态（待复核/已采纳/退回）、复核人、时间 |
| `ShoppingItem` | 购物清单项 | id、visitorId、productId、加入原因、勾选状态 |
| `IntakeRecord` | 摄入记录 | id、visitorId、productId、份数、日期、糖/钠/能量值 |
| `MerchantDocument` | 商家档案库文件 | id、businessId、类型（包装/检测/资质/其他）、文件名、sha256、关联产品、可见性 |
| `StandardWatch` | 标准更新提醒 | id、standardId、变更点、影响品类、加入修正清单状态 |
| `AuditLog` | 审计日志 | id、动作、对象、操作者、时间、变更前后摘要 |

### 1.1 本地存储映射（无服务端）

| 实体 | 存储位置 | 说明 |
|---|---|---|
| `Business` | localStorage | 只存昵称、店名、业态、visitorId |
| `Product` / `LabelVersion` | IndexedDB `drafts` | 草稿与已发布版本 |
| 包装图片 | IndexedDB `images`（Blob） | 单张 ≤300 KB |
| `NutritionFact` / `IngredientItem` / `Claim` | 随 `drafts` 内嵌 | 不单独建表 |
| `Evaluation` | 运行时计算，不持久化 | 规则版本变化后重新计算 |
| `ScanRecord` | IndexedDB `history` | 只存摘要 |
| `Note` | IndexedDB `notes` | 本机可见 |
| `Question` / `Answer` | IndexedDB `qa` | 本机草稿；商家 FAQ 随载荷分发 |
| `Feedback` | IndexedDB `feedback` | 本机草稿，可导出 |
| `Contribution` | IndexedDB `contributions` | 本机贡献包 |
| `ShoppingItem` / `IntakeRecord` | IndexedDB `lists` / `intake` | 本机 |
| `AllergyProfile` | localStorage | 小体积，随身份走 |
| 备份 | 导出 JSON | 含版本号与导出时间 |

> 原则：**能在本地算的就不存，能存摘要的就不存原图，能导出的就不承诺云端。**

---

## 二、商品与档案状态机

### 2.1 档案状态

```
        录入                双人复核              对外展示
草稿 ──────▶ 待复核 ──────────────▶ 已复核 ──────────────▶ 可判定
                │                     │
                │ 材料不全              │ 收到有效更正
                ▼                     ▼
            退回补充               存在异议 ──▶ 复核中 ──▶ 已复核（新版本）
```

规则：

- 只有 `已复核` 的档案允许展示"符合/不满足"类结论。
- `待复核` 档案可以展示字段，但结论区显示"该档案尚未复核，以下为依据你上传数据的临时核验"。
- `存在异议` 时保留原结论，但加一条显著提示，不删除历史。

### 2.2 商家产品状态

```
草稿 ──▶ 自查中 ──▶ 待生成 ──▶ 已生成二维码 ──▶ 需修正
                        │                          │
                        └──── 重新生成（新版本）◀────┘
```

规则：公示码没有服务端，**不能远程失效或撤回**。重新生成只会产生新载荷与新日期；旧码仍可解码，但页面顶部显示"生成日期 + 旧版本"，并提示"以包装实物为准"。改版后必须重新印刷。

### 2.3 反馈状态

```
待处理 ──▶ 处理中 ──▶ 已采纳（触发档案新版本）
                 └──▶ 不采纳（附理由）
```

---

## 三、规则的数据结构

### 3.1 通用结构

```json
{
  "id": "claim.sugar.free",
  "version": "1.0.0",
  "status": "draft",
  "claimType": "nutrient_content",
  "patterns": ["无糖", "不含糖", "0糖", "零糖"],
  "appliesTo": {
    "categories": ["*"],
    "basis": ["per100g", "per100ml"]
  },
  "conditions": [
    {
      "field": "sugar",
      "operator": "lte",
      "value": 0.5,
      "unit": "g",
      "per": "100g_or_100ml",
      "missingStatus": "insufficient_evidence"
    }
  ],
  "citation": {
    "standardId": "GB28050-2011",
    "clause": "附录C 含量声称",
    "standardStatus": "effective",
    "effectiveFrom": "2013-01-01",
    "sourceUrl": "https://www.nhc.gov.cn/ewebeditor/uploadfile/2013/02/20130204161215710.pdf",
    "verification": "verified",
    "verifiedAt": "2026-12-13"
  },
  "onPass": {
    "status": "meets",
    "template": "按标签标示值，糖 {value} g/100{mL|g} 满足『无糖』的条件（≤0.5 g/100{mL|g}）。"
  },
  "onFail": {
    "status": "not_meets",
    "template": "『无糖』要求糖 ≤0.5 g/100{mL|g}，标签标示为 {value} g，超出条件。"
  },
  "tests": [
    { "input": { "sugar": 0.49, "basis": "per100ml" }, "expect": "meets" },
    { "input": { "sugar": 0.5,  "basis": "per100ml" }, "expect": "meets" },
    { "input": { "sugar": 0.51, "basis": "per100ml" }, "expect": "not_meets" },
    { "input": { "sugar": null, "basis": "per100ml" }, "expect": "insufficient_evidence" }
  ]
}
```

### 3.2 状态枚举

| 枚举 | 中文 | 说明 |
|---|---|---|
| `meets` | 符合 | 全部条件满足 |
| `not_meets` | 不满足 | 任一硬条件冲突 |
| `insufficient_evidence` | 证据不足 | 缺字段或规则不适用 |
| `needs_other_check` | 需核对其他条件 | 数值达标但有附加条件 |

优先级：`not_meets` > `needs_other_check` > `insufficient_evidence` > `meets`。

### 3.3 六条首批规则

| 规则 id | 声称 | 主条件 | 附加条件 | 依据 | 状态 |
|---|---|---|---|---|---|
| `claim.sugar.free` | 无糖 / 0 糖 | 糖 ≤ 0.5 g/100 g(mL) | 无 | GB 28050 附录 C | draft |
| `claim.sugar.low` | 低糖 | 糖 ≤ 5 g/100 g(mL) | 无 | GB 28050 附录 C | draft |
| `claim.sodium.free` | 无钠 / 无盐 | 钠 ≤ 5 mg/100 g(mL) | 无 | GB 28050 附录 C | draft |
| `claim.sodium.low` | 低钠 / 低盐 | 钠 ≤ 120 mg/100 g(mL) | 无 | GB 28050 附录 C | draft |
| `claim.transfat.free` | 无 / 不含反式脂肪 | 反式脂肪 ≤ 0.3 g/100 g(mL) | 配料含氢化油时提示核对 | GB 28050 附录 B/C | draft |
| `claim.sucrose.free` | 0 蔗糖 / 无蔗糖 / 0 添加蔗糖 | 按 `standardVersion` 分别求值：**现行 2011**——暗示"无蔗糖"但未标含量 → `needs_check`（4.1.4.2）；已标示且为 0 → `meets`。**新标 2025（2027-03-16 起）**——原文含"不添加/不使用"→ `not_meets`（4.4.2.2）；配料含蔗糖类 → `not_meets`（4.4.2.1）；仅含果葡糖浆/果糖/葡萄糖 → `insufficient_evidence`，不得据此判不满足 | 需同时查看是否暗示"无糖"；若暗示且糖 >0.5 g/100 mL → `not_meets` | GB 7718—2011 4.1.4.2；GB 7718—2025 4.4.1、4.4.2.1、4.4.2.2；GB 28050 表 C.1 | draft |

> **版本纪律**：每条规则必须带 `standardVersion` 与 `effectiveFrom`。同一句声称在 2011 与 2025 下可以给出不同结论，**不得把新标结论冒充现行结论**；界面上新标结果必须标注"将于 2027-03-16 实施"。

> 六条规则的阈值已与 `data/standards/GB28050-2011.pdf`、`GB28050-2025.pdf`、`GB7718-2025.pdf` 逐条核对（2026-12-13），比对记录见 `research/13-data-sources-verified.md` 第八节。
> **`claim.sucrose.free` 的推理边界**：果葡糖浆不是蔗糖，不能仅凭它判"0 蔗糖"不成立。演示必须选"0 添加蔗糖"或配料含白砂糖的包装，否则结论站不住。

**第二批（P1）**

| 规则 id | 声称 | 内容 |
|---|---|---|
| `claim.energy.free` | 无能量 | 能量 ≤ 17 kJ/100 g(mL)，且脂肪供能 ≤ 50% |
| `claim.fat.free` | 无或不含脂肪 | 脂肪 ≤ 0.5 g/100 g(mL) |
| `claim.fat.low` | 低脂 | ≤3 g/100 g 固体；≤1.5 g/100 mL 液体 |
| `claim.fat.nonfat` | 脱脂 | **仅乳品类**：液体乳/酸奶脂肪 ≤0.5 g/100 g，乳粉 ≤1.5 g/100 g |
| `claim.satfat.free` | 无或不含饱和脂肪 | 饱和脂肪+反式脂肪 ≤0.1 g/100 g(mL) |
| `claim.satfat.low` | 低饱和脂肪 | ≤1.5 g/100 g 固体；≤0.75 g/100 mL 液体，且饱和脂肪供能 ≤10% |
| `claim.protein.high` | 高蛋白 | ≥20% NRV/100 g；≥10% NRV/100 mL 或 ≥10% NRV/420 kJ |
| `claim.fiber.high` | 高膳食纤维 | ≥6 g/100 g 固体；≥3 g/100 mL 液体或 ≥3 g/420 kJ |
| `claim.forbidden.absolutes` | 无防腐剂 / 0 添加 | 禁用表述，直接判 `not_meets`（表述不合规） |
| `claim.process.nonfried` | 非油炸 | 不在 GB 28050 声称体系内，固定输出 `insufficient_evidence` |
| `label.ingredient.order` | 配料降序 | 依据加入量递减；**只能出"提示"**——标签不标加入量，无法排除 4.3.2 的"≤2% 可不按顺序"例外 |
| `label.allergen.present` | 致敏物质提示 | 八类致敏配料是否在配料表中被强调或集中提示（GB 7718—2025 4.12.1 a–h） |
| `label.mandatory.items` | 强制标示项 | 品名、配料表、净含量、日期、贮存、生产者、SC、执行标准、营养成分表（GB 7718—2025 4.1） |

> 所有 `draft` 规则在完成"与标准 PDF 逐字比对"后改为 `active`。比对记录写入 `citation.verificationNote`。

---

## 四、判定算法

```
输入：
  claims: Claim[]
  nutrition: NutritionFacts（含基准与原始单位）
  ingredients: IngredientItem[]
  category: string
  standardVersion: 'current' | 'next'
  judgeDate: Date

步骤：
1. 归一化
   - 把所有营养值统一到「每 100 g 或每 100 mL」
   - 若原始基准为「每份」，用净含量换算，并记录换算过程
   - 保留原始值，用于结果页同时展示两种基准
2. 声称抽取
   - 规则匹配 patterns，得到候选 Claim 与规则绑定
   - 未命中任何规则的声称 → 标记「暂不支持核验」
3. 逐条判定
   - 检查 appliesTo：品类不适用 → insufficient_evidence（附原因）
   - 检查字段：缺失 → insufficient_evidence（附缺失字段）
   - 执行 conditions：全部满足 → meets；任一冲突 → not_meets
   - 执行附加条件：触发 → needs_other_check
4. 交叉检查
   - 配料与声称冲突（如 0 蔗糖 vs 含糖浆）
   - 营养表算术（能量 vs 三大营养素）
   - NRV% 计算
   - 若发现冲突，提升结论优先级并追加说明
5. 输出
   - 每条 Claim 一个 Evaluation
   - 汇总为结果页的结论卡
   - 记录 ruleVersion 与 judgeDate
```

### 4.1 归一化规则

| 情况 | 处理 |
|---|---|
| 标示为「每份 X g」 | 按净含量换算为每 100 g，结果页同时显示两种基准 |
| 固体与液体单位混用 | 以包装标示的计量单位为准；若同时出现 g 与 mL，标记「基准不一致，需人工核对」 |
| 糖未标示但碳水已标示 | 不下结论，输出 `insufficient_evidence`，提示「糖未单独标示」 |
| 反式脂肪未标示且配料无氢化油 | 视为未标示，不推断为 0 |
| 数值带「≤」「≥」「<」 | 标记「非具体数值」，不参与判定，提示标准要求标示具体数值 |

### 4.2 交叉检查

| 检查 | 方法 | 输出 |
|---|---|---|
| 能量算术 | 蛋白质×17 + 脂肪×37 + 碳水×17 + 膳食纤维×8（kJ/g） | 与标示能量差异 >20% 时提示「能量与供能成分可能不一致」 |
| NRV% 算术 | X ÷ NRV × 100%，修约间隔 1 | 与标示 NRV% 差 ≥1 时提示 |
| 配料降序 | 依据 GB 7718 配料应按加入量递减；无法从文本判断加入量，只检查「同一配料重复出现」「添加剂集中排在首位」等可疑形态 | 提示，不判定 |
| 声称与配料冲突 | 规则 + 词表（蔗糖、白砂糖、果葡糖浆、麦芽糖浆…） | 冲突时 `not_meets` |

> 能量检查只作"提示"，不作"不满足"判定。因为膳食纤维、糖醇、有机酸的能量系数处理存在合理差异，直接判错会误伤。

---

## 五、边界值测试

### 5.1 阈值边界

| 规则 | 输入 | 期望 |
|---|---|---|
| 无糖 | 0.49 g/100 mL | meets |
| 无糖 | 0.50 g/100 mL | meets |
| 无糖 | 0.51 g/100 mL | not_meets |
| 低糖 | 5.00 g/100 g | meets |
| 低糖 | 5.01 g/100 g | not_meets |
| 无钠 | 5 mg/100 g | meets |
| 无钠 | 6 mg/100 g | not_meets |
| 低钠 | 120 mg/100 g | meets |
| 低钠 | 121 mg/100 g | not_meets |
| 无反式脂肪 | 0.30 g/100 g | meets |
| 无反式脂肪 | 0.31 g/100 g | not_meets |
| 无能量 | 17 kJ/100 g | meets |
| 无能量 | 18 kJ/100 g | not_meets |

### 5.2 基准换算边界

| 场景 | 输入 | 换算 | 期望 |
|---|---|---|---|
| 每份 10 g 含钠 8 mg | 8 mg/份，净含量 100 g | 80 mg/100 g | 低钠 meets |
| 每份 10 g 含钠 15 mg | 15 mg/份，净含量 100 g | 150 mg/100 g | 低钠 not_meets |
| 每份 250 mL 含糖 0.9 g | 0.9 g/份 | 0.36 g/100 mL | 无糖 meets |
| 每份 250 mL 含糖 1.5 g | 1.5 g/份 | 0.6 g/100 mL | 无糖 not_meets |
| 净含量缺失且按份标示 | — | 无法换算 | insufficient_evidence |

### 5.3 文字变体

| 输入声称 | 期望绑定 |
|---|---|
| 0 糖 | claim.sugar.free |
| 零糖 | claim.sugar.free |
| 不含蔗糖 | claim.sucrose.free（不是 sugar.free） |
| 0 蔗糖 | claim.sucrose.free |
| 无添加蔗糖 | claim.sucrose.free，并追加「'无添加'表述需谨慎」提示 |
| 0 脂肪 | claim.fat.free |
| 非油炸 | claim.process.nonfried（固定证据不足） |
| 无防腐剂 | claim.forbidden.absolutes（表述不合规） |

> 变体表需要覆盖常见错别字与全角半角（`0` / `０` / `O`），并在测试中固化。

---

## 六、NRV 与修约

| 成分 | NRV | 修约间隔（标示值） |
|---|---|---|
| 能量 | 8400 kJ | 1 kJ |
| 蛋白质 | 60 g | 0.1 g |
| 脂肪 | 60 g | 0.1 g |
| 饱和脂肪 | 20 g | 0.1 g |
| 碳水化合物 | 300 g | 0.1 g |
| 糖 | 无 NRV（不计算 NRV%） | 0.1 g |
| 膳食纤维 | 25 g | 0.1 g |
| 钠 | 2000 mg | 1 mg |
| 反式脂肪 | 无 NRV | 0.1 g |

规则：

- NRV% 修约间隔为 1，四舍五入。
- **边界情形**：含量高于"0"界限值但 NRV% 小于 1% 时，按修约规则标示为 0% 或 1%（GB 28050—2025 问答第十五问）。校验时不得一律判为算错。
- 未规定 NRV 的成分，NRV% 显示为「—」，不显示 0。
- 计算使用未修约的标示值，展示时再修约，避免二次误差。

---

## 七、配料解析与致敏映射

### 7.1 解析步骤

```
原文："水、赤藓糖醇、果葡糖浆、柠檬酸、三氯蔗糖、食用香精"
  ↓ 按顿号/逗号/分号切分
节点：[水] [赤藓糖醇] [果葡糖浆] [柠檬酸] [三氯蔗糖] [食用香精]
  ↓ 括号内容归并到父节点（如"植物油（棕榈油、大豆油）"）
  ↓ 规范化：去空格、统一全半角、别名映射
  ↓ 分类：普通配料 / 添加剂 / 营养强化剂 / 菌种
  ↓ 致敏标记
```

### 7.2 八类致敏物质与隐性名称

| 类别 | 常见隐性名称 |
|---|---|
| 含麸质的谷物 | 小麦粉、面粉、谷朊粉、麸皮、麦芽、黑麦、大麦、燕麦、斯佩耳特小麦 |
| 甲壳纲类 | 虾、蟹、龙虾、虾皮、虾酱、蟹黄 |
| 鱼类 | 鱼糜、鱼露、鱼粉、鳕鱼、金枪鱼 |
| 蛋类 | 鸡蛋、蛋清、蛋黄、卵磷脂（需区分来源）、溶菌酶 |
| 花生 | 花生、花生酱、花生油（是否提示需按标准判断） |
| 大豆 | 大豆、黄豆、豆粉、大豆蛋白、大豆油、酱油、卵磷脂（大豆来源） |
| 乳及乳制品 | 牛奶、乳粉、乳清粉、酪蛋白、乳糖、黄油、奶油、炼乳、芝士 |
| 坚果 | 核桃、腰果、杏仁、榛子、开心果、松子、夏威夷果 |

规则：

1. **只在配料表文本内匹配**，不从商品名推断（"牛奶味饼干"不等于含乳）。
2. 卵磷脂必须结合上下文判断来源，无法判断时输出「需核对来源」，不强行归类。
3. 匹配结果必须回传命中的原文片段与位置，供用户核对。
4. 提示措辞为陈述句："配料表中出现『乳粉』，属于乳及乳制品。"

### 7.3 添加剂提示

只做三件事：

1. 该物质是否在 GB 2760—2024 中有对应条目（词条状态：`已核对` / `待核对` / `未收录`）。
2. 功能类别（防腐剂、甜味剂、着色剂、增稠剂…）。
3. CNS 号与标准条目引用。

明确不做：不判断超范围、超限量，不判断"是否安全"，不做每日允许摄入量推算。

---

## 八、版本与审计

| 版本 | 何时递增 | 记录位置 |
|---|---|---|
| 规则库版本 | 任一规则的条件、依据、模板变更 | `rules/index.json` 的 `version` |
| 标准库版本 | 新增标准或条款、状态变更 | `standards/index.json` 的 `version` |
| 档案版本 | 商品字段、配料、营养、声称任一变更 | `LabelVersion.version` |
| 公示页版本 | 商家重新发布 | `PublicPage.version` |

审计日志至少记录：

- 谁（昵称 / 复核台操作者）
- 什么时候
- 改了什么（字段级前后值）
- 依据是什么（反馈 id / 更正申请 id / 规则版本变更）

---

## 九、数据质量门

档案入库前逐项检查，任一不通过即退回补充：

1. 三张照片齐全且清晰（正面、配料表、营养成分表）。
2. 配料表文本与照片逐字一致（含标点、括号）。
3. 营养成分表逐项录入，单位与基准明确。
4. 声称原文与出现位置记录完整。
5. 品类归属已确认（影响适用规则）。
6. 净含量已录入（用于基准换算）。
7. 生产者与 SC 编号已录入或标注"未标示"。
8. 双人复核记录完整（录入人 ≠ 复核人）。
9. 判定所依赖的规则均为 `active` 状态。
10. 所有 `insufficient_evidence` 结论都已注明缺失字段。
11. `source`、`license`、`synthetic` 三个字段齐全；缺一不得入库。
12. OFF 来源的商品带原始 URL 与署名信息。
13. 合成数据不得计入"已复核"计数，且页面必须显示"示例"角标。
14. 众包数据必须经过复核才能从 `crowd` 转为 `photo` 来源。

---

## 十、测试策略

| 层级 | 工具 | 覆盖 |
|---|---|---|
| 规则单元测试 | Vitest | 每条规则的全部边界值、变体、缺失字段 |
| 归一化测试 | Vitest | 每份↔每 100 g/mL、单位混用、非具体数值 |
| 解析测试 | Vitest | 配料切分、括号归并、别名映射、致敏命中 |
| 接口测试 | Vitest + 内存注入 | 判定结果结构、错误码、降级路径 |
| 端到端 | Playwright | 拍照核验、扫公示码、商家自查、纠错四条链路 |
| 视觉回归 | Playwright 截图 | 375 px 与 1280 px 两个宽度，关键 6 个页面 |

验收标准：全部规则测试通过；10 份已知错误样本全部被检出且结论类型正确；375 px 下无横向滚动与文字裁切。

---

## 十一、尚未确定

1. 「每份」基准与净含量的换算，是否需要处理"多份装"（如 5 连包）的情况——建议先按单一规格处理，包装规格复杂时提示人工核对。
2. 配料表括号嵌套（如"植物油（棕榈油、大豆油、抗氧化剂（特丁基对苯二酚））"）的解析深度——建议最多两层，超过两层保留原文并提示。
3. 复配添加剂的拆分口径——建议只标记"复配"并保留原文，不强行拆解。
