#!/usr/bin/env bash
# 服务器端自动部署：检查 origin/main，有新提交就执行 scripts/deploy.sh。
#
# 正常由 GitHub Webhook 触发（site/app/api/deploy-webhook/route.ts），
# 也可以在服务器上手动运行：
#   bash scripts/auto-deploy.sh
#   DRY_RUN=1 bash scripts/auto-deploy.sh    # 只打印将要做什么，不部署
#   EXPECT_REV=<sha> bash scripts/auto-deploy.sh   # Webhook 传入，等待远端 ref 更新
set -euo pipefail

cd "$(dirname "$0")/.."

BRANCH="${DEPLOY_BRANCH:-main}"
EXPECT_REV="${EXPECT_REV:-}"
RETRY_AFTER="${RETRY_AFTER:-1800}" # 同一提交部署失败后，30 分钟内不重试
STATE_DIR="site/data"
DEPLOYED_FILE="$STATE_DIR/deployed-rev"
ATTEMPT_FILE="$STATE_DIR/auto-deploy-attempt"
LOCK_FILE="${TMPDIR:-/tmp}/botstaff-auto-deploy.lock"

# systemd / cron 的 PATH 很精简，补上 node、pm2 常见位置（含 nvm）。
if command -v getent >/dev/null 2>&1; then
  HOME_DIR="$(getent passwd "$(id -un)" | cut -d: -f6)"
else
  HOME_DIR="${HOME:-/root}"
fi
export HOME="$HOME_DIR"
export PATH="$HOME_DIR/.local/bin:$HOME_DIR/.npm-global/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:$PATH"
if [ -d "$HOME_DIR/.nvm/versions/node" ]; then
  nvm_bin="$(find "$HOME_DIR/.nvm/versions/node" -maxdepth 2 -type d -name bin 2>/dev/null | sort -V | tail -1)"
  [ -n "$nvm_bin" ] && export PATH="$nvm_bin:$PATH"
fi

mkdir -p "$STATE_DIR"

exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "[auto-deploy] 已有部署正在进行，跳过"
  exit 0
fi

# Webhook 到达时 GitHub 的 ref 偶尔还没对 git fetch 可见，最多重试 5 次。
fetched=0
for _ in 1 2 3 4 5; do
  if timeout 120 git fetch --quiet origin "$BRANCH"; then
    if [ -z "$EXPECT_REV" ] || [ "$(git rev-parse "origin/$BRANCH")" = "$EXPECT_REV" ]; then
      fetched=1
      break
    fi
  fi
  sleep 2
done
if [ "$fetched" -ne 1 ]; then
  expect_hint=""
  [ -n "$EXPECT_REV" ] && expect_hint="（期望 ${EXPECT_REV}）"
  echo "[auto-deploy] git fetch 失败或远端尚未更新$expect_hint"
  exit 1
fi

remote_rev="$(git rev-parse "origin/$BRANCH")"
deployed_rev="$(cat "$DEPLOYED_FILE" 2>/dev/null || true)"

if [ "$remote_rev" = "$deployed_rev" ]; then
  exit 0
fi

if [ -n "$(git status --porcelain)" ]; then
  echo "[auto-deploy] 工作区有未提交改动，跳过自动部署"
  exit 1
fi

now="$(date +%s)"
if [ -f "$ATTEMPT_FILE" ]; then
  read -r failed_rev failed_at < "$ATTEMPT_FILE" || true
  if [ "${failed_rev:-}" = "$remote_rev" ] && [ $((now - ${failed_at:-0})) -lt "$RETRY_AFTER" ]; then
    echo "[auto-deploy] $remote_rev 上次部署失败，$((RETRY_AFTER / 60)) 分钟内不再重试"
    exit 0
  fi
fi

if [ "${DRY_RUN:-0}" = "1" ]; then
  echo "[auto-deploy] DRY_RUN：将部署 ${deployed_rev:-（无记录）} -> $remote_rev"
  exit 0
fi

echo "[auto-deploy] 发现新提交 ${deployed_rev:-（无记录）} -> ${remote_rev}，开始部署"
if bash scripts/deploy.sh; then
  rm -f "$ATTEMPT_FILE"
  echo "[auto-deploy] 部署完成：$(git rev-parse --short HEAD)"
else
  status=$?
  printf '%s %s\n' "$remote_rev" "$now" > "$ATTEMPT_FILE"
  echo "[auto-deploy] 部署失败（exit ${status}），$((RETRY_AFTER / 60)) 分钟后重试"
  exit "$status"
fi