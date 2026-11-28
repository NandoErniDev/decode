/** Cryptographically random UUID v4 generation. */

import { DecodeError } from './types';

function formatUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function generateUuid(): string {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi) {
    throw new DecodeError('This browser does not expose a cryptographic random generator, so a UUID cannot be created safely.');
  }
  if (typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  if (typeof cryptoApi.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
    return formatUuid(bytes);
  }
  throw new DecodeError('This browser cannot produce secure random bytes, so a UUID cannot be created safely.');
}
