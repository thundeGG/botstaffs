# BotStaffs — Bot 市场方案（v1，待拍板）

> 目标：一个 Bot 市场，仿 botskillhub.com/zh 布局，Bot 卡片用 RuiC 3D 闪卡，
> 支持一键安装到 OpenBot / Orca / DS-Bot（后续扩展），带下载统计与排行榜。

## 1. 定位与差异

BotSkillHub 只是 x.ai 分享链接的目录（跳转导入）。BotStaffs 的差异化：
- **托管真正可安装的 Bot 包**（不只是外链），一份包多宿主安装。
- **下载统计与排行榜**基于真实安装事件，而非外链点击。
- **3D 闪卡**作为视觉标识（RuiC-card-skill 生成卡面资产）。

## 2. 核心抽象：Bot 包 + 宿主适配器

### 2.1 通用包格式（botstaffs bundle）

三个宿主（OpenBot、DS-Bot/DSH、Orca）都遵循 Agent Skills 的 `SKILL.md`
目录约定，因此包格式取交集：

```
<botslug>/
├── bot.json          # 元数据：name/slug/version/author/description/
│                     # category/tags/hosts[]/card 资产引用/校验和
├── SKILL.md          # Bot 人格 + 操作手册（宿主直接可读）
├── skills/…          # 可选附属技能
├── references/…      # 可选资料
└── card/             # 3D 卡面资产（见 §5）
    ├── subject.png / background.png / lineart.png / text.png
    └── card-config.json
```

- 包以 ZIP 分发，`bot.json` 内含 SHA-256；版本化发布，不可变。
- 存储：v1 用 GitHub 仓库（PR 提交 = 审核流），站点构建期拉取索引；
  下载走 GitHub Release/CDN，不占站点带宽。（备选：对象存储上传，见 §9）

### 2.2 宿主适配器（install adapter）

每个宿主实现一个适配器，输入 bot 包，输出「一键安装」动作：

| 宿主 | 安装机制（已核实） | v1 一键形态 |
|---|---|---|
| OpenBot | 本地 skills 共享库（Codex 技能目录规范）；自带 marketplace | 复制安装命令 / 深链（若注册了 URL scheme） |
| DS-Bot / DSH | `~/.dsh/skills/`（或 `.agents/skills/`）目录 | 复制安装命令 |
| Orca | `orca skills install`；bots 有 name/purpose/memory | `orca` CLI 命令 + Bot 配置片段 |
| 通用兜底 | `~/.agents/skills/` 通用约定 | `npx botstaffs add <slug> --host <host>` |

**通用 CLI（`botstaffs` npm 包）是 v1 的一键安装主通道**：
1. 卡片上选宿主 → 弹出对应的一行命令（可复制）+ 「下载 ZIP」。
2. CLI 拉包 → 校验 SHA-256 → 按适配器落到该宿主的 skills 目录 →
   回调站点 `/api/install` 记一次安装（离线安装由 CLI 尽力上报，见 §6）。
3. 后续宿主支持深链（`openbot://install?...`）时，适配器升级为真·一键跳转，
   站点侧只改适配器不动数据模型。

## 3. 技术栈（最简可上线）

- **Next.js（App Router）+ Tailwind + next-intl**（zh 默认 / en）
- **SQLite + Drizzle ORM**（单文件起步；量上来迁 Postgres/Turso，schema 不变）
- 部署：Vercel 或自有 VPS（待定，见 §9）；SQLite 方案配 VPS 或 Turso
- 登录：GitHub OAuth（仅提交 Bot / 作者主页需要；浏览与安装免登录）
- 测试：Vitest（单元：适配器、统计去重）+ Playwright（首页/详情/安装弹层）

## 4. 页面与布局（对标 botskillhub.com/zh）

1. **首页**：Hero（标题 + 副标题 + 大搜索框 + 全站统计数）→ 分类 chips
   （编程开发 / 写作内容 / 研究资讯 / 私人助理 / 多 Bot 协作 …约 12–19 类）
   → 3D Bot 卡片网格 → 「为什么选我们」四栏 → 使用四步骤 → FAQ → 提交 CTA。
2. **卡片**（网格态）：3D 闪卡卡面 + 名称 + 徽章（官方/精选）+ 分类 +
   一句话简介 + 作者 + 标签 + 安装数 + 「安装 ▾」（宿主选择）。
3. **Bot 详情页**：大号可交互 RuiC 查看器（拖拽/翻面）+ README 渲染 +
   版本历史 + 各宿主安装 tab + 安装趋势图。
4. **排行榜页**：周榜 / 月榜 / 总榜 × 全站 / 分类；列出安装数、增速、作者。
5. **提交页**：GitHub 登录后引导提 PR（v1）；表单化上传为 v2。
6. **作者页**：作者及其 Bot、累计安装数。

