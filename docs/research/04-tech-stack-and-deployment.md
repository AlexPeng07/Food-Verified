# 技术栈与部署方案

本文件只做一件事：把部署插件的能力边界翻译成架构决策。所有约束均来自插件文档原文，不是推测。

---

## 一、插件能力边界

部署插件支持两种应用类型，没有第三种。

### 1.1 StaticWeb

| 项 | 约束 |
|---|---|
| 适用 | 纯静态文件，或有确定性静态构建产物的前端项目 |
| 产物要求 | `public/` 内必须有非空 `index.html`；只允许普通文件；不允许绝对路径、父目录穿越、符号链接、凭据文件 |
| 规模 | 最多 99 个发布文件、50 MiB（未压缩），超出则自动改走"静态转 Node 服务"的路径 |
| 执行配置 | 必须写 `{}`，不接受构建或运行时配置 |
| 能力 | **没有任何服务端能力** |

**为什么不能用**：商品档案、社区笔记、问答、商家草稿、公示码解析都需要服务端；纯静态做不到"扫商家码看到实时档案"，也做不到两端共享同一份数据。

### 1.2 FunctionWeb（Node.js 20）

| 项 | 约束 | 原文要点 |
|---|---|---|
| 进程模型 | 一个前台 Node.js Web 进程 | 不允许守护进程、不允许交互式终端 |
| 运行时 | Node.js 20 | 禁止 Node 22 专属 API；文档点名 `node:sqlite` 不可用 |
| 端口 | 必须消费 `PORT`，且与 `runtime.port` 完全一致 | 端口不一致会被判为确定性失败，不是瞬时故障 |
| 绑定地址 | `0.0.0.0` | 不能只绑 `127.0.0.1` |
| 文件系统 | 打包文件只读；只能写 `TMPDIR`（回退 `/tmp`） | 临时目录不能当作持久存储；重启、换实例、重新部署都会丢 |
| 数据库 | 不允许部署期数据库迁移 | 需要持久数据库的应用必须用外部存储 |
| worker | 不允许独立后台 worker | 定时任务只能进程内做，且不可依赖 |
| 构建 | `build.sh` 必须确定性产出 `output_dir`，且把运行时所需文件与生产依赖都放进该目录 | 运行时只保留 `output_dir`，根目录的 `node_modules` 不可见 |
| 依赖源 | 默认只允许 `https://registry.npmjs.org/` | lockfile 里的 `resolved` 也必须指向官方源 |
| 原生依赖 | 需有 Linux 兼容的 lockfile 记录，且为目标 Node 20 构建 | 禁止上传本机编译的 `.node` 文件 |
| 包内容 | 排除 `.git`、本地 `node_modules`、缓存、日志、测试报告、`.env`、凭据 | — |

**结论：必须走 FunctionWeb，且必须按"无原生依赖、无持久盘、单进程"来设计。**

---

## 二、由约束推导出的架构

### 2.1 架构图

```
浏览器（手机优先：用户端 / 商家端 / 复核台）
        │  HTTPS，同源
        ▼
Node.js 20 单进程（FunctionWeb）
├─ Hono
│  ├─ /api/*         JSON 接口
│  ├─ /m            公示页（前端解码 ?d= 载荷）
│  └─ /*             SPA fallback → dist/client
├─ 领域层
│  ├─ RuleEngine         纯函数，无 IO
│  ├─ ClaimParser        声称抽取
│  ├─ IngredientParser   配料解析
│  ├─ AllergenMapper     隐性名称映射
│  └─ VisionProvider     适配器（可替换）
└─ 数据层
   ├─ SeedRepository     只读，随产物发布
   ├─ LocalStore         IndexedDB + localStorage（浏览器）
   └─ ExportCodec        JSON 导出/导入

外部模型 API（经 /api/vision 代理，缺失即降级）
```

### 2.2 三条硬决策

**决策一：单服务同时提供 API 与静态资源。**

