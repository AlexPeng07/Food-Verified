# 食安有据 / Food-Verified · 云端 Agent 交接文档

> 交接日期：2026-12-14
> 配套文件：[EXECUTION-PLAN.md](./EXECUTION-PLAN.md)（执行全面规划）、[CLOUD-AGENT-PROMPT.md](./CLOUD-AGENT-PROMPT.md)（可直接粘贴给云端 Agent 的启动指令）
> 本文档不包含任何真实密钥；所有密钥由用户通过云端环境变量/密钥管理注入。

---

## 0. 一句话任务

在现有基线上，一次性完成剩余收尾并上线：

1. 导入 `食品分组.zip` 的 30 组真实商品与 60 张图，并接入档案库、详情、对比、配料反查；
2. 用用户提供的新 DeepSeek key 接入检索增强 AI 答疑与带图提问；
3. 完成规则复核转正、条码/摄像头与 Open Food Facts 查询、复核台导入增强；
4. 完成 FunctionWeb 部署适配并上线到 TRAE deployment 站点 `Food-Verified`；
5. 产出比赛提交材料包（截图包、数据说明、免责、演示脚本、二维码海报）；
6. 全量回归、提交 Git 并推送到私有仓库。

---

## 1. 仓库与当前基线

| 项 | 值 |
|---|---|
| GitHub 私有仓库 | `https://github.com/AlexPeng07/Food-Verified`（PRIVATE） |
| 本地原始路径 | `f:\AllProjects\trea-crea\Food-Verified`（Windows / PowerShell 5） |
| 默认分支 | `main`（已跟踪 `origin/main`） |
| 当前最新提交 | `407bed1 feat: 完成 P1 增强（声称改写、标签格式提示、字段高亮、识别服务）` |
| 基线提交 | `62b2973 chore: 初始化 Food-Verified 前端基线（P0 12 界面 + 全量路由 + 调研文档与设计素材）` |
| 工作区 | 干净；`origin` 为唯一远程 |
| Git 身份 | `AlexPeng` / `309235349+AlexPeng07@users.noreply.github.com` |
| 敏感/大文件 | `.env.local`、`食品分组.zip`、`node_modules/`、`dist/`、`data/raw/`、`data/samples/` 均已 `.gitignore`，**从未提交** |
| 运行环境 | Node.js ≥ 20.19.0（本机 Node 24 实测；Vite 8 + React 19 + TS 5.9 strict + react-router 7 + vitest 5） |

**云端访问注意**：仓库是私有的，云端 Agent 需要用户提供可读取/推送的 GitHub 凭据（PAT / GitHub App / 部署密钥）。若环境里存在受限的 `GH_TOKEN`（integrated token），它可能没有 `createRepository`/push 权限；需要向用户确认可用凭据，不要把 token 写进仓库或日志。

---

## 2. 开工前必须拿到的外部输入（缺一不可）

| 输入 | 细节 | 是否在仓库 | 获取方式 |
|---|---|---|---|
| 私有仓库权限 | 能 clone、commit、push `main` | — | 用户提供 PAT/SSH/仓库授权 |
| `食品分组.zip` | 25.45 MB，SHA-256：`D00C63671078FE56B792F08667045C53CD187D44634DD2FA4C0F0004132930B5`；121 个条目 = 30 组 ×（JSON + MD + 食品图.jpg + 配料表与营养成分表.jpg）+ `食品分组/分组索引.md` | **不在仓库**（被 `.gitignore` 忽略） | **必须由用户单独上传到项目根目录 `Food-Verified/食品分组.zip`**；不要自行编造替代数据 |
| 新 DeepSeek API key | 用户已提供新的临时 key；用于 `/api/vision`（OCR）与 `/api/ask`（AI 答疑）；之前用 `/models` 验证可用模型：`deepseek-flash`（text+image）、`deepseek-v4-pro`（text） | **不在仓库**（本机 `.env.local` 被忽略，不随 Git 克隆） | 用户把 key 注入云端环境变量 `DEEPSEEK_API_KEY`（以及部署时写入 FunctionWeb `runtime.environment`）；**禁止打印、写入代码/文档/提交材料** |
| TRAE deployment 插件/CLI | 部署 FunctionWeb 到 Site `Food-Verified`，不接 ECS | — | 云端环境需有 `trae-deploy` 可用且已登录；如果没有，完成 Phase 1–4 与本地验证后停止并向用户说明，由用户在本机执行部署或提供部署通道 |
| 网络可达性 | `registry.npmjs.org`、`api.deepseek.com`、`world.openfoodfacts.org`、`github.com` | — | 云端环境验证；OFF/DeepSeek 不可达时按计划走降级，不伪造结果 |
| 浏览器能力（后期） | 375×812×2 mobile/touch 仿真截图与扫描 | — | 云端浏览器/Playwright/Chrome DevTools MCP；不可用则标注截图待补，不伪造截图 |

