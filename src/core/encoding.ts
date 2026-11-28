/**
 * Pure, dependency-free encoders and decoders.
 * Every function works on strings and bytes only — no DOM, no network.
 */

import { DecodeError } from './types';

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = (() => {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64_ALPHABET.length; i += 1) {
    table[B64_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

export function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** Decodes bytes as UTF-8 text, or explains why that is impossible. */
export function bytesToText(bytes: Uint8Array, origin = 'decoded bytes'): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new DecodeError(
      `The ${origin} are not valid UTF-8 text. They are probably binary data — an image, an archive or an encrypted payload.`,
    );
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const byte0 = bytes[i];
    const byte1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const byte2 = i + 2 < bytes.length ? bytes[i + 2] : 0;

    out += B64_ALPHABET[byte0 >> 2];
    out += B64_ALPHABET[((byte0 & 0x03) << 4) | (byte1 >> 4)];
    out += i + 1 < bytes.length ? B64_ALPHABET[((byte1 & 0x0f) << 2) | (byte2 >> 6)] : '=';
    out += i + 2 < bytes.length ? B64_ALPHABET[byte2 & 0x3f] : '=';
  }
  return out;
}

/**
 * Accepts standard and URL-safe Base64, optional padding and whitespace.
 * A full `data:…;base64,` prefix is ignored so pasted data URLs work.
 */
export function base64ToBytes(raw: string): Uint8Array {
  let input = raw.trim();
  const dataUrl = /^data:[^,]*;base64,/i.exec(input);
  if (dataUrl) input = input.slice(dataUrl[0].length);
  input = input.replace(/\\s+/g, '');
  if (!input) return new Uint8Array(0);

  const invalid = /[^A-Za-z0-9+/\\-_=]/.exec(input);
  if (invalid) {
    throw new DecodeError(
      `“${invalid[0]}” is not a Base64 character. Base64 uses A–Z, a–z, 0–9, “+”, “/” and “=” for padding.`,
    );
  }
  if (input.replace(/=+$/, '').includes('=')) {
    throw new DecodeError('Base64 padding (=) may only appear at the end of the input.');
  }

  const body = input.replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
  if (body.length % 4 === 1) {
    throw new DecodeError(
      `This Base64 input has ${body.length} significant characters, which is not a valid length. Check for a missing or extra character.`,
    );
  }

  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of body) {
    const value = B64_LOOKUP[char.charCodeAt(0)];
    if (value < 0) throw new DecodeError(`“${char}” is not a Base64 character.`);
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
      buffer &= (1 << bits) - 1;
    }
  }

  return Uint8Array.from(bytes);
}

export function encodeBase64(text: string): string {
  return bytesToBase64(utf8Bytes(text));
}

export function decodeBase64(text: string): string {
  return bytesToText(base64ToBytes(text), 'Base64-decoded bytes');
}

export function encodeUrlComponent(text: string): string {
  try {
    return encodeURIComponent(text);
  } catch {
    throw new DecodeError('The input contains a lone surrogate (an incomplete UTF-16 pair), which cannot be percent-encoded.');
  }
}

export function decodeUrlComponent(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    const broken = /%(?![0-9a-fA-F]{2})/.exec(text);
    if (broken) {
      throw new DecodeError(
        `“${text.slice(broken.index, broken.index + 3)}” is not a valid percent-escape. A “%” must be followed by two hex digits, for example %20.`,
      );
    }
    throw new DecodeError(
      'This is not valid percent-encoding. The escapes may be incomplete or may decode to bytes that are not valid UTF-8.',
    );
  }
}

/** Common HTML named entities, plus the numeric forms every decoder handles. */
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\\u00a0',
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  laquo: '«',
  raquo: '»',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  middot: '·',
  deg: '°',
  plusmn: '±',
  times: '×',
  divide: '÷',
  frac12: '½',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  sect: '§',
  para: '¶',
  larr: '←',
  rarr: '→',
  harr: '↔',
  agrave: 'à',
  aacute: 'á',
  acirc: 'â',
  auml: 'ä',
  aring: 'å',
  aelig: 'æ',
  ccedil: 'ç',
  egrave: 'è',
  eacute: 'é',
  ecirc: 'ê',
  euml: 'ë',
  igrave: 'ì',
  iacute: 'í',
  icirc: 'î',
  iuml: 'ï',
  ntilde: 'ñ',
  ograve: 'ò',
  oacute: 'ó',
  ocirc: 'ô',
  otilde: 'õ',
  ouml: 'ö',
  oslash: 'ø',
  ugrave: 'ù',
  uacute: 'ú',
  ucirc: 'û',
  uuml: 'ü',
  szlig: 'ß',
};

/** Escapes markup characters and writes other non-ASCII characters as numeric entities. */
export function encodeHtmlEntities(text: string): string {
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (char === '&') out += '&amp;';
    else if (char === '<') out += '&lt;';
    else if (char === '>') out += '&gt;';
    else if (char === '"') out += '&quot;';
    else if (char === "'") out += '&#39;';
    else if (code > 0x7e && code !== 0xa0) out += `&#${code};`;
    else out += char;
  }
  return out;
}

