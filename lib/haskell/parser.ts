import { SimulatorError } from './types';
import type { ComprehensionPattern, ComprehensionQualifier, Expr, Token } from './types';
import { Tokenizer } from './tokenizer';

export const INFIX: Record<string, { precedence: number; rightAssociative?: boolean }> = {
  '$': { precedence: 0, rightAssociative: true },
  '||': { precedence: 2, rightAssociative: true },
  '&&': { precedence: 3, rightAssociative: true },
  '==': { precedence: 4 },
  '/=': { precedence: 4 },
  '<': { precedence: 4 },
  '<=': { precedence: 4 },
  '>': { precedence: 4 },
  '>=': { precedence: 4 },
  ':': { precedence: 5, rightAssociative: true },
  '++': { precedence: 5, rightAssociative: true },
  '+': { precedence: 6 },
  '-': { precedence: 6 },
  '*': { precedence: 7 },
  '/': { precedence: 7 },
  div: { precedence: 7 },
  mod: { precedence: 7 },
  '^': { precedence: 8, rightAssociative: true },
  '.': { precedence: 9, rightAssociative: true },
};

export const APPLICATION_PRECEDENCE = 10;

export class Parser {
  private index = 0;

  constructor(private readonly tokens: Token[]) {}

  parse(): Expr {
    const expression = this.parseExpression(0, new Set());
    if (this.current().kind !== 'eof') {
      throw new SimulatorError('Parse error', `Unexpected token ${JSON.stringify(this.current().text)}.`, this.current());
    }
    return expression;
  }

  private parseExpression(minimumPrecedence: number, stopWords: Set<string>): Expr {
    let left = this.parsePrefix(stopWords);

    while (true) {
      const token = this.current();
      if (token.kind === 'eof' || stopWords.has(token.text) || [')', ']', ','].includes(token.text)) break;

      const operator = token.kind === 'operator' || ['div', 'mod'].includes(token.text) ? token.text : undefined;
      const info = operator ? INFIX[operator] : undefined;
      if (operator && info && info.precedence >= minimumPrecedence) {
        this.index += 1;
        const nextMinimum = info.rightAssociative ? info.precedence : info.precedence + 1;
        const right = this.parseExpression(nextMinimum, stopWords);
        left = { kind: 'infix', operator, left, right, position: token };
        continue;
      }

      if (this.startsExpression(token, stopWords) && APPLICATION_PRECEDENCE >= minimumPrecedence) {
        const argument = this.parseExpression(APPLICATION_PRECEDENCE + 1, stopWords);
        left = { kind: 'application', fn: left, argument, position: left.position };
        continue;
      }

      break;
    }

    return left;
  }

  private parsePrefix(stopWords: Set<string>): Expr {
    const token = this.current();

    if (token.kind === 'number') {
      this.index += 1;
      return { kind: 'literal', value: token.value as number, position: token };
    }
    if (token.kind === 'string') {
      this.index += 1;
      return { kind: 'literal', value: token.value as string, position: token };
    }
    if (token.kind === 'char') {
      this.index += 1;
      return { kind: 'literal', value: { kind: 'char', value: token.value as string }, position: token };
    }
    if (token.kind === 'identifier' && token.text === 'True') {
      this.index += 1;
      return { kind: 'literal', value: true, position: token };
    }
    if (token.kind === 'identifier' && token.text === 'False') {
      this.index += 1;
      return { kind: 'literal', value: false, position: token };
    }
    if (token.kind === 'identifier' && token.text === 'if') return this.parseIf();
    if (token.kind === 'identifier') {
      this.index += 1;
      return { kind: 'variable', name: token.text, position: token };
    }
    if (token.kind === 'operator' && token.text === '-') {
      this.index += 1;
      const argument = this.parsePrefix(stopWords);
      return {
        kind: 'application',
        fn: { kind: 'variable', name: 'negate', position: token },
        argument,
        position: token,
      };
    }
    if (token.text === '\\') return this.parseLambda();
    if (token.text === '[') return this.parseList();
    if (token.text === '(') return this.parseParenthesized();

    throw new SimulatorError(
      'Parse error',
      token.kind === 'eof' ? 'The expression ended before it was complete.' : `Expected an expression, but found ${JSON.stringify(token.text)}.`,
      token,
      'Check the parentheses and make sure every function has the arguments it needs.',
    );
  }

  private parseIf(): Expr {
    const start = this.consume('if');
    const condition = this.parseExpression(0, new Set(['then']));
    this.consume('then');
    const whenTrue = this.parseExpression(0, new Set(['else']));
    this.consume('else');
    const whenFalse = this.parseExpression(0, new Set());
    return { kind: 'if', condition, whenTrue, whenFalse, position: start };
  }

  private parseLambda(): Expr {
    const start = this.consume('\\');
    const parameters: string[] = [];
    while (this.current().kind === 'identifier') parameters.push(this.consumeIdentifier().text);
    if (parameters.length === 0) {
      throw new SimulatorError('Parse error', 'A lambda needs at least one parameter before ->.', start);
    }
    this.consume('->');
    const body = this.parseExpression(0, new Set());
    return { kind: 'lambda', parameters, body, position: start };
  }

