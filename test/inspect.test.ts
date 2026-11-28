import { describe, expect, it } from 'vitest';
import { encodeBase64 } from '../src/core/encoding';
import { decodeJwt, inspectUnicode, textStats } from '../src/core/inspect';
import { DecodeError } from '../src/core/types';

function base64Url(value: unknown): string {
  return encodeBase64(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('text statistics', () => {
  it('counts characters, words and bytes', () => {
    const stats = textStats('Hello world');
    expect(stats.characters).toBe(11);
    expect(stats.words).toBe(2);
    expect(stats.bytes).toBe(11);
    expect(stats.lines).toBe(1);
  });

  it('separates characters from UTF-8 bytes', () => {
    expect(textStats('héllo').characters).toBe(5);
    expect(textStats('héllo').bytes).toBe(6);
    expect(textStats('👋').characters).toBe(1);
    expect(textStats('👋').bytes).toBe(4);
  });

  it('counts grapheme clusters separately from code points', () => {
    const combined = textStats('e\u0301');
    expect(combined.characters).toBe(2);
    expect(combined.graphemes).toBe(1);
  });

  it('counts lines and non-whitespace characters', () => {
    expect(textStats('a\nb\nc').lines).toBe(3);
    expect(textStats(' a b ').nonWhitespace).toBe(2);
    expect(textStats('').lines).toBe(0);
    expect(textStats('').words).toBe(0);
    expect(textStats('').bytes).toBe(0);
  });

  it('counts hyphenated and apostrophised words as one', () => {
    expect(textStats("don't stop-believing now").words).toBe(3);
  });
});

describe('Unicode inspection', () => {
  it('breaks an emoji into one code point and a surrogate pair', () => {
    const report = inspectUnicode('👋');
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0].hex).toBe('U+1F44B');
    expect(report.rows[0].utf8).toBe('F0 9F 91 8B');
    expect(report.rows[0].utf16).toBe('D83D DC4B');
    expect(report.rows[0].category).toBe('Symbol');
  });

  it('reports ASCII bytes and marks combining characters', () => {
    const ascii = inspectUnicode('A').rows[0];
    expect(ascii.utf8).toBe('41');
    expect(ascii.utf16).toBe('0041');
    expect(ascii.category).toBe('Letter');

    const combining = inspectUnicode('e\u0301').rows[1];
    expect(combining.category).toBe('Mark');
    expect(combining.note).toMatch(/Combining mark/);
  });

  it('flags zero-width characters and caps very long input', () => {
    const zeroWidth = inspectUnicode('a\u200Bb').rows[1];
    expect(zeroWidth.note).toMatch(/Zero-width/);

    const long = inspectUnicode('a'.repeat(600));
    expect(long.rows).toHaveLength(500);
    expect(long.hidden).toBe(100);
  });
});

describe('JWT decoding', () => {
  const token = [
    base64Url({ alg: 'HS256', typ: 'JWT' }),
    base64Url({ sub: '42', name: 'Nando', iat: 1700000000, exp: 2000000000 }),
    'not-a-real-signature',
  ].join('.');

  it('decodes header and payload', () => {
    const report = decodeJwt(token);
    expect(report.view.blocks[0].label).toBe('Header');
    expect(JSON.parse(report.view.blocks[0].text)).toEqual({ alg: 'HS256', typ: 'JWT' });
    expect(JSON.parse(report.view.blocks[1].text)).toMatchObject({ sub: '42', name: 'Nando' });
    expect(report.view.claims.map((claim) => claim.key)).toEqual(['sub', 'exp', 'iat', 'name']);
  });

  it('never claims that the signature was verified', () => {
    const report = decodeJwt(token);
    expect(report.view.warnings[0]).toMatch(/signature has not been verified/i);
    expect(report.view.warnings.join(' ')).not.toMatch(/signature is valid/i);
    expect(report.view.facts[0].value).toMatch(/not checked/);
  });

  it('accepts a Bearer prefix', () => {
    expect(decodeJwt(`Bearer ${token}`).view.blocks[1].text).toContain('Nando');
  });

  it('flags unsigned and expired tokens', () => {
    const unsigned = [
      base64Url({ alg: 'none' }),
      base64Url({ sub: '1', exp: 1000000000 }),
      '',
    ].join('.');
    const report = decodeJwt(unsigned);
    expect(report.view.warnings.join(' ')).toMatch(/not signed at all/);
    expect(report.view.warnings.join(' ')).toMatch(/has expired/);
    expect(report.view.facts[0].tone).toBe('warn');
  });

  it('reports malformed tokens with understandable errors', () => {
    expect(() => decodeJwt('only.two')).toThrow(/three dot-separated parts/);
    expect(() => decodeJwt('')).toThrow(DecodeError);
    expect(() => decodeJwt(`${base64Url({ alg: 'HS256' })}.bm90LWpzb24.sig`)).toThrow(
      /not valid JSON/,
    );
    expect(() =>
      decodeJwt(`${base64Url('just a string')}.${base64Url({ sub: '1' })}.sig`),
    ).toThrow(/not to a JSON object/);
  });
});
