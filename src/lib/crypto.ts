import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";

// Diary text and expense memos are encrypted at rest (AES-256-GCM) so a database leak doesn't expose them.
// ENCRYPTION_KEY: 32 bytes, base64 or hex (`openssl rand -base64 32`). Without it, values are stored as-is (dev only).
const PREFIX = "enc:v1:";
let key: Buffer | null | undefined;

/** Missing or malformed ENCRYPTION_KEY: a deployment problem, not bad data. Callers must not swallow it. */
export class EncryptionConfigError extends Error {
  constructor(message: string) { super(message); this.name = "EncryptionConfigError"; }
}

function getKey(): Buffer | null {
  if (key !== undefined) return key;
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw) {
    if (process.env.NODE_ENV === "production") throw new EncryptionConfigError("ENCRYPTION_KEY is required in production");
    return (key = null);
  }
  const b = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (b.length !== 32) throw new EncryptionConfigError("ENCRYPTION_KEY must decode to 32 bytes");
  return (key = b);
}

export function encrypt(text: string): string {
  const k = getKey();
  if (!k || text === "") return text;
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const ct = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return PREFIX + [iv, c.getAuthTag(), ct].map((b) => b.toString("base64")).join(".");
}

export function decrypt(text: string): string {
  if (!text.startsWith(PREFIX)) return text;
  const k = getKey();
  if (!k) return "";
  const [iv, tag, ct] = text.slice(PREFIX.length).split(".").map((s) => Buffer.from(s, "base64"));
  const d = createDecipheriv("aes-256-gcm", k, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString("utf8");
}

/**
 * A stable stand-in for a short text (a normalized memo) that can be matched on without storing the text:
 * HMAC-SHA256 under a key derived from ENCRYPTION_KEY, or a plain SHA-256 in dev without one.
 */
export function fingerprint(text: string): string {
  const k = getKey();
  return (k ? createHmac("sha256", createHmac("sha256", k).update("fingerprint:v1").digest()) : createHash("sha256")).update(text, "utf8").digest("base64url");
}