## 5. 3D 卡片方案（RuiC-card-skill 的正确用法）

RuiC 流水线（Blender + 四层图）是**生成期**工具，不能每个访客跑一遍。
分两档渲染：

- **资产生成（离线）**：每个 Bot 收录时用 RuiC-card-skill 生成
  四层 PNG + card-config.json（作者可自供卡面，否则按分类模板 + Bot 名批量出卡）。
- **列表页（轻）**：一个共享 Three.js 渲染器 + 单 canvas，按同一套 UV/
  视差/镭射公式渲染四层图；IntersectionObserver 只渲染视口内卡片，
  鼠标 hover 才启用流光动画。降级链：WebGL 不可用 → CSS-3D 分层视差 →
  静态合成 PNG。`prefers-reduced-motion` 直接静态。
  性能预算：首页 ≤ 1 个 WebGL context，卡片纹理懒加载，移动端减层。
- **详情页（重）**：直接嵌 RuiC 导出的单文件查看器（iframe），
  完整拖拽/翻面/滑块体验，零额外开发。

## 6. 下载统计与排行榜

- `POST /api/install`：body = {botSlug, version, host, installToken}。
  页面「复制命令/下载 ZIP」时签发短时 token，CLI 安装成功后携带上报。
- **去重防刷**：同 bot × 匿名指纹（IP 哈希 + UA）× 24h 记 1 次有效安装；
  原始事件全留存，榜单只算有效安装。异常增速进人工复核队列。
- 聚合表按日滚存：`daily_installs(bot_id, day, host, count)`；
  周榜/月榜/总榜由聚合表查询，分类榜按 category 过滤。
- 诚实口径：外链/手动下载无法精确计数，站点明示「统计口径 = 去重安装事件」。

## 7. 数据模型（Drizzle / SQLite）

```
authors(id, github_login, name, avatar, created_at)
bots(id, slug, name, description, category, author_id, repo_url,
     latest_version, badges, card_config, status, created_at)
bot_versions(id, bot_id, version, manifest_json, sha256, released_at)
bot_tags(bot_id, tag)
bot_hosts(bot_id, host, install_kind, install_payload)   # 适配器输出
install_events(id, bot_id, version, host, fingerprint, ts, valid)
daily_installs(bot_id, day, host, count)
```

## 8. 里程碑

- **M0 骨架（先跑通闭环）**：Next.js 骨架 + 数据模型 + 首页静态卡片网格
  （CSS-3D 占位）+ 3–5 个种子 Bot 包 + 通用 CLI 安装到本机三宿主实测。
- **M1 真 3D + 统计**：RuiC 资产流水线接入、共享渲染器、install API +
  去重、详情页嵌查看器。
- **M2 榜单 + 提交**：排行榜页、GitHub OAuth + PR 提交流、作者页、en 文案。
- **M3 扩展**：新宿主适配器（DSH Web、Grok 外链型）、表单上传、评分评论。

每步 diff 控制在可 review 规模，装一个宿主适配器 = 一个独立任务。

## 9. 已拍板（2026-12-10，owner）

1. **包托管**：GitHub 仓库（gh CLI 已登录 thundeGG）；ZIP 走 Release。
2. **部署**：自有云服务器 + SQLite，域名 **bot.revis.cn**。
3. **种子**：`/Volumes/Work/Bots/Dr. Eggbot`（OpenBot 同步快照）。
   ⚠️ 快照含私有数据（memory/notes/legacy-dsh/harnessIds/本机路径），
   公开包由构建脚本按排除清单派生，绝不原样发布。
4. **卡面**：按分类模板批量自动出卡（M1 接 RuiC 流水线）。
5. **一键**：v1 = 选宿主 → 复制一行 CLI 命令。

### 种子包策展决定

- 排除环境私有技能：`openbot`、`openbot-snapshot`、`bot`、`dsh-bot`
  （绑定个人同步/迁移流程与本机路径）；其余 ~70 个技能为通用能力，保留。
- 排除：`memory/`、`notes/`、`legacy-dsh/`、`*.bak-*`、`skills-lock.json`、
  `bot-roster-feishu.md`、`SYNC.md`、`LOCAL-INDEX.md`、`.git`、`.DS_Store`、
  原 `bot.json`（含 harnessIds/本机路径/网关模型 id）。
- 保留：persona（由 identity.md 派生的公开 SKILL.md）、`skills/`（策展后）、
  `routines/`（两个暂停态健康检查配置，persona 引用它们）。
- 仓库只存 manifest + persona + 构建配置 + 脚本；技能副本构建期从源组装，
  产物 ZIP + index.json 发 GitHub Release，保持仓库 diff 可 review。