const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BACKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function generateBase32Secret(byteLength = 20): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Uint8Array {
  const cleaned = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function buildOtpAuthUri(params: {
  secret: string;
  email: string;
  issuer?: string;
}): string {
  const issuer = params.issuer || 'ComandaYa';
  const label = encodeURIComponent(`${issuer}:${params.email}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(
    params.secret
  )}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

async function computeTotpForCounter(
  secretBytes: Uint8Array,
  counter: number
): Promise<string> {
  const counterBuf = new ArrayBuffer(8);
  const view = new DataView(counterBuf);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  view.setUint32(0, high, false);
  view.setUint32(4, low, false);

  const keyCopy = new Uint8Array(secretBytes.length);
  keyCopy.set(secretBytes);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyCopy.buffer,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );

  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, counterBuf));
  const offset = sig[sig.length - 1] & 0x0f;
  const binary =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export async function verifyTotpCode(
  secret: string,
  codeInput: string,
  windowSteps = 1
): Promise<boolean> {
  const normalized = codeInput.replace(/\s+/g, '').trim();
  if (!/^\d{6}$/.test(normalized) || !secret) return false;
  const secretBytes = decodeBase32(secret);
  if (secretBytes.length === 0) return false;

  const currentCounter = Math.floor(Date.now() / 1000 / 30);
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const candidate = await computeTotpForCounter(secretBytes, currentCounter + delta);
    if (constantTimeEqual(candidate, normalized)) {
      return true;
    }
  }
  return false;
}

export async function hashSecretPbkdf2(
  plain: string
): Promise<{ salt: string; hash: string }> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const salt = toHex(saltBytes);
  const hash = await derivePbkdf2Hex(plain, saltBytes);
  return { salt, hash };
}

async function derivePbkdf2Hex(plain: string, saltBytes: Uint8Array): Promise<string> {
  const enc = new TextEncoder().encode(plain);
  const saltCopy = new Uint8Array(saltBytes.length);
  saltCopy.set(saltBytes);
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc,
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy.buffer,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return toHex(new Uint8Array(bits));
}

export async function verifySecretPbkdf2(
  plain: string,
  saltHex: string,
  expectedHashHex: string
): Promise<boolean> {
  if (!plain || !saltHex || !expectedHashHex || saltHex.length % 2 !== 0) {
    return false;
  }
  const derived = await derivePbkdf2Hex(plain, fromHex(saltHex));
  return constantTimeEqual(derived, expectedHashHex);
}

export function generateBackupCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const buf = new Uint8Array(8);
    crypto.getRandomValues(buf);
    let raw = '';
    for (let j = 0; j < 8; j++) {
      raw += BACKUP_ALPHABET[buf[j] % BACKUP_ALPHABET.length];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export async function hashBackupCodes(codes: string[]): Promise<string[]> {
  const hashed: string[] = [];
  for (const code of codes) {
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const { salt, hash } = await hashSecretPbkdf2(clean);
    hashed.push(`${salt}:${hash}`);
  }
  return hashed;
}

export async function verifyAndConsumeBackupCode(
  input: string,
  hashedList: string[]
): Promise<{ matched: boolean; remainingHashes: string[] }> {
  const clean = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length < 6) {
    return { matched: false, remainingHashes: hashedList };
  }
  for (let i = 0; i < hashedList.length; i++) {
    const [salt, hash] = hashedList[i].split(':');
    if (salt && hash && (await verifySecretPbkdf2(clean, salt, hash))) {
      return {
        matched: true,
        remainingHashes: hashedList.filter((_, idx) => idx !== i),
      };
    }
  }
  return { matched: false, remainingHashes: hashedList };
}

export function sanitizeSafeImageUrl(
  rawUrl: string,
  options: { allowLocalAsset?: boolean; allowDataImage?: boolean } = {}
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (options.allowLocalAsset && trimmed.startsWith('/src/assets/')) {
    return trimmed;
  }
  if (
    options.allowDataImage &&
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // URL inválida
  }
  throw new Error(
    'La URL de la imagen debe comenzar con https:// o http:// (no se permiten enlaces inseguros).'
  );
}

export function evaluatePasswordStrength(password: string): {
  score: number;
  label: string;
  meetsPolicy: boolean;
} {
  const hasLen8 = password.length >= 8;
  const hasLen12 = password.length >= 12;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasUpperAndLower = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);

  const meetsPolicy = hasLen8 && hasLetter && hasDigit;

  let score = 0;
  if (hasLen8) score++;
  if (hasLetter && hasDigit) score++;
  if (hasUpperAndLower || hasSymbol) score++;
  if (hasLen12 && hasSymbol) score++;

  const labels = ['Muy débil', 'Débil', 'Aceptable', 'Fuerte', 'Muy segura'];
  return {
    score,
    label: labels[Math.min(score, labels.length - 1)],
    meetsPolicy,
  };
}
