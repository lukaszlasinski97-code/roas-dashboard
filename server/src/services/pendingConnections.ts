import crypto from "crypto";

// Short-lived, in-memory holding area for a Meta long-lived user token between
// the OAuth callback and the moment the admin picks which ad account to turn
// into a Brand. Single-process only (fine for MVP / single instance deploy).
interface PendingConnection {
  userId: string;
  accessToken: string;
  expiresAt: number;
}

const store = new Map<string, PendingConnection>();
const TTL_MS = 15 * 60 * 1000;

export function createPendingConnection(userId: string, accessToken: string): string {
  const token = crypto.randomBytes(24).toString("hex");
  store.set(token, { userId, accessToken, expiresAt: Date.now() + TTL_MS });
  return token;
}

export function getPendingConnection(token: string): PendingConnection | undefined {
  const entry = store.get(token);
  if (!entry) return undefined;
  if (entry.expiresAt < Date.now()) {
    store.delete(token);
    return undefined;
  }
  return entry;
}

export function consumePendingConnection(token: string): PendingConnection | undefined {
  const entry = getPendingConnection(token);
  if (entry) store.delete(token);
  return entry;
}

setInterval(() => {
  const now = Date.now();
  for (const [key, value] of store.entries()) {
    if (value.expiresAt < now) store.delete(key);
  }
}, 60_000).unref();
