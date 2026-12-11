#!/usr/bin/env node
// 生成后台密码哈希（填入 .env.local 的 ADMIN_PASSWORD_HASH）：
//   node scripts/hash-password.mjs '<password>'
import { hashPassword } from "../site/lib/admin-auth.ts";

const pw = process.argv[2];
if (!pw) {
  console.error("usage: hash-password.mjs '<password>'");
  process.exit(1);
}
console.log(hashPassword(pw));