> 若 `食品分组.zip` 未就位：不要跳过去编造 30 组数据。可以先做 Phase 0、Phase 2、Phase 3、Phase 4 中不依赖 zip 的代码，但 Phase 1 与最终交付必须等待文件就位。

---

## 3. 已完成 vs 待完成

### 3.1 已完成（当前 `main` 已有）

- **全站页面**：70 个懒加载页面文件、0 占位页、0 死链；覆盖用户端 40 条路由、商家端 20 条路由、复核台 6 条路由（含 P0 12 界面 / 17 条，以及 P1/P2 扩展：翻译、话术拆解、保质期、标签工坊、营养标签生成器、日记、目标、闯关、分享卡、食物库、GI/嘌呤、工具台、对比、社区、答疑等）。
- **四条输入路径到同一结果页**：拍照 / 手动录入（`/scan` → `/scan/review` → `/result/:id`）、档案库、扫商家码（`/m?d=` → 结果）、条码（当前仅格式校验）。
- **规则与合规**：四态（符合 / 不满足 / 证据不足 / 需核对其他条件 + 不适用）；2011 现行与 2025 未实施分层展示；缺数据不补 0；固定文案集中在 `src/lib/copy.ts` 并由 6 项合规测试锁定；禁用词扫描 0 命中。
- **P1 增强**：
  - `/merchant/check/claim`：每条声称 3 种替代表述（`src/lib/rewrite.ts`）+ “已确认保留原表述”理由留痕（`src/lib/models.ts` 的 `ClaimKeepRecord`，键 `merchant:claim-keeps`，可撤回并留历史）；
  - `/merchant/check/label`：字高 / 日期格式提示（GB 7718—2011 3.9、4.1.7.1、4.1.7.3；GB 7718—2025 4.7.1）；
  - `/scan/review`：点击字段高亮原图对照区域；置信度标注；识别结果只补空字段；
  - **识别服务**：`server/vision.mjs` + `server.mjs` + Vite 中间件已实现 `/api/vision`，使用 DeepSeek `deepseek-flash`（`thinking: disabled`，JSON 输出），实测合成标签 1.5–2.1 秒返回；密钥只从 env 读取；已处理 Node 24 系统根证书合并（`ensureSystemTrust`），未配置/失败自动退回手动录入。
- **视觉**：奶油纸六色令牌、手绘描边、贴纸/胶带/气泡；2D 矢量小据 15 姿态四细节齐全；未使用 v1 素材/印章。
- **校验**：`npm run check`、`npx vitest run`（4 文件 73 项）、`node scripts/verify.mjs`、`node scripts/audit-pages.mjs`、`npm run build`（dist 约 5.78 MB）本地均通过；375px 改动页实测通过（全站 77 路由上次扫描在 P1 之前）。

### 3.2 待完成（本次云端执行范围）

详见 [EXECUTION-PLAN.md](./EXECUTION-PLAN.md)：

1. **导入 30 组真实商品与 60 张图**（`public/archive/` + `data/seed/archive-products.json` + `allProducts` 接入 + 来源角标 `provided`）；
2. **DeepSeek 检索增强 AI 答疑 `/api/ask` + 带图提问**（配置时走 AI、失败回落本机检索；引用校验）；
3. **规则复核转正**（19 条声称规则逐条对照标准原文，通过者 `active`，更新 `RULE_VERSION` 与 8 处 UI 提示）；
4. **条码 / 摄像头 + OFF 单条查询 `/api/barcode` + 复核台导入增强**；
5. **FunctionWeb 部署适配并上线**（`server.mjs` 支持 dist 内独立运行、`build.sh`/`run.sh` 在部署临时目录生成、Site `Food-Verified`、公网实测）；
6. **比赛提交材料包**（`submission/` 截图、数据说明、免责、演示脚本、二维码海报、README）；
7. **文档/README 同步、`verify.mjs` 调整、全量回归、Git 提交与推送**。