- Hono 负责路由与 API；`dist/client` 由静态中间件提供（`@hono/node-server/serve-static`，或自写 40 行 `fs.createReadStream` 中间件）；
- 未命中 `/api/*` 的 GET 请求回退 `index.html`（SPA 路由）；
- 好处：只有一个进程、一个端口，完全符合插件契约。

**决策二：服务端打成单文件，运行时零依赖。**

- 用 esbuild 把 `server/` 与其依赖（hono、zod 等）打成 `dist/server.mjs`；
- `dist/` 下只有 `server.mjs`、`client/`、`data/`、`run.sh`；
- 好处：不存在 `node_modules` 拷贝、`MODULE_NOT_FOUND`、原生模块跨平台问题；
- 代价：构建步骤多一步，调试时用 tsx 直接跑源码。

**决策三：服务端无状态，数据在浏览器。**

| 层 | 位置 | 内容 | 生命周期 |
|---|---|---|---|
| 种子层 | `data/` 随产物发布 | 标准库、规则库、添加剂词条、过敏原映射、商品档案、示例内容 | 只读，随版本发布 |
| 本地层 | IndexedDB（图片与结构化数据）+ localStorage（昵称、忌口、设置） | 商家草稿、扫描历史、本机笔记、反馈草稿、众包草稿 | 跟随浏览器，清空即丢 |
| 携带层 | 导出 JSON / 二维码载荷 | 备份文件、商家公示数据 | 用户自己保存或分享 |

启动流程：加载种子 → 读取 localStorage 身份 → 打开 IndexedDB → 渲染。**没有服务端数据库，也没有探活。**

写入流程：所有用户内容写 IndexedDB，图片存 Blob；写入前检查容量。

**决策四：识别做成适配器，接口必须自保。** 定义 `VisionProvider` 接口（`recognize(image) → { fields, confidence, boxes }`），默认实现为 **DeepSeek `deepseek-flash`**（已实测支持图片输入、JSON 输出，与 AI 答疑共用同一个 Key）；保留智谱、阿里百炼、手动录入作为备选适配器，未配置密钥时自动降级。调用参数固定：`thinking=disabled`、`temperature=0`、`response_format=json_object`——默认思考模式会吃掉输出预算（实测 16 token 全用于思维链、正文为空）。`/api/vision` 是唯一会花钱的公开接口，必须：只接受同源请求（校验 `Origin`）、单文件 ≤4 MB、按 IP 内存限流（如 20 次/小时）、全局每日上限（如 300 次）；超限返回 429 并引导手动录入。计数器随实例重启清零，可接受。

### 2.3 持久化的边界与产品表达

- 页面上明确写："你的草稿、笔记、历史只保存在这台设备的浏览器里。"
- 提供"导出备份"与"导入备份"，换设备靠文件，不靠账号。
- 商家公示页的数据打包进二维码，不依赖服务器保存。
- 商家端的重要产出（自查报告）生成时即可打印/下载。

本地存储接口（只在前端使用）：

```
interface LocalStore {
  saveDraft(draft: MerchantDraft): Promise<void>
  listDrafts(): Promise<MerchantDraft[]>
  addHistory(record: ScanRecord): Promise<void>
  addNote(note: Note): Promise<void>
  saveFeedback(input: FeedbackInput): Promise<void>
  putImage(id: string, blob: Blob): Promise<void>
  exportAll(): Promise<BackupFile>
  importAll(file: BackupFile): Promise<void>
}
```

实现要点：

- IndexedDB 用原生 API 或 200 行封装，不引重型 ORM。
- 图片压缩后存 Blob，单张 ≤300 KB。
- 导出文件带 `version` 与 `exportedAt`，导入时校验。

完整的无外挂架构、二维码载荷与排期见 `product/12-plan-audit-and-schedule.md`。

---

## 三、技术栈

