# 数据获取与管道设计

本文件回答一个问题：在没有人工逐件核对、只有十几张实拍照片的条件下，数据从哪里来、能拿到多少、怎么自动化。

调研时间：2026-12-13。所有规模数字均来自公开页面或官方文档，标注"待实测"的需在构建期用脚本复核。

---

## 一、结论先行

| 需求 | 能否直接批量获取 | 结论 |
|---|---|---|
| 中国预包装食品的完整标签（配料表 + 营养成分表 + 声称） | **不能** | 没有开放数据库，官方数字标签平台需登录且无 API |
| 国际食品标签（含部分中国商品） | 能 | Open Food Facts 全量 Parquet / CSV / JSONL 可直接下载 |
| 食品添加剂的名称、CNS 号、INS 号、功能类别 | 能 | 官方 GB 2760—2024 PDF 可解析；官方查询库可核对 |
| 营养成分的基数（用于估算与对照） | 部分 | USDA FDC 批量下载（公有领域）；中国食物成分表有版权限制 |
| 食品抽检不合格记录 | 部分 | 政府开放数据零散、量小；总局查询系统无 API |
| 标准条款原文 | 能 | 官方 PDF 与标准检索平台可直接获取，需礼貌抓取/解析 |
| 中文标签 OCR 训练/测试数据 | 很少 | 公开数据集以英文、印尼文、葡文为主 |

**一句话**：规则与词条可以自动化，商品标签不能。商品侧必须走"少量实拍 + 国际开放库 + 合成示例 + 用户众包"四条腿。

---

### 1.1 可立刻下载的清单

按"现在就能点开下载"排序，全部为公开链接。

| 文件 | 地址 | 体积 | 许可 | 用途 |
|---|---|---|---|---|
| OFF Parquet | `https://huggingface.co/datasets/openfoodfacts/product-database/resolve/main/food.parquet?download=true` | 4.89M 行 | ODbL / AGPL-3.0 | 国际商品主数据 |
| OFF CSV | `https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz` | 约 0.9 GB 压缩 | ODbL | 同上，字段更全 |
| OFF JSONL | `https://static.openfoodfacts.org/data/openfoodfacts-products.jsonl.gz` | 未标注 | ODbL | 需要嵌套字段时用 |
| OFF 添加剂词表 | `https://raw.githubusercontent.com/openfoodfacts/openfoodfacts-server/main/taxonomies/additives.txt` | 数 MB | ODbL / CC-BY-SA | E 编号与多语言别名 |
| OFF 配料词表 | `https://raw.githubusercontent.com/openfoodfacts/openfoodfacts-server/main/taxonomies/ingredients.txt` | 数十 MB | ODbL / CC-BY-SA | 配料别名 |
| USDA Foundation CSV | `https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_csv_2026-04-30.zip` | 约 6.5 MB（压缩） | 公有领域 | 原料营养基数 |
| USDA SR Legacy JSON | `https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_json_2018-04.zip` | 见页面 | 公有领域 | 常用食物营养 |
| GB 2760—2024 PDF | 卫健委/海关/地方局转载页 | 数十 MB | 官方公开 | 添加剂词条解析 |
| **GB 28050—2011 PDF（已下载）** | `data/standards/GB28050-2011.pdf` | 386 KB / 14 页 | 官方公开 | 现行声称阈值与 NRV |
| **GB 28050—2025 PDF（已下载）** | `data/standards/GB28050-2025.pdf` | 412 KB / 22 页 | 官方公开 | 新标差异与 1+6 |
| **GB 7718—2011 PDF（已下载）** | `data/standards/GB7718-2011.pdf` | 213 KB / 11 页 | 官方公开 | 现行定量标示（4.1.4.1/4.1.4.2） |
| **GB 7718—2025 PDF（已下载）** | `data/standards/GB7718-2025.pdf` | 359 KB / 16 页 | 官方公开 | 致敏、数字标签、"不添加" |
| **食品标识监督管理办法（已下载）** | `data/standards/food-labeling-measures-2025.pdf` | 279 KB / 15 页 | 官方公开 | 监管口径与罚则 |
| **OFF 添加剂词表（已下载）** | `data/raw/off/additives.txt` | 1.13 MB / 740 条（243 条中文） | ODbL / CC-BY-SA | 英文名、E 编号与中文别名辅助匹配（非 CNS 体系） |
| **GB 2760—2024 PDF（已下载）** | `data/standards/GB2760-2024.pdf` | 2.48 MB / 264 页 | 官方公开 | 添加剂词条解析（283 条草稿） |
| **数字标签公告 2025 年第 5 号（已核对）** | `samr.gov.cn` 政务公开页 | 网页 | 官方公开 | 公示页定位与版本追溯 |
| 标准检索平台 | `https://sppt.cfsa.net.cn:8086/db` | 网页 | 官方公开 | 标准与问答 |