---

## 4. 目录与关键文件地图

```
Food-Verified/
├── README.md                 项目基础信息（需在收尾时同步）
├── package.json / package-lock.json
├── vite.config.ts            Vite + /api/vision 中间件（后续加 /api/ask、/api/barcode）
├── server.mjs                单进程 Node 服务（静态 dist + /api/vision + /api/health；待适配部署布局）
├── server/
│   ├── vision.mjs            DeepSeek 视觉转录代理（待重构复用 callDeepSeek）
│   └── vision.d.mts          TS 声明（供 vite.config.ts import）
├── src/
│   ├── App.tsx               70 个懒加载路由
│   ├── layout/AppLayouts.tsx 三端外壳
│   ├── components/           Mascot、Icons、States、ui、domain、merchant
│   ├── lib/
│   │   ├── seed.ts           种子数据入口（demoProducts / labelFixtures / 规则版本常量）
│   │   ├── engine.ts         规则引擎、四态、分层判定
│   │   ├── selfcheck.ts      商家三级自查
│   │   ├── rewrite.ts        声称替代表述（P1）
│   │   ├── vision.ts         识别客户端（normalize / apply / 置信度）
│   │   ├── ask.ts            本机确定性检索（作为 AI 降级基础）
│   │   ├── models.ts         本机存储模型（ScanDraft 含 recognition、ClaimKeepRecord 等）
│   │   ├── copy.ts           固定文案与禁用词（测试锁定）
│   │   ├── payload.ts        公示载荷编解码（demo-1..5 别名只用 demo）
│   │   └── assets.ts         设计素材接入
│   ├── pages/                70 个页面（含 user/、merchant/、admin/）
│   └── styles/               tokens/base/components/widgets + u1-u4/m/admin.css
├── tests/                    engine(50) + compliance(6) + rewrite(9) + vision(8) = 73
├── scripts/
│   ├── verify.mjs            交付自检（含旧的 docs/data/design 越界检查，必须调整）
│   └── audit-pages.mjs       页面小据/空态审计
├── data/
│   ├── standards/            9 份标准/规章 PDF 与提取文本
│   ├── seed/                 当前 24 个 JSON（manifest 登记 23 个数据文件）；含 12 件合成示例
│   ├── fixtures/synthetic-labels/  合成的 24 张标签图 + manifest + groundTruth
│   ├── raw/、samples/        已 gitignore，不入库
│   └── derived/              解析草稿
├── design/                   30 个定稿素材（mascot/v2、theme/v2），当前只读，不要改
├── public/                   当前只有 favicon.svg；将新增 archive/ 60 张压缩图
├── docs/                     16 份调研与设计文档（本次只做最小必要同步）
├── handoff/                  本交接包
└── （待生成）submission/     比赛提交材料包
```

**不在仓库、需单独传入的本地文件**：`食品分组.zip`（见第 2 节）。

---

## 5. 常用命令与当前验证基线

### 5.1 前端与测试（Linux bash / macOS 均可；Windows PowerShell 5 不要用 `&&`，用 `;` 与 `if ($LASTEXITCODE -eq 0)`）

```bash
npm ci
npm run check          # tsc --noEmit
npm test               # vitest run（当前 73 项通过）
node scripts/verify.mjs
node scripts/audit-pages.mjs
npm run build          # tsc --noEmit && vite build
npm run dev            # http://127.0.0.1:5173
```

### 5.2 本地 Node 服务（当前仅 `/api/vision`；改造后含 `/api/ask`、`/api/barcode`）

```bash
# Node 20+ 支持 --env-file；也可以手动 export DEEPSEEK_API_KEY
node --env-file=.env.local server.mjs
# 默认 0.0.0.0:8000，可用 PORT 覆盖；GET /api/health、GET /api/vision、POST /api/vision
```

### 5.3 当前已知基线结果（云端开工先复跑确认）

