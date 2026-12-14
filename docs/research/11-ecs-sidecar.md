# ECS 外挂方案（已否决，仅作备选）

> **状态：2026-12-13 已否决。**
> 产品负责人决定不使用 ECS 外挂，改为"纯插件 + 浏览器本地存储 + 二维码内嵌数据"。
> 本文件保留全部实测数据与部署步骤，作为未来需要真正跨设备共享时的备选方案；**不再作为当前构建依据**。
> 当前数据与部署方案见 `product/12-plan-audit-and-schedule.md`。

本文件基于 2026-12-13 对四台服务器的只读实测，给出"部署走 TRAE deployment 插件 + 数据落本机 ECS"的具体方案。

---

## 一、实测现状

### 1.1 8.140.31.3（曾计划作为外挂宿主，已否决）

| 项 | 实测值 |
|---|---|
| 角色 | 生产：personal_web + elderly-api（PM2） |
| 规格 | 2C / 1.6 GB / 40 GB（阿里云 ecs.e-c1m1.large） |
| 内存 | total 1608 MB，used 484 MB，available **931 MB**，swap 2047 MB（已用 200 MB） |
| 磁盘 | 40 GB，已用 12 GB，可用 **26 GB**，inode 使用 8% |
| Node | 系统 `v20.20.2`；另有 `/opt/node24`（**24.22.2，已实测 `node:sqlite` 可建表写入**） |
| nginx | 1.18.0，80/443 监听；`sites-enabled`：personal-web / elderly / hosted |
| 端口 | 3000 personal-web，3001 elderly-api，**3002 空闲** |
| PM2 | 2 个应用，内存 78.6 MB + 134.2 MB |
| SQLite | `/usr/bin/sqlite3` 已安装；personal_web 与 elderly 均在用 SQLite（低 IOPS 盘上已验证可用） |
| 证书 | `/etc/nginx/ssl/fullchain.pem`，SAN 仅 `pengyuming.com.cn`、`www`、`elderly`；有效期至 2027-03-12 |
| 续期 | `~/.acme.sh` + cron（每天 03:32 检查）；80 端口已留 `/.well-known/acme-challenge/` |
| 默认站点 | IP 直连 80/443 返回 444，防 IP 暴露 |
| 备份 | `/opt/backups/db-backup.sh` 每天 03:00 用 `sqlite3 .backup` 备份两个库，保留 7 天 |

**判断**：931 MB 可用内存足够跑一个 80–120 MB 的 Node 服务 + SQLite；26 GB 磁盘足够存几千张压缩图；已有 SQLite 备份与 nginx 反代范式可直接复用。

### 1.2 182.92.245.218

| 项 | 实测值 |
|---|---|
| 角色 | 生产：siyu 竞赛平台（3 个 Docker 容器，含 Postgres） |
| 内存 | total 1612 MB，used 789 MB，available **823 MB**，swap 4 GB |
| 磁盘 | 40 GB，可用 24 GB |
| 运行时 | 宿主机未安装 node（`node -v` 无输出），只有容器内运行时 |
| 端口 | 容器映射到 127.0.0.1:3000、127.0.0.1:8300；Postgres 仅容器网络 5432 |

**判断**：有现成 Postgres，但宿主更忙、无 Node、容器与 nginx 配置更复杂。除非要做多实例，否则不作为首选。

### 1.3 其余两台

- 39.96.201.114：siyu CI runner + 股票分析 DSA，CI 任务会周期性吃满资源，不适合放常驻服务。
- 121.199.169.116：personal_web CI runner，仅密码认证，本次未登录检查；同样不适合。

---

## 二、为什么需要外挂

TRAE deployment 插件的 FunctionWeb 契约有三条硬限制：

1. 打包文件只读，运行态只能写 `TMPDIR`；
2. 实例重启、替换、重新部署后临时目录清空；
3. 不允许部署期数据库迁移。

