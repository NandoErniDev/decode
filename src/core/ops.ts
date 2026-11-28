/** The operation registry: one entry per tool, grouped by category. */

import {
  bytesToBase64,
  binaryToText,
  decodeBase64,
  decodeHtmlEntities,
  decodeUrlComponent,
  encodeBase64,
  encodeHtmlEntities,
  encodeUrlComponent,
  hexToText,
  jsonEscape,
  jsonUnescape,
  textToBinary,
  textToHex,
  utf8Bytes,
} from './encoding';
import { hashText, type HashAlgorithm } from './hash';
import { decodeJwt, inspectUnicode, textStats } from './inspect';
import { generateUuid } from './uuid';
import type { OpResult, TextStats } from './types';

export type CategoryId = 'encode' | 'decode' | 'inspect' | 'hash' | 'generate';

export interface Category {
  id: CategoryId;
  label: string;
  summary: string;
}

export const CATEGORIES: Category[] = [
  { id: 'encode', label: 'Encode', summary: 'Turn readable text into a transport format' },
  { id: 'decode', label: 'Decode', summary: 'Read an encoded string back as text' },
  { id: 'inspect', label: 'Inspect', summary: 'Look inside a string without changing it' },
  { id: 'hash', label: 'Hash', summary: 'One-way digests through Web Crypto' },
  { id: 'generate', label: 'Generate', summary: 'Create fresh random identifiers' },
];

export interface Operation {
  id: string;
  name: string;
  category: CategoryId;
  /** The reverse operation, used by Swap. Missing for inspect, hash and generate. */
  inverse?: string;
  /** The operation invents its output and ignores the input. */
  noInput?: boolean;
  /** Short explanation shown in the tool's About card. */
  description: string;
  /** One concrete input → output example. */
  example: string;
  /** A valid sample the Sample button can load. */
  sample?: string;
  run: (input: string) => OpResult | Promise<OpResult>;
}

function text(value: string, note?: string): OpResult {
  return note ? { text: value, note } : { text: value };
}

function summaryText(stats: TextStats): string {
  return [
    `Characters: ${stats.characters}`,
    `Words: ${stats.words}`,
    `Bytes: ${stats.bytes}`,
    `Code points: ${stats.codePoints}`,
    `Graphemes: ${stats.graphemes}`,
    `Lines: ${stats.lines}`,
  ].join('\n');
}

