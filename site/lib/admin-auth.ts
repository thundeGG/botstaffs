import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export function hashPassword(pw: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(pw, salt, 64).toString("hex");
  // dot-separated: dotenv-expand would mangle $-separated values in .env files
  return `scrypt.${salt}.${hash}`;
}

export function verifyPassword(pw: string, stored: string | undefined): boolean {
  if (!stored || typeof pw !== "string") return false;
  const [alg, salt, hash] = stored.split(".");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const calc = scryptSync(pw, salt, 64);
  const expect = Buffer.from(hash, "hex");
  return calc.length === expect.length && timingSafeEqual(calc, expect);
}