- `npm run check`：通过
- `npx vitest run`：4 文件 / 73 项全部通过
- `node scripts/verify.mjs`：全部通过（70 个懒加载页面齐全；0 占位；0 禁用词；0 死链；`docs/data/design` 未被修改）
- `node scripts/audit-pages.mjs`：pages 70，无小据 0（“无空状态”为启发式提示，不作为失败）
- `npm run build`：成功（index ~365 kB / gzip ~114 kB；seed ~214 kB / gzip ~51 kB）
- 上一轮 375px 全站扫描（P1 之前）：77 条路由 0 横滚 / 0 破图 / 0 控制台错误；本次需重扫

---

## 6. 关键契约与数据约定（执行前必读）

### 6.1 来源角标与数据真实性

- 现有 `SourceKind`：`photo`（实拍）、`off`（OFF）、`demo`（示例）、`synthetic`（合成）、`crowd`（众包）、`ref`（参考值）、`merchant`（商家自述）。
- 本次新增 `provided`：label `用户提供`，tip `商品图与标签图由用户提供，平台按图转录，未做检测`。**30 组 zip 商品一律 `source: 'provided'`、`synthetic: false`、`reviewed: false`**；不得冒充“实拍”或“已复核”。
- 12 件 `demoProducts` 与 `labelFixtures` 是示例模式、合成图与 `demo-1..5` 载荷别名的基础，**保持原样且不要混入真实档案**。
- 缺数据一律不补 0；缺项显示“未标示 / 证据不足”。多张营养表保留原始表，主表取第一张，全部原始表展示在详情页。
- 从 zip 文本自动匹配声称预计仅 4 条：雪碧 `零卡`（energy.free）、`无糖`（sugar.free）；可比克番茄/香辣 `0反式脂肪`（transfat.free）。不要从图片编造其他声称；不要把 SC 许可证号当作条码。

### 6.2 固定文案与禁用词（不可改写）

- `src/lib/copy.ts` 中的三条免责、`merchantSelf`、`demoNote`、`aiNoResult`、`recognizeFail` 等（`tests/compliance.test.ts` 锁定）。
- 全站禁用词：`合格 / 达标 / 认证 / 安全 / 不安全 / 健康 / 不健康 / 放心吃 / 已核验 / 推荐购买 / 最优`（固定否定式免责除外）；`verify.mjs` 会扫描 `src/`。
- 公示页顶部固定声明：`本页为企业自查公示，非官方数字标签，不构成认证。`

### 6.3 当前 API 与计划新增 API

- 现有 `GET /api/health` → `{ ok: true }`
- 现有 `GET /api/vision` → `{ configured: boolean, provider: 'deepseek' | 'manual' }`
- 现有 `POST /api/vision`：`{ images: [{ slot: 'front'|'ingredients'|'nutrition', dataUrl }] }`（1–3 张，≤5 MB 请求体，单图 dataURL ≤2M 字符，10 次/分钟/IP）→ `{ ok: true, data: <模型原始 JSON> }`；未配置 503 `{ok:false,error:'unconfigured'}`；失败 502/504。
- 计划 `GET /api/ask` → `{ configured, provider, model }`
- 计划 `POST /api/ask`：`{ question: string(≤500 字), image?: dataURL }` → `{ ok:true, mode:'ai', answer, sources, used, model }` 或 `{ ok:true, mode:'no_result', text: COPY.aiNoResult, sources: [] }`；未配置 503；上游/校验失败返回错误码由前端降级本机检索。
- 计划 `GET /api/barcode?code=xxxxxxxx` → `{ ok:true, found:true, product }` / `{ ok:true, found:false }` / `{ ok:false, error }`；单条查询 Open Food Facts，6s 超时，User-Agent `Food-Verified/0.1 (competition demo)`，ODbL 署名。
- 计划 `server/deepseek.mjs`（`deepseekStatus` / `callDeepSeek` / `extractJsonObject` / `ensureSystemTrust`）、`server/knowledge.mjs`（读 `data/seed` 的 7 个 JSON，含 `archive-products.json`）、`server/ask.mjs`、`server/barcode.mjs`；`vite.config.ts` 同时挂 `/api/vision`、`/api/ask`、`/api/barcode` 中间件。

### 6.4 规则状态

