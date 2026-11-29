/**
 * Time-based one-time passwords (RFC 6238 / RFC 4226), compatible with
 * Google Authenticator, Microsoft Authenticator, 1Password, Authy, etc.
 * Secrets are stored encrypted with AES-256-GCM.
 */
import crypto from 'node:crypto';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(str) {
  const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const c of clean) {
    value = (value << 5) | B32.indexOf(c); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const generateSecret = () => base32Encode(crypto.randomBytes(20));

/** RFC 4226 HOTP with dynamic truncation. */
export function hotp(key, counter, digits = 6, algorithm = 'sha1') {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac(algorithm, key).update(buf).digest();
  const off = h[h.length - 1] & 0x0f;
  const bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

export const stepAt = (ms = Date.now(), period = 30) => Math.floor(ms / 1000 / period);

export function totp(secretB32, ms = Date.now(), digits = 6) {
  return hotp(base32Decode(secretB32), stepAt(ms), digits);
}

/**
 * Verify a code within ±window steps (clock drift). Returns the matched step,
 * or null. Rejects steps ≤ lastStep to stop replay of an already-used code.
 */
export function verifyTotp(secretB32, code, { window = 1, lastStep = -1, ms = Date.now() } = {}) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const key = base32Decode(secretB32);
  const now = stepAt(ms);
  for (let s = now - window; s <= now + window; s++) {
    if (s <= lastStep) continue;
    const candidate = hotp(key, s);
    if (crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(c))) return s;
  }
  return null;
}

export function otpauthUri(secret, account, issuer = 'RecyclingHub') {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/* ---------- encryption at rest ---------- */
let KEY = null;
function key() {
  KEY ??= crypto.scryptSync(process.env.MFA_KEY || process.env.JWT_SECRET || 'dev-only-secret-change-me', 'recyclinghub-mfa-v1', 32);
  return KEY;
}
export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return `v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${enc.toString('base64url')}`;
}
export function decrypt(blob) {
  const [, iv, tag, data] = String(blob).split('.');
  const d = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
}

export function recoveryCodes(n = 8) {
  return Array.from({ length: n }, () => {
    const s = crypto.randomBytes(5).toString('hex').toUpperCase().slice(0, 8);
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
}
