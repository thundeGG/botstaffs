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
#   EVENTS_NOTIFY_SECRET                     ← 站点与提炼脚本共用的随机值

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
- 表：install_events（去重安装）、hire_events（聘请点击）、ratings（评分）、submissions（待审核上传）、
  comments（粉丝留言）、proposals / proposal_votes（共建提案与应援）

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

## 夜间提炼

每个 Bot 详情页的「共建提案」来自粉丝留言：每晚把前一天（东八区）的留言交给大模型，提炼成最多 5 条优化建议，
写入 SQLite 的 `proposals` 表（作者在页面上采纳 / 搁置，粉丝可以应援）。

脚本需要三个环境变量（OpenAI 兼容接口），不读 dotenv，也不要把 key 写进仓库：

- `LLM_BASE_URL`：如 `http://127.0.0.1:3425/v1`（脚本会请求 `${LLM_BASE_URL}/chat/completions`）
- `LLM_API_KEY`
- `LLM_MODEL`
- `EVENTS_NOTIFY_SECRET`：站点与提炼脚本共用的通知密钥；仅通过环境变量配置
- `EVENTS_NOTIFY_URL`：提炼脚本侧的通知地址，默认建议为 `https://bot.revis.cn:8443/api/events/notify`

详情页 SSE 需要反向代理不缓冲响应；Caddy 可使用 `flush_interval -1`（或确认默认流式）。站点按单实例运行（如 pm2 单进程），多实例间 SSE 事件不会跨进程同步。

可选：`BOTSTAFFS_DB` 指定库文件，默认是仓库内的 `site/data/botstaffs.db`（按脚本位置解析，与当前目录无关）。

建议把三个变量写进一个只有部署用户可读的文件（如 `~/.botstaff-llm.env`，每行 `export KEY=value`，`chmod 600`），
crontab 里先 source 再运行。凌晨 1 点提炼「前一天」的留言，需要显式传昨天的日期。

cron 的 PATH 很短，通常找不到 nvm / 自装的 node，所以 crontab 里要写 **node 的绝对路径**。
在服务器上先查出来：`command -v node`，把结果填进下面的 `/usr/local/bin/node`（以你查到的为准）：

```cron
0 1 * * * . ~/.botstaff-llm.env && cd /path/to/botstaffs && /usr/local/bin/node scripts/extract-proposals.mjs --day "$(TZ=Asia/Shanghai date -d yesterday +\%F)" >> site/data/extract.log 2>&1
```

（macOS 的 `date` 没有 `-d`，改用 `date -v-1d +\%F`。）不带 `--day` 时处理的是「今天」，凌晨跑会几乎没有留言。
也可以把 crontab 改到每天 23:50 运行，此时默认的「今天」就是当天。cron 里 `%` 要写成 `\%`。
升级 node 或换 nvm 版本后记得回来更新这个绝对路径。

```bash
node scripts/extract-proposals.mjs --help                        # 用法
node scripts/extract-proposals.mjs --day 2026-12-13 --dry-run    # 只看结果，不写库
node scripts/extract-proposals.mjs --slug dr-eggbot --min-comments 1
node scripts/extract-proposals.mjs --day 2026-12-13 --slug pony --force  # 明知会多出近义提案时才用
```

- **已结束的一天，只有在该日结束之后写入的提案才算已提炼**：夜里 cron 跑过之后再手动跑同一天会跳过（日志
  `已有提案，跳过（--force 可重跑）`），不再调用模型。白天手动跑出的部分结果**不算**已提炼，凌晨的补跑仍会
  把完整一天重新提炼一遍，代价是可能多出措辞相近的重复提案 —— 唯一索引只挡得住标题完全相同的。
- **还没结束的一天（进行中的「今天」）不受这条限制**，可以反复补跑；同样可能多出换了说法的近义提案。
- `--force` 会无视上面的判断重跑一个已结束、且当日结束后已有提案的日子。`(slug, day, title)` 唯一索引只挡得住
  **标题完全相同**的提案，真实模型第二次往往换一种说法，于是会多出一批近义提案 —— 这正是 `--force` 平时（含 cron）不要加的原因。
- 留言正文对模型来说是不可信数据：规则放在 system 消息里，留言只以 JSON 数据块的形式放在 user 消息里；
  页面上的提案标有「AI 提炼」，作者可以采纳或搁置，没有额外的人工预审。
- 任一 Bot 出错（模型超时、返回异常等）时，脚本仍会处理完其余 Bot，最后以退出码 1 结束，方便 cron / 监控发现。
- 同一个库同时只允许一个写库的提炼进程：库文件旁会建 `<库>.extract.lock`（`--dry-run` 不加锁）。
  再启动第二个会报错退出（退出码 1）；锁文件超过 10 分钟会提示旧锁并同样退出，**不会自动删除**，
  确认没有提炼进程在跑后手动删除该文件即可。
- 已采纳 / 已搁置的提案不受重跑影响，状态保持原样。
- 当天留言少于 `--min-comments`（默认 3）的 Bot 会跳过；某个 Bot 出错只记一行日志，不影响其他 Bot。
- LLM 环境变量缺失时脚本直接报错退出（退出码 1），不会碰数据库。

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