- 当前 `data/seed/claims.json` 19 条规则没有 `status` 字段；`seed.ts` 的 `RULE_VERSION = 'rules-2026.12.13-draft'`、`JUDGE_DATE = '2026-12-13'`；8 处 UI 写死“规则待核验，仅供参考”。
- 计划：逐条对照 `data/standards/GB28050-2011.txt`、`GB28050-2025.txt`、`GB7718-2011.txt`、`GB7718-2025.txt` 后加 `status`/`reviewedAt`；通过者 `active`，未通过保持 `draft`，UI 按状态动态显示；**不得在没有核对的情况下批量改成 active**。

---

## 7. 硬性红线

1. **不要伪造数据**：不编造商品、数值、准确率、用户量、条码、审核结果或上线 URL；所有失败/未做要在页面或汇报中如实说明。
2. **密钥不入库**：不把 `DEEPSEEK_API_KEY` 或任何 token 写入源码、文档、测试、提交材料、日志；不要提交 `.env.local`、`食品分组.zip`、`dist/`、`node_modules/`、`data/raw/`、`data/samples/`。
3. **来源不混淆**：`provided`（用户提供）、`demo`（示例）、`synthetic`（合成）、`off`（OFF）、`ref`（参考值）各自角标不得混用；示例数据不能说成真实商品。
4. **文案不改写**：固定免责与四态措辞按 `src/lib/copy.ts` 和 `15-frontend-brief.md`；禁用词零命中。
5. **视觉不改方向**：仅六色令牌（奶油纸 `#F7F3EA`、苔绿 `#4F6B4A`、嫩芽绿 `#7A9A63`、赭石 `#A65A3A`、深棕 `#7A5230`、墨 `#1F2420` 及墨色浅层），无渐变/发光/正红/印章/证书；v1 小据素材禁用；气质稿只作构图参考。`design/` 保持只读。
6. **部署方式**：只用 TRAE deployment 插件（FunctionWeb，Site `Food-Verified`，端口 8000，绑定 `0.0.0.0`），**不接 ECS/其他平台**；若云端无 deployment 能力，完成其余并如实报告，不替换成别的方式。
7. **文档与数据边界**：本次计划允许更新 `data/`、最小必要更新 `docs/`、`README.md`；但必须在 Phase 1 同步调整 `scripts/verify.mjs` 的旧“docs/data/design 越界”检查（改为秘密与大文件守卫），并保持 `design/` 不变。
8. **路由与既有能力不回归**：70 个页面、0 占位、0 死链；P0 12 界面与已通过测试全部保持通过；`demoProducts` 示例模式、`/m?d=` 载荷、`/merchant/check/claim` 留痕、`/scan/review` 高亮与识别均不能回归。
9. **部署脚本不回写项目**：`build.sh`、`run.sh`、`execution-config.json` 按 FunctionWeb 技能在临时准备目录生成，不复制回用户项目。
10. **产品边界**：AI 只依据检索来源作答，不输出规则判定；带图提问只用于匹配档案/条款，不做独立判断；不做疾病诊断/治疗建议。

---

## 8. 已知坑与规避

