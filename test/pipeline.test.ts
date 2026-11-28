import { describe, expect, it } from 'vitest';
import { OPERATIONS, getOperation } from '../src/core/ops';
import { runPipeline } from '../src/core/pipeline';

describe('operation registry', () => {
  it('has unique ids and a complete description and example', () => {
    const ids = OPERATIONS.map((operation) => operation.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const operation of OPERATIONS) {
      expect(operation.description.length).toBeGreaterThan(40);
      expect(operation.example.length).toBeGreaterThan(0);
      expect(operation.run).toBeTypeOf('function');
    }
  });

  it('points inverses at real operations', () => {
    for (const operation of OPERATIONS) {
      if (!operation.inverse) continue;
      const inverse = getOperation(operation.inverse);
      expect(inverse, `${operation.id} → ${operation.inverse}`).toBeDefined();
      expect(inverse?.inverse).toBe(operation.id);
    }
  });

  it('runs every sample without throwing', async () => {
    for (const operation of OPERATIONS) {
      if (!operation.sample) continue;
      const result = await operation.run(operation.sample);
      expect(result.text.length, operation.id).toBeGreaterThan(0);
    }
  });

  it('covers every required tool', () => {
    const ids = new Set(OPERATIONS.map((operation) => operation.id));
    for (const id of [
      'base64-encode',
      'base64-decode',
      'url-encode',
      'url-decode',
      'html-encode',
      'html-decode',
      'text-to-hex',
      'hex-to-text',
      'text-to-binary',
      'binary-to-text',
      'unicode-inspect',
      'jwt-decode',
      'json-escape',
      'json-unescape',
      'hash-sha256',
      'hash-sha384',
      'hash-sha512',
      'uuid-generate',
      'text-stats',
    ]) {
      expect(ids.has(id), id).toBe(true);
    }
  });
});

describe('pipelines', () => {
  it('chains operations in order', async () => {
    const result = await runPipeline('Hello', ['base64-encode', 'url-encode']);
    expect(result.text).toBe(encodeURIComponent('SGVsbG8='));
  });

  it('round-trips through the reversed pipeline', async () => {
    const encoded = await runPipeline('Grüezi 👋', ['base64-encode', 'text-to-hex']);
    const decoded = await runPipeline(encoded.text, ['hex-to-text', 'base64-decode']);
    expect(decoded.text).toBe('Grüezi 👋');
  });

  it('names the failing step in the error message', async () => {
    await expect(runPipeline('Hello', ['base64-encode', 'hex-to-text'])).rejects.toThrow(
      /Step 2 \(Hex → text\) failed/,
    );
  });

  it('returns an empty result for an empty pipeline', async () => {
    expect((await runPipeline('Hello', [])).text).toBe('');
  });

  it('supports the generator as the only step and ignores the input', async () => {
    const result = await runPipeline('ignored', ['uuid-generate']);
    expect(result.text).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('exposes a hash view with hex and Base64', async () => {
    const result = await runPipeline('abc', ['hash-sha256']);
    expect(result.view?.type).toBe('hash');
    if (result.view?.type !== 'hash') throw new Error('unreachable');
    expect(result.view.hex).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(result.view.base64).toHaveLength(44);
  });
});
