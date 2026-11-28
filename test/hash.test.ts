import { describe, expect, it } from 'vitest';
import { hashText } from '../src/core/hash';
import { generateUuid } from '../src/core/uuid';

describe('hashing', () => {
  it('matches the published SHA-256 vector for "abc"', async () => {
    const digest = await hashText('SHA-256', 'abc');
    expect(digest.hex).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(digest.bytes).toBe(32);
  });

  it('matches the published SHA-384 vector for "abc"', async () => {
    const digest = await hashText('SHA-384', 'abc');
    expect(digest.hex).toBe(
      'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7',
    );
    expect(digest.bytes).toBe(48);
  });

  it('matches the published SHA-512 vector for "abc"', async () => {
    const digest = await hashText('SHA-512', 'abc');
    expect(digest.hex).toBe(
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    );
    expect(digest.bytes).toBe(64);
  });

  it('hashes UTF-8 bytes, not characters', async () => {
    const ascii = await hashText('SHA-256', 'abc');
    const unicode = await hashText('SHA-256', 'abc');
    const emoji = await hashText('SHA-256', '👋');
    expect(ascii.hex).not.toBe(emoji.hex);
    expect(unicode.hex).toBe(ascii.hex);
    expect(emoji.base64).toHaveLength(44);
  });

  it('is deterministic', async () => {
    const first = await hashText('SHA-256', 'NAERdev');
    const second = await hashText('SHA-256', 'NAERdev');
    expect(first.hex).toBe(second.hex);
  });
});

describe('UUID generation', () => {
  it('creates a version 4 UUID with the RFC 4122 variant', () => {
    for (let index = 0; index < 50; index += 1) {
      expect(generateUuid()).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    }
  });

  it('does not repeat itself', () => {
    const ids = new Set(Array.from({ length: 200 }, () => generateUuid()));
    expect(ids.size).toBe(200);
  });
});
