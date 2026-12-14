# 比赛提交材料包（submission/）

- **项目**：食安有据 / Food-Verified（TRAE 大学生创造力大赛 · 社会公益方向）
- **公网地址**：<https://food-verified.traesite.cn>（FunctionWeb · Site `Food-Verified` · 部署 ID `dep_6b20087ea36be4413755e55e`）
- **截图环境**：公网 URL、375×812×2 移动视口（`mobile` / `touch`）截图，2026-12-14 截取；第 15、16、17、18 张为 375×812 视图，其余为全页截图
- **截图数量**：18 张（`screenshots/01..18`），与 `qr-poster.png` 内容一致的第 12 张为二维码海报；第 14 张为食物统一速查，第 15 张为主动建议气泡（新视觉层级），第 16 张为小据 AI 个性化分析，第 17 张为小据自由对话面板（数据问答 + 今日缺口建议），第 18 张为点击悬浮球展开的快捷菜单

## 文件清单

| 文件 | 状态 | 说明 |
|---|---|---|
| `screenshots/01-entry.png` | 已生成 | 入口页：双主卡（我是消费者 → 进入用户页 / 我是商家）+ 分组功能台（6 组 46 项，可按分组筛选）+ 小据 |
| `screenshots/02-home.png` | 已生成 | 用户页 `/home`：身高体重两项指引、拍照录入大入口、带图商品档案、食物速查、分组身体与实用工具（5 组 40 项） |
| `screenshots/03-scan.png` | 已生成 | 拍照上传页：自动识别并填入提示、示例体验、手动录入入口 |
| `screenshots/04-scan-review-ai.png` | 已生成 | 上传真实标签图进入确认页会自动识别填入；摘要 + 手动修改默认收起 + 一键确认 |
| `screenshots/05-result.png` | 已生成 | 结果页 `/result?d=demo-1`：四态结论 + 条款依据 |
| `screenshots/06-products-archive.png` | 已生成 | `/products`：30 组用户提供 + 12 组示例，卡片带商品图与配料摘要 |
| `screenshots/07-product-detail-real.png` | 已生成 | 真实档案 `/products/arch-01`：食品图 / 标签图 / 原始营养表 |
| `screenshots/08-ask-ai.png` | 已生成 | `/ask`：AI 回答 + `[S#]` 引用 + 来源卡片 |
| `screenshots/09-claim-check.png` | 已生成 | 商家声称自查：四态 + 3 种替代表述 + 保留留痕 |
| `screenshots/10-merchant-workbench.png` | 已生成 | 商家工作台（示例店铺「青禾小铺」+ 示例产品） |
| `screenshots/11-public-page.png` | 已生成 | 公示页 `/m?d=demo-1`（扫码同源重判） |
| `screenshots/12-qr-poster.png` | 已生成 | 二维码海报（指向公网 `/m?d=demo-1`），与 `qr-poster.png` 相同 |
| `screenshots/13-chat-or-barcode.png` | 已生成 | `/scan/barcode`：Open Food Facts 单条条码查询结果 |
| `screenshots/14-food-search.png` | 已生成 | `/foods?q=番茄`：统一速查合并成分、GI 分级与嘌呤 |
| `screenshots/15-floating-tip.png` | 已生成 | 首屏右下角小据圆形悬浮球（可拖动）与自动弹出的主动建议气泡（头像+标题层级、虚线分隔、主次按钮；375×812 视图） |
| `screenshots/16-ai-analysis.png` | 已生成 | `/analysis` 小据 AI 实时解读卡（DeepSeek 生成、解读条目、行动按钮、换一版与追问输入，375×812 视图） |
| `screenshots/17-mascot-chat.png` | 已生成 | 小据自由对话面板：小据建议条、上下文状态条、今日缺口回答（引用本机汇总数据）、复制/朗读/重答、行动按钮与追问建议、快捷入口（375×812 视图） |
| `screenshots/18-mascot-menu.png` | 已生成 | 点击悬浮球展开的快捷菜单：AI 对话 / 换一条建议 / 拍照核验 / 食物库 / 今日分析（375×812 视图） |
| `qr-poster.png` | 已生成 | 1080×1440 二维码海报（奶油纸 / 苔绿 / 小据视觉） |
| `public-url.txt` | 已生成 | 公网地址 |
| `DATA-NOTES.md` | 已生成 | 数据来源、数量、OFF 署名、DeepSeek 边界、实测记录 |
| `DISCLAIMER.md` | 已生成 | 平台定位、对外固定文案与数据说明 |
| `DEMO-SCRIPT.md` | 已生成 | 2–3 分钟演示视频分镜（含画面、路径、旁白要点） |
| `README.md` | 本文件 | 清单与待本人完成事项 |

