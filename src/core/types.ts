/** Shared types for the transformation engine. */

export class DecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DecodeError';
  }
}

export interface TextStats {
  /** Unicode code points — the strict character count. */
  characters: number;
  codePoints: number;
  /** User-perceived characters, combining sequences joined. */
  graphemes: number;
  words: number;
  /** UTF-8 byte length. */
  bytes: number;
  lines: number;
  nonWhitespace: number;
}

export interface CodePointRow {
  index: number;
  char: string;
  code: number;
  hex: string;
  decimal: string;
  utf8: string;
  utf16: string;
  category: string;
  note?: string;
}

export interface HashView {
  type: 'hash';
  algorithm: string;
  hex: string;
  base64: string;
  bytes: number;
}

export interface JwtBlock {
  label: string;
  text: string;
}

export interface JwtClaim {
  key: string;
  value: string;
  meaning: string;
}

export interface JwtFact {
  label: string;
  value: string;
  tone?: 'ok' | 'warn' | 'neutral';
}

export interface JwtView {
  type: 'jwt';
  blocks: JwtBlock[];
  claims: JwtClaim[];
  facts: JwtFact[];
  warnings: string[];
}

export interface CodePointsView {
  type: 'codepoints';
  rows: CodePointRow[];
  stats: TextStats;
  hidden: number;
}

export interface StatsView {
  type: 'stats';
  stats: TextStats;
}

export type View = { type: 'text' } | HashView | JwtView | CodePointsView | StatsView;

export interface OpResult {
  /** Plain text output — what Copy yields and what the next pipeline step receives. */
  text: string;
  view?: View;
  note?: string;
  warnings?: string[];
}