> 下载后先做完整性校验（文件大小、PDF 页数、CSV 行数），再进入解析。标准 PDF 与提取文本放 `data/standards/` 可随仓库提交；原始 Excel、图库放 `data/raw/`、`data/samples/`，已加入 `.gitignore`，不提交、不发布。

### 1.2 本地已有素材（本轮入库）

| 素材 | 位置 | 规模 | 可用性 |
|---|---|---|---|
| 中国食物成分表 | `data/raw/china-food-composition.xlsx` | 1752 条 × 38 列 | 有能量/蛋白/脂肪/碳水/钠，**无糖、无饱和脂肪**；钠 895 条为 0 |
| 各种食物营养成分表 | `data/raw/food-nutrition-misc.xlsx` | 1725 条 × 26 列 | 同上，钠覆盖更好（1590 条 > 0） |
| 包装图库 | 本机 `E:\BaiduNetdiskDownload\…`（样本 7 张在 `data/samples/packshots/`） | 1357 张 / 267 MB | 全为电商正面图，无配料表与营养表；只能做声称识别与"证据不足"测试 |
| 标准 PDF | `data/standards/` | 6 份 / 约 4.5 MB | 已提取文本，条款可直接引用 |
| 合成标签图 | `data/fixtures/synthetic-labels/` | 24 张（12 商品 × 正反面）+ groundTruth | 带"示例"标记，用于 OCR 与界面测试 |

两份 Excel 的许可是"仅学习研究、不整表再分发"；用法限定为品类中位数聚合，且样本量 ≥30。详细统计与抽样结论见 `research/13-data-sources-verified.md` 第六、七节。

### 1.3 已产出的种子数据（`data/seed/`）

| 文件 | 数量 | 用途 |
|---|---|---|
| `standards.json` | 25 条条款 | 条款引注与版本判断 |
| `claims.json` | 19 条声称 | 规则引擎输入 |
| `additives.json` | 283 条 | 添加剂词条（草稿） |
| `ingredients.json` | 100 条 | 配料词典与致敏映射 |
| `allergens.json` | 8 类 / 58 个隐性名 | 致敏提示 |
| `category-medians.json` | 20 类 | 营养结构对照 |
| `food-reference.json` | 53 条 | 常见食物参考与 90 kcal 交换 |
| `demo-products.json` | 12 件 | 示例档案与对比 |
| `topics.json` / `faq.json` | 12 篇 / 32 条 | 科普与答疑 |
| `packshots.json` | 7 张 | OCR 测试清单 |
| `data/fixtures/synthetic-labels/` | 24 张 | 合成正面/背面标签 + groundTruth |
| `manifest.json` | — | 版本、计数与禁止用途 |

校验脚本覆盖重复 id、引用完整性、营养一致性与样本量，当前 0 错误。清单与使用纪律见 `13-data-sources-verified.md` 第十四节。

