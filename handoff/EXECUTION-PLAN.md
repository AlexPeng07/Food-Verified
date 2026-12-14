# 食安有据 / Food-Verified · 云端 Agent 执行全面规划

> 配套文档：[CLOUD-AGENT-HANDOFF.md](./CLOUD-AGENT-HANDOFF.md)（现状、环境、红线、契约）
> 基准提交：`main` @ `407bed1`（已包含 P1 增强与 `/api/vision`）
> 目标：一次性完成导入真实商品、DeepSeek AI 答疑、规则复核、条码/OFF、FunctionWeb 部署、提交材料、全量回归与推送。
>
> **执行总则**
> 1. 按 Phase 0 → 6 顺序推进；每个 Phase 的“验收门禁”全过才进入下一 Phase 并 commit。
> 2. 任何输入缺失（尤其 `食品分组.zip`、DeepSeek key、部署通道）先如实停下/询问用户，不编造替代。
> 3. 不提交密钥、`.env.local`、`食品分组.zip`、`dist/`、`node_modules/`；不伪造测试/部署/数据结论。
> 4. 所有命令在项目根执行；如 Linux 用 bash，如需兼容 Windows PowerShell 5 用 `;` 与 `if ($LASTEXITCODE -eq 0)`，不要用 `&&`。
> 5. 每阶段结束把该阶段验证证据（命令 + 关键输出）记录到最终汇报；失败时保留失败证据与降级结果。

---

## 依赖关系与提交地图

```text
Phase 0 环境与输入
   ├─▶ Phase 1 导入 30 组真实商品与图片（需要 食品分组.zip）
   ├─▶ Phase 2 DeepSeek AI 答疑与带图提问（需要 DEEPSEEK_API_KEY）
   ├─▶ Phase 3 规则复核转正（依赖标准原文，可与 P1/P2/P4 并行，但提交顺序固定）
   ├─▶ Phase 4 条码/摄像头 + OFF + 复核台导入
   └─▶ Phase 5 FunctionWeb 部署（代码完成并门禁通过后执行；需要 deployment CLI）
            └─▶ Phase 6 提交材料（截图需公网 URL）+ 全量回归 + 最终推送
```

| 提交 | 阶段 | 建议 commit message |
|---|---|---|
| 已有 | 基线 + P1 | `62b2973`、`407bed1`（不要改动已有历史） |
| C1 | Phase 1 | `feat: 导入 30 组用户提供商品档案与图片` |
| C2 | Phase 2 | `feat: 接入 DeepSeek 检索增强 AI 答疑与带图提问` |
| C3 | Phase 3 + 4 | `feat: 规则复核转正、条码查询与复核台导入增强` |
| C4 | Phase 5 + 6 | `docs: 完成 FunctionWeb 部署适配、提交材料与验证记录` |

---

## Phase 0 · 环境与输入准备

### 0.1 克隆与基线确认

```bash
git clone https://github.com/AlexPeng07/Food-Verified.git
cd Food-Verified
git log --oneline -2          # 期望 407bed1 / 62b2973
git status --short --branch   # 期望 ## main...origin/main 且干净
node -v                       # 期望 >= 20.19.0
npm ci
```

### 0.2 外部输入检查

- `食品分组.zip` 位于项目根，大小 25.45 MB，SHA-256 `D00C63671078FE56B792F08667045C53CD187D44634DD2FA4C0F0004132930B5`；若缺失/哈希不符 → 向用户索取，不得继续 Phase 1。
- 环境变量 `DEEPSEEK_API_KEY` 已设置且非空（不要 echo 明文）；`VISION_PROVIDER` 缺省按 `deepseek`。
- `trae-deploy` 可用且已登录（部署 Phase 5 用）；若不可用，记录阻塞并继续 Phase 1–4。
- GitHub push 凭据可用（`git ls-remote origin` 成功）；否则完成后报告本地 commit 等待用户推送。
- 网络：`api.deepseek.com`、`world.openfoodfacts.org`、`registry.npmjs.org` 可达。

### 0.3 基线门禁

```bash
npm run check
npx vitest run                # 73 项通过
node scripts/verify.mjs       # 全部通过（当前设计下 docs/data/design 未改）
node scripts/audit-pages.mjs  # pages 70，无小据 0
npm run build                 # 成功
```

**验收**：以上全部通过；`git status` 干净。若基线本身失败，先记录并修复/报告，不进入后续。

---

## Phase 1 · 导入 `食品分组.zip`（30 组真实商品 + 60 张图 + 页面接入）

### 1.1 新增导入脚本 `scripts/import-food-groups.mjs`

- 增加 devDependency：`npm install -D sharp`（仅导入脚本使用，构建与运行时不得 import；确认 `package.json`/`package-lock.json` 更新且 registry 是官方源）。
- 脚本输入：`Food-Verified/食品分组.zip`；输出：`public/archive/*.jpg` 和 `data/seed/archive-products.json`。
- ZIP 读取：已有依赖 `fflate` 的 `unzipSync(new Uint8Array(fs.readFileSync(zipPath)))`；按 `组` 字段取 1–30，读取每组同名 JSON 与两张图片。
- 图片压缩（sharp）：
  - 食品图 → `g{01..30}-food.jpg`：`rotate()`、长边 ≤1200、`fit: inside, withoutEnlargement: true`、jpeg q80；
  - 标签图 → `g{01..30}-label.jpg`：`rotate()`、长边 ≤2000（同样不放大）、jpeg q78，单张目标 ≤800KB；脚本统计总量并打印。
