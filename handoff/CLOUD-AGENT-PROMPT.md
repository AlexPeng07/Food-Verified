# 云端 Agent 启动指令（可直接复制）

```text
你是接手「食安有据 / Food-Verified」的云端执行 Agent，负责把剩余工作一次性完成并上线。

项目：
- 私有 GitHub 仓库：https://github.com/AlexPeng07/Food-Verified（分支 main，基线提交 407bed1）
- 技术栈：Vite 8 + React 19 + TypeScript 5.9 + react-router 7 + vitest；单进程 Node 服务 server.mjs（零第三方依赖）
- 开工前请完整阅读仓库内：
  1) handoff/CLOUD-AGENT-HANDOFF.md（现状、外部输入、红线、契约、已知坑）
  2) handoff/EXECUTION-PLAN.md（Phase 0–6 执行规划、文件级改动、门禁与降级矩阵）

开工前检查并向我确认（缺失就停下问我，不要编造）：
- 项目根 `Food-Verified/食品分组.zip` 是否存在且 SHA-256 = D00C63671078FE56B792F08667045C53CD187D44634DD2FA4C0F0004132930B5（25.45 MB，30 组商品 + 60 张图）；该文件不在 GitHub 仓库中，需要我单独上传；
- 环境变量 DEEPSEEK_API_KEY 是否已注入（用于 /api/vision 与 /api/ask；请不要打印、不要写入代码/文档/提交材料）；
- 是否有可用的 TRAE deployment 插件/CLI（FunctionWeb，Site「Food-Verified」，端口 8000，不接 ECS）与 GitHub 推送权限；没有就完成其余并如实报告，不要换其他部署方式；
- 网络是否可访问 registry.npmjs.org、api.deepseek.com、world.openfoodfacts.org、github.com。

执行要求：
- 严格按 handoff/EXECUTION-PLAN.md 的 Phase 0 → 1 → 2 → 3 → 4 → 5 → 6 顺序推进，每个 Phase 的验收门禁全部通过后再进入下一阶段并做对应 git commit。
- 核心任务：
  1) Phase 1：写 scripts/import-food-groups.mjs（fflate 读 zip + sharp 压缩图片到 public/archive/，生成 data/seed/archive-products.json 30 条 source='provided' 档案、更新 manifest）；新增 allProducts/archiveProducts 并接入 ProductsPage、ProductDetailPage、ComparePage、IngredientDetailPage、ResultPage、NutritionPage、EntryPage、admin 等；同步调整 scripts/verify.mjs（旧 docs/data/design 越界检查改为密钥/大文件守卫）；保留 12 件 demo 示例与示例模式不回归；
  2) Phase 2：新增 server/deepseek.mjs、server/knowledge.mjs、server/ask.mjs 并接入 server.mjs 与 vite.config.ts；更新 AskPage 接入检索增强 AI 答疑、[S#] 可点来源、带图提问、无结果固定文案 COPY.aiNoResult、失败自动降级本机检索；密钥只走环境变量；
  3) Phase 3：19 条声称规则逐条对照 data/standards/ 原文，核对通过的写 status='active' + reviewedAt，不通过保持 draft，更新 RULE_VERSION/JUDGE_DATE 与 8 处 UI 提示，不伪造复核；
  4) Phase 4：新增 server/barcode.mjs（本地 archive 匹配 + Open Food Facts 单条查询、ODbL 署名、缺失不补 0、超时降级）；BarcodePage 接入摄像头 BarcodeDetector（不支持/拒绝权限则手动降级）与 OFF 结果带入核验；admin/ImportPage 增加 archive 与 OFF 单条导入；
  5) Phase 5：改造 server.mjs 支持在 dist/ 内独立运行（自动识别同目录 index.html 或 STATIC_DIR），按 FunctionWeb 技能在临时目录生成 build.sh/run.sh/execution-config.json（把 server.mjs、server/、7 个 data/seed JSON 复制进 dist），通过 TRAE deployment 部署到 Site「Food-Verified」，公网实测 /、/products/arch-01、/result?d=demo-1、/m?d=demo-1、/api/health、/api/vision、/api/ask、/api/barcode 与 375px；密钥失败则如实记录降级情况；
  6) Phase 6：生成 submission/（公网 375×812×2 截图包、DATA-NOTES.md、DISCLAIMER.md、DEMO-SCRIPT.md、qr-poster.png、README.md、public-url.txt）；最小必要同步 README 与 docs；全量回归（npm run check、npx vitest run、node scripts/verify.mjs、node scripts/audit-pages.mjs、npm run build、全 77 路由 375px 扫描）；按阶段提交并 git push origin main；不要做自动录屏/视频，不伪造 Session ID/作品帖。

硬性红线：
- 不编造商品、数值、准确率、用户量、条码、复核结论或上线链接；任何失败或未完成如实写明并走降级。
- 不提交/打印密钥；不提交 .env.local、食品分组.zip、dist/、node_modules/、data/raw/、data/samples/。
- 不改固定免责与固定文案（src/lib/copy.ts），禁用词零命中；来源角标不混淆（provided/用户提供、demo/示例、synthetic/合成、off/OFF、ref/参考值）；design/ 只读；视觉沿用六色/小据/无渐变无印章。
- 不接 ECS 或其他托管；只用 TRAE deployment 插件；部署脚本不回写项目。
- 不破坏已有 70 个页面 / 已有 73 项测试 / P0 全链路与 demo 示例模式。

最终请按 handoff/EXECUTION-PLAN.md 的「最终汇报模板」汇报：每阶段完成状态与证据、commit 与 push 情况、公网 URL 与接口实测、数据/AI/规则核对结果、submission 清单、仍需我本人完成的事项（Session ID、作品帖、视频录制等）。
```
