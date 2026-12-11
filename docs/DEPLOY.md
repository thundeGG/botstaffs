# BotStaff 部署指南（bot.revis.cn）

工作流：**本地开发验证 → push GitHub → 服务器拉取 → 一键部署**。

## 服务器要求

- Linux（腾讯云 175.24.230.176 即可）
- Node.js **≥ 22.5**（建议 24 LTS；站点用内置 `node:sqlite`，无需编译原生依赖）
- `unzip`、`git`、`pm2`（`npm i -g pm2`）、nginx
- 域名 `bot.revis.cn` A 记录已指向服务器（已确认解析生效）

## 首次部署（服务器上执行）

```bash
# 1. 拉代码
git clone https://github.com/thundeGG/botstaffs.git
cd botstaffs

# 2. 配置环境变量
cp site/.env.example site/.env.local
# 编辑 site/.env.local：
#   GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET  ← GitHub OAuth App
#   AUTH_SECRET                              ← openssl rand -hex 32

# 3. 一键部署
bash scripts/deploy.sh

# 4. nginx 反代 + TLS
sudo cp docs/nginx-botstaff.conf /etc/nginx/conf.d/botstaff.conf
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d bot.revis.cn   # 自动 HTTPS
```

### GitHub OAuth App（登录必需）

github.com/settings/developers → New OAuth App：
- Homepage URL: `https://bot.revis.cn`
- Authorization callback URL: `https://bot.revis.cn/api/auth/callback`

把 Client ID / Secret 填进 `site/.env.local`。

## 日常更新（本地 push 之后，服务器上执行）

```bash
cd botstaffs && bash scripts/deploy.sh
```

脚本做：`git pull --ff-only` → 环境检查 → `npm ci` → 构建 → pm2 重启。

## 自动部署（GitHub push 通知，不轮询）

用 GitHub Webhook 触发：push（含 PR 合并）到 `main` 后，GitHub 立即请求服务器上的
`/api/deploy-webhook`，服务器校验签名后在后台执行 `scripts/auto-deploy.sh`
（拉取 → 构建 → pm2 重启）。

一次性配置：

1. 服务器上生成 secret，写入 `site/.env.local` 并重启：

   ```bash
   cd botstaffs/site
   SECRET=$(openssl rand -hex 32)
   printf '\nDEPLOY_WEBHOOK_SECRET=%s\n' "$SECRET" >> .env.local
   echo "$SECRET"
   pm2 restart botstaff
   ```

2. GitHub 仓库 → Settings → Webhooks → Add webhook：
   - Payload URL: `https://bot.revis.cn:8443/api/deploy-webhook`
   - Content type: `application/json`
   - Secret: 第 1 步打印的值
   - SSL verification: Enable
   - Which events: **Just the push event**

3. 验证：在 GitHub webhook 的 Recent Deliveries 里 Redeliver 一次，或直接 push 一个提交。
   - GitHub 应显示 `202`
   - 服务器日志：`tail -f site/data/auto-deploy.log`
   - 已部署版本：`cat site/data/deployed-rev`

说明：

- 只处理 `refs/heads/main` 的 push；其他分支和事件返回 202 并忽略。
- 签名校验 `X-Hub-Signature-256`（HMAC-SHA256 + `DEPLOY_WEBHOOK_SECRET`）。
- 部署进程以 detached 方式运行，Webhook 立即返回，pm2 重启不会中断部署进程。
- 同一版本部署成功后记录在 `site/data/deployed-rev`，GitHub 重复投递不会重复构建。
- 首次必须先手动 `bash scripts/deploy.sh`，把包含 webhook 路由的版本部署上去。
- 部署失败会记录 `site/data/auto-deploy-attempt`，30 分钟内不重试；日志见 `auto-deploy.log`。
- 服务器需要能访问 GitHub 和 npm registry。如果 GitHub 投递失败，可在
  Recent Deliveries 里 Redeliver。
- 自动部署会在后台重建并重启 pm2，管理端「发布上架」触发的重建可能与当前请求重叠，
  请求偶发中断属正常，刷新页面即可。

## 数据与备份

- SQLite 库与上传包在 `site/data/`（已 gitignore，**拉取更新不会覆盖**）
- 备份：`tar czf botstaff-data-$(date +%F).tar.gz site/data`
- 表：install_events（去重安装）、hire_events（聘请点击）、ratings（评分）、submissions（待审核上传）

## 待审核上传的发布

`/submit` 上传的包落在 `site/data/uploads/`，状态 pending。服务器上（需 `gh auth login` 一次）：

```bash
node scripts/publish-submission.mjs --list          # 看待审核清单
node scripts/publish-submission.mjs <slug> <version> # 审核通过后发布
```

脚本做：sha256 复核 → 建 GitHub Release → 更新 bots/index.json 并 push → 标记 published。
发布后市场首页/详情/安装命令即刻生效（索引随 git pull 到位）。

**网页审核台**：管理员（默认 thundeGG，可用环境变量 `ADMIN_LOGINS` 逗号分隔多人）登录后访问 `/admin`，
待审列表一键「发布上架 / 驳回」，后台调用同一发布脚本（服务器需 gh 已登录 + git push 权限）。

页面右上角的「管理员名单」入口只对超级管理员显示（默认 `zhangleidev`，可用
`SUPER_ADMIN_LOGINS` 覆盖），点击进入 `/admin/users` 维护名单：

- 数据库名单存在 SQLite `admins` 表，添加/移除即时生效，GitHub 登录按此名单放行。
- 环境变量 `ADMIN_LOGINS` / `ADMIN_USER` 中的管理员在页面里只读，不能移除。
- 普通管理员看不到入口，直接请求 `/api/admin/users` 也会返回 403。
- 超级管理员默认同时拥有审核台权限，不受 `ADMIN_LOGINS` 限制。

## 排障

- `pm2 logs botstaff` 看运行日志
- 登录 503 → `.env.local` 缺 GITHUB_CLIENT_ID
- 安装上报：CLI 默认上报 `https://bot.revis.cn:8443/api/install`（站点实际端口）。
  端口或域名变化时用 `BOTSTAFFS_REPORT_URL` 覆盖；上报是尽力而为，失败不会让安装失败，
  但排行榜不会加数。
- 排行榜不更新：先确认安装上报能到 `/api/install`，再看 `site/data/botstaffs.db` 的
  `install_events` 是否有新记录（同一设备同一 Bot 24 小时只计 1 次）。
- 评分/上传 401 → 未登录或 AUTH_SECRET 变更导致旧会话失效
- 安装统计指纹依赖 nginx 传 `X-Forwarded-For`（配置已含）