- JSON 结构（写 `data/seed/archive-products.json`）：
  ```json
  {
    "updatedAt": "2026-12-14",
    "source": "用户提供（食品分组.zip）",
    "sourceNote": "商品图与标签图由用户提供；平台按图转录配料与营养表，未做检测，未经双人复核；图片与商标归原权利人所有",
    "count": 30,
    "products": [
      {
        "id": "arch-01", "no": "A-01", "name": "…", "brand": "…", "spec": "…", "category": "…",
        "basis": { "type": "100g" }, "nutrition": { "energyKcal": 0.0 },
        "ingredientsText": "…", "claims": [{ "id": "energy.free", "text": "零卡" }],
        "allergens": [], "images": { "front": "g01-food.jpg", "back": "g01-label.jpg" },
        "source": "provided", "synthetic": false, "reviewed": false,
        "note": "…", "labelNotes": "…", "nutritionTables": [ { "表名": "…", "基准": "…", "项目": [ … ] } ]
      }
    ]
  }
  ```
- 字段映射规则（严格按此实现，不猜）：
  - `id`：`arch-01`…`arch-30`；`no`：`A-01`…`A-30`；
  - `name`=产品名、`brand`=品牌；`spec`=净含量去掉 `净含量:`/`净含量：` 前缀并去空格，缺省不填；
  - `category` 显式表：1 方便食品、2 碳酸饮料、3 树坚果、4 方便食品、5 鸡蛋、6 休闲食品、7 糖果、8 碳酸饮料、9 液态乳、10 树坚果、11 休闲食品、12 休闲食品、13–15 休闲食品、16 方便食品、17 休闲食品、18 方便食品、19 小吃、甜饼、20 小吃、甜饼、21 小吃、甜饼、22 奶酪、23 小吃、甜饼、24 休闲食品、25 含乳饮料、26 糖果、27 休闲食品、28 小吃、甜饼、29 蛋糕、甜点、30 休闲食品（必须都存在于 `data/seed/food-categories.json` 的 `name`）；
  - `basis`/`nutrition`：取 `营养成分表[0]` 主表；`基准` 含“每100毫升/100ml”→`100ml`，含“每100克/100g”→`100g`，含“每份”→解析 `每份\s*([\d.]+)\s*(克|g|毫升|ml)` → `{type:'serving',servingSize,servingUnit}`；0 张表的 3 件（汤达人、娃哈哈 AD 钙奶、费列罗）按 `spec` 单位推断 `100ml`/`100g`，`nutrition:{}`，并在 `note` 保留原 `数据说明`，不补 0；
  - 营养项目解析：支持 `1918 千焦(kJ)` / `9.3 克(g)` / `482 毫克(mg)` / `0千焦` 等；能量千焦→`round(kJ/4.184,1)` 存 `energyKcal`（千卡直接存）；蛋白质→`protein`；脂肪（不含“饱和/反式”）→`fat`；饱和脂肪→`saturatedFat`；反式脂肪(酸)→`transFat`；碳水化合物→`carb`；糖→`sugar`；膳食纤维→`fiber`；钠（克×1000）→`sodium` mg；胆固醇→`cholesterol`；未出现的键不写；
  - 多表/0 表：`nutritionTables` 保留全部原始表 `{表名, 基准, 项目:[{项目, 含量, NRV%}]}`；`note` 附加“营养表按原图拆分为 N 张，主表：…；其余表见原始营养表”或原 `数据说明`；
  - `ingredientsText`：换行统一为 `；`，不删括号与原文；`claims`：仅从 `产品名`+`其他标签信息` 按 `claims.json` 别名（含归一化：去空格、大小写/全角、`0`/`O` 等）匹配，保留命中的原文片段作为 `text` 并写 `id`（预计 4 条：雪碧 `零卡`/`无糖`、可比克番茄/香辣 `0反式脂肪`）；不提取其他声称；
  - `allergens`：仅当“其他标签信息”中明确出现“含有…”且命中八类关键词（gluten/crustacean/fish/egg/peanut/soy/milk/nut）时写入，否则 `[]`；`labelNotes` 保存原始 `其他标签信息`；
  - `images` 存相对文件名（前端用 `/archive/${file}`）；**不要**从文本提取 13 位数字当条码（多为 SC 许可证号）。
- 更新 `data/seed/manifest.json`：新增 `archive-products.json` 条目（kind `archive`），`counts.archiveProducts = 30`，文件条目 23→24，更新 `updatedAt`；`data/seed/` 共 25 个 JSON（含 manifest）。
- 新增 `scripts/verify-archive-data.mjs`：校验 30 条 schema/id 唯一/品类合法/图片文件存在/`evaluateProduct` 不抛错/无 0 填充/`manifest` 与实际文件一致。

### 1.2 类型、角标、数据出口

- `src/lib/types.ts`：`ProductSource` 加 `'provided'`；`ProductData` 加可选 `labelNotes?: string`、`nutritionTables?: RawNutritionTable[]`、`barcode?: string`；新增 `RawNutritionTable` 类型；`ClaimRule` 加 `status: 'active' | 'draft'`、`reviewedAt?: string`（Phase 3 用）。
- `src/components/ui.tsx`：`SourceKind` 加 `'provided'`；`SOURCE_META.provided = { label: '用户提供', tip: '商品图与标签图由用户提供，平台按图转录，未做检测' }`；样式复用现有令牌（如 `.src--provided` 使用 `--sand` / `--ink`，不增新色相）。
- `src/components/domain.tsx`：`ArchiveCard` source 映射补 `provided`。
- `src/lib/engine.ts`：`sourceMap` 加 `provided: '用户提供'`；顶部注释按实际情况更新。
- `src/lib/seed.ts`：导入 `archive-products.json`；导出 `archiveProducts`、`archiveProductById`、`allProducts = [...archiveProducts, ...demoProducts]`、`allProductById`；保留 `demoProducts`/`demoProductById` 不变（示例模式、`labelFixtures`、`payload` 的 `demo-1..5` 别名仍只用 demo）；导出按品类生成的 `archiveComparisonGroups` 并与 `comparisonGroups` 合并。