  private parseList(): Expr {
    const start = this.consume('[');
    if (this.current().text === ']') {
      this.consume(']');
      return { kind: 'list', items: [], position: start };
    }

    const first = this.parseExpression(0, new Set(['|']));
    if (this.current().text === '|') {
      this.consume('|');
      const qualifiers: ComprehensionQualifier[] = [];

      while (true) {
        if (this.isGeneratorStart()) {
          const pattern = this.parseComprehensionPattern();
          const arrow = this.consume('<-');
          qualifiers.push({
            kind: 'generator',
            pattern,
            source: this.parseExpression(0, new Set()),
            position: arrow,
          });
        } else {
          const position = this.current();
          qualifiers.push({ kind: 'guard', condition: this.parseExpression(0, new Set()), position });
        }

        if (this.current().text !== ',') break;
        this.consume(',');
      }

      if (qualifiers.length === 0 || qualifiers[0].kind !== 'generator') {
        throw new SimulatorError(
          'Parse error',
          'A list comprehension needs a generator after the pipe.',
          start,
          'Use a form such as [x * 2 | x <- [1..5]].',
        );
      }
      this.consume(']');
      return { kind: 'comprehension', output: first, qualifiers, position: start };
    }
    if (this.current().text === '..') {
      this.consume('..');
      const end = this.current().text === ']' ? undefined : this.parseExpression(0, new Set());
      this.consume(']');
      return { kind: 'range', start: first, end, position: start };
    }

    const items = [first];
    if (this.current().text === ',') {
      this.consume(',');
      const second = this.parseExpression(0, new Set());
      if (this.current().text === '..') {
        this.consume('..');
        const end = this.current().text === ']' ? undefined : this.parseExpression(0, new Set());
        this.consume(']');
        return { kind: 'range', start: first, next: second, end, position: start };
      }
      items.push(second);
    }
    while (this.current().text === ',') {
      this.consume(',');
      items.push(this.parseExpression(0, new Set()));
    }
    this.consume(']');
    return { kind: 'list', items, position: start };
  }

  private isGeneratorStart() {
    if (this.current().kind === 'identifier' && this.peek(1).text === '<-') return true;
    if (this.current().text !== '(') return false;

    let offset = 1;
    let names = 0;
    while (this.peek(offset).kind === 'identifier') {
      names += 1;
      offset += 1;
      if (this.peek(offset).text !== ',') break;
      offset += 1;
    }
    return names >= 2 && this.peek(offset).text === ')' && this.peek(offset + 1).text === '<-';
  }

  private parseComprehensionPattern(): ComprehensionPattern {
    if (this.current().kind === 'identifier') {
      const name = this.consumeIdentifier();
      return { kind: 'variable', name: name.text, position: name };
    }

    const start = this.consume('(');
    const names = [this.consumeIdentifier().text];
    while (this.current().text === ',') {
      this.consume(',');
      names.push(this.consumeIdentifier().text);
    }
    this.consume(')');
    return { kind: 'tuple', names, position: start };
  }

  private parseParenthesized(): Expr {
    const start = this.consume('(');

    if (this.current().text === ')') {
      throw new SimulatorError('Parse error', 'The unit value () is not part of this practice subset.', start);
    }

    if (this.current().text === ',' && this.peek(1).text === ')') {
      this.index += 2;
      return { kind: 'variable', name: '(,)', position: start };
    }

    if (this.current().kind === 'operator' && this.peek(1).text === ')') {
      const operator = this.current();
      this.index += 2;
      return { kind: 'variable', name: operator.text, position: operator };
    }

    if (this.current().kind === 'operator') {
      const operator = this.current();
      if (operator.text === '-' && this.peek(1).kind === 'number' && this.peek(2).text === ')') {
        this.index += 1;
        const number = this.current();
        this.index += 1;
        this.consume(')');
        return { kind: 'literal', value: -(number.value as number), position: operator };
      }
      if (operator.text in INFIX) {
        this.index += 1;
        const right = this.parseExpression(0, new Set());
        this.consume(')');
        const parameter = '__section';
        return {
          kind: 'lambda',
          parameters: [parameter],
          body: {
            kind: 'infix',
            operator: operator.text,
            left: { kind: 'variable', name: parameter, position: operator },
            right,
            position: operator,
          },
          position: start,
        };
      }
    }

    const first = this.parseExpression(0, new Set());
    if (this.current().text === ',') {
      const items = [first];
      while (this.current().text === ',') {
        this.consume(',');
        items.push(this.parseExpression(0, new Set()));
      }
      this.consume(')');
      return { kind: 'tuple', items, position: start };
    }
    this.consume(')');
    return first;
  }

  private startsExpression(token: Token, stopWords: Set<string>) {
    if (stopWords.has(token.text) || ['then', 'else', 'in'].includes(token.text)) return false;
    return ['number', 'string', 'char', 'identifier'].includes(token.kind) || ['(', '[', '\\'].includes(token.text);
  }

  private consume(text: string): Token {
    const token = this.current();
    if (token.text !== text) {
      throw new SimulatorError('Parse error', `Expected ${JSON.stringify(text)}, but found ${JSON.stringify(token.text)}.`, token);
    }
    this.index += 1;
    return token;
  }

  private consumeIdentifier(): Token {
    const token = this.current();
    if (token.kind !== 'identifier') {
      throw new SimulatorError('Parse error', `Expected a name, but found ${JSON.stringify(token.text)}.`, token);
    }
    this.index += 1;
    return token;
  }

  private current() {
    return this.tokens[this.index];
  }

  private peek(offset: number) {
    return this.tokens[Math.min(this.index + offset, this.tokens.length - 1)];
  }
}

export function parseExpression(source: string, line: number): Expr {
  return new Parser(new Tokenizer(source, line).tokenize()).parse();
}
