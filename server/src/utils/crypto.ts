import crypto from "crypto";
import { env } from "../env";

// AES-256-GCM encryption for Meta access tokens stored at rest.
// TOKEN_ENCRYPTION_KEY must be a base64-encoded 32 byte key.
const KEY = Buffer.from(env.tokenEncryptionKey, "base64");

export function encryptSecret(plainText: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv.toString("base64"), authTag.toString("base64"), encrypted.toString("base64")].join(".");
}

export function decryptSecret(payload: string): string {
  const [ivB64, authTagB64, dataB64] = payload.split(".");
  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(authTagB64, "base64");
  const data = Buffer.from(dataB64, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", KEY, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString("utf8");
}

// Meta CAPI requires SHA-256 hashing of normalized PII (lowercase, trimmed).
export function sha256Normalized(value: string): string {
  const normalized = value.trim().toLowerCase();
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

export function normalizedPhone(value: string): string {
  // Meta expects digits only, including country code, no leading '+' or symbols.
  return value.replace(/[^\d]/g, "");
}