### 1.3 页面接入

| 文件 | 修改 |
|---|---|
| `src/pages/ProductsPage.tsx` | 数据源 `allProducts`；头部显示 `用户提供 30` + `示例 12`；分类/声称选项来自 `allProducts`；新增来源筛选（全部/用户提供/示例）；总数按实际；archive 卡片编号用 `p.no`；空状态推荐仍 demo 并标注示例；底部角标说明补 `用户提供` |
| `src/pages/ProductDetailPage.tsx` | 查找改 `allProductById`；`isDemo` 分支控制提示与角标：demo 保持现“合成示例”文案与夹具加载；archive 用 `/archive/${images.front}`、`/archive/${images.back}` 切换“看食品图/看标签图”，caption “用户提供的商品图/标签图，按图转录；非平台实拍”；档案信息显示品牌（如有）、来源与复核状态“待复核（按图转录）”；渲染 `labelNotes`（可折叠）与 `nutritionTables`（多于 1 张或原始表时显示“标签原始营养表（全部）”）；`barcode` 有值则展示 |
| `src/pages/ResultPage.tsx` | `demoProductById`→`allProductById`；`inCompare` 判断含 archive；确保 `/result/off-*` 通过 history 也能正常展示（为 Phase 4 做准备） |
| `src/pages/user/NutritionPage.tsx` | `demoProductById`→`allProductById` |
| `src/pages/user/ComparePage.tsx` | 候选池 `allProducts`；分组用合并后的 `comparisonGroups`；`?ids=` 支持 archive；保留同基准校验、不排序推荐 |
| `src/pages/user/IngredientDetailPage.tsx` | `inDemo` 的筛选改 `allProducts`，文案“出现在哪些档案中”；编号兼容 archive/demo |
| `src/pages/EntryPage.tsx` | 首页最近/最新档案展示前 3 件 `archiveProducts`（用 `ArchiveCard` 自动显示来源角标），不再统一标“示例”；其余功能台不变 |
| `src/pages/user/CommunityPage.tsx`、`ListsPage.tsx`、`MePage.tsx`、`SharePage.tsx`、`TopicPage.tsx`、`HistoryPage.tsx`、`ContributePage.tsx`、`BarcodePage.tsx`、`TranslatePage.tsx` | 凡按 id 查档案处改 `allProductById`；示例卡片仍用 demo；`ContributePage` 品类选项含 archive 品类；`TopicPage` 相关商品可优先 archive；`SharePage` 保持 demo 优先但支持 archive |
| `src/pages/admin/QueuePage.tsx`、`QualityPage.tsx`、`ReviewPage.tsx`、`ImportPage.tsx` | 统计/队列/样本合并 archive（例：`档案 42 件 = 30 用户提供 + 12 示例`）；`ImportPage` 增加 `archive` 类型预览/校验；`ReviewPage` 可选择 archive |
| `src/lib/review.ts` | 若合并 archive 入队，标注“用户提供·待复核” |

> 不改：`merchant/WorkbenchPage.tsx` 的示例体验、`lib/payload.ts` 的 demo 别名、`ScanPage`/`ScanReviewPage` 的示例模式（可顺手扩展 `ScanReviewPage` 品类选项来自全部品类，非必需）。

### 1.4 `verify.mjs` 调整（必须先于跑 verify）

- 修改 `scripts/verify.mjs` 第 5 项：移除“docs/data/design 越界”失败检查；替换为守卫：
  1. `git ls-files` 检查 `.env.local`、`食品分组.zip`、`data/raw/`、`data/samples/` 未被跟踪；
  2. 扫描 `src/`、`public/`、`dist/`（存在时）不得出现 `sk-` 密钥或 `DEEPSEEK_API_KEY=` 明文（排除占位）；
  3. 其余占位页/禁用词/路由/死链检查保持不变。

### 1.5 测试

- 新增 `tests/archive.test.ts`：
  - 解析单测：千焦→kcal、每份换算、mg/g、多表主表选择、0 表缺省不补 0、品类合法；
  - 30 条数据全部 `evaluateProduct` 不抛错；雪碧 `零卡`/`无糖`、可比克 `0反式脂肪` 结论状态符合规则（按实际数据断言，不编造）；
  - 所有 archive 商品 `source==='provided'`、`synthetic===false`、`reviewed===false`、图片文件在 `public/archive/` 存在。

### 1.6 Phase 1 门禁与提交

```bash
node scripts/import-food-groups.mjs
node scripts/verify-archive-data.mjs
npm run check
npx vitest run                 # 原 73 + 新增 archive 测试全部通过
node scripts/verify.mjs        # 新守卫通过
node scripts/audit-pages.mjs
npm run build                  # dist/archive 有 60 张，dist 体积可接受
git add -A                     # 确认不含 .env.local / 食品分组.zip
git commit -m "feat: 导入 30 组用户提供商品档案与图片"
```

**验收**：30 条档案可用、60 张图存在并压缩达标、`/products` 显示 42 件（30 用户提供 + 12 示例）、真实档案详情图文正常、示例模式与 73 项旧测试无回归、verify/audit/build 通过。

---

## Phase 2 · DeepSeek 检索增强 AI 答疑与带图提问

### 2.1 服务端模块

