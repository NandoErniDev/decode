# DECODE

Encoding, decoding and data inspection for developers — at [decode.naerdev.ch](https://decode.naerdev.ch).

Everything runs in the browser tab. There is no API, no analytics and no account, and input is never uploaded.

## Tools

| Group | Operations |
| --- | --- |
| Encode | Base64, URL component, HTML entities, text → hex, text → binary, JSON escape |
| Decode | Base64, URL component, HTML entities, hex → text, binary → text, JSON unescape |
| Inspect | Unicode code points, JWT (header / payload / claims), character / word / byte counts |
| Hash | SHA-256, SHA-384, SHA-512 via Web Crypto |
| Generate | UUID v4 |

Operations can be chained into a pipeline: each step receives the previous step's output. Reversible
pipelines can be swapped in one action, which reverses the order and inverts every step.

## Development

```bash
npm install
npm run dev        # http://localhost:3003
npm run typecheck
npm run test       # Vitest
npm run build      # tsc --noEmit && vite build
```

Stack: TypeScript, Vite, Vitest. No runtime dependencies, no framework.

## Layout

```
src/core/       pure encoders, decoders, inspection, hashing, UUIDs
src/core/ops.ts the operation registry (names, explanations, samples, runners)
src/ui/         DOM builder and the single-page application shell
src/styles.css  design tokens and responsive layout
test/           unit tests for every codec, the JWT decoder and pipelines
```

## Security and privacy

- All transformations are local. The page makes no requests after load.
- Decoded output is only ever written as text. It is never inserted as HTML, evaluated or opened.
- The JWT decoder **decodes** and never **verifies**. The signature is displayed for inspection and
  the interface says so; a decoded token is not proof of authenticity.
- Hashes are one-way digests, not encryption.
- The only thing stored locally is the theme preference (`localStorage: decode.theme`). Input is not saved.

## Verification

`npm run test` covers Base64 (including URL-safe and Unicode), URL encoding, HTML entities, hex,
binary, JSON escaping, text statistics, Unicode segmentation, JWT decoding and its warnings, SHA-256/384/512
against published vectors, UUID format and multi-step pipelines.

## Deployment

Static Vite build, deployed on Vercel at `decode.naerdev.ch`; Cloudflare DNS (CNAME to
`cname.vercel-dns.com`, DNS-only) and an automatically issued Let's Encrypt certificate.

Made in Switzerland. No cookies, no trackers.
