import { describe, expect, it } from 'vitest';
import {
  base64ToBytes,
  binaryToText,
  bytesToBase64,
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
} from '../src/core/encoding';
import { DecodeError } from '../src/core/types';

const BS = String.fromCharCode(92);
const LF = String.fromCharCode(10);
const TAB = String.fromCharCode(9);
const SOH = String.fromCharCode(1);

describe('Base64', () => {
  it('encodes known values', () => {
    expect(encodeBase64('Hello')).toBe('SGVsbG8=');
    expect(encodeBase64('Hello, World!')).toBe('SGVsbG8sIFdvcmxkIQ==');
    expect(encodeBase64('')).toBe('');
  });

  it('round-trips ASCII, Unicode and emoji', () => {
    for (const sample of ['Grüezi 👋 — naïve', `line${LF}break${TAB}tab`, '日本語テキスト', '']) {
      expect(decodeBase64(encodeBase64(sample))).toBe(sample);
    }
  });

  it('accepts URL-safe input, missing padding, whitespace and data URLs', () => {
    expect(decodeBase64('Pz8_')).toBe('???');
    expect(decodeBase64('Pz8/')).toBe('???');
    expect(decodeBase64('SGVs bG8')).toBe('Hello');
    expect(decodeBase64('data:text/plain;base64,SGVsbG8=')).toBe('Hello');
    expect(decodeBase64('SGVsbG8=')).toBe('Hello');
  });

  it('explains invalid characters, length and binary payloads', () => {
    expect(() => decodeBase64('SGVsbG8*')).toThrow(DecodeError);
    expect(() => decodeBase64('SGVsbG8*')).toThrow(/not a Base64 character/);
    expect(() => decodeBase64('A')).toThrow(/valid length/);
    expect(() => decodeBase64('/w==')).toThrow(/UTF-8/);
  });

  it('converts bytes symmetrically', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255]);
    expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(Array.from(bytes));
  });
});

describe('URL encoding', () => {
  it('percent-encodes components', () => {
    expect(encodeUrlComponent('a b&c')).toBe('a%20b%26c');
    expect(encodeUrlComponent('hello?x=1')).toBe('hello%3Fx%3D1');
  });

  it('round-trips Unicode', () => {
    const sample = 'Grüezi, & Co. = 100%';
    expect(decodeUrlComponent(encodeUrlComponent(sample))).toBe(sample);
  });

  it('does not treat + as a space', () => {
    expect(decodeUrlComponent('a+b')).toBe('a+b');
  });

  it('reports malformed percent-encoding', () => {
    expect(() => decodeUrlComponent('%E0%A4%A')).toThrow(/percent-escape/);
    expect(() => decodeUrlComponent('100%')).toThrow(/percent-escape/);
  });
});

describe('HTML entities', () => {
  it('escapes markup characters', () => {
    expect(encodeHtmlEntities('<a href="x">A & B</a>')).toBe(
      '&lt;a href=&quot;x&quot;&gt;A &amp; B&lt;/a&gt;',
    );
    expect(encodeHtmlEntities("it's")).toBe('it&#39;s');
  });

  it('writes non-ASCII characters as numeric entities', () => {
    expect(encodeHtmlEntities('é')).toBe('&#233;');
    expect(encodeHtmlEntities('👋')).toBe('&#128075;');
  });

  it('decodes named, decimal and hex entities', () => {
    expect(decodeHtmlEntities('Caf&eacute; &#8212; &#x1F44B;')).toBe('Café — 👋');
    expect(decodeHtmlEntities('&lt;p&gt;&amp;&quot;&#39;&nbsp;')).toBe(
      `<p>&"'\u00a0`,
    );
  });

  it('leaves unknown entities untouched', () => {
    expect(decodeHtmlEntities('&nope; &amp')).toBe('&nope; &amp');
  });

  it('round-trips mixed content', () => {
    const sample = 'Grüezi & <tag attr="1"> 👋';
    expect(decodeHtmlEntities(encodeHtmlEntities(sample))).toBe(sample);
  });

  it('rejects impossible numeric entities', () => {
    expect(() => decodeHtmlEntities('&#x110000;')).toThrow(/Unicode range/);
    expect(() => decodeHtmlEntities('&#xD800;')).toThrow(/surrogate/);
  });
});

describe('Hex', () => {
  it('converts text to hex and back', () => {
    expect(textToHex('Hi')).toBe('48 69');
    expect(hexToText('48 69')).toBe('Hi');
    expect(hexToText('0x48, 0x69')).toBe('Hi');
    expect(hexToText('4869')).toBe('Hi');
  });

  it('uses one byte per character only for ASCII', () => {
    expect(textToHex('é')).toBe('c3 a9');
    expect(hexToText('c3 a9')).toBe('é');
  });

  it('round-trips emoji', () => {
    expect(hexToText(textToHex('👋'))).toBe('👋');
  });

  it('reports odd digit counts and invalid characters', () => {
    expect(() => hexToText('4 8 6')).toThrow(/two digits per byte/);
    expect(() => hexToText('zz')).toThrow(/not a hex digit/);
    expect(() => hexToText('ff')).toThrow(/UTF-8/);
  });
});

describe('Binary', () => {
  it('converts text to binary and back', () => {
    expect(textToBinary('Hi')).toBe('01001000 01101001');
    expect(binaryToText('01001000 01101001')).toBe('Hi');
    expect(binaryToText('0b01001000 0b01101001')).toBe('Hi');
    expect(binaryToText('0100100001101001')).toBe('Hi');
  });

  it('round-trips Unicode', () => {
    expect(binaryToText(textToBinary('Grüezi 👋'))).toBe('Grüezi 👋');
  });

  it('reports malformed input', () => {
    expect(() => binaryToText('0100100')).toThrow(/eight digits per byte/);
    expect(() => binaryToText('01001002')).toThrow(/not binary/);
  });
});

describe('JSON escaping', () => {
  it('escapes required characters and control characters', () => {
    expect(jsonEscape('say "hi"')).toBe(`say ${BS}"hi${BS}"`);
    expect(jsonEscape(`a${LF}b${TAB}c`)).toBe(`a${BS}nb${BS}tc`);
    expect(jsonEscape(SOH)).toBe(`${BS}u0001`);
    expect(jsonEscape(`back${BS}slash`)).toBe(`back${BS}${BS}slash`);
  });

  it('unescapes the same sequences', () => {
    expect(jsonUnescape(`say ${BS}"hi${BS}"`)).toBe('say "hi"');
    expect(jsonUnescape(`a${BS}nb${BS}tc`)).toBe(`a${LF}b${TAB}c`);
    expect(jsonUnescape(`caf${BS}u00e9`)).toBe('café');
  });

  it('ignores one pair of surrounding quotes', () => {
    expect(jsonEscape('"a"')).toBe('a');
    expect(jsonUnescape(`"a${BS}nb"`)).toBe(`a${LF}b`);
  });

  it('round-trips arbitrary text', () => {
    const sample = `quote " slash ${BS} newline${LF} tab${TAB} unicode é 👋`;
    expect(jsonUnescape(jsonEscape(sample))).toBe(sample);
  });

  it('reports invalid escapes', () => {
    expect(() => jsonUnescape(`bad ${BS}q escape`)).toThrow(/Unknown escape/);
    expect(() => jsonUnescape(`bad ${BS}u12`)).toThrow(/four hex digits/);
    expect(() => jsonUnescape(`trailing ${BS}`)).toThrow(/lone backslash/);
  });
});
