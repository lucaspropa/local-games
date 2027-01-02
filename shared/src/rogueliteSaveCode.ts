import {
  ROGUELITE_META_UPGRADES,
  createDefaultRogueliteMetaProfile,
  type RogueliteMetaProfile,
} from './roguelite.js';

const SAVE_CODE_PREFIX = 'LG1';
const SAVE_FORMAT_VERSION = 1;
const PAYLOAD_BYTES = 13;
const ENCODED_CHARS = 21;
const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function computeCrc16Ccitt(bytes: Uint8Array, length: number): number {
  let crc = 0x4c47;
  for (let i = 0; i < length; i++) {
    crc ^= (bytes[i] ?? 0) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc & 0xffff;
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function encodeBase32(bytes: Uint8Array): string {
  let buffer = 0;
  let bitsLeft = 0;
  let out = '';

  for (let i = 0; i < bytes.length; i++) {
    buffer = (buffer << 8) | (bytes[i] ?? 0);
    bitsLeft += 8;
    while (bitsLeft >= 5) {
      bitsLeft -= 5;
      const idx = (buffer >>> bitsLeft) & 0x1f;
      out += CROCKFORD_ALPHABET[idx] ?? '0';
    }
  }

  if (bitsLeft > 0) {
    const idx = (buffer << (5 - bitsLeft)) & 0x1f;
    out += CROCKFORD_ALPHABET[idx] ?? '0';
  }

  return out;
}

function decodeBase32(rawBody: string): Uint8Array | null {
  if (rawBody.length !== ENCODED_CHARS) {
    return null;
  }

  const out = new Uint8Array(PAYLOAD_BYTES);
  let buffer = 0;
  let bitsLeft = 0;
  let byteIdx = 0;

  for (let i = 0; i < rawBody.length; i++) {
    let ch = rawBody[i] ?? '';
    if (ch === 'O') ch = '0';
    else if (ch === 'I' || ch === 'L') ch = '1';

    const val = CROCKFORD_ALPHABET.indexOf(ch);
    if (val === -1) {
      return null;
    }

    buffer = (buffer << 5) | val;
    bitsLeft += 5;
    if (bitsLeft >= 8) {
      bitsLeft -= 8;
      if (byteIdx < PAYLOAD_BYTES) {
        out[byteIdx] = (buffer >>> bitsLeft) & 0xff;
        byteIdx += 1;
      }
    }
  }

  if (byteIdx !== PAYLOAD_BYTES) {
    return null;
  }

  // Remaining 1 trailing padding bit must be 0
  if (bitsLeft > 0 && (buffer & ((1 << bitsLeft) - 1)) !== 0) {
    return null;
  }

  return out;
}

export function encodeRogueliteSaveCode(profile: RogueliteMetaProfile): string {
  const bytes = new Uint8Array(PAYLOAD_BYTES);
  bytes[0] = SAVE_FORMAT_VERSION;

  for (let i = 0; i < ROGUELITE_META_UPGRADES.length; i++) {
    const def = ROGUELITE_META_UPGRADES[i];
    if (!def) continue;
    const lvl = clampInt(profile.upgrades[def.id] ?? 0, 0, Math.min(15, def.maxLevel));
    const bytePos = 1 + Math.floor(i / 2);
    if (i % 2 === 0) {
      bytes[bytePos] = ((bytes[bytePos] ?? 0) & 0x0f) | (lvl << 4);
    } else {
      bytes[bytePos] = ((bytes[bytePos] ?? 0) & 0xf0) | lvl;
    }
  }

  const essence = clampInt(profile.essence, 0, 65535);
  bytes[5] = (essence >>> 8) & 0xff;
  bytes[6] = essence & 0xff;

  bytes[7] = clampInt(profile.bestWave, 0, 255);
  bytes[8] = clampInt(profile.runsCompleted, 0, 255);

  const unlockedFlags = clampInt(profile.unlockedFlags, 0, 65535);
  bytes[9] = (unlockedFlags >>> 8) & 0xff;
  bytes[10] = unlockedFlags & 0xff;

  const crc = computeCrc16Ccitt(bytes, 11);
  bytes[11] = (crc >>> 8) & 0xff;
  bytes[12] = crc & 0xff;

  const body = encodeBase32(bytes);
  return `${SAVE_CODE_PREFIX}-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}-${body.slice(12, 16)}-${body.slice(16, 21)}`;
}

export type RogueliteDecodeResult =
  | { ok: true; profile: RogueliteMetaProfile }
  | { ok: false; error: string };

export function decodeRogueliteSaveCode(raw: string): RogueliteDecodeResult {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Código inválido.' };
  }

  const cleaned = raw.toUpperCase().replace(/[\s-]+/g, '');
  if (!cleaned.startsWith(SAVE_CODE_PREFIX)) {
    return { ok: false, error: 'Prefixo inválido. O código deve começar com LG1.' };
  }

  const body = cleaned.slice(SAVE_CODE_PREFIX.length);
  const bytes = decodeBase32(body);
  if (!bytes) {
    return { ok: false, error: 'Formato do código inválido ou incompleto.' };
  }

  const version = bytes[0] ?? 0;
  if (version !== SAVE_FORMAT_VERSION) {
    return { ok: false, error: `Versão de save não suportada (v${version}).` };
  }

  const expectedCrc = ((bytes[11] ?? 0) << 8) | (bytes[12] ?? 0);
  const actualCrc = computeCrc16Ccitt(bytes, 11);
  if (expectedCrc !== actualCrc) {
    return { ok: false, error: 'Código corrompido (falha na verificação de integridade).' };
  }

  const profile = createDefaultRogueliteMetaProfile();
  for (let i = 0; i < ROGUELITE_META_UPGRADES.length; i++) {
    const def = ROGUELITE_META_UPGRADES[i];
    if (!def) continue;
    const bytePos = 1 + Math.floor(i / 2);
    const rawByte = bytes[bytePos] ?? 0;
    const level = i % 2 === 0 ? (rawByte >>> 4) & 0x0f : rawByte & 0x0f;
    if (level > def.maxLevel) {
      return {
        ok: false,
        error: `Nível inválido para o upgrade "${def.name}" (${level}/${def.maxLevel}).`,
      };
    }
    profile.upgrades[def.id] = level;
  }

  profile.essence = ((bytes[5] ?? 0) << 8) | (bytes[6] ?? 0);
  profile.bestWave = bytes[7] ?? 0;
  profile.runsCompleted = bytes[8] ?? 0;
  profile.unlockedFlags = ((bytes[9] ?? 0) << 8) | (bytes[10] ?? 0);

  return { ok: true, profile };
}