后果：社区笔记、问答、商家草稿、用户反馈、上传图片都会在实例重建后丢失。对一个要连续展示多天、还要被评委反复扫码的作品，这是不可接受的。

外挂解决三件事：

- **持久化**：SQLite 落盘，重启不丢；
- **图片存储**：上传的包装照片存 ECS 磁盘，由 nginx 直出；
- **可运维**：能备份、能导出、能在插件故障时提供备用入口。

---

## 三、三种拓扑

| 拓扑 | 组成 | 优点 | 缺点 | 结论 |
|---|---|---|---|---|
| A 纯插件 | 只有 FunctionWeb | 部署最简单，单点 | 重启丢数据，社区与商家闭环形同虚设 | 仅作降级 |
| B 插件 + 外挂 | FunctionWeb 主站 + ECS 数据 API | 公网入口稳定，数据持久，职责清晰 | 多一个服务要维护，跨域与鉴权要处理 | 备选（本版否决） |
| C 全量 ECS | ECS 上跑完整应用，插件只做镜像 | 完全可控，可持久化 | 违背"基于插件部署"的要求；ECS 单点故障风险自担 | 作为备用镜像（P2） |

### 3.1 备选拓扑（本版不采用）

```
评委 / 用户
     │ HTTPS
     ▼
TRAE FunctionWeb（主站，官方提交链接）
  ├─ 静态资源 + SPA
  ├─ 规则引擎（只读种子）
  └─ /api/* ──▶ 有 SIDECAR_BASE 时转发到外挂；否则走内存降级
                     │ HTTPS + Bearer Token
                     ▼
            ECS 8.140.31.3:3002（仅本机监听）
              ├─ Hono / Node 24
              ├─ SQLite（node:sqlite 内置模块，无原生依赖）
              ├─ uploads/（nginx 直出 /uploads/）
              └─ 每日 .backup 快照
                     ▲
                     │ 反向代理 + 证书
            food-api.pengyuming.com.cn
```

---

## 四、外挂服务规格

### 4.1 技术选型

| 项 | 选择 | 理由 |
|---|---|---|
| 运行时 | `/opt/node24/bin/node`（24.22.2） | ECS 已有；可用内置 `node:sqlite`，免原生模块编译 |
| 框架 | Hono | 体积极小、无动态 require、与主站代码可复用 |
| 数据库 | SQLite（WAL 模式） | 数据量小；该机已验证 SQLite 可用；备份简单 |
| 上传 | 磁盘 + nginx 静态 | 不把二进制塞进数据库 |
| 进程管理 | PM2（与现有两应用一致） | 已有运维习惯与开机自启 |
| 端口 | 127.0.0.1:3002 | 实测空闲；只监听本机，不暴露公网 |

> 注意：主站运行在 Node 20（插件契约），不能使用 `node:sqlite`。所以数据库代码只存在于外挂，主站通过 HTTP 访问；两边共享的是领域逻辑与类型，不是数据库驱动。

### 4.2 接口契约

| 方法 | 路径 | 用途 | 鉴权 |
|---|---|---|---|
| GET | `/health` | 健康检查 | 无 |
| GET | `/v1/products?query=&limit=` | 查询档案 | Token |
| GET | `/v1/products/:id` | 档案详情 | Token |
| POST | `/v1/notes` | 新增核验笔记 | Token + 限流 |
| GET | `/v1/notes?productId=` | 笔记列表 | Token |
| POST | `/v1/questions` | 提问 | Token + 限流 |
| POST | `/v1/answers` | 回答（商家/用户） | Token + 限流 |
| POST | `/v1/feedback` | 结论纠错 | Token + 限流 |
| GET | `/v1/feedback?status=` | 反馈队列 | Token |
| POST | `/v1/merchant/products` | 商家建档草稿 | Token |
| PUT | `/v1/merchant/products/:id` | 更新草稿 | Token |
| GET | `/v1/merchant/products?owner=` | 商家产品列表 | Token |
| POST | `/v1/uploads` | 上传图片 | Token + 大小/类型限制 |
| GET | `/v1/export` | 导出运行态快照 | Token |
| GET | `/v1/stats` | 计数（笔记/问答/反馈） | Token |

