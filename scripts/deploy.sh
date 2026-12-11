#!/usr/bin/env bash
# BotStaff 服务器部署：git pull 后运行本脚本即可。
# 首次使用前见 docs/DEPLOY.md（.env.local / nginx / pm2）。
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> 拉取最新代码"
git pull --ff-only

echo "==> 环境检查"
command -v unzip >/dev/null || { echo "缺少 unzip（apt install unzip / yum install unzip）"; exit 1; }
command -v node >/dev/null || { echo "缺少 Node.js（建议 24 LTS，最低 22.5）"; exit 1; }
node -e 'const [maj,min]=process.versions.node.split(".").map(Number); if(maj<22||(maj===22&&min<5)){console.error("Node 需 ≥22.5（node:sqlite），当前 "+process.versions.node);process.exit(1)}'
command -v pm2 >/dev/null || { echo "缺少 pm2：npm i -g pm2"; exit 1; }

if [ ! -f site/.env.local ]; then
  echo "缺少 site/.env.local（cp site/.env.example site/.env.local 后填写）"
  exit 1
fi

echo "==> 安装依赖并构建"
cd site
npm ci
npm run build

echo "==> 重启服务（数据在 site/data/，不随代码更新丢失）"
pm2 startOrRestart ecosystem.config.cjs
pm2 save

# 记录已成功部署的版本，供 scripts/auto-deploy.sh 判断是否需要再次部署
mkdir -p data
git rev-parse HEAD > data/deployed-rev

echo "==> 完成 https://bot.revis.cn（Caddy/nginx 反代 127.0.0.1:3000）"