/** Inspection helpers: text statistics, Unicode breakdown and JWT parsing. */

import { base64ToBytes, bytesToText } from './encoding';
import { DecodeError, type CodePointRow, type JwtClaim, type JwtFact, type JwtView, type TextStats } from './types';

type SegmenterLike = { segment(input: string): Iterable<{ segment: string }> };
type SegmenterCtor = new (locales?: string, options?: { granularity: 'grapheme' }) => SegmenterLike;

let segmenter: SegmenterLike | null = null;

function graphemeCount(text: string): number {
  const ctor = (Intl as unknown as { Segmenter?: SegmenterCtor }).Segmenter;
  if (!ctor) return [...text].length;
  if (!segmenter) segmenter = new ctor(undefined, { granularity: 'grapheme' });
  let count = 0;
  for (const _ of segmenter.segment(text)) count += 1;
  return count;
}

export function textStats(input: string): TextStats {
  const codePoints = [...input].length;
  const words = input.match(/[\p{L}\p{N}\p{M}][\p{L}\p{N}\p{M}'’_-]*/gu)?.length ?? 0;
  return {
    characters: codePoints,
    codePoints,
    graphemes: graphemeCount(input),
    words,
    bytes: new TextEncoder().encode(input).length,
    lines: input === '' ? 0 : input.split(/\r\n|\r|\n/).length,
    nonWhitespace: input.match(/\S/gu)?.length ?? 0,
  };
}

function codePointCategory(char: string): string {
  if (/\p{Cc}/u.test(char)) return 'Control';
  if (/\p{Cf}/u.test(char)) return 'Format';
  if (/\p{Cs}/u.test(char)) return 'Surrogate';
  if (/\p{Zs}|\p{Zl}|\p{Zp}/u.test(char)) return 'Separator';
  if (/\p{Mn}|\p{Mc}|\p{Me}/u.test(char)) return 'Mark';
  if (/\p{Nd}|\p{Nl}|\p{No}/u.test(char)) return 'Number';
  if (/\p{P}/u.test(char)) return 'Punctuation';
  if (/\p{S}/u.test(char)) return 'Symbol';
  if (/\p{L}/u.test(char)) return 'Letter';
  return 'Other';
}

function codePointNote(char: string): string | undefined {
  const code = char.codePointAt(0) ?? 0;
  if (char === '\u200b') return 'Zero-width space';
  if (char === '\u200c') return 'Zero-width non-joiner';
  if (char === '\u200d') return 'Zero-width joiner';
  if (char === '\ufeff') return 'Byte-order mark / zero-width no-break space';
  if (code === 9) return 'Tab';
  if (code === 10) return 'Line feed';
  if (code === 13) return 'Carriage return';
  if (code === 32) return 'Space';
  if (code === 0xa0) return 'Non-breaking space';
  if (/\p{Mn}/u.test(char)) return 'Combining mark — modifies the character before it';
  if (code > 0xffff) return 'Outside the Basic Multilingual Plane — stored as a surrogate pair';
  if (/\p{Cf}/u.test(char)) return 'Invisible formatting character';
  return undefined;
}

function hexBytes(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ');
}

export interface UnicodeReport {
  rows: CodePointRow[];
  stats: TextStats;
  hidden: number;
}

export const MAX_CODE_POINT_ROWS = 500;

export function inspectUnicode(input: string): UnicodeReport {
  const all: CodePointRow[] = [];
  let index = 0;
  for (const char of input) {
    const code = char.codePointAt(0) ?? 0;
    const units: string[] = [];
    for (let i = 0; i < char.length; i += 1) {
      units.push(char.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase());
    }
    all.push({
      index,
      char,
      code,
      hex: `U+${code.toString(16).padStart(4, '0').toUpperCase()}`,
      decimal: String(code),
      utf8: hexBytes(new TextEncoder().encode(char)),
      utf16: units.join(' '),
      category: codePointCategory(char),
      note: codePointNote(char),
    });
    index += 1;
  }

  return {
    rows: all.slice(0, MAX_CODE_POINT_ROWS),
    stats: textStats(input),
    hidden: Math.max(0, all.length - MAX_CODE_POINT_ROWS),
  };
}

const CLAIM_MEANINGS: Record<string, string> = {
  iss: 'Issuer — who created the token',
  sub: 'Subject — who the token is about',
  aud: 'Audience — who the token is meant for',
  exp: 'Expiration time (seconds since 1970)',
  nbf: 'Not before (seconds since 1970)',
  iat: 'Issued at (seconds since 1970)',
  jti: 'JWT ID — unique identifier for this token',
  scope: 'OAuth scope granted to the token',
  azp: 'Authorized party',
  nonce: 'Replay-protection value',
};

const STANDARD_CLAIM_ORDER = ['iss', 'sub', 'aud', 'exp', 'nbf', 'iat', 'jti', 'scope', 'azp', 'nonce'];

function formatRelative(seconds: number): string {
  const diffMs = seconds * 1000 - Date.now();
  const future = diffMs >= 0;
  const abs = Math.abs(diffMs);
  const units: Array<[number, string]> = [
    [86400000 * 365, 'year'],
    [86400000 * 30, 'month'],
    [86400000, 'day'],
    [3600000, 'hour'],
    [60000, 'minute'],
  ];
  for (const [size, name] of units) {
    if (abs >= size) {
      const value = Math.round(abs / size);
      return future ? `in ${value} ${name}${value === 1 ? '' : 's'}` : `${value} ${name}${value === 1 ? '' : 's'} ago`;
    }
  }
  const value = Math.round(abs / 1000);
  return future ? `in ${value} s` : `${value} s ago`;
}

function formatTimestamp(seconds: number): string {
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return 'not a valid date';
  const iso = date.toISOString().replace('.000Z', 'Z');
  return `${iso} (${formatRelative(seconds)})`;
}

function displayValue(value: unknown): string {
  if (typeof value === 'string') return value;
  const json = JSON.stringify(value);
  return json === undefined ? String(value) : json;
}

function parseJwtSegment(segment: string, name: string): Record<string, unknown> {
  const bytes = base64ToBytes(segment);
  if (bytes.length === 0) throw new DecodeError(`The JWT ${name} segment is empty.`);
  const text = bytesToText(bytes, `Base64URL-decoded ${name}`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new DecodeError(
      `The JWT ${name} is Base64URL-encoded, but its content is not valid JSON. The token may be truncated or corrupted.`,
    );
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new DecodeError(`The JWT ${name} decodes to valid JSON, but not to a JSON object.`);
  }
  return parsed as Record<string, unknown>;
}

export interface JwtReport {
  view: JwtView;
  text: string;
}

/**
 * Decodes a JWT for inspection only. Nothing is verified: the signature is
 * displayed as a raw segment and never checked against a key.
 */
export function decodeJwt(raw: string): JwtReport {
  const token = raw.trim().replace(/^bearer\s+/i, '');
  if (!token) throw new DecodeError('Paste a JWT to inspect it.');
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new DecodeError(
      `A JWT has three dot-separated parts — header.payload.signature — but this input has ${parts.length}.`,
    );
  }

  const [headerSegment, payloadSegment, signatureSegment] = parts;
  const header = parseJwtSegment(headerSegment, 'header');
  const payload = parseJwtSegment(payloadSegment, 'payload');

  const warnings: string[] = [
    'The signature has not been verified. DECODE only decodes the token; nothing here proves that it is authentic, unmodified or trusted.',
  ];

  const algorithm = typeof header.alg === 'string' ? header.alg : undefined;
  if (algorithm === 'none') {
    warnings.push('The header declares "alg": "none", so this token is not signed at all.');
  }
  if (algorithm === undefined) {
    warnings.push('The header has no "alg" field. A JWT header normally names its signing algorithm.');
  }

  const facts: JwtFact[] = [];

  const signatureBytes = (() => {
    try {
      return base64ToBytes(signatureSegment).length;
    } catch {
      return 0;
    }
  })();

  facts.push({
    label: 'Signature',
    value:
      signatureSegment === ''
        ? 'absent — the token has no signature'
        : `${signatureSegment.length} characters, ${signatureBytes} bytes — not checked`,
    tone: signatureSegment === '' ? 'warn' : 'neutral',
  });

  const now = Date.now() / 1000;
  const exp = typeof payload.exp === 'number' ? payload.exp : undefined;
  const nbf = typeof payload.nbf === 'number' ? payload.nbf : undefined;

  if (exp !== undefined) {
    const expired = exp < now;
    facts.push({
      label: 'Expires',
      value: `${formatTimestamp(exp)}${expired ? ' — expired' : ''}`,
      tone: expired ? 'warn' : 'ok',
    });
    if (expired) warnings.push('The token has expired: its "exp" claim is in the past.');
  } else {
    facts.push({ label: 'Expires', value: 'no "exp" claim — the token does not expire' });
  }

  if (nbf !== undefined) {
    const notYet = nbf > now;
    facts.push({
      label: 'Valid from',
      value: `${formatTimestamp(nbf)}${notYet ? ' — not valid yet' : ''}`,
      tone: notYet ? 'warn' : 'ok',
    });
    if (notYet) warnings.push('The token is not valid yet: its "nbf" claim is in the future.');
  }
  if (typeof payload.iat === 'number') {
    facts.push({ label: 'Issued', value: formatTimestamp(payload.iat) });
  }

  const keys = Object.keys(payload);
  const ordered = [
    ...STANDARD_CLAIM_ORDER.filter((key) => keys.includes(key)),
    ...keys.filter((key) => !STANDARD_CLAIM_ORDER.includes(key)),
  ];
  const claims: JwtClaim[] = ordered.map((key) => {
    const value = payload[key];
    const isDateClaim = (key === 'exp' || key === 'nbf' || key === 'iat') && typeof value === 'number';
    return {
      key,
      value: isDateClaim ? `${displayValue(value)} — ${formatTimestamp(value as number)}` : displayValue(value),
      meaning: CLAIM_MEANINGS[key] ?? '',
    };
  });

  const prettyHeader = JSON.stringify(header, null, 2);
  const prettyPayload = JSON.stringify(payload, null, 2);

  const view: JwtView = {
    type: 'jwt',
    blocks: [
      { label: 'Header', text: prettyHeader },
      { label: 'Payload', text: prettyPayload },
      {
        label: 'Signature',
        text: signatureSegment === '' ? '(none — this token is not signed)' : signatureSegment,
      },
    ],
    claims,
    facts,
    warnings,
  };

  return {
    text: JSON.stringify({ header, payload }, null, 2),
    view,
  };
}