**全量数据（2026-12-13 新增）**：`food-composition.json`（1752 条 × 38 字段）、`food-composition-misc.json`（1725 条 × 26 字段）、`food-categories.json`（115 条）、`gi-foods.json`（116 条，GI 低/中/高分级）、`purine-foods.json`（398 条，mg/100g）、`growth-bmi.json`（6–18 岁半岁界值）、`profile-targets.json`（BMI 分类/活动系数/供能比/公式）、`recipes.json`（16 个家常食谱）。GI 来自《成人糖尿病食养指南（2023 年版）》，嘌呤来自《成人高尿酸血症与痛风食养指南（2024 年版）》，儿童 BMI 界值来自 WS/T 586—2018。

---

## 二、可直接批量下载的数据源

### 2.1 Open Food Facts 全量数据

| 项 | 内容 |
|---|---|
| 全站商品数 | 4,958,455（world-zh 首页，2026-12-13） |
| Hugging Face Parquet | `openfoodfacts/product-database`，default 4.89M 行，food 分片 4.81M 行 |
| 许可 | 数据库 ODbL 1.0；内容 DbCL 1.0；图片 CC-BY-SA；Parquet 数据集页面同时标注 AGPL-3.0 与 ODbL |
| 下载地址 | `https://huggingface.co/datasets/openfoodfacts/product-database/resolve/main/food.parquet?download=true` |
| CSV | `https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz`（压缩约 0.9 GB，解压约 9 GB） |
| JSONL | `https://static.openfoodfacts.org/data/openfoodfacts-products.jsonl.gz` |
| MongoDB dump | 同数据页提供 |
| 中国商品 | `world.openfoodfacts.org/country/china` 显示 **556** 条；`cn.openfoodfacts.org` 首页显示 **1,884** 条（口径不同，构建期以实际过滤结果为准） |
| 运行时 API | **不可靠**：匿名访问多页面/接口已出现登录墙（503 提示登录），不得作为运行时依赖 |
| 字段 | 条码、名称、品牌、类别、配料原文、过敏原、添加剂标签、营养成分（每 100 g/mL）、图片 URL、语言、国家、数据完整度 |

**用法**

1. 下载 Parquet，用 DuckDB / Polars 过滤：`countries_tags` 含 `en:china`，或 `lang` 为 `zh`，或 `ingredients_text_zh` 非空。
2. 只保留有配料表且营养成分完整的记录（`states_tags` 含 `en:complete` 或字段非空）。
3. 导出为项目种子 JSON，页面标注"数据来自 Open Food Facts，ODbL"。
4. 图片不落地到自己的版权库，直接引用 OFF 图片 URL 并署名；或在演示中只展示缩略图并注明来源。

**风险**：ODbL 的 share-alike 只影响"对数据库的改编与再分发"，不要求把整个应用开源；但若我们把 OFF 数据与自建档案合并后对外提供下载，需按 ODbL 共享该数据库部分。规避方式：**不提供全量下载，只做页面展示与有限查询**，并在"关于"页写明来源与许可。

### 2.2 Open Food Facts 多语言分类词表

| 项 | 内容 |
|---|---|
| 地址 | `https://raw.githubusercontent.com/openfoodfacts/openfoodfacts-server/main/taxonomies/{additives,ingredients,allergens,categories}.txt` |
| 格式 | 每个条目多行，`en:` / `zh:` / `fr:` 等语言前缀；同义词用逗号分隔 |
| 中文覆盖 | 有，但不完整。抽样看到 `zh: E100, 姜黄素`、`zh: E102, 柠檬黄`；多数条目缺中文 |
| 许可 | 与 OFF 数据一致（ODbL / CC-BY-SA） |
| 用法 | 作为添加剂与配料的**别名补充词表**，中文名以 GB 2760 为准；OFF 词表只用于英文/法文别名与 E 编号映射 |

### 2.3 USDA FoodData Central 批量数据

| 项 | 内容 |
|---|---|
| 地址 | `https://fdc.nal.usda.gov/download-datasets` |
| 格式 | CSV（Excel 兼容）与 JSON，zip 包 |
| 数据 | Foundation Foods（2026-04）、SR Legacy（2018-04）、Branded Foods、FNDDS 等 |
| 许可 | 美国政府作品，一般属公有领域 |
| 用途 | 常见原料的营养基数（用于"配料估算"与同类中位数参考），不用于中国商品标签判定 |
| 注意 | 美国食品体系与中国不同（强化面粉、添加糖定义），不能直接用于"某中国商品是否低糖"的判定 |

### 2.4 政府开放数据（零散）

| 来源 | 内容 | 规模 | 结论 |
|---|---|---|---|
| 山东公共数据开放网 | 农产品质量安全监督抽查、黄渤海新区食品抽检不合格产品 | 单目录 24 条量级；有 CSV/JSON/XML 与个别开放接口 | 可作"外部记录"字段的示例，不足以支撑产品库 |
| 公共卫生科学数据中心 | 2002 年食物成分表：1506 条食物 × 31 项营养 | 需注册，可能限非商业 | 可离线核对，不再分发 |
| 市场监管总局抽检查询系统 | 批次级抽检结果 | 无 API，网页查询 | 人工引用通报文号，不批量抓取 |
| 食品生产许可获证企业查询 | SC 获证信息 | 无 API | 仅供人工核对（本版不做商家认证，实际不用） |

> 结论：政府开放数据在"标签"这件事上是碎片化的，不能作为主数据源。

---

### 2.5 其他可用开放数据

| 来源 | 内容 | 许可 | 用法 | 注意 |
|---|---|---|---|---|
| Wikidata | 食品添加剂条目、E 编号、多语言标签（含中文） | CC0 | 补充别名与多语言名称 | 非权威，只作别名，不作判定 |
| Codex GSFA（FAO/WHO） | 国际食品添加剂使用规定 | 公开 | 国际对照 | 中国判定只用 GB 2760 |
| GB/T 12493 | 食品添加剂分类和代码 | 官方公开 | 理解 CNS 号结构 | 不直接作为使用范围依据 |
| 公共卫生科学数据中心 | 2002 年食物成分表 1506 条 | 需注册，可能限非商业 | 离线核对 | 不再分发 |

> 这些是"锦上添花"的数据，不改变主结论：标签数据仍然只能靠实拍、国际库、合成与众包。

---

### 2.6 第三方商业数据（可选，不作为前提）

| 来源 | 内容 | 规模 | 获取方式 | 结论 |
|---|---|---|---|---|
| 薄荷健康食物数据开放平台 | 食物搜索、条码扫描、图片识别、170+ 营养字段 | 150 万+ 条，日增 800+ | 注册试用 → 商务开通 | 覆盖预包装食品与条码，若能拿到试用是最快的补数据路径；比赛版不假定可用 |
| 聚合数据 食物营养成分表 | 1000+ 食物营养数据，.db 包 | 1000+ | 登录下载/购买 | 可作为离线对照，需按其许可使用 |
| CnOpenData 食品抽检库 | 2014 年至今抽检数据 | 商业库 | 付费 | 不做接入 |
| cn-food-mcp | 中国食品营养 MCP 服务 | 未标注 | 开源/未标注许可 | 仅作技术参考，不用于生产 |
| Chinese Product Image OCR Dataset（futurebeeai） | 2K+ 中文商品图 OCR | 2K+ | 商业数据集 | 仅作测试参考 |

> 如果薄荷的试用能申请下来，中国预包装食品的条码与营养数据缺口可以大幅缓解；申请不下来也不影响方案成立，按"实拍 + 合成 + 众包"执行。

---

## 三、可解析的官方文档

### 3.1 GB 2760—2024 食品添加剂使用标准

- 官方 PDF 可从国家卫生健康委、海关总署、地方市场监管局转载页获取。
- 表格 A.1 的每条记录形态稳定：