| 坑 | 说明 / 规避 |
|---|---|
| `verify.mjs` 旧越界检查 | 第 5 项把 `M docs/data/design` 视为失败；Phase 1 修改 data/docs 后会误报，需先改成秘密/大文件守卫 |
| `食品分组.zip` 不在仓库 | 云端 clone 拿不到；必须让用户上传到项目根，校验 SHA-256；否则暂停 Phase 1，不要造数据 |
| 标签图尺寸极大 | 有 5639×2160、1200×2670 等；用 sharp `rotate()` + 长边 2000px + q78（食品图 1200px + q80）；检查输出总量 ≤12 MB、单张 ≤800 KB |
| 多表 / 0 表营养数据 | 营多/奥利奥/王老吉/蔡林记/脆升升等有多张表；汤达人/娃哈哈/费列罗为 0 表；主表驱动规则，原始 `nutritionTables` 展示；0 表商品不得补 0 |
| 不要把 SC 号码当条码 | zip 文本里 13 位数字多为 SC 许可证编号（如 `SC10643011200201`），不是商品条码；当前 30 组无可用条码 |
| Node 24 系统证书 | 本机 Node 24 曾出现 `SELF_SIGNED_CERT_IN_CHAIN`；`ensureSystemTrust()` 已合并系统 CA（Node 20 无 API 时安全跳过）。云端 Linux 若仍不可达，记录网络证据并按降级处理 |
| FunctionWeb 打包布局 | 运行时只加载 `output_dir`（dist）；`server.mjs` 必须在 `dist/` 内且静态目录自动识别同目录 `index.html`；`server/`、`dist/data/seed`（7 个 JSON）要一起进 dist；`run.sh` 必须在 dist 内（技能要求） |
| `server.mjs` 的 `DIST` 写死 | 当前 `DIST=ROOT/dist`；放进 dist 后会找 `dist/dist`，必须改成 `index.html` 同目录或 `STATIC_DIR` |
| `.env.local` 不随仓库走 | 云端需注入 `DEEPSEEK_API_KEY`；未配置时 `/api/vision`、`/api/ask` 返回 `configured:false`/503，页面自动降级手动与本机检索，不影响 P0 |
| 云端 `GH_TOKEN` 可能是受限集成令牌 | 之前本机 `GH_TOKEN` 无法 `createRepository`；用 keyring 或带 `repo` 权限的 PAT 才能 push。推送前 `git remote -v` 确认 |
| PowerShell 5 语法 | 原项目在本机用 PS5；云端如 Linux 用 bash。不要在 PS5 用 `&&` |
| 375px 验证方式 | Chrome 需 `emulate viewport "375x812x2,mobile,touch"`，不要用 `resize_page(375)`（会被最小窗口宽限制误判） |
| OFF 覆盖很低 | 单条查询可能 not found；不得伪造商品；页面对未命中要给出清晰说明与拍照/手动入口 |
| submission 截图 | 必须在部署成功后从公网 URL 截取；部署失败用本地并注明；不伪造公网链接/截图 |

---

## 9. 交接完成定义（Definition of Done）

- [ ] `食品分组.zip` 经 `scripts/import-food-groups.mjs` 生成 30 条档案、60 张压缩图；`data/seed/archive-products.json` 与 `manifest.json` 一致；`allProducts` 接入档案库、详情、对比、配料反查等页面，来源角标正确，示例模式不回归；
- [ ] 新 key 配置下 `/api/vision` 与 `/api/ask` 实测成功；`/ask` 返回带 `[S#]` 的回答且来源可点；带图提问可用；未知问题返回固定 `COPY.aiNoResult`；失败/未配置降级本机检索；密钥不在任何提交/文档/客户端包中；
- [ ] 19 条规则核对完成，通过者 `active`，规则版本更新，UI 提示按状态动态显示；
- [ ] `/api/barcode` + `BarcodePage` 与 `admin/ImportPage` 完成，OFF 署名与降级正确，删除旧“本轮未接入”误导文案；
- [ ] `npm run check`、`npx vitest run`（全部通过，含新增测试）、`node scripts/verify.mjs`、`node scripts/audit-pages.mjs`、`npm run build` 全过；
- [ ] 375px 下全站关键页面与 77 条路由扫描：0 横向滚动、0 破图、0 控制台错误；
- [ ] FunctionWeb 部署成功（或如实记录阻塞），公网验证 `/`、`/products/arch-01`、`/result?d=demo-1`、`/m?d=demo-1`、`/api/health`、`/api/vision`、`/api/ask`、`/api/barcode` 通过；
- [ ] `submission/` 产出截图包、`DATA-NOTES.md`、`DISCLAIMER.md`、`DEMO-SCRIPT.md`、`qr-poster.png`、`README.md`、`public-url.txt`（或阻塞说明）；明确列出仍需用户本人完成的 Session ID / 作品帖 / 视频录制；
- [ ] Git 提交按阶段清晰，`main` 已推送到 `origin`，工作区干净，敏感文件未被跟踪；
- [ ] 最终报告：逐项完成状态、测试与部署证据、遗留问题/阻塞、提交列表、公网地址、用户待办。

---

## 10. 给用户的交接提示

把以下三样交给云端 Agent 即可：

1. 私有仓库访问权限（`https://github.com/AlexPeng07/Food-Verified`）；
2. `食品分组.zip`（上传到项目根目录，校验 SHA-256 与第 2 节一致）；
3. 新 DeepSeek key（让云端 Agent 通过环境变量 `DEEPSEEK_API_KEY` 注入，不要在聊天/文件里要求回显）。

如果云端没有 TRAE deployment 插件或 GitHub 推送权限，云端 Agent 应先完成代码、数据、测试与本地验证并提交本地 commit，再说明需要用户在本机执行部署/推送。
