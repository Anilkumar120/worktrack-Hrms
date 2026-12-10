import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
export const randomOtp = () => String(randomBytes(4).readUInt32BE(0) % 1_000_000).padStart(6, "0");
export const randomToken = () => randomBytes(32).toString("base64url");

function encryptionKey() {
  const raw = process.env.ENCRYPTION_KEY ?? "";
  if (!/^[a-fA-F0-9]{64}$/.test(raw)) {
    throw new Error("ENCRYPTION_KEY must be configured as a 64-character hexadecimal value before storing sensitive employee information.");
  }
  return Buffer.from(raw, "hex");
}

export function encryptSensitive(value?: string | null) {
  if (!value?.trim()) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value.trim(), "utf8"), cipher.final()]);
  return [iv.toString("hex"), cipher.getAuthTag().toString("hex"), encrypted.toString("hex")].join(":");
}

export function decryptSensitive(value?: string | null) {
  if (!value) return "";
  const [ivHex, tagHex, encryptedHex] = value.split(":");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedHex, "hex")), decipher.final()]).toString("utf8");
}

export function maskSensitive(value?: string | null) {
  if (!value) return "Not added";
  return value.length <= 4 ? "••••" : `${"•".repeat(Math.min(8, value.length - 4))}${value.slice(-4)}`;
}