/** Decodes named and numeric entities. Unknown names are left untouched. */
export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#[xX]?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (match, body: string) => {
    if (body.startsWith('#')) {
      const isHex = body[1] === 'x' || body[1] === 'X';
      const digits = isHex ? body.slice(2) : body.slice(1);
      const code = Number.parseInt(digits, isHex ? 16 : 10);
      if (!Number.isFinite(code) || code > 0x10ffff) {
        throw new DecodeError(`“${match}” is outside the Unicode range (U+0000 to U+10FFFF).`);
      }
      if (code >= 0xd800 && code <= 0xdfff) {
        throw new DecodeError(`“${match}” is a surrogate code point, which cannot stand on its own.`);
      }
      return String.fromCodePoint(code);
    }
    const named = NAMED_ENTITIES[body];
    if (named !== undefined) return named;
    const lower = NAMED_ENTITIES[body.toLowerCase()];
    return lower !== undefined ? lower : match;
  });
}

export function textToHex(text: string): string {
  return Array.from(utf8Bytes(text), (byte) => byte.toString(16).padStart(2, '0')).join(' ');
}

export function hexToText(input: string): string {
  const cleaned = input.replace(/0x/gi, ' ').replace(/[\\s,;:|\\-]/g, '');
  if (!cleaned) return '';
  const invalid = /[^0-9a-fA-F]/.exec(cleaned);
  if (invalid) {
    throw new DecodeError(
      `“${invalid[0]}” is not a hex digit. Hex input uses 0–9 and A–F, optionally separated by spaces.`,
    );
  }
  if (cleaned.length % 2 !== 0) {
    throw new DecodeError(
      `Hex input needs two digits per byte, but this has ${cleaned.length} digits. Add the missing digit or remove one.`,
    );
  }
  const bytes = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return bytesToText(bytes, 'hex-decoded bytes');
}

export function textToBinary(text: string): string {
  return Array.from(utf8Bytes(text), (byte) => byte.toString(2).padStart(8, '0')).join(' ');
}

export function binaryToText(input: string): string {
  const groups = input.trim().split(/[\\s,;:|\\-_]+/).filter(Boolean);
  let bits = '';
  for (const group of groups) {
    const cleaned = group.replace(/^0b/i, '');
    if (!/^[01]+$/.test(cleaned)) {
      throw new DecodeError(
        `“${group}” is not binary. Binary input uses only 0 and 1, grouped in eight digits per byte.`,
      );
    }
    bits += cleaned;
  }
  if (!bits) return '';
  if (bits.length % 8 !== 0) {
    throw new DecodeError(
      `Binary input needs eight digits per byte, but this has ${bits.length} digits. Check for a missing or extra bit.`,
    );
  }
  const bytes = new Uint8Array(bits.length / 8);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  }
  return bytesToText(bytes, 'binary-decoded bytes');
}

/** Strips a single pair of surrounding quotes, if present. */
export function stripQuotes(text: string): string {
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    return text.slice(1, -1);
  }
  return text;
}

export function jsonEscape(input: string): string {
  const text = stripQuotes(input);
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    switch (char) {
      case '"':
        out += '\\\\"';
        break;
      case '\\':
        out += '\\\\\\\\';
        break;
      case '\\b':
        out += '\\\\b';
        break;
      case '\\f':
        out += '\\\\f';
        break;
      case '\\n':
        out += '\\\\n';
        break;
      case '\\r':
        out += '\\\\r';
        break;
      case '\\t':
        out += '\\\\t';
        break;
      case '\\u2028':
        out += '\\\\u2028';
        break;
      case '\\u2029':
        out += '\\\\u2029';
        break;
      default:
        out += code < 0x20 ? `\\\\u${code.toString(16).padStart(4, '0')}` : char;
    }
  }
  return out;
}

export function jsonUnescape(input: string): string {
  const text = stripQuotes(input);
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char !== '\\\\') {
      out += char;
      continue;
    }
    const next = text[i + 1];
    if (next === undefined) {
      throw new DecodeError('The input ends with a lone backslash. A backslash must start an escape sequence such as \\\\n.');
    }
    i += 1;
    switch (next) {
      case '"':
        out += '"';
        break;
      case '\\\\':
        out += '\\\\';
        break;
      case '/':
        out += '/';
        break;
      case 'b':
        out += '\\b';
        break;
      case 'f':
        out += '\\f';
        break;
      case 'n':
        out += '\\n';
        break;
      case 'r':
        out += '\\r';
        break;
      case 't':
        out += '\\t';
        break;
      case 'u': {
        const hex = text.slice(i + 1, i + 5);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
          throw new DecodeError(
            `Invalid Unicode escape at position ${i}: “${hex}” needs exactly four hex digits, for example 00e9.`,
          );
        }
        out += String.fromCharCode(Number.parseInt(hex, 16));
        i += 4;
        break;
      }
      default:
        throw new DecodeError(
          `Unknown escape sequence “\\\\${next}” at position ${i - 1}. JSON supports the escapes for quote, backslash, slash, backspace, form feed, newline, carriage return, tab and any four-digit Unicode escape.`,
        );
    }
  }
  return out;
}
