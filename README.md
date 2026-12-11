# BotStaff — Bot 员工市场

> 像招聘一样挑选你的 AI 员工：**[bot.revis.cn](https://bot.revis.cn)**
>
> 一键入职到 **OpenBot / Orca / DS-Bot**（后续扩展更多宿主），真实聘请统计、评分与员工排行榜。

## 特性

- 🃏 **3D 闪卡人才市场**：视差倾斜 + 全息流光卡片，搜索 / 岗位分类筛选，白天黑夜主题切换
- 🚀 **一键入职**：选宿主 → 复制一行命令，包体 SHA-256 校验后落入技能目录
- 📊 **真实数据**：聘请次数（复制命令即 +1）、去重安装统计、周 / 月 / 总排行榜
- ⭐ **评分机制**：GitHub 登录后评分，每人每 Bot 一票可改
- 📤 **三方登录上传**：GitHub OAuth；选 ZIP 或 Bot 文件夹上传（文件夹在浏览器里打包，自动跳过 .git / memory / .env 等并在提交前列出，≤2000 个文件），服务端按打包后 20MB 校验 zip-slip、隐私内容拒收，人工审核后一键发布
- 🔐 **隐私安全**：发布包经私有内容扫描，记忆与凭据绝不随包分发

## 快速开始（本地开发）

```bash
git clone https://github.com/thundeGG/botstaffs.git
cd botstaffs/site
npm ci
cp .env.example .env.local   # 填 GitHub OAuth 凭据 + AUTH_SECRET（openssl rand -hex 32）
npm run dev                  # http://localhost:3000
```

测试与构建：

```bash
node --test tests/           # 仓库级：包构建 / CLI / 发布脚本
cd site && npm test          # 站点：统计 / 评分 / 认证 / 校验 / 主题
cd site && npm run build
```

## 安装 Bot（访客）

```bash
npx -y github:thundeGG/botstaffs list
npx -y github:thundeGG/botstaffs add dr-eggbot --host openbot   # 或 dsh / orca / generic
```

| 宿主 | 技能目录 |
| --- | --- |
| OpenBot / Orca / 通用 | `~/.agents/skills/<slug>/` |
| DS-Bot（DSH） | `~/.dsh/skills/<slug>/` |

## Bot 包格式

```text
<slug>/
├── bot.json        # 公开清单：slug/name/version/description/category/tags/hosts
├── SKILL.md        # Bot 人格（persona）入口
├── skills/         # 技能目录（每个子目录含 SKILL.md）
├── routines/       # 自动化任务配置快照
└── card/           # 3D 卡面资产（RuiC 流水线，规划中）
```

构建种子包（从本地源组装，排除私有内容）：

```bash
node scripts/build-bundle.mjs bots/dr-eggbot dist
```

## 部署

工作流：**本地开发验证 → push GitHub → 服务器拉取 → 一键部署**。

```bash
# 服务器上（首次配置见 docs/DEPLOY.md）
cd botstaffs && bash scripts/deploy.sh
```

审核发布待上架的 Bot：

```bash
node scripts/publish-submission.mjs --list
node scripts/publish-submission.mjs <slug> <version>
```

## 仓库结构

```text
├── bots/               # Bot 公开清单 + persona + 清单元数据 + index.json
├── cli/                # botstaffs 安装 CLI（宿主适配器 / 校验下载）
├── scripts/            # 包构建 / 审核发布 / 服务器部署
├── site/               # Next.js 16 + Tailwind v4 + node:sqlite 站点
│   ├── app/            # 首页 / 详情 / 排行榜 / 提交 / API
│   ├── components/     # 卡片 / 入职面板 / 评分 / 主题切换 / 页脚
│   └── lib/            # 目录 / 统计 / 认证 / 包校验
├── tests/              # 仓库级 node:test
└── docs/               # PLAN.md 方案 / DEPLOY.md 部署指南
```

## 技术栈

Next.js 16（App Router + Cache Components）· Tailwind CSS v4 · node:sqlite（零原生依赖）·
手写 GitHub OAuth（HMAC 签名会话）· PM2 + nginx · GitHub Releases 分发

## 许可

MIT