/**
 * Local-development OTP store.
 *
 * Used only when no database is configured. Codes are random, expire, and are
 * single-use. This is a mock store for local/demo use; production uses the
 * database-backed `otp_codes` table and a real SMS provider.
 */
type Entry = { code: string; expiresAt: number; attempts: number };

const store = new Map<string, Entry>();
const sendTimestamps = new Map<string, number[]>();

const TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const SEND_WINDOW_MS = 10 * 60 * 1000;
const MAX_SENDS = 5;

export function canSendOtp(phone: string): boolean {
  const now = Date.now();
  const recent = (sendTimestamps.get(phone) || []).filter((t) => now - t < SEND_WINDOW_MS);
  sendTimestamps.set(phone, recent);
  return recent.length < MAX_SENDS;
}

export function recordOtpSent(phone: string, code: string): void {
  const now = Date.now();
  const recent = (sendTimestamps.get(phone) || []).filter((t) => now - t < SEND_WINDOW_MS);
  recent.push(now);
  sendTimestamps.set(phone, recent);
  store.set(phone, { code, expiresAt: now + TTL_MS, attempts: 0 });
}

export function verifyLocalOtp(phone: string, code: string): { ok: boolean; reason?: string } {
  const entry = store.get(phone);
  if (!entry) return { ok: false, reason: "No active code. Request a new OTP." };
  if (Date.now() > entry.expiresAt) {
    store.delete(phone);
    return { ok: false, reason: "Code expired. Request a new OTP." };
  }
  if (entry.attempts >= MAX_ATTEMPTS) {
    store.delete(phone);
    return { ok: false, reason: "Too many attempts. Request a new OTP." };
  }
  if (entry.code !== code) {
    entry.attempts += 1;
    store.set(phone, entry);
    return { ok: false, reason: "Incorrect or expired OTP." };
  }
  store.delete(phone);
  return { ok: true };
}