| 层 | 选型 | 版本策略 | 理由 |
|---|---|---|---|
| 语言 | TypeScript | 5.x，`strict: true` | 规则引擎的输入输出必须类型化 |
| 前端框架 | React 18 | 18.x | 生态稳定，团队熟悉 |
| 构建 | Vite | 5.x 或 6.x | 快速冷启动，产物干净 |
| 路由 | react-router-dom | 6.x | 支持嵌套路由与懒加载 |
| 样式 | 原生 CSS + CSS 变量 + CSS Modules | — | 不引 UI 框架，保证视觉可控；避免 Tailwind 带来的类名噪音 |
| 服务端 | Hono + `@hono/node-server` | 4.x | 体积小、无动态 require，适合 esbuild 单文件打包；路由与中间件模型足够本项目使用 |
| 校验 | Zod | 3.x | 前端表单与服务端接口共用同一套 schema |
| 打包 | esbuild | 0.2x | 单文件产物，构建快 |
| 测试 | Vitest | 2.x | 与 Vite 同源，配置成本低 |
| 端到端 | Playwright | 1.x | 375px 移动端与关键流程验证 |
| 数据格式 | JSON + Markdown | — | 种子数据便于人工复核与 diff |
| 本地存储 | IndexedDB + localStorage | — | 无服务端数据库；图片存 Blob |
| 二维码 | `qrcode` | 1.x | 纯 JS，浏览器内生成 |
| 压缩 | `fflate` | 0.8.x | 二维码载荷压缩，体积小 |

> 为什么不用 Fastify：它本身没有原生依赖，但插件体系依赖运行时的动态加载，esbuild 打成单文件时容易出现告警与漏包，需要额外的 `external` 配置与冒烟验证。Hono 是纯 ESM、无动态 require，单文件打包更确定。若团队更熟悉 Fastify，也可替换，只需保证"单文件 + 运行时零 node_modules"这一条不变。

### 3.1 明确不引入

| 不引入 | 原因 |
|---|---|
| `node:sqlite` / `better-sqlite3` / `sql.js` | Node 20 不支持内置模块；原生模块有跨平台构建风险；本项目不需要服务端数据库 |
| `sharp` / `canvas` | 原生依赖，构建风险高。图片压缩放到浏览器端用 Canvas 完成 |
| 任何 UI 组件库（Ant Design、MUI、shadcn） | 会带来强烈的"通用后台"观感，与本项目要的"档案室"气质冲突 |
| 图表库（ECharts、Recharts） | 我们的图表是定制化的营养结构图，用 SVG 手写更可控、体积更小 |
| ORM / 迁移工具 | 没有服务端数据库，不需要 |
| 状态管理库（Redux、Zustand） | 路由级数据 + 少量全局状态（身份、忌口档案），用 Context 足够 |
| 任何后台任务队列 | 插件不允许独立 worker，本项目也不需要 |

### 3.2 目录结构（构建轮使用）

```
Food-Verified/
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── build.sh                     # 部署插件要求：POSIX sh
├── run.sh                       # 部署插件要求：POSIX sh，前台运行
├── src/
│   ├── client/
│   │   ├── main.tsx
│   │   ├── router.tsx
│   │   ├── pages/               # 用户端 / 商家端 / 复核台
│   │   ├── components/
│   │   ├── styles/              # tokens.css、base.css、排版
│   │   └── lib/                 # fetch 封装、格式化、剪贴板
│   └── server/
│       ├── index.ts             # 启动、端口、静态服务、SPA fallback
│       ├── routes/              # seed、evaluate、vision
│       ├── domain/              # 复用 shared/rule-engine
│       └── vision/              # provider 接口与三个实现
├── src/shared/                  # 服务端与前端共用的纯函数
│   ├── rule-engine/
│   ├── claim-parser/
│   ├── ingredient-parser/
│   ├── allergen/
│   └── qr-payload/              # 载荷编码/解码/校验
├── scripts/                     # 数据管道
│   ├── fetch-off.mjs
│   ├── parse-gb2760.mjs
│   ├── parse-standards.mjs
│   └── gen-demo-labels.mjs
├── data/
│   ├── standards/               # 标准条款（JSON，含 verification 字段）
│   ├── rules/                   # 声称规则
│   ├── additives/               # 添加剂词条
│   ├── allergens/               # 致敏物质映射
│   ├── products/                # 商品档案
│   └── community/               # 示例笔记与问答
├── tests/
│   ├── unit/                    # 规则边界、NRV、解析
│   └── e2e/                     # Playwright
└── docs/                        # 本目录
```

