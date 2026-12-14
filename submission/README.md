# 比赛提交材料包（submission/）

- **项目**：食安有据 / Food-Verified（TRAE 大学生创造力大赛 · 社会公益方向）
- **公网地址**：<https://37ppa85zi4ng15c96r6.traesite.cn>（FunctionWeb · Site `Food-Verified` · 部署 ID `dep_6b1fdc5bfff6179d5731cc9d`）
- **截图环境**：公网 URL、375×812×2 移动视口（`mobile` / `touch`）全页截图，2026-12-14 截取
- **截图数量**：13 张（`screenshots/01..13`），与 `qr-poster.png` 内容一致的第 12 张为二维码海报

## 文件清单

| 文件 | 状态 | 说明 |
|---|---|---|
| `screenshots/01-entry.png` | 已生成 | 入口页：双主卡 + 功能台 + 小据 |
| `screenshots/02-home.png` | 已生成 | 消费者首页 |
| `screenshots/03-scan.png` | 已生成 | 拍照 / 手动 / 示例体验入口 |
| `screenshots/04-scan-review-ai.png` | 已生成 | 上传真实标签图 → “识别并填入”预填与置信度标注、原图高亮 |
| `screenshots/05-result.png` | 已生成 | 结果页 `/result?d=demo-1`：四态结论 + 条款依据 |
| `screenshots/06-products-archive.png` | 已生成 | `/products`：30 组用户提供 + 12 组示例与来源角标 |
| `screenshots/07-product-detail-real.png` | 已生成 | 真实档案 `/products/arch-01`：食品图 / 标签图 / 原始营养表 |
| `screenshots/08-ask-ai.png` | 已生成 | `/ask`：AI 回答 + `[S#]` 引用 + 来源卡片 |
| `screenshots/09-claim-check.png` | 已生成 | 商家声称自查：四态 + 3 种替代表述 + 保留留痕 |
| `screenshots/10-merchant-workbench.png` | 已生成 | 商家工作台（示例店铺「青禾小铺」+ 示例产品） |
| `screenshots/11-public-page.png` | 已生成 | 公示页 `/m?d=demo-1`（扫码同源重判） |
| `screenshots/12-qr-poster.png` | 已生成 | 二维码海报（指向公网 `/m?d=demo-1`），与 `qr-poster.png` 相同 |
| `screenshots/13-chat-or-barcode.png` | 已生成 | `/scan/barcode`：Open Food Facts 单条条码查询结果 |
| `qr-poster.png` | 已生成 | 1080×1440 二维码海报（奶油纸 / 苔绿 / 小据视觉） |
| `public-url.txt` | 已生成 | 公网地址 |
| `DATA-NOTES.md` | 已生成 | 数据来源、数量、OFF 署名、DeepSeek 边界、实测记录 |
| `DISCLAIMER.md` | 已生成 | 固定免责文案与产品边界 |
| `DEMO-SCRIPT.md` | 已生成 | 2–3 分钟演示视频分镜（含画面、路径、旁白要点） |
| `README.md` | 本文件 | 清单与待本人完成事项 |

## 生成与校验命令

```bash
# 重新生成二维码海报（默认指向公网 /m?d=demo-1）
node scripts/make-submission-qr.mjs

# 用户提供档案数据校验（30 条 / 60 图 5.50 MB / 4 条声称 / manifest 24 文件 25 JSON）
node scripts/verify-archive-data.mjs

# 代码门禁与构建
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
- 30 组真实商品图片与商标归原权利人所有，仅用于本次比赛展示；页面统一带「用户提供」来源角标，并注明「按图转录、未做检测、待复核」。
- 12 组合成示例统一带「示例」角标与固定文案；Open Food Facts 结果统一带「OFF」角标与 ODbL 署名；商家自述字段标注「商家自述，平台未核验」。