1. **新增 `server/deepseek.mjs`**：
   - `ensureSystemTrust()`（从 `vision.mjs` 迁出，Node 24+ 合并系统根证书，Node 20 安全跳过）；
   - `deepseekStatus(env)`：读取 `DEEPSEEK_API_KEY`（trim 非空且 `VISION_PROVIDER !== 'manual'`、`ASK_PROVIDER !== 'manual'`）→ `{ configured, model: env.ASK_MODEL || 'deepseek-flash', visionModel: env.VISION_MODEL || 'deepseek-flash' }`；
   - `callDeepSeek({ env, model, messages, temperature=0.2, maxTokens=600, timeoutMs=30000, json=true })`：POST `https://api.deepseek.com/chat/completions`，`thinking:{type:'disabled'}`，`response_format` 按需；返回 `{ok:true, content}` 或 `{ok:false, reason:'timeout'|'unreachable'|'upstream'|'bad_json', status?}`；不打印上游 body/密钥；
   - `extractJsonObject(text)`：容忍 ```json 代码块与前后文字，解析对象失败返回 null。
2. **重构 `server/vision.mjs`**：
   - 复用 `deepseek.mjs` 的 `callDeepSeek` / `extractJsonObject` / `deepseekStatus`；
   - 保持 `/api/vision` 现有行为与导出：`visionStatus`、`handleVision`、`__test__`；
   - 新增导出 `transcribeImages(images, env)`（同一提示词与解析逻辑，供 `/api/ask` 带图用）。
3. **新增 `server/knowledge.mjs`**：
   - `ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')`，`SEED_DIR = path.join(ROOT, 'data', 'seed')`（项目根与部署 `dist/` 均成立）；
   - 读取 `claims.json`、`standards.json`、`faq.json`、`glossary.json`、`ingredients.json`、`myths.json`、`archive-products.json`（缺失容错跳过 archive）；
   - `searchKnowledge(query)`：与 `src/lib/ask.ts` 相同的确定性匹配 + `product` 类型（匹配 archive 名称/品牌/声称/配料，`to:'/products/arch-XX'`），返回前 8 条 `{id, kind, title, snippet, ref, to}`；
   - `buildContext(sources)`：生成 `[S1]…[Sn]` 文本；`NO_RESULT_TEXT` 与 `COPY.aiNoResult` 逐字一致；`validateCitedAnswer(raw, sources)`：`used` 为非空有效序号数组、`answer` 非空字符串 ≤1200 字。
4. **新增 `server/ask.mjs`**：
   - `handleAsk(req,res,env)`：`GET` 返回 `{ configured, provider, model }`；`POST` 校验 body ≤3MB、`question` ≤500 字、可选 `image` dataURL（jpeg/png/webp ≤1.5M 字符），question 与 image 至少一项；按 IP 10 次/分钟限流；
   - 未配置 → 503 `{ok:false,error:'unconfigured'}`；
   - 带图：`transcribeImages` 单图 → 提取 name/claims/ingredients/spec + question 作为检索 query；识别失败且无文字问题 → 502 `vision_failed`；
   - `searchKnowledge(query)` 为 0 → 返回 `{ok:true, mode:'no_result', text: NO_RESULT_TEXT, sources: []}`（不调模型）；
   - 调 `callDeepSeek`（`ASK_MODEL` 默认 `deepseek-flash`，`max_tokens:600`，`temperature:0.2`，30s 超时）；系统提示词约束：只用 `[S#]` 资料回答、不得编造数值/条款、每条依据带 `[S#]`、资料不足输出 `NO_RESULT`、禁用结论词（合格/达标/认证/安全/放心吃/健康）、不做疾病诊断/治疗建议、涉及商品只说按标签值与资料条件比对、带图只用于识别问题对象不做独立判定、只输出 JSON `{"used":[1],"answer":"…[S1]…"}`；
   - 校验失败/NO_RESULT → `{ok:true, mode:'no_result', text: NO_RESULT_TEXT, sources: []}`；成功 → `{ok:true, mode:'ai', answer, sources, used, model}`。
5. **接线**：`server.mjs` 增加 `/api/ask`；`vite.config.ts` 中间件同时挂 `/api/vision`、`/api/ask`（后续 `/api/barcode`）。

### 2.2 前端与本地环境

