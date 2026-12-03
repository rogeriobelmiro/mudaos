import crypto from "node:crypto";

const AUTH_SECRET =
  process.env.MUDAOS_AUTH_SECRET || "mudaos-dev-auth-secret-fallback-key";

const VAULT_KEY_DERIVED = crypto
  .createHash("sha256")
  .update(
    process.env.MUDAOS_VAULT_MASTER_KEY ||
      "mudaos-dev-vault-master-key-fallback"
  )
  .digest();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export interface SessionPayload {
  userId: string;
  organizationId: string;
  exp: number;
}

export function signSessionToken(
  payload: Omit<SessionPayload, "exp">,
  ttlSeconds = 60 * 60 * 24 * 14
): string {
  const body: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(body), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", AUTH_SECRET)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const [encoded, sig] = token.split(".");
    if (!encoded || !sig) return null;
    const expected = crypto
      .createHmac("sha256", AUTH_SECRET)
      .update(encoded)
      .digest("base64url");
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (
      sigBuf.length !== expBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expBuf)
    ) {
      return null;
    }
    const decoded = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (!decoded.userId || !decoded.organizationId) return null;
    if (decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function encryptSecret(plainText: string): {
  encryptedValue: string;
  iv: string;
  authTag: string;
  maskedPreview: string;
} {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", VAULT_KEY_DERIVED, iv);
  let encrypted = cipher.update(plainText, "utf8", "base64");
  encrypted += cipher.final("base64");
  const authTag = cipher.getAuthTag().toString("base64");

  const trimmed = plainText.trim();
  let maskedPreview = "••••••••";
  if (trimmed.length >= 10) {
    maskedPreview = `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
  } else if (trimmed.length >= 4) {
    maskedPreview = `${trimmed.slice(0, 2)}••••`;
  }

  return {
    encryptedValue: encrypted,
    iv: iv.toString("base64"),
    authTag,
    maskedPreview,
  };
}

export function decryptSecret(
  encryptedValue: string,
  ivBase64: string,
  authTagBase64: string
): string {
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    VAULT_KEY_DERIVED,
    Buffer.from(ivBase64, "base64")
  );
  decipher.setAuthTag(Buffer.from(authTagBase64, "base64"));
  let decrypted = decipher.update(encryptedValue, "base64", "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
}
