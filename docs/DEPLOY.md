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

## 排障

- `pm2 logs botstaff` 看运行日志
- 登录 503 → `.env.local` 缺 GITHUB_CLIENT_ID
- 评分/上传 401 → 未登录或 AUTH_SECRET 变更导致旧会话失效
- 安装统计指纹依赖 nginx 传 `X-Forwarded-For`（配置已含）