- 本地新建/更新 `.env.local`（保持被 `.gitignore` 忽略；云端由环境变量注入 `DEEPSEEK_API_KEY`，可加 `ASK_MODEL=deepseek-flash`）；`.env.example` 补 `ASK_MODEL` 注释项（不含密钥）。
- 新增 `src/lib/askService.ts`：`getAskStatus()`（GET `/api/ask`，校验 JSON content-type，失败视为未配置）、`askAi(question, image?)`（45s 超时；返回 `{ok:true, mode:'ai', answer, sources}` | `{ok:true, mode:'no_result'}` | `{ok:false, reason}`）；`AskSource.kind` 加 `'product'`。
- 更新 `src/lib/ask.ts`：`SourceKind` 加 `'product'`（本机检索可不含 product，仅类型兼容）。
- 更新 `src/pages/user/AskPage.tsx`：
  - 挂载时 `getAskStatus()`；`aiReady` 时：eyebrow `AI 答疑 · 检索增强`、lead “由 DeepSeek 只依据本机知识库作答，每条回答带 [S#] 来源；资料里没有就按固定话术回答。”、Notice “点击提问时，问题（和可选图片）会发送给 DeepSeek 用于作答，不保存；具体条款以引用原文为准。”；未配置保持现“本机检索/没有大模型”文案；
  - `run` 异步：`aiReady` 调 `askAi`，按钮“回答中…”禁用（无打字机/思考动画）；`mode:'ai'` 渲染回答，将 `[S#]` 解析为可点按钮滚动到来源卡片（来源 `id={`ask-src-${i+1}`}`）；附“以上回答由 AI 依据下列来源整理，来源可点开核对；不构成检测或认证。”；`mode:'no_result'` 用现 EmptyState + `COPY.aiNoResult`；失败/超时/未配置回落 `answerQuestion(text)` 并 Notice “答疑服务暂时不可用，已改用本机检索。”；
  - `KIND_LABEL` 加 `product: '档案'`；
  - “带图提问”替换“本轮未接入”：`aiReady` 时提供图片选择（jpeg/png/webp，前端压缩长边 1200/q0.8，≤1.5MB base64）、缩略图、移除、按钮“带图问一下”（复用 `run`，问题空时默认“这张包装图里的标签说了什么？”）；提示“图片只用于匹配档案与条款，不做独立判断；会随问题发送给服务，不保存。”；未配置时保留降级提示与入口；清空同步清图片与回答。

### 2.3 测试与实测

- 新增 `tests/ask-server.test.ts`：检索匹配（声称/标准/术语/档案 product）、`buildContext`、`validateCitedAnswer`（合法/空 used/越界序号/非字符串/NO_RESULT）、`NO_RESULT_TEXT === COPY.aiNoResult`、提示词含约束与禁用词约束、`deepseekStatus` 配置/未配置。如测试需要构造请求，可仅测导出的纯函数。
- 本地实测（用真实 key，控制次数 ≤3 次）：
  - `GET /api/vision`、`GET /api/ask` → `configured:true`；
  - `POST /api/ask` 问“0 蔗糖能说成无糖吗”→ 返回含 `[S#]` 回答与来源；
  - 问知识库外问题（如“今天天气怎么样”）→ 返回 `COPY.aiNoResult`；
  - 用 `public/archive/gXX-label.jpg` 或合成标签图做带图提问 → 返回基于来源的回答或固定无结果；
  - 无 key/错误 key（临时 env 覆盖）→ 503 且前端降级本机检索。

### 2.4 Phase 2 门禁与提交

```bash
npm run check
npx vitest run
node scripts/verify.mjs        # 确认无密钥泄露命中
npm run build                  # dist 中不得出现 sk- / DEEPSEEK_API_KEY 明文
git add -A                     # 确认 .env.local 未暂存
git commit -m "feat: 接入 DeepSeek 检索增强 AI 答疑与带图提问"
```

**验收**：上述全过；AI 回答含可点来源；带图提问不产生独立判定；失败/未配置自动回落；密钥只存在 env。

---

## Phase 3 · 规则复核转正（draft → active）

### 3.1 逐条核对（不编造）

- 用 `data/standards/*.txt` 原文（GB 28050—2011/2025、GB 7718—2011/2025）逐条核对 `data/seed/claims.json` 的 19 条规则：
  - 检查 `condition.value`/`unit`/`basis`、`extraConditions`、`standards` 引用条款、`missingDataOutcome`；
  - 核对通过的规则写 `"status": "active"`、`"reviewedAt": "2026-12-14"`；不通过的保持 `"status": "draft"` 并在汇报中列出原因；
  - 更新 `claims.json` 的 `updatedAt: "2026-12-14"`。
- `src/lib/types.ts` `ClaimRule` 增加 `status`/`reviewedAt`；`src/lib/seed.ts`：`RULE_VERSION = 'rules-2026.12.14'`、`JUDGE_DATE = '2026-12-14'`；导出 `hasDraftRules = claims.some(c => c.status !== 'active')`。

### 3.2 UI 提示动态化

把所有写死的“规则待核验，仅供参考”改为按状态/全局判断：

| 文件 | 修改 |
|---|---|
| `src/components/domain.tsx` `VerdictBar` | 通过 `claimById.get(ev.ruleId ?? '')?.status`：draft 显示原“规则待核验，仅供参考”；active 显示“规则已核对”（title 含版本与核对日期）；未匹配规则显示原提示 |
| `src/pages/ResultPage.tsx` | 根据 `hasDraftRules` 或结果内规则状态显示提示，不再无条件写草稿 |
| `src/pages/merchant/CheckNutritionPage.tsx` | 同上 |
| `src/pages/merchant/LabelStudioPage.tsx` | 同上 |
| `src/pages/user/ChangesPage.tsx` | 同上 |
| `src/pages/user/ClaimsPage.tsx` | 同上 |
| `src/pages/admin/RulesPage.tsx` | 按每条 `status` 展示 active/draft；更新说明文案（不再说“全部 draft”） |
| `src/pages/admin/QualityPage.tsx` | 统计 active/draft 数量；不再写“规则全部 draft” |
| `src/lib/engine.ts` 顶部注释 | 更新为按 claims.json 状态，不再硬编码 draft |

### 3.3 测试与门禁

- 新增 `tests/claims-status.test.ts`：19 条 id 唯一、status 合法、active 必须有 `reviewedAt` 与 standards 引用、关键阈值断言（如 sugar.free ≤0.5、sodium.low ≤120、protein.high ≥12 g/100g 或 ≥6 g/100mL、energy.free 等，以实际核对结果为准）；若有 draft 则 `hasDraftRules===true`，全部 active 则为 false。
- 运行 `npm run check`、`npx vitest run`、`node scripts/verify.mjs`、`npm run build`。
- 合并到 C3 提交（与 Phase 4 一起，或单独 commit 后再 squash 不必要；保持阶段清晰即可）。

---

## Phase 4 · 条码 / 摄像头 + Open Food Facts + 复核台导入增强

### 4.1 服务端 `/api/barcode`

- 新增 `server/barcode.mjs`：
  - `handleBarcode(req,res,env)`：`GET ?code=`，校验 `^\d{8,14}$`；限流 10 次/分钟/IP；
  - 先查 `data/seed/archive-products.json` 的 `barcode` 字段（当前预计无值）；未命中再单条请求 OFF：
    - `https://world.openfoodfacts.org/api/v2/product/{code}.json?fields=code,product_name,product_name_zh,brands,quantity,ingredients_text_zh,ingredients_text,nutriments,image_front_url,image_ingredients_url,image_nutrition_url`
    - Header `User-Agent: Food-Verified/0.1 (competition demo)`；6s 超时；不批量抓取、不落盘；
  - 映射为 `ProductData` 风格：`id:'off-'+code`、`name`（zh 优先）、`brand`、`spec`、`ingredientsText`、`nutrition`（`energy-kcal_100g`→energyKcal、`proteins_100g`→protein、`fat_100g`→fat、`saturated-fat_100g`→saturatedFat、`trans-fat_100g`→transFat、`carbohydrates_100g`→carb、`sugars_100g`→sugar、`fiber_100g`→fiber、`sodium_100g`×1000→sodium mg、`cholesterol_100g`→cholesterol；缺失不补 0）、`basis:{type:'100g'}`、`claims:[]`、`source:'off'`、`reviewed:false`、`note:'来自 Open Food Facts，ODbL 许可；字段由志愿者贡献，可能缺失或过时，以包装实物为准'`；
  - 返回 `{ok:true,found:true,product}` / `{ok:true,found:false}` / 上游失败 `{ok:false,error:'upstream'}`；`__test__` 导出映射与校验函数。
- 接入 `server.mjs` 与 `vite.config.ts` 中间件 `/api/barcode`。

### 4.2 前端条码页

- 新增 `src/lib/barcode.ts`：`lookupBarcode(code)`（`/api/barcode`，超时 10s）、`detectBarcodeSupport()`（`'BarcodeDetector' in window`）。
- 改造 `src/pages/user/BarcodePage.tsx`：
  - lead/首屏改为“扫条码或输入条码：先在本地档案匹配，再查 Open Food Facts；条码只回答‘这是谁’，营养仍以包装标注为准。”；
  - 取景区：增加“打开摄像头”按钮（点击才 `getUserMedia({video:{facingMode:'environment'}})`），`BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e']})` 检测；检测到即停并填入；不支持/拒绝权限/非 HTTPS → 显示原因并保留手动；卸载/关闭停止所有 track；
  - 手动输入：校验后先本地匹配（archive barcode），再调 `/api/barcode`：
    - 命中 → 结果卡（来源角标 `OFF` + ODbL 署名 + 商品名/品牌/规格/配料/营养表；图片外链失败显示占位不破图）；按钮“带着这件去核验”→ `pushHistory({...product, source:'off'})` → `/result/off-<code>`（确保 ResultPage 支持 history/off）；“查看原始来源”链到 `https://world.openfoodfacts.org/product/<code>`；
    - 未命中 → EmptyState “Open Food Facts 里没有这件商品（对中国大陆商品覆盖很低）。条码只能回答身份，不能替代配料表与营养成分表。”+ 拍照/手动录入入口；
    - 服务不可用 → Notice + 手动路径，不裸错；
  - 删除/改写“本轮未接入条码库/摄像头”文案；示例区保留 demo；保留 ODbL 与“以包装为准”说明。

### 4.3 复核台导入增强

- `src/pages/admin/ImportPage.tsx`：
  - `Kind` 增加 `archive`（预览/校验 30 条用户提供档案：字段、claim 可评估、图片存在）与 `off`（输入条码 → `/api/barcode` 预览 → 确认写本机导入日志 + `pushHistory` 到本机档案池草稿）；
  - lead 更新：“支持种子档案、用户提供的 30 组商品、Open Food Facts 单条条码查询；GB 2760 使用本地解析结果，无公开在线接口，不伪造在线抓取”；
  - 计数使用动态 `manifest`/数据，不写死 24；保留现有分步/日志机制。

### 4.4 测试与门禁

- 新增 `tests/barcode.test.ts`：OFF 映射纯函数（含缺失字段不补 0、sodium 换算、zh 名称优先）、条码格式校验、not found 结构；服务端部分必要时用 mock。
- 实际网络测试（若可达）：用公开国际条码（如 `3017620422003`）验证 OFF 查询并记录结果；不可达时验证超时降级。
- 运行 `npm run check`、`npx vitest run`、`node scripts/verify.mjs`、`node scripts/audit-pages.mjs`、`npm run build`。
- 提交 C3：`git add -A; git commit -m "feat: 规则复核转正、条码查询与复核台导入增强"`（若 Phase 3 单独提交过可调整；不 squash 已有历史）。

---

## Phase 5 · FunctionWeb 部署适配并上线

### 5.1 `server.mjs` 适配

- `ROOT = path.dirname(fileURLToPath(import.meta.url))`；`DIST = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : (fs.existsSync(path.join(ROOT, 'index.html')) ? ROOT : path.join(ROOT, 'dist'))`；这样项目根启动（`ROOT/dist`）与部署 `dist/server.mjs` 同目录启动都正确；
- 引入 `/api/ask`、`/api/barcode`；`/api/health` 返回 `{ok:true}`；保留 `HOST=0.0.0.0`、`PORT` 默认 8000；保留 SPA 回退、`/archive/*` 静态、`/assets/*` 缓存头；
- 本地验证两种启动方式：
  - 项目根：`node --env-file=.env.local server.mjs`（`DIST=dist`）；
  - 模拟部署布局：把 `server.mjs`、`server/`、`dist/` 下静态与 `dist/data/seed` 7 个 JSON 按下面 build.sh 放好后在 `dist/` 内 `node server.mjs` 验证。

### 5.2 准备部署临时源目录（不回写项目）

按 `trae-remote-official:deployment` 技能（`references/function-web-nodejs20.md`）执行：

- 复制到临时目录：`package.json`、`package-lock.json`、`index.html`、`vite.config.ts`、`tsconfig.json`、`src/`、`server/`、`server.mjs`、`tests/`、`data/seed/`（全部 25 个 JSON 含 archive）、`data/fixtures/synthetic-labels/`、`design/`、`public/`；**排除** `.git/`、`node_modules/`、`dist/`、`.env.local`、`.env*`、`食品分组.zip`、`data/raw/`、`data/samples/`、`handoff/`（可选）。
- 检查 lockfile 所有 `resolved` 指向 `https://registry.npmjs.org/`（若不是，按技能用 `npm install --package-lock-only --ignore-scripts --registry=https://registry.npmjs.org/ --replace-registry-host=always` 修正，不改依赖版本）。
- 临时目录写 `build.sh`（POSIX sh）：
  ```sh
  #!/bin/sh
  set -eu
  npm ci --registry='https://registry.npmjs.org/'
  npm run build
  cp server.mjs dist/server.mjs
  rm -rf dist/server && cp -R server dist/server
  mkdir -p dist/data/seed
  cp data/seed/claims.json data/seed/standards.json data/seed/faq.json data/seed/glossary.json data/seed/ingredients.json data/seed/myths.json data/seed/archive-products.json dist/data/seed/
  cp run.sh dist/run.sh
  chmod 755 dist/run.sh
  ```
- 临时目录写 `run.sh`：
  ```sh
  #!/bin/sh
  set -eu
  exec node server.mjs
  ```
- 写 `execution-config.json`（密钥从当前环境变量读取填入，不写入仓库/日志）：
  ```json
  {
    "schema_version": 1,
    "build": { "runtime_key": "nodejs20", "build_script": "build.sh", "output_dir": "dist", "environment": {}, "timeout_seconds": 3600 },
    "runtime": { "runtime_key": "nodejs20", "start_script": "run.sh", "port": 8000, "environment": { "VISION_PROVIDER": "deepseek", "ASK_MODEL": "deepseek-flash", "DEEPSEEK_API_KEY": "<从环境变量注入，不落库不打日志>" } }
  }
  ```
- 确保 `server/*.mjs` 不 import 任何外部包（只用 Node 内置 + 读 `data/seed` JSON）；Node 20 兼容（`fetch`、`AbortSignal.timeout` 可用；`tls.getCACertificates` 有守卫）。

### 5.3 创建/复用 Site 并部署

- 使用 `trae-deploy`（按技能定位 CLI，如本机路径 `…\deployment\0.0.43\skills\deployment\bin\win32-x64\trae-deploy.exe`；云端按环境实际路径/`trae-remote-official:deployment` 插件）：
  1. `trae-deploy check` / `sites list`；
  2. 复用或创建名为 `Food-Verified` 的站点；
  3. `deployments create --site-id <id> --title ... --description ... --type function-web --source-dir <临时目录> --execution-config <execution-config.json> --app-tags <tags>`（参数按技能要求）；
  4. 等待部署完成，记录公网 URL、部署 ID、状态；失败时读取构建/运行时日志（`logs`），不伪造成功。
- 若技能提示 `--source-dir`/tags 等要求，按 `cli-contract.md`/`SKILL.md` 核对后执行；不接 ECS、不使用其他托管。

### 5.4 公网验证清单

- `GET /` 200、`GET /products`、`GET /products/arch-01`、`GET /result?d=demo-1`、`GET /m?d=demo-1`、`GET /archive/g01-food.jpg` 200；
- `GET /api/health` 200；`GET /api/vision`、`GET /api/ask` 返回 `configured:true`；
- 公网 `POST /api/vision`（用合成标签图）→ `{ok:true}` 字段；公网 `POST /api/ask` → 含 `[S#]` 回答与来源；公网 `GET /api/barcode?code=3017620422003` → 正常 JSON（found 或 not found）；
- 公网 375×812×2 移动端检查关键页面：0 横向滚动 / 0 破图 / 0 控制台错误；`/scan/review` 识别按钮出现并可用（说明密钥成功注入）；二维码/公示链接使用公网 origin，不出现 127.0.0.1；
- 若平台拒绝注入密钥或无法访问 `api.deepseek.com`：记录实测证据（状态码/日志），确认前端自动退回手动/本机检索；在最终报告和 `submission/public-url.txt` 如实写明；仍可部署无 AI 的可用站点（但视觉/手动链路必须正常）。

### 5.5 提交 C4 前的代码提交

把 Phase 5 中对 `server.mjs`、`vite.config.ts` 等的适配改动提交（部署临时脚本不要复制回项目）：

```bash
git add -A
git commit -m "feat: 适配 FunctionWeb 单进程部署布局"
```

---

## Phase 6 · 提交材料、全量回归与最终推送

### 6.1 比赛提交材料包 `submission/`（用户选择：截图包+说明+脚本，不自动录屏）

- `submission/screenshots/`：从公网 URL 以 375×812×2 mobile/touch 截取 PNG（`emulate viewport "375x812x2,mobile,touch"`）：
  `01-entry.png`、`02-home.png`、`03-scan.png`、`04-scan-review-ai.png`、`05-result.png`、`06-products-archive.png`、`07-product-detail-real.png`、`08-ask-ai.png`、`09-claim-check.png`、`10-merchant-workbench.png`、`11-public-page.png`、`12-barcode-or-image-ask.png`；部署失败时从本地截取并在文件说明标注。
- `submission/DATA-NOTES.md`：来源与数量（30 组用户提供/60 图/4 条提取声称/12 样品示例/25 个种子 JSON 含 manifest/9 份标准/24 张合成标签图；食物成分表等既有开放数据许可；OFF ODbL 署名与局限；DeepSeek 只做 OCR 与基于本地来源的检索增强，不生成判定；不宣称准确率/用户量；图片与商标归原权利人）。
- `submission/DISCLAIMER.md`：三条固定免责 + 产品边界。
- `submission/DEMO-SCRIPT.md`：2–3 分钟演示脚本（入口 → 四条输入路径 → 识别预填/人工确认 → 四态与两版标准 → 真实档案/查询 → 健康参考值边界 → 商家自查/替代表述留痕 → 公示码扫码同源重判 → AI 答疑与带图提问 → 数据/免责收尾）。
- `submission/README.md`：清单、验证记录摘要、仍需用户本人完成项（3 个关键任务 Session ID、作品帖发布上传、视频录制）。
- `submission/public-url.txt`：公网 URL（或阻塞说明）。
- `submission/qr-poster.png`：用已有 `qrcode` 依赖写脚本生成指向公网 `/m?d=demo-1`（或生成好的商家载荷）的二维码海报 PNG；保持奶油纸/苔绿/小据风格（可用 HTML/SVG 渲染截图或纯 Canvas 生成），生成脚本可放 `scripts/make-submission-qr.mjs` 或仅在临时目录。

### 6.2 文档同步（最小必要）

- `README.md`：更新种子/档案数量、AI 答疑/条码能力、`server.mjs` 单进程服务与 FunctionWeb 部署说明、公网地址（如有）、`handoff/` 与 `submission/` 入口；
- `docs/research/13-data-sources-verified.md`：新增 `archive-products.json` 数据行（30 组用户提供/按图转录）与 DeepSeek 答疑接入说明；
- `docs/product/14-master-plan.md`：种子数 24→25、数据来源补用户提供档案、部署形态更新；
- `docs/product/15-frontend-brief.md`：来源角标加 `用户提供`、相关说明同步；
- `docs/product/09-page-specs.md`：2.14 `/ask` 改 DeepSeek 检索增强+降级；2.18 `/scan/barcode` 改本地+OFF+摄像头降级；2.5 `/products` 增加来源筛选与用户提供档案；`data/seed/manifest.json` 与 README 数字一致。
- 不改 `design/`；不改固定免责/禁用词约束。

### 6.3 全量回归

```bash
npm run check
npx vitest run                 # 全部通过
node scripts/verify.mjs        # 全部通过（含密钥/大文件守卫）
node scripts/audit-pages.mjs   # pages 70，无小据 0
npm run build
# 扫描 dist 无密钥：grep -R "sk-" dist || true 等
```

- 375×812×2 浏览器扫描全部 77 条路由：0 横向滚动、0 破图、0 控制台错误、0 小据出屏；
- 回归清单：首页入口/功能台、四条输入路径到同一结果页、`/result?d=demo-1`、`/m?d=demo-1` 公示页与扫码、`/products` 42 件与筛选、`/products/arch-01` 图片与原始营养表、`/compare` 含 archive、`/ingredients` 反查、`/merchant/check/claim` 替代表述+留痕、`/scan/review` 高亮/置信度/识别、`/ask` AI/带图/无结果/降级、`/scan/barcode` 手动/未命中/摄像头降级、`/about`。

### 6.4 Git 提交与推送

```bash
git add -A
git commit -m "docs: 完成 FunctionWeb 部署适配、提交材料与验证记录"
git push origin main
git status --short --branch   # 应显示 main...origin/main 且干净
```

- 最终检查 `git ls-files` 不含 `.env.local` / `食品分组.zip` / `dist/` / `node_modules/`；`git log --oneline` 含 C1–C4；
- 如推送凭据不可用：保留本地 commit，向用户报告未推送原因与 commit 哈希，不强行写入 token。

---

## 降级与失败处理矩阵

| 失败场景 | 处理 |
|---|---|
| `食品分组.zip` 缺失/哈希不符 | 暂停 Phase 1；先完成 Phase 2–4 代码（不提交依赖 archive 的页面改动），向用户要文件后再继续；不造 30 组数据 |
| `sharp` 安装失败 | 记录错误；可用系统图像工具生成同样命名/尺寸的压缩图，但必须在汇报说明；脚本仍保留供复现 |
| DeepSeek key 未注入/调用失败 | 页面自动降级手动识别 / 本机检索；确认 `/api/vision`、`/api/ask` GET `configured:false` 或 POST 错误时降级路径正常；不伪造 AI 成功 |
| OFF 不可达/覆盖不到 | `BarcodePage` 显示未命中/服务不可用与手动入口；记录测试证据；不伪造条码数据 |
| 规则某条核对不通过 | 该条保持 `draft`，UI 继续显示待核验；汇报列出；不批量标 active |
| `verify.mjs` 旧越界报错 | Phase 1 已改为新守卫；若仍报错查明具体 git 状态，不绕过其他真实问题 |
| 云端无法运行 `trae-deploy` | 完成所有代码/测试/本地服务验证与提交；部署标记阻塞，向用户报告需要在本机执行部署或提供插件通道；不换 ECS |
| FunctionWeb 构建失败 | 读取构建日志：常见为 lockfile registry、Node 20 版本/Vite 8 要求、`server/` 路径或 `dist/data/seed` 缺失；修复后重试；仍失败则保留完整日志与降级站点说明 |
| 运行时密钥注入失败 | 确认不打印/不硬编码密钥；确认降级模式页面与核心链路可用；在报告记录该限制 |
| 截图/浏览器不可用 | 不伪造截图；产出的文本材料照常生成，README 标注截图待补与原因 |
| push 权限失败 | 保留本地提交与分支，报告 commit 哈希与需要的权限；不提交 token |

---

## 最终汇报模板（云端 Agent 交付时逐项填写）

1. 完成项：Phase 1–6 每项 ✅/⚠️/❌ + 关键文件；
2. 验证证据：命令输出摘要（check/vitest/verify/audit/build、公网接口响应、375px 扫描结果）；
3. 部署：公网 URL、部署 ID/站点、`/api/vision` & `/api/ask` 配置状态、若失败给出日志与原因；
4. 数据：30 条 archive、60 图、20 条原始营养表/声称/分类映射核对结果；
5. AI：实测问答样例（含 `[S#]`）、带图提问结果、降级测试结果；
6. 规则：19 条核对结果表（active/draft + 理由）；
7. 提交：commit 列表、是否已 push、工作区状态；
8. 交付材料：`submission/` 文件清单与缺失项；
9. 仍需用户完成：3 个 Session ID、作品帖、视频录制（如适用）、任何部署/权限阻塞。