```
β-环状糊精
CNS 号 20.024
beta-cyclodextrin
INS 号 459
功能 增稠剂、其他
食品分类号 食品名称 最大使用量/(g/kg) 备注
```

- 解析策略：`pdftotext -layout` 后按"名称 → CNS → 英文名 → INS → 功能"块正则；食品分类号与最大使用量作为附加字段，首版不入库。
- 可自动得到：中文名、英文名、CNS 号、INS 号、功能类别。
- 人工抽检：随机 30 条对照 PDF，错误率 >2% 则回退人工。
- 预计条目量：数百条（以实际解析结果为准，不预设数字）。

### 3.2 GB 28050 与 GB 7718

- 标准正文与问答均为官方公开文本，可直接下载。
- 附录 C 的含量声称表是规则库的核心；PDF 表格解析后必须逐条人工比对（这是唯一不能省的人工环节，约 10–20 条）。
- 官方问答（2011 修订版、2025 版）可解析为"解释条目"，用于页面引用。

### 3.3 食品安全国家标准数据检索平台

- 地址：`https://sppt.cfsa.net.cn:8086/db`
- 内容：标准全文、解读材料、问答。
- 抓取可行性：公开政府平台，已有第三方技术文章演示列表与详情抓取（腾讯云开发者社区）。
- 策略：只抓取本项目需要的 4–6 个标准及其问答，单线程、间隔 ≥2 s、带 User-Agent、缓存到本地，不镜像整站。
- 合规：政府公开信息，合理引用；页面注明来源与抓取日期；不 redistribut 全站。

### 3.4 GB 2760 官方查询库

- 地址：`https://gb2760.cfsa.net.cn/`
- 结构：按添加剂、按食品分类两条检索线，HTML 表格。
- 策略：不作为主数据源（页面明确声明可能有错漏），只用于人工抽查解析结果。
- 不批量抓取全站，避免给政府系统造成压力。

---

## 四、不可用或不建议的来源

| 来源 | 问题 | 结论 |
|---|---|---|
| 预包装食品数字标签平台 `d-label.org.cn` | 登录墙、无 robots.txt、无公开 API；内容为企业自述 | 不抓取；只作为产品设计参照 |
| 电商商品页（淘宝/京东/拼多多） | 反爬、ToS 禁止、图片版权 | 不抓取；如需商品信息走官方开放平台授权 |
| 中国食物成分表（第 6 版） | 官方声明版权归营养所；GitHub 镜像仓库明确"仅用于个人学习研究" | 不随产品分发；最多离线用于人工核对 |
| CnOpenData 食品抽检库 | 商业数据集，需付费授权 | 不接入 |
| 薄荷健康 / 食物库等 | 商业数据库，无授权 | 不接入 |
| 通用网页爬虫抓"配料表" | 质量不可控、版权与 ToS 风险 | 不做 |

> 这一节是边界，不是能力不足。向评委说明"我们不爬不该爬的"，比"我们爬了十万条"更加分。

---

## 五、数据管道设计

### 5.1 五条流水线

```
① 标准流水线
  官方 PDF / 标准平台 → pdftotext → 结构化条款 → 人工逐条确认 → standards/*.json

② 添加剂流水线
  GB 2760 PDF → 正则分块 → 名称/CNS/INS/功能 → 抽检 30 条 → additives/*.json

③ 国际商品流水线
  OFF Parquet → 过滤（国家/语言/完整度）→ 字段裁剪 → 去重 → products/off-*.json

④ 实拍商品流水线
  12 张照片 → 模型转录 → 人工确认 → 双人复核 → products/real-*.json

⑤ 合成示例流水线
  模板 + 合理数值 → 生成 → 标注 synthetic:true → products/demo-*.json
```

### 5.2 脚本清单（构建期实现）