统一返回：`{ ok: true, data }` 或 `{ ok: false, error: { code, message } }`。

### 4.3 数据表（最小集）

```
businesses(id, visitor_id, recovery_code, nickname, store_name, category, created_at)
notes(id, product_id, author_nick, author_visitor, body, images_json, created_at, status)
questions(id, product_id, author_nick, author_visitor, body, created_at, status)
answers(id, question_id, author_nick, author_type, body, created_at, status)
feedback(id, target_type, target_id, reason, body, contact, created_at, status, resolution)
merchant_products(id, business_id, name, spec, payload_json, status, updated_at)
uploads(id, owner_visitor, filename, mime, bytes, sha256, created_at)
events(id, type, payload_json, created_at)   -- 审计与限流
```

索引：`notes(product_id, created_at)`、`feedback(status, created_at)`、`businesses(recovery_code)`、`merchant_products(business_id)`。

### 4.4 鉴权与限流

- `SIDECAR_TOKEN`：32 字节随机串，只存在插件环境变量与外挂 `.env`，不进仓库。
- 所有 `/v1/*` 校验 `Authorization: Bearer <token>`；`/health` 除外。
- CORS 白名单：插件分配的域名 + `http://localhost:5173`；不使用 `*`。
- 限流：按 `visitorId` 与 IP 双维度，写接口 10 次/分钟，读接口 120 次/分钟；超限返回 429。
- 上传：单文件 ≤4 MB，只接受 `image/jpeg|png|webp`；服务端校验魔数，重命名存储，禁止路径穿越。
- 不收集手机号、身份证、精确地址；昵称与自述信息由用户主动填写。

### 4.5 nginx 配置要点

```nginx
server {
    listen 443 ssl http2;
    server_name food-api.pengyuming.com.cn;

    ssl_certificate     /etc/nginx/ssl/food-api/fullchain.pem;
    ssl_certificate_key /etc/nginx/ssl/food-api/key.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    client_max_body_size 5m;
    add_header X-Content-Type-Options nosniff;

    location /uploads/ {
        alias /opt/food-verified/uploads/;
        expires 7d;
        add_header Cache-Control "public, max-age=604800";
    }

    location / {
        proxy_pass http://127.0.0.1:3002;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
    }
}
```

- 证书：用 `acme.sh` 以 webroot `/var/www/acme` 签发 `food-api.pengyuming.com.cn`，复用 80 端口现有 challenge 路径；不要覆盖 `personal-web.conf` 里的 `listen ... http2` 老语法。
- DNS：需要新增 A 记录 `food-api.pengyuming.com.cn → 8.140.31.3`（用户操作）。
- 不新开公网端口；3002 只绑 `127.0.0.1`。

---

## 五、部署步骤（构建期执行）

| 步骤 | 命令/动作 | 验收 |
|---|---|---|
| 1 | 创建 `/opt/food-verified/{app,data,uploads,logs}` | 目录与属主正确 |
| 2 | 上传 sidecar 构建产物（单文件或含 node_modules） | `node --check` 通过 |
| 3 | 写入 `.env`（TOKEN、DB 路径、上传目录、CORS 白名单） | 权限 600 |
| 4 | `pm2 start app/server.mjs --name food-api --interpreter /opt/node24/bin/node` | `pm2 list` online |
| 5 | `curl 127.0.0.1:3002/health` | 返回 ok |
| 6 | 新增 nginx server 块并 `nginx -t && systemctl reload nginx` | 配置无告警 |
| 7 | 签发证书并验证 | `openssl s_client` 显示正确 SAN |
| 8 | 从插件域名调用 `/health` | 跨域与证书均通过 |
| 9 | 写一条笔记、上传一张图、读回 | 数据落库、图片可访问 |
| 10 | 重启 PM2 后再读 | 数据仍在 |
| 11 | 执行一次备份并恢复到临时库 | 备份可用 |