---

## 四、构建与部署

### 4.1 构建产物布局

```
dist/
├── server.mjs            # esbuild 打包后的单文件服务端（插件用）
├── client/               # Vite 构建产物（index.html + assets）
├── data/                 # 种子数据（JSON / Markdown）
└── run.sh                # 启动脚本
```

`build.sh` 的职责（POSIX sh）：

1. `npm ci --registry=https://registry.npmjs.org/`
2. `npm run build`（内部：`vite build` + `esbuild server`）
3. 清理 `dist`，只保留上述四项
4. `chmod 755 dist/run.sh`

`run.sh` 的职责：

```sh
#!/bin/sh
set -eu
exec node dist/server.mjs
```

服务端读取端口：

```ts
const port = Number(process.env.PORT ?? 8000)
await app.listen({ port, host: '0.0.0.0' })
```

### 4.2 部署前检查（对应插件文档的 Pre-deployment Artifact Validation）

| 检查项 | 通过标准 |
|---|---|
| 端口一致性 | `runtime.port` 与服务端实际监听端口相同；不读其它变量覆盖 |
| 绑定地址 | `0.0.0.0` |
| 启动路径 | `run.sh` 在前台执行，退出码透传 |
| 产物完整性 | `server.mjs`、`client/index.html`、`data/` 均存在 |
| 无原生模块 | `dist` 内无 `.node` 文件 |
| Node 20 兼容 | 不使用 `node:sqlite`、`node:test` 之外的 22+ API；`package.json` 的 `engines` 声明 `>=20 <21` |
| lockfile 源 | 所有 `resolved` 指向 `registry.npmjs.org` |
| 启动写入路径 | 所有写操作在 `${TMPDIR:-/tmp}` 下，且 `mkdir -p` 先行 |
| 无凭据 | 包内无 `.env`、无密钥；模型密钥只从环境变量读取 |
| 本地存储 | 首屏有"数据保存在本机"的说明；导出/导入可用 |
| 二维码 | A5 ≤1200 字符、5 cm ≤800 字符，两种尺寸实测可扫 |
| 体积 | `dist` 控制在 20 MiB 以内（不含种子数据）；种子数据控制在 20 MiB 以内 |

### 4.3 环境变量

| 变量 | 必需 | 说明 |
|---|---|---|
| `PORT` | 是 | 插件注入，服务端必须消费 |
| `VISION_PROVIDER` | 否 | `deepseek` / `zhipu` / `qwen` / `manual`，缺失为 `manual` |
| `DEEPSEEK_API_KEY` | 否 | DeepSeek 密钥；同时用于图片转录与 AI 答疑，缺失自动手动录入 |
| `BOOHEE_API_KEY` | 否 | 可选：构建期食物查询核对，**不进运行时主流程**（50 次/天） |
| `PUBLIC_BASE` | 否 | 用于生成公示页绝对链接 |

### 4.4 本地开发与生产的一致性

| 项 | 开发 | 生产 |
|---|---|---|
| 端口 | 5173（Vite）+ 8787（API） | 单一 `PORT` |
| 代理 | Vite `server.proxy` 转发 `/api` | 同源，无代理 |
| 数据 | 直接读 `data/` | 读 `dist/data/` |
| 运行态 | 浏览器 IndexedDB + localStorage | 同左；服务端不存用户数据 |
| 模型 | 可配置真实密钥或 `manual` 模式 | 同左，缺失即降级 |

---

## 五、性能与体积预算