| 脚本 | 输入 | 输出 | 验收 |
|---|---|---|---|
| `scripts/fetch-off.mjs` | HF Parquet | `data/seed/off-products.json` | 条数、字段完整率、许可字段 |
| `scripts/fetch-taxonomy.mjs` | OFF taxonomies | `data/seed/aliases.json` | 中文别名数量 |
| `scripts/parse-gb2760.mjs` | GB 2760 PDF | `data/seed/additives.json` | 抽检 30 条错误率 ≤2% |
| `scripts/parse-standards.mjs` | GB 28050/7718 PDF | `data/standards/*.json` | 每条规则可追溯到页码 |
| `scripts/gen-demo-labels.mjs` | 模板 | `data/seed/demo-products.json` | 全部标 `synthetic:true` |
| `scripts/import-photos.mjs` | 12 张照片 + 转录 JSON | `data/seed/real-products.json` | 双人复核记录完整 |

### 5.3 数据量目标

| 类型 | 数量 | 说明 |
|---|---|---|
| 真实实拍商品 | 12 | 六大类别各 2 件，全部逐项复核 |
| OFF 中国/中文商品 | 50–200 | 过滤后可用者；不足则如实说明 |
| OFF 国际商品（英文） | 200–500 | 用于对比与词典示例 |
| 合成示例商品 | 30–50 | 填充列表与对比页，全部标注"示例" |
| 添加剂词条 | 解析所得全量 | 中文名 + CNS + INS + 功能 |
| 配料别名 | 300–800 | OFF 词表 + 人工补充 |
| 标准条款 | 6 个标准的核心条款 | 每条带页码与链接 |

> 不追求"覆盖全市场"。页面上写"已复核 12 件，示例 40 件，国际数据 300 件"，比写"覆盖十万商品"可信。

---

### 5.4 最小可行数据包（一天内可完成）

目标：不追求全量，先拿到"能撑起演示"的三份数据。

| 顺序 | 动作 | 命令/方法 | 产出 |
|---|---|---|---|
| 1 | 下载 OFF Parquet | `curl -L -o data/raw/food.parquet "https://huggingface.co/datasets/openfoodfacts/product-database/resolve/main/food.parquet?download=true"` | 约 4.9M 行 |
| 2 | 过滤中国/中文商品 | DuckDB：`SELECT * FROM read_parquet('data/raw/food.parquet') WHERE list_contains(countries_tags,'en:china') OR list_contains(languages_tags,'zh')` | 候选集 |
| 3 | 裁剪字段 | 只留 code、product_name、brands、categories、ingredients_text、ingredients_text_zh、allergens_tags、additives_tags、nutriments、image_url、last_modified_t | JSON |
| 4 | 下载 GB 2760 PDF | 从卫健委/海关页面下载 | PDF |
| 5 | 解析添加剂 | `pdftotext -layout` + 正则 | `additives.json` |
| 6 | 下载 USDA Foundation CSV | `https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_csv_2026-04-30.zip` | 约 6.5 MB 压缩 |
| 7 | 生成合成示例 | 模板脚本 | `demo-products.json` |
| 8 | 录入 12 件实拍 | 拍照 + 转录 + 复核 | `real-products.json` |

> Parquet 的字段名以实际 schema 为准（`countries_tags`、`languages_tags`、`ingredients_text_zh` 等在不同版本可能略有差异），脚本里先 `DESCRIBE` 再写查询。

DuckDB 示例（构建期用，不在本轮执行）：

```sql
INSTALL httpfs; LOAD httpfs;
DESCRIBE SELECT * FROM read_parquet('data/raw/food.parquet');
COPY (
  SELECT code, product_name, brands, categories,
         ingredients_text, ingredients_text_zh,
         allergens_tags, additives_tags, nutriments,
         image_url, last_modified_t
  FROM read_parquet('data/raw/food.parquet')
  WHERE list_contains(countries_tags, 'en:china')
     OR list_contains(languages_tags, 'zh')
) TO 'data/seed/off-zh.json' (FORMAT JSON);
```

---

## 六、合成数据政策

合成数据只用于三处：列表填充、对比演示、空状态示例。

硬性要求：

