import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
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