## 生成与校验命令

```bash
# 重新生成二维码海报（默认指向公网 /m?d=demo-1）
node scripts/make-submission-qr.mjs

# 用户提供档案数据校验（30 条 / 60 图 5.50 MB / 4 条声称 / manifest 24 文件 25 JSON）
node scripts/verify-archive-data.mjs

# 食物数据增强（GI 品类/子类/别名、嘌呤别名；可重复运行）
node scripts/enrich-food-data.mjs

# 代码门禁与构建（当前 14 个测试文件 142 项）
npm run check
npx vitest run
node scripts/verify.mjs
node scripts/audit-pages.mjs
npm run build
```

## 仍需本人完成的事项（不在本次自动化范围内）

1. **3 个关键任务 Session ID**：按赛事要求从 TRAE 会话记录中填写。
2. **作品帖发布与上传**：在赛事平台发布作品帖并上传本材料包（注意不要上传 `.env.local` 或 `食品分组.zip`）。
3. **演示视频录制**：按 `DEMO-SCRIPT.md` 录屏并配音/字幕；本包不包含自动录屏视频，也未伪造视频或 Session ID。

## 已确认的公开范围与数据说明

- 站点访问范围为「所有人可见」，便于评委直接打开公网地址核验。
- 30 组真实商品图片与商标归原权利人所有，仅用于本次比赛展示；页面统一带「用户提供」来源角标，并注明按用户提供的商品图与标签图转录。
- 12 组合成示例统一带「示例」角标与合成示例文案；Open Food Facts 结果统一带「OFF」角标与 ODbL 署名；商家自述字段标注「商家自述」。
- 本版新增：用户页商品档案带图展示、拍照自动识别填入与手动折叠、身高体重两项指引、成分/GI/嘌呤统一速查、右下角常驻小据 AI 实时气泡（DeepSeek 关闭思考），对外文案统一为正向参考平台口径。
- 二次优化新增：`/analysis` 小据 AI 个性化实时解读与追问（`/api/analyze`，DeepSeek 关闭思考，先本机即时解读再实时替换）、膳食纤维对照、今日饮食结构（餐次分布 / 主要能量与钠来源）、本周小结与纤维 100 g 份量建议；用户页今日饮食摘要与「AI 个性化分析」入口；悬浮小据接入今日饮食状态；关于页「AI 小据」能力说明。
- 三次优化新增：入口页「功能台」扩为 6 组 46 项（新增商家自查组与全部隐藏功能入口），用户页「身体与实用工具」扩为 5 组 40 项，分组可筛选并带用途提示；新增「我的收藏」页（`/favorites`）；工具台新增第 5 个工具「能量换算」并支持 `?tool=` 直达。
- 四次优化新增：小据 AI 助手全面升级——右下角圆形悬浮球（可按住自由拖动，位置保存在本机，气泡随位置自动避让）、自动主动建议气泡（换一条 / 收起 / 问小据）、自由对话面板（小据建议条、欢迎语、多轮对话、来源条目、行动按钮、追问建议、页面/角色化常用问题、新对话、历史本机保存 20 条、Esc/遮罩关闭）；新增 `/api/chat`（食物成分/GI/嘌呤 + 知识库 + 本机汇总数据，DeepSeek 关闭思考、输出校验与本地回退），支持食物数据问答、条款问答、个人饮食指导与多轮追问；主动建议与对话不依赖身体数据，未填身高体重时也可直接使用（身体数据仅让回答更贴合）；电脑端建议气泡放宽到 320px、手机端保持 268px；对话面板新增上下文状态条、消息级复制/朗读/重答、浏览器支持时的语音输入与按端底部快捷入口。三次优化新增：点击悬浮球展开快捷菜单（AI 对话 / 换一条建议 / 按端快捷入口）、主动建议气泡视觉层级重做、`/api/chat` 流式输出（NDJSON `delta` + 校验后的 `done`，前端逐字渲染）、面板/菜单/气泡/遮罩进出场动效与 `prefers-reduced-motion` 降级。