function base64UrlJson(value: unknown): string {
  return bytesToBase64(utf8Bytes(JSON.stringify(value)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** A demonstration token: signed with nothing, valid until 2033. Never verified. */
const SAMPLE_JWT = [
  base64UrlJson({ alg: 'HS256', typ: 'JWT' }),
  base64UrlJson({
    sub: '1234567890',
    name: 'Nando Erni',
    role: 'admin',
    iat: 1700000000,
    exp: 2000000000,
  }),
  base64UrlJson('demo-signature-not-verified'),
].join('.');

function hashOperation(
  id: string,
  name: string,
  algorithm: HashAlgorithm,
  description: string,
): Operation {
  return {
    id,
    name,
    category: 'hash',
    description,
    example: `"NAERdev" → ${algorithm} digest as 64-hex characters.`,
    sample: 'NAERdev',
    async run(input): Promise<OpResult> {
      if (!input) return { text: '' };
      const digest = await hashText(algorithm, input);
      return {
        text: digest.hex,
        view: {
          type: 'hash',
          algorithm: digest.algorithm,
          hex: digest.hex,
          base64: digest.base64,
          bytes: digest.bytes,
        },
        note: `${algorithm} · ${digest.bytes} bytes (${digest.bytes * 8} bits) · over ${new TextEncoder().encode(input).length} input bytes`,
      };
    },
  };
}

export const OPERATIONS: Operation[] = [
  {
    id: 'base64-encode',
    name: 'Base64 encode',
    category: 'encode',
    inverse: 'base64-decode',
    description:
      'Base64 turns bytes into 64 printable ASCII characters so binary data can travel through text-only channels such as JSON, email and URLs. DECODE encodes the UTF-8 bytes of your input; nothing is encrypted.',
    example: '"Hello" → "SGVsbG8="',
    sample: 'Hello, NAERdev.',
    run(input) {
      if (!input) return { text: '' };
      const value = encodeBase64(input);
      return text(value, `${value.length} Base64 characters · ${utf8Bytes(input).length} input bytes`);
    },
  },
  {
    id: 'base64-decode',
    name: 'Base64 decode',
    category: 'decode',
    inverse: 'base64-encode',
    description:
      'Base64 decoding recovers the original bytes and reads them as UTF-8 text. Both the standard and URL-safe alphabets are accepted, padding is optional, and a pasted data: URL prefix is ignored.',
    example: '"SGVsbG8=" → "Hello"',
    sample: 'SGVsbG8sIE5BRVJkZXYu',
    run(input) {
      if (!input) return { text: '' };
      const value = decodeBase64(input);
      return text(value, `${utf8Bytes(value).length} bytes decoded`);
    },
  },
  {
    id: 'url-encode',
    name: 'URL encode',
    category: 'encode',
    inverse: 'url-decode',
    description:
      'Percent-encodes every character that is not allowed inside a URL component. Spaces become %20 — this is not form encoding, where spaces become “+”.',
    example: '"a b&c" → "a%20b%26c"',
    sample: 'hello world & goodbye=1',
    run(input) {
      if (!input) return { text: '' };
      return text(encodeUrlComponent(input));
    },
  },
  {
    id: 'url-decode',
    name: 'URL decode',
    category: 'decode',
    inverse: 'url-encode',
    description:
      'Reverses percent-encoding back into characters. A “+” is left untouched, because a plus only means a space in form encoding, not in a URL path.',
    example: '"a%20b%26c" → "a b&c"',
    sample: 'hello%20world%20%26%20goodbye%3D1',
    run(input) {
      if (!input) return { text: '' };
      return text(decodeUrlComponent(input));
    },
  },
  {
    id: 'html-encode',
    name: 'HTML entity encode',
    category: 'encode',
    inverse: 'html-decode',
    description:
      'Escapes the characters that carry meaning in HTML, such as ampersands and angle brackets, and writes other non-ASCII characters as numeric entities. The result is safe to place in markup and in text content.',
    example: '"<b>Hi</b>" → "&lt;b&gt;Hi&lt;/b&gt;"',
    sample: '<a href="https://naerdev.ch">Nando & Co.</a>',
    run(input) {
      if (!input) return { text: '' };
      return text(encodeHtmlEntities(input));
    },
  },
  {
    id: 'html-decode',
    name: 'HTML entity decode',
    category: 'decode',
    inverse: 'html-encode',
    description:
      'Turns named and numeric HTML entities back into characters, including accented letters such as &eacute;. Unknown entity names are left exactly as they are instead of being guessed.',
    example: '"&lt;p&gt;" → "<p>"',
    sample: '&lt;p&gt;Caf&eacute; &amp; bar &#8212; 2026&lt;/p&gt;',
    run(input) {
      if (!input) return { text: '' };
      return text(decodeHtmlEntities(input));
    },
  },
  {
    id: 'text-to-hex',
    name: 'Text → hex',
    category: 'encode',
    inverse: 'hex-to-text',
    description:
      'Writes every UTF-8 byte of the input as two lowercase hex digits, separated by spaces. Accented characters and emoji take more than one byte, so one character is not always two digits.',
    example: '"Hi" → "48 69"',
    sample: 'NAERdev',
    run(input) {
      if (!input) return { text: '' };
      const value = textToHex(input);
      return text(value, `${value.split(' ').length} bytes`);
    },
  },
  {
    id: 'hex-to-text',
    name: 'Hex → text',
    category: 'decode',
    inverse: 'text-to-hex',
    description:
      'Reads hex bytes as UTF-8 text. Spaces, commas, colons and 0x prefixes are all accepted, and the byte count must be even — each byte needs two digits.',
    example: '"48 69" → "Hi"',
    sample: '4e 41 45 52 64 65 76',
    run(input) {
      if (!input) return { text: '' };
      return text(hexToText(input));
    },
  },
  {
    id: 'text-to-binary',
    name: 'Text → binary',
    category: 'encode',
    inverse: 'binary-to-text',
    description:
      'Writes every UTF-8 byte of the input as eight binary digits, separated by spaces. It is the same data as hex, only longer and more literal.',
    example: '"Hi" → "01001000 01101001"',
    sample: 'Hi',
    run(input) {
      if (!input) return { text: '' };
      return text(textToBinary(input));
    },
  },
  {
    id: 'binary-to-text',
    name: 'Binary → text',
    category: 'decode',
    inverse: 'text-to-binary',
    description:
      'Reads groups of eight bits as UTF-8 bytes and turns them back into text. A 0b prefix is allowed; whitespace between groups is ignored.',
    example: '"01001000 01101001" → "Hi"',
    sample: '01001000 01101001',
    run(input) {
      if (!input) return { text: '' };
      return text(binaryToText(input));
    },
  },
  {
    id: 'json-escape',
    name: 'JSON escape',
    category: 'encode',
    inverse: 'json-unescape',
    description:
      'Escapes a string so it can sit inside a JSON string literal: quotes, backslashes, newlines and control characters become escape sequences. Surrounding quotes in the input are ignored, and no quotes are added to the output.',
    example: 'A quote becomes an escape sequence',
    sample: 'Line one\nLine "two"\tEnd',
    run(input) {
      if (!input) return { text: '' };
      return text(jsonEscape(input));
    },
  },
  {
    id: 'json-unescape',
    name: 'JSON unescape',
    category: 'decode',
    inverse: 'json-escape',
    description:
      'Resolves JSON escape sequences for newlines, tabs, quotes and Unicode code points back into real characters. An unknown or incomplete escape is reported instead of silently ignored.',
    example: 'An escape sequence becomes a real character',
    sample: jsonEscape('Line one\nLine "two"\tEnd'),
    run(input) {
      if (!input) return { text: '' };
      return text(jsonUnescape(input));
    },
  },
  {
    id: 'unicode-inspect',
    name: 'Unicode inspector',
    category: 'inspect',
    description:
      'Lists every Unicode code point in the input with its UTF-8 bytes, UTF-16 units and general category. Surrogate pairs, combining marks and zero-width characters become visible instead of hiding inside the text.',
    example: '"é" → U+00E9 · 2 UTF-8 bytes',
    sample: 'NAERdev — naïve 👋',
    run(input) {
      if (!input) return { text: '' };
      const report = inspectUnicode(input);
      const lines = report.rows.map(
        (row) =>
          `${row.hex}  ${row.char || '(none)'}  ${row.category}  UTF-8 ${row.utf8}  UTF-16 ${row.utf16}`,
      );
      return {
        text: lines.join('\n'),
        view: { type: 'codepoints', rows: report.rows, stats: report.stats, hidden: report.hidden },
        note: `${report.stats.codePoints} code points · ${report.stats.graphemes} grapheme clusters · ${report.stats.bytes} UTF-8 bytes`,
      };
    },
  },
  {
    id: 'jwt-decode',
    name: 'JWT decoder',
    category: 'inspect',
    description:
      'Splits a JWT into header, payload and signature and decodes the two Base64URL JSON segments, with dates for exp, nbf and iat. The signature is shown, never checked: this is decoding, not verification, and the contents are not proof of anything.',
    example: 'header.payload.signature → header and payload as JSON',
    sample: SAMPLE_JWT,
    run(input) {
      if (!input) return { text: '' };
      const report = decodeJwt(input);
      return {
        text: report.text,
        view: report.view,
        warnings: report.view.warnings,
      };
    },
  },
  {
    id: 'text-stats',
    name: 'Character, word & byte count',
    category: 'inspect',
    description:
      'Counts what “length” actually means: characters as Unicode code points, user-perceived grapheme clusters, words, UTF-8 bytes and lines. “héllo” is five characters but six bytes; an emoji is one character, two UTF-16 units and four bytes.',
    example: '"héllo 👋" → 7 characters · 11 bytes',
    sample: 'DECODE counts characters, words and bytes — locally.',
    run(input) {
      const stats = textStats(input);
      return {
        text: summaryText(stats),
        view: { type: 'stats', stats },
        note: 'Nothing is uploaded; the counts are computed on this device.',
      };
    },
  },
  hashOperation(
    'hash-sha256',
    'SHA-256',
    'SHA-256',
    'Hashes the UTF-8 bytes of the input with SHA-256 through the Web Crypto API and shows the 32-byte digest as hex and Base64. Hashing is one-way: the same input always yields the same digest.',
  ),
  hashOperation(
    'hash-sha384',
    'SHA-384',
    'SHA-384',
    'Hashes the UTF-8 bytes of the input with SHA-384 and shows the 48-byte digest as hex and Base64. It is a wider variant of SHA-512 with a different initial state.',
  ),
  hashOperation(
    'hash-sha512',
    'SHA-512',
    'SHA-512',
    'Hashes the UTF-8 bytes of the input with SHA-512 and shows the 64-byte digest as hex and Base64. All hashing runs through Web Crypto on this device.',
  ),
  {
    id: 'uuid-generate',
    name: 'UUID generator',
    category: 'generate',
    noInput: true,
    description:
      'Creates a random UUID version 4 from the browser’s cryptographic random generator. 122 of its 128 bits are random; the other six mark the version and the RFC 4122 variant.',
    example: '→ 9f1c2e64-7a30-4d2b-9c1e-5b0d8a3f6c21',
    async run(): Promise<OpResult> {
      const id = generateUuid();
      return text(id, 'Version 4 · RFC 4122 variant · 122 random bits');
    },
  },
];

const OPERATION_MAP = new Map(OPERATIONS.map((operation) => [operation.id, operation]));

export function getOperation(id: string): Operation | undefined {
  return OPERATION_MAP.get(id);
}

export function categoryLabel(id: CategoryId): string {
  return CATEGORIES.find((category) => category.id === id)?.label ?? id;
}
