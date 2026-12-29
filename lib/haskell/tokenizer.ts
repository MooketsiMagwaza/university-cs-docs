import { SimulatorError } from './types';
import type { Position, Token } from './types';

const SYMBOL_CHARACTERS = new Set(['!', '#', '$', '%', '&', '*', '+', '.', '/', '<', '=', '>', '?', '@', '\\', '^', '|', '-', '~', ':']);
const PUNCTUATION = new Set(['(', ')', '[', ']', ',', '`', ';', '{', '}']);

/** Turns source text into tokens, remembering the line and column of each one for error messages and layout. */
export class Tokenizer {
  private index = 0;
  private line: number;
  private column = 1;

  constructor(
    private readonly source: string,
    baseLine = 1,
  ) {
    this.line = baseLine;
  }

  tokenize(): Token[] {
    const tokens: Token[] = [];

    while (this.index < this.source.length) {
      const character = this.source[this.index];

      if (/\s/.test(character)) {
        this.advance(character);
        continue;
      }

      if (character === '{' && this.source[this.index + 1] === '-') {
        this.skipBlockComment();
        continue;
      }

      const position = { line: this.line, column: this.column };

      if (/\d/.test(character)) {
        tokens.push(this.readNumber(position));
        continue;
      }

      if (character === '"') {
        tokens.push(this.readQuoted('string', '"', position));
        continue;
      }

      if (character === "'") {
        tokens.push(this.readQuoted('char', "'", position));
        continue;
      }

      if (/[A-Za-z_]/.test(character)) {
        tokens.push(this.readIdentifier(position));
        continue;
      }

      if (SYMBOL_CHARACTERS.has(character)) {
        const text = this.readSymbols();
        // A run made only of dashes starts a line comment.
        if (/^--+$/.test(text)) {
          while (this.index < this.source.length && this.source[this.index] !== '\n') this.advance(this.source[this.index]);
          continue;
        }
        tokens.push({ kind: text === '|' || text === '\\' ? 'punctuation' : 'operator', text, ...position });
        continue;
      }

      if (PUNCTUATION.has(character)) {
        this.advance(character);
        tokens.push({ kind: 'punctuation', text: character, ...position });
        continue;
      }

      throw new SimulatorError(
        'Parse error',
        `Unexpected character ${JSON.stringify(character)}.`,
        position,
        'Check for a missing quote, bracket, or unsupported Haskell syntax.',
      );
    }

    tokens.push({ kind: 'eof', text: '', line: this.line, column: this.column });
    return tokens;
  }

  private readSymbols(): string {
    const start = this.index;
    while (this.index < this.source.length && SYMBOL_CHARACTERS.has(this.source[this.index])) this.advance(this.source[this.index]);
    return this.source.slice(start, this.index);
  }

  private skipBlockComment() {
    let depth = 0;
    const start = { line: this.line, column: this.column };
    while (this.index < this.source.length) {
      if (this.source.startsWith('{-', this.index)) {
        depth += 1;
        this.advanceText('{-');
      } else if (this.source.startsWith('-}', this.index)) {
        depth -= 1;
        this.advanceText('-}');
        if (depth === 0) return;
      } else {
        this.advance(this.source[this.index]);
      }
    }
    throw new SimulatorError('Parse error', 'Unterminated block comment.', start);
  }

  private readNumber(position: Position): Token {
    const start = this.index;
    while (/\d/.test(this.source[this.index] ?? '')) this.advance(this.source[this.index]);
    let isFloat = false;
    if (this.source[this.index] === '.' && /\d/.test(this.source[this.index + 1] ?? '')) {
      isFloat = true;
      this.advance('.');
      while (/\d/.test(this.source[this.index] ?? '')) this.advance(this.source[this.index]);
    }
    const text = this.source.slice(start, this.index);
    return { kind: 'number', text, value: Number(text), isFloat, ...position };
  }

  private readIdentifier(position: Position): Token {
    const start = this.index;
    while (/[A-Za-z0-9_']/.test(this.source[this.index] ?? '')) this.advance(this.source[this.index]);
    return { kind: 'identifier', text: this.source.slice(start, this.index), ...position };
  }

  private readQuoted(kind: 'string' | 'char', quote: string, position: Position): Token {
    this.advance(quote);
    let value = '';

    while (this.index < this.source.length && this.source[this.index] !== quote) {
      const character = this.source[this.index];
      if (character === '\\') {
        this.advance(character);
        const escaped = this.source[this.index];
        const replacements: Record<string, string> = { n: '\n', r: '\r', t: '\t', '\\': '\\', '"': '"', "'": "'", '0': '\0' };
        if (!(escaped in replacements)) {
          throw new SimulatorError('Parse error', `Unknown escape sequence \\${escaped}.`, position);
        }
        value += replacements[escaped];
        this.advance(escaped);
      } else {
        value += character;
        this.advance(character);
      }
    }

    if (this.source[this.index] !== quote) {
      throw new SimulatorError('Parse error', `Unterminated ${kind} literal.`, position);
    }
    this.advance(quote);

    if (kind === 'char' && [...value].length !== 1) {
      throw new SimulatorError('Parse error', 'A character literal must contain exactly one character.', position);
    }

    return { kind, text: value, value, ...position };
  }

  private advance(character: string) {
    this.index += 1;
    if (character === '\n') {
      this.line += 1;
      this.column = 1;
    } else {
      this.column += 1;
    }
  }

  private advanceText(text: string) {
    for (const character of text) this.advance(character);
  }
}