| 指标 | 目标 | 说明 |
|---|---|---|
| 首屏 JS（gzip） | < 180 KB | 路由懒加载，图表用 SVG 手写 |
| 首屏 LCP | < 2.0 s（4G） | 首页不加载档案大图，图片走懒加载 |
| 单次识别请求 | < 12 s | 三张图压缩到长边 1600 px、JPEG 质量 0.82 |
| 规则引擎单次判定 | < 5 ms | 纯函数，无 IO |
| 档案检索 | < 50 ms | 内存索引 + 前缀匹配 |
| 冷启动 | < 1.5 s | 单文件服务端，种子数据预解析 |

图片处理放在浏览器端：`canvas` 缩放 + `toBlob`，避免服务端引入原生图像库。

---

## 六、备选与降级路径

| 场景 | 降级方案 |
|---|---|
| 模型 API 全部不可用 | 全站进入"手动录入模式"，功能不缺失，只少了转录加速；页面明确提示 |
| 部署平台网络无法访问某厂商 | 切换 `VisionProvider` 环境变量到另一家 |
| 产物过大导致部署失败 | 优先裁剪种子数据（档案图片改为引用占位图 + 文字档案），不裁剪功能 |
| 必须退回 StaticWeb | 只保留"档案浏览 + 规则说明 + 示例演示"，社区与商家闭环下线；**这是最后手段，会损失核心卖点** |

---

## 七、风险登记

| 编号 | 风险 | 影响 | 缓解 |
|---|---|---|---|
| T1 | 本机 Node 24 与运行时 Node 20 不一致 | 构建期正常、运行期报 `ERR_UNKNOWN_BUILTIN_MODULE` | CI/构建脚本显式 `engines`；本地用 nvm 切 20 做一次冒烟 |
| T2 | lockfile 混入国内镜像地址 | 远程构建拉包失败 | 提交前脚本扫描 `resolved` 域名 |
| T3 | 服务端依赖未打进单文件 | `MODULE_NOT_FOUND` | esbuild `bundle: true`，`platform: node`，冒烟时删除 `node_modules` 再启动 |
| T4 | 运行态写入路径不在 `TMPDIR` | `EROFS` / `EACCES` | 统一封装 `runtimePath()`，禁止散落 `fs.writeFile` |
| T5 | 静态资源未命中导致刷新 404 | 用户看到裸错误页 | SPA fallback + 404 页面重定向到首页 |
| T6 | 模型响应超时拖垮请求 | 识别页长时间空白 | 服务端 15 s 超时 + 前端骨架屏 + 明确失败文案 + 手动录入入口 |
| T7 | 种子数据过大 | 部署体积超限 | 图片只保留演示所需，其余用文字档案；构建时统计体积并设阈值告警 |
| T8 | 浏览器存储被清空 | 用户草稿、历史丢失 | 首屏说明"数据在本机"；导出/导入备份 |
| T9 | IndexedDB 容量不足 | 图片无法保存 | 压缩到 ≤300 KB/张；写入前 `storage.estimate()` 检查 |
| T10 | 二维码载荷过长 | 扫不出或识别慢 | 载荷代码化 + 裁剪规则 + 种子演示码兜底 |
| T11 | 用户误以为数据跨设备 | 换设备后找不到内容 | 页面明确"本机"；导出按钮常驻 |
| T12 | 部署域名变化 | 原域名的 localStorage/IndexedDB 不可见 | 固定复用同一个 Site；演示前导出备份 |

---

## 八、待确认事项

1. 部署环境对 `api.deepseek.com`（默认）以及智谱、阿里、火山域名的可达性未实测，构建第一周需做连通性探测；失败则全程手动录入，主线不受影响。
2. `runtime.port` 的具体取值需在首次部署时确认（默认按 8000 设计）。
3. 公示页分享卡片的标题：当前由静态 `meta` 提供，无法按商品动态生成；服务端虽可在 `/m` 注入 meta，但会引入"按 URL 渲染"的分支，先不做，按静态处理。
4. 二维码载荷的最终字段与压缩率需在第 8 天实测，目标 ≤1200 字符。
5. 浏览器本地存储的容量与清理策略需在 Safari / 微信内置浏览器各测一次。