**回滚**：`pm2 delete food-api`、移除 nginx server 块并 reload；插件侧删除 `SIDECAR_BASE` 即回到内存模式。

---

## 六、备份与恢复

扩展现有 `/opt/backups/db-backup.sh`，追加：

```bash
if [ -f /opt/food-verified/data/app.db ]; then
  sqlite3 /opt/food-verified/data/app.db ".backup '$BACKUP_DIR/food-$TODAY.db'"
  gzip -f "$BACKUP_DIR/food-$TODAY.db"
  echo "[$(date '+%F %T')] food-verified 备份完成: food-$TODAY.db.gz"
fi
```

- 保留 7 天，与现有策略一致。
- 上传图片单独打包：`tar czf /opt/backups/food-uploads-$TODAY.tar.gz /opt/food-verified/uploads`，每周一次。
- 恢复演练：`gunzip -c food-YYYY-MM-DD.db.gz > /tmp/restore.db && sqlite3 /tmp/restore.db "select count(*) from notes"`。

---

## 七、资源预算与风险

| 项 | 预算 | 说明 |
|---|---|---|
| 常驻内存 | 80–120 MB | Node 24 + Hono + SQLite |
| 磁盘 | 数据库 <200 MB；图片 <1 GB | 26 GB 可用，充足 |
| IOPS | 写操作低频（笔记/反馈） | 该机 4k 随机写约 6.3–6.9 MB/s，足够 |
| 启动时间 | <1 s | 单文件服务 |

| 风险 | 影响 | 缓解 |
|---|---|---|
| 与 personal_web 抢内存 | 触发 OOM | PM2 `max_memory_restart: 300M`；监控 available |
| 低 IOPS 写入抖动 | 写接口偶发变慢 | WAL + 批量提交；写接口超时 5 s |
| 证书签发失败 | 插件无法访问外挂 | 先复用现有域名路径方案；失败则回落内存模式 |
| DNS 未生效 | 同上 | 演示前 24 小时完成解析 |
| 插件出网受限 | 无法访问外挂 | 构建期先做连通性测试；失败则切换全量 ECS 镜像 |
| 外挂单点 | 数据不可用 | 每日备份；演示前导出快照；可选 P2 在 182 做只读镜像 |

---

## 八、与插件的关系

### 8.1 插件侧可用性实测（2026-12-13）

- `trae-deploy check` 返回 `status: ok`：凭证有效、网络已检查、项目已配置、站点列表可读。
- `sites list` 返回 0 条：当前项目还没有创建过站点，首次部署需要新建。
- 结论：部署通道可用；插件能否访问外挂域名仍需首次部署后实测。

### 8.2 职责边界

- 插件部署仍是**唯一官方提交入口**；外挂不对外宣传为独立站点。
- 外挂只提供数据与图片，不提供页面，避免"两个产品"的观感。
- 若评委问到"数据存哪"，回答："页面在 TRAE 部署环境，业务数据在本机 ECS 的 SQLite，每日备份。"这是可验证的工程事实，不是包装。

---

## 九、待确认

1. `food-api.pengyuming.com.cn` 的 DNS A 记录由谁添加、何时生效。
2. 是否接受为子域新签一张证书（现有证书 SAN 不含该域名）。
3. 是否需要在 182.92 上做只读镜像（P2，会增加运维复杂度）。
4. 上传图片是否允许公网直接访问（当前方案为公开 URL，需确认无隐私内容）。

> 部署完成后，按 `F:\AllProjects\infra-servers-and-ci.md` 的约定，在文末"变更记录"追加一条（只追加、不改历史），写明：新增 `food-api` 服务、端口 3002、数据库路径、备份位置、回滚方式。
