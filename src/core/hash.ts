/** Hashing through the Web Crypto API. */

import { bytesToBase64, utf8Bytes } from './encoding';
import { DecodeError } from './types';

export type HashAlgorithm = 'SHA-256' | 'SHA-384' | 'SHA-512';

export interface HashDigest {
  algorithm: HashAlgorithm;
  hex: string;
  base64: string;
  bytes: number;
}

export async function hashText(algorithm: HashAlgorithm, text: string): Promise<HashDigest> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new DecodeError(
      'Web Crypto is not available here. Hashing needs a secure context — open DECODE over HTTPS or on localhost.',
    );
  }
  const encoded = utf8Bytes(text);
  const input = new Uint8Array(encoded.byteLength);
  input.set(encoded);
  const digest = new Uint8Array(await subtle.digest(algorithm, input));
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return { algorithm, hex, base64: bytesToBase64(digest), bytes: digest.length };
}