1. 每条记录带 `synthetic: true` 与 `source: "generated"`。
2. 页面展示时必须有"示例数据"角标，hover 说明"非真实商品，仅用于演示"。
3. 合成数据不得进入"已复核档案"计数。
4. 合成数据的营养值必须自洽（能量与三大营养素对得上），否则会暴露不专业。
5. 不得使用真实品牌名、真实企业名、真实条码；条码使用 `0000000000000` 段。

---

## 七、实拍采样方案（12 件，最低 5 件）

### 7.1 推荐配置（12 件 × 3 张 = 36 张）

| 类别 | 数量 | 选样要求 | 预期覆盖的核验点 |
|---|---|---|---|
| 饮料 | 2 | 一件标"0 蔗糖"，一件标"低糖" | 配料强调 vs 营养声称 |
| 乳制品 | 2 | 一件"无蔗糖"酸奶，一件"高蛋白" | 糖与蛋白质条件、每份基准 |
| 烘焙 | 2 | 一件"无反式脂肪"，一件配料含氢化油 | 反式脂肪与配料冲突 |
| 调味品 | 2 | 一件"低钠"，按份标示 | 基准换算 |
| 休闲零食 | 2 | 一件能量与营养素可能不符 | 算术校验 |
| 速冻/方便食品 | 2 | 一件"非油炸" | 证据不足类型 |

拍摄要求：正面、配料表、营养成分表各一张（共 36 张，但只需 12 件商品）；自然光、无强反光、文字清晰、四角入框。

> 12 件商品 × 3 张 = 36 张图，仍然属于"十几件商品"的工作量，符合你的实际条件。

### 7.2 最低配置（5 件 × 3 张 = 15 张）

如果时间或条件只允许拍 15 张，按下面五件选，保证五类结论都能演示：

| 商品 | 声称 | 覆盖的结论类型 |
|---|---|---|
| 一瓶饮料 | 0 蔗糖 | 不满足（配料冲突） |
| 一盒酸奶 | 无蔗糖 / 高蛋白 | 需核对其他条件 |
| 一包饼干 | 无反式脂肪 | 不满足或需核对 |
| 一瓶酱油 | 低钠（按份标） | 不满足（基准换算） |
| 一包速冻食品 | 非油炸 | 证据不足 |

其余列表、对比、社区内容用 OFF 与合成示例填充，并带来源角标。**演示的核心不是商品数量，而是同一件商品上"声称—条件—条款"的完整链条。**

---

## 八、质量门

| 检查 | 标准 |
|---|---|
| 标准条款 | 每条有标准号、条款号、版本、生效日期、来源链接、复核日期 |
| 添加剂 | 抽检 30 条，中文名/CNS/功能三项错误率 ≤2% |
| OFF 数据 | 保留来源与许可字段；页面可见署名 |
| 实拍商品 | 双人复核；录入人 ≠ 复核人；照片哈希留存 |
| 合成数据 | 100% 带 `synthetic` 标记；不出现在"已复核"计数 |
| 版权 | 不分发中国食物成分表原始数据；不抓取电商与数字标签平台 |

---

## 九、许可与署名

| 数据 | 署名文本 |
|---|---|
| Open Food Facts | Contains data from Open Food Facts, available under the Open Database License. |
| USDA FDC | Source: USDA FoodData Central (public domain). |
| 国家标准 | 标准编号 + 条款号 + 官方链接 + 抓取/复核日期 |
| 政府开放数据 | 来源部门 + 数据集名称 + 获取日期 |

---

## 十、未完成事项

1. OFF Parquet 的中国/中文过滤结果未实测，556 与 1884 两个口径需用脚本确认。
2. GB 2760 PDF 的实际条目数与解析错误率未实测。
3. USDA Branded Foods 的最新发布日期未逐个确认，构建时以页面为准。
4. 山东开放数据的 API 是否需要 appkey 未验证。
5. 合成标签生成器尚未实现，模板与数值规则待定。
