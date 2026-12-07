import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const ALGO = "aes-256-gcm";

function resolveMasterKey(mudaosDir: string): Buffer {
  const fromEnv = process.env.MUDAOS_VAULT_KEY?.trim();
  if (fromEnv) {
    return createHash("sha256").update(fromEnv).digest();
  }
  const keyFile = join(mudaosDir, ".vault.key");
  if (existsSync(keyFile)) {
    const raw = readFileSync(keyFile, "utf8").trim();
    if (raw.length >= 32) {
      return createHash("sha256").update(raw).digest();
    }
  }
  mkdirSync(dirname(keyFile), { recursive: true });
  const generated = randomBytes(32).toString("hex");
  writeFileSync(keyFile, generated, { mode: 0o600, encoding: "utf8" });
  return createHash("sha256").update(generated).digest();
}

export function maskSecret(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 6) return "••••••";
  return `${trimmed.slice(0, 3)}••••••${trimmed.slice(-4)}`;
}

export function encryptVaultValue(mudaosDir: string, plaintext: string): {
  encryptedValue: string;
  iv: string;
  authTag: string;
  maskedPreview: string;
} {
  const key = resolveMasterKey(mudaosDir);
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    encryptedValue: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    maskedPreview: maskSecret(plaintext),
  };
}

export function decryptVaultValue(
  mudaosDir: string,
  payload: { encryptedValue: string; iv: string; authTag: string },
): string {
  const key = resolveMasterKey(mudaosDir);
  const decipher = createDecipheriv(ALGO, key, Buffer.from(payload.iv, "base64"));
  decipher.setAuthTag(Buffer.from(payload.authTag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.encryptedValue, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export function signPayload(mudaosDir: string, payload: Record<string, unknown>): string {
  const key = resolveMasterKey(mudaosDir);
  const data = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", key).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export function verifySignedPayload<T extends Record<string, unknown>>(
  mudaosDir: string,
  token: string,
): T | null {
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const data = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!data || !sig) return null;
  const key = resolveMasterKey(mudaosDir);
  const expectedSig = createHmac("sha256", key).update(data).digest("base64url");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}
