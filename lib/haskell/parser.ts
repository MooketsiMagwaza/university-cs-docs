import { Tokenizer } from './tokenizer';
import { SimulatorError } from './types';
import type {
  Alternative,
  Binding,
  Clause,
  ComprehensionQualifier,
  DoStatement,
  Expr,
  Pattern,
  Position,
  Rhs,
  Token,
  TypeNode,
} from './types';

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
  elem: { precedence: 4 },
  notElem: { precedence: 4 },
  ':': { precedence: 5, rightAssociative: true },
  '++': { precedence: 5, rightAssociative: true },
  '+': { precedence: 6 },
  '-': { precedence: 6 },
  '*': { precedence: 7 },
  '/': { precedence: 7 },
  div: { precedence: 7 },
  mod: { precedence: 7 },
  quot: { precedence: 7 },
  rem: { precedence: 7 },
  '!!': { precedence: 9 },
  '^': { precedence: 8, rightAssociative: true },
  '.': { precedence: 9, rightAssociative: true },
};

const DEFAULT_BACKTICK_PRECEDENCE = 9;
const APPLICATION_PRECEDENCE = 10;

const KEYWORDS = new Set([
  'if', 'then', 'else', 'let', 'in', 'case', 'of', 'where', 'do', 'data', 'type', 'newtype', 'import', 'module',
  'instance', 'class', 'deriving', 'infix', 'infixl', 'infixr',
]);

const NOT_OPERATORS = new Set(['=', '->', '<-', '..', '::', '@', '=>']);

export type DataDeclaration = {
  kind: 'data';
  typeName: string;
  constructors: { name: string; arity: number }[];
  derives: string[];
  position: Position;
};

export type SignatureDeclaration = { kind: 'signature'; names: string[]; type: TypeNode; position: Position };
export type TypeAliasDeclaration = {
  kind: 'type-alias';
  name: string;
  parameters: string[];
  type: TypeNode;
  position: Position;
};
export type StatementDeclaration = { kind: 'statement'; expression: Expr; position: Position };
export type TopDeclaration = Binding | SignatureDeclaration | TypeAliasDeclaration | DataDeclaration | StatementDeclaration;

const isVariableName = (text: string) => /^[a-z_]/.test(text) && !KEYWORDS.has(text);
const isConstructorName = (text: string) => /^[A-Z]/.test(text);
const isBinding = (item: TopDeclaration): item is Binding => item.kind === 'function' || item.kind === 'pattern';

function unsupported(message: string, position: Position, hint?: string): never {
  throw new SimulatorError('Parse error', message, position, hint);
}

/** Merge adjacent equations of the same function into one binding. */
export function groupBindings(bindings: Binding[]): Binding[] {
  const result: Binding[] = [];
  for (const binding of bindings) {
    const previous = result[result.length - 1];
    if (
      binding.kind === 'function' &&
      previous?.kind === 'function' &&
      previous.name === binding.name &&
      previous.clauses[0].patterns.length > 0 &&
      binding.clauses[0].patterns.length > 0
    ) {
      if (previous.clauses[0].patterns.length !== binding.clauses[0].patterns.length) {
        unsupported(
          `Equations for ‘${binding.name}’ have different numbers of arguments.`,
          binding.position,
          'Every equation of one function must take the same number of arguments.',
        );
      }
      previous.clauses.push(...binding.clauses);
    } else {
      result.push(binding);
    }
  }
  return result;
}

export class Parser {
  private index = 0;
  /** Indentation columns of the enclosing layout blocks; a token on a new line at or left of the innermost one ends the item. */
  private readonly layout: number[] = [];

  constructor(private readonly tokens: Token[]) {}

  // -------------------------------------------------------------------------
  // Whole programs

  parseProgram(): TopDeclaration[] {
    const first = this.current();
    if (first.kind === 'eof') return [];
    const base = first.column;
    const declarations: TopDeclaration[] = [];
    this.layout.push(base);

    while (this.current().kind !== 'eof') {
      const token = this.current();
      if (token.column !== base) {
        unsupported('Unexpected indentation.', token, 'Start each top-level definition in the same column, and indent continuation lines.');
      }
      declarations.push(...this.parseTopItem());
      const next = this.current();
      if (next.kind !== 'eof' && !(next.line > this.previous().line && next.column === base)) {
        unsupported(`Unexpected ${JSON.stringify(next.text)}.`, next, 'Check the line above for a missing operator or an unbalanced bracket.');
      }
    }
    this.layout.pop();

    // Adjacent equations of one function become one definition.
    const result: TopDeclaration[] = [];
    let run: Binding[] = [];
    const flush = () => {
      result.push(...groupBindings(run));
      run = [];
    };
    for (const item of declarations) {
      if (isBinding(item)) run.push(item);
      else {
        flush();
        result.push(item);
      }
    }
    flush();
    return result;
  }

  private parseTopItem(): TopDeclaration[] {
    const token = this.current();

    if (token.kind === 'identifier') {
      switch (token.text) {
        case 'module':
        case 'import':
        case 'infix':
        case 'infixl':
        case 'infixr':
          this.skipItem();
          return [];
        case 'type':
          return [this.parseTypeAlias()];
        case 'data':
        case 'newtype':
          return [this.parseDataDeclaration()];
        case 'class':
        case 'instance':
          return unsupported(
            'Type classes and instances are outside the practice subset.',
            token,
            'Use GHCi or a compiled .hs file to experiment with class and instance declarations.',
          );
        case 'let': {
          this.index += 1;
          const bindings = this.parseBlock(() => this.parseLocalDeclaration()).filter((item): item is Binding => item !== null);
          if (this.current().text === 'in') {
            this.index += 1;
            const body = this.parseExpression(0, new Set());
            return [{ kind: 'statement', expression: { kind: 'let', bindings: groupBindings(bindings), body, position: token }, position: token }];
          }
          return groupBindings(bindings);
        }
        default:
          break;
      }
    }

    if (this.isSignature()) return [this.parseSignature()];
    if (this.isBindingItem()) return [this.parseBinding()];
    return [{ kind: 'statement', expression: this.parseExpression(0, new Set()), position: token }];
  }

  private skipItem() {
    this.index += 1;
    while (!this.atItemEnd()) this.index += 1;
  }

  private parseDataDeclaration(): DataDeclaration {
    const start = this.consumeIdentifier();
    const nameToken = this.current();
    if (nameToken.kind !== 'identifier' || !isConstructorName(nameToken.text)) {
      unsupported('Expected a type name after data.', nameToken);
    }
    this.index += 1;
    while (this.current().kind === 'identifier' && isVariableName(this.current().text)) this.index += 1;

    const constructors: { name: string; arity: number }[] = [];
    if (this.current().text === '=') {
      this.index += 1;
      while (true) {
        const constructor = this.current();
        if (constructor.kind !== 'identifier' || !isConstructorName(constructor.text)) {
          unsupported('Expected a constructor name.', constructor);
        }
        this.index += 1;
        if (this.current().text === '{') {
          unsupported('Record syntax is outside the practice subset.', this.current(), 'Use positional fields such as data Point = Point Double Double.');
        }
        let arity = 0;
        while (!this.atItemEnd() && this.current().text !== '|' && this.current().text !== 'deriving') {
          if (this.current().text === '!') this.index += 1;
          this.parseAType();
          arity += 1;
        }
        constructors.push({ name: constructor.text, arity });
        if (this.current().text === '|') {
          this.index += 1;
          continue;
        }
        break;
      }
    }

    const derives: string[] = [];
    if (this.current().text === 'deriving') {
      this.index += 1;
      if (this.current().text === '(') {
        this.index += 1;
        while (this.current().text !== ')') {
          derives.push(this.consumeIdentifier().text);
          if (this.current().text === ',') this.index += 1;
        }
        this.consume(')');
      } else {
        derives.push(this.consumeIdentifier().text);
      }
    }

    return { kind: 'data', typeName: nameToken.text, constructors, derives, position: start };
  }

  private parseTypeAlias(): TypeAliasDeclaration {
    const position = this.consume('type');
    const name = this.current();
    if (name.kind !== 'identifier' || !isConstructorName(name.text)) {
      unsupported('Expected a type name after type.', name);
    }
    this.index += 1;

    const parameters: string[] = [];
    while (this.current().kind === 'identifier' && isVariableName(this.current().text)) {
      parameters.push(this.current().text);
      this.index += 1;
    }
    this.consume('=');
    return { kind: 'type-alias', name: name.text, parameters, type: this.parseType(), position };
  }

  // -------------------------------------------------------------------------
  // Layout

  private atItemEnd(): boolean {
    return this.itemEndsAt(this.index);
  }

  private itemEndsAt(index: number): boolean {
    const token = this.tokens[Math.min(index, this.tokens.length - 1)];
    if (token.kind === 'eof') return true;
    if (this.layout.length === 0) return false;
    const previous = this.tokens[index - 1];
    if (!previous || token.line === previous.line) return false;
    return token.column <= this.layout[this.layout.length - 1];
  }

  /** Parse the items of a layout block (after where, let, of or do), or of an explicit { ... } block. */
  private parseBlock<T>(parseItem: () => T): T[] {
    const items: T[] = [];

    if (this.current().text === '{') {
      this.index += 1;
      while (this.current().text !== '}') {
        items.push(parseItem());
        if (this.current().text === ';') this.index += 1;
        else if (this.current().text !== '}') unsupported(`Unexpected ${JSON.stringify(this.current().text)} in a block.`, this.current());
      }
      this.consume('}');
      return items;
    }

    const first = this.current();
    if (first.kind === 'eof') return items;
    const enclosing = this.layout.length ? this.layout[this.layout.length - 1] : 0;
    if (first.line > this.previous().line && first.column <= enclosing) return items;

    const indent = first.column;
    this.layout.push(indent);
    try {
      while (true) {
        items.push(parseItem());
        if (this.current().text === ';') {
          this.index += 1;
          if (this.current().kind === 'eof') break;
          continue;
        }
        const next = this.current();
        if (next.kind === 'eof') break;
        if (next.line > this.previous().line && next.column === indent) continue;
        break;
      }
    } finally {
      this.layout.pop();
    }
    return items;
  }

  // -------------------------------------------------------------------------
  // Declarations

  private isSignature(): boolean {
    let i = this.index;
    if (this.tokens[i].kind !== 'identifier' || !isVariableName(this.tokens[i].text)) return false;
    while (this.tokens[i].kind === 'identifier') {
      i += 1;
      if (this.tokens[i].text === ',') i += 1;
      else break;
    }
    return this.tokens[i].text === '::';
  }

  private parseSignature(): SignatureDeclaration {
    const position = this.current();
    const names = [this.consumeIdentifier().text];
    while (this.current().text === ',') {
      this.index += 1;
      names.push(this.consumeIdentifier().text);
    }
    this.consume('::');
    return { kind: 'signature', names, type: this.parseType(), position };
  }

  /** True when the current item has a top-level = (a definition) rather than being an expression. */
  private isBindingItem(): boolean {
    let depth = 0;
    for (let i = this.index; i < this.tokens.length; i += 1) {
      if (i > this.index && this.itemEndsAt(i)) return false;
      const token = this.tokens[i];
      if (token.kind === 'eof') return false;
      if (['(', '[', '{'].includes(token.text)) depth += 1;
      else if ([')', ']', '}'].includes(token.text)) depth -= 1;
      else if (depth === 0) {
        if (token.kind === 'identifier' && ['let', 'do', 'case', 'if', 'where'].includes(token.text)) return false;
        if (token.text === '\\') return false;
        if (token.kind === 'operator' && token.text === '=') return true;
      }
    }
    return false;
  }

  private parseLocalDeclaration(): Binding | null {
    if (this.isSignature()) {
      this.parseSignature();
      return null;
    }
    return this.parseBinding();
  }

  private parseBinding(): Binding {
    const start = this.current();

    // x `op` y = ...
    if (start.kind === 'identifier' && isVariableName(start.text) && this.peek(1).text === '`' && this.peek(3).text === '`') {
      const left = this.parseAPattern();
      this.consume('`');
      const name = this.consumeIdentifier().text;
      this.consume('`');
      const right = this.parseAPattern();
      const { rhs, where } = this.parseRhs('=');
      return { kind: 'function', name, clauses: [{ patterns: [left, right], rhs, where, position: start }], position: start };
    }

    if (start.kind === 'identifier' && isVariableName(start.text) && this.peek(1).text !== '@') {
      this.index += 1;
      const patterns: Pattern[] = [];
      while (this.startsPattern(this.current())) patterns.push(this.parseAPattern());
      const { rhs, where } = this.parseRhs('=');
      const clause: Clause = { patterns, rhs, where, position: start };
      return { kind: 'function', name: start.text, clauses: [clause], position: start };
    }

    const pattern = this.parsePattern();
    const { rhs, where } = this.parseRhs('=');
    return { kind: 'pattern', pattern, rhs, where, position: start };
  }

  private parseRhs(separator: '=' | '->'): { rhs: Rhs; where: Binding[] } {
    let rhs: Rhs;
    if (this.current().text === '|') {
      const guards: { conditions: Expr[]; body: Expr }[] = [];
      while (this.current().text === '|') {
        this.index += 1;
        const conditions = [this.parseExpression(0, new Set())];
        while (this.current().text === ',') {
          this.index += 1;
          conditions.push(this.parseExpression(0, new Set()));
        }
        this.consume(separator);
        guards.push({ conditions, body: this.parseExpression(0, new Set()) });
      }
      rhs = { kind: 'guarded', guards };
    } else {
      if (this.current().text !== separator) {
        unsupported(
          `Expected ${JSON.stringify(separator)}, but found ${this.current().kind === 'eof' ? 'the end of the program' : JSON.stringify(this.current().text)}.`,
          this.current(),
          separator === '=' ? 'A definition needs an = between its left and right sides.' : 'A case alternative needs -> between its pattern and its result.',
        );
      }
      this.index += 1;
      rhs = { kind: 'plain', body: this.parseExpression(0, new Set()) };
    }

    let where: Binding[] = [];
    if (this.current().text === 'where') {
      this.index += 1;
      where = groupBindings(this.parseBlock(() => this.parseLocalDeclaration()).filter((item): item is Binding => item !== null));
    }
    return { rhs, where };
  }

  // -------------------------------------------------------------------------
  // Types

  private parseType(): TypeNode {
    this.skipContext();
    const left = this.parseBType();
    if (this.current().text === '->') {
      this.index += 1;
      return { kind: 'fun', from: left, to: this.parseType() };
    }
    return left;
  }

  /** Skip a class context such as (Eq a, Show a) => . */
  private skipContext() {
    let depth = 0;
    for (let i = this.index; i < this.tokens.length; i += 1) {
      if (i > this.index && this.itemEndsAt(i)) return;
      const token = this.tokens[i];
      if (token.kind === 'eof') return;
      if (token.text === '(' || token.text === '[') depth += 1;
      else if (token.text === ')' || token.text === ']') {
        depth -= 1;
        if (depth < 0) return;
      } else if (depth === 0 && (token.text === '->' || token.text === '=' || token.text === ',')) return;
      else if (depth === 0 && token.text === '=>') {
        this.index = i + 1;
        return;
      }
    }
  }

  private startsType(token: Token): boolean {
    if (token.kind === 'identifier') return !KEYWORDS.has(token.text);
    return token.text === '(' || token.text === '[';
  }

  private parseBType(): TypeNode {
    const first = this.parseAType();
    if (first.kind !== 'con') return first;
    const args: TypeNode[] = [];
    while (!this.atItemEnd() && this.startsType(this.current())) args.push(this.parseAType());
    return args.length === 0 ? first : { kind: 'con', name: first.name, args: [...first.args, ...args] };
  }

  private parseAType(): TypeNode {
    const token = this.current();
    if (token.kind === 'identifier' && !KEYWORDS.has(token.text)) {
      this.index += 1;
      return isConstructorName(token.text) ? { kind: 'con', name: token.text, args: [] } : { kind: 'var', name: token.text };
    }
    if (token.text === '[') {
      this.index += 1;
      if (this.current().text === ']') {
        this.index += 1;
        return { kind: 'con', name: '[]', args: [] };
      }
      const element = this.parseType();
      this.consume(']');
      return { kind: 'list', element };
    }
    if (token.text === '(') {
      this.index += 1;
      if (this.current().text === ')') {
        this.index += 1;
        return { kind: 'con', name: '()', args: [] };
      }
      const first = this.parseType();
      if (this.current().text === ',') {
        const items = [first];
        while (this.current().text === ',') {
          this.index += 1;
          items.push(this.parseType());
        }
        this.consume(')');
        return { kind: 'tuple', items };
      }
      this.consume(')');
      return first;
    }
    return unsupported(`Expected a type, but found ${JSON.stringify(token.text)}.`, token);
  }

  // -------------------------------------------------------------------------
  // Patterns

  private startsPattern(token: Token): boolean {
    if (token.kind === 'number' || token.kind === 'string' || token.kind === 'char') return true;
    if (token.kind === 'identifier') return !KEYWORDS.has(token.text);
    return token.text === '(' || token.text === '[';
  }

  private parsePattern(): Pattern {
    const head = this.parseBPattern();
    if (this.current().text === ':') {
      const operator = this.current();
      this.index += 1;
      return { kind: 'cons', head, tail: this.parsePattern(), position: operator };
    }
    return head;
  }

  private parseBPattern(): Pattern {
    const token = this.current();
    if (token.kind === 'identifier' && isConstructorName(token.text)) {
      this.index += 1;
      const args: Pattern[] = [];
      while (!this.atItemEnd() && this.startsPattern(this.current())) args.push(this.parseAPattern());
      return { kind: 'constructor', name: token.text, args, position: token };
    }
    if (token.kind === 'operator' && token.text === '-' && this.peek(1).kind === 'number') {
      this.index += 2;
      const number = this.previous();
      const value = -(number.value as number);
      return { kind: 'literal', value: number.isFloat ? { kind: 'double', value } : value, position: token };
    }
    return this.parseAPattern();
  }

  private parseAPattern(): Pattern {
    const token = this.current();

    if (token.kind === 'number') {
      this.index += 1;
      return { kind: 'literal', value: token.isFloat ? { kind: 'double', value: token.value as number } : (token.value as number), position: token };
    }
    if (token.kind === 'string') {
      this.index += 1;
      return { kind: 'literal', value: token.value as string, position: token };
    }
    if (token.kind === 'char') {
      this.index += 1;
      return { kind: 'literal', value: { kind: 'char', value: token.value as string }, position: token };
    }
    if (token.kind === 'identifier' && !KEYWORDS.has(token.text)) {
      this.index += 1;
      if (token.text === '_') return { kind: 'wildcard', position: token };
      if (isConstructorName(token.text)) return { kind: 'constructor', name: token.text, args: [], position: token };
      if (this.current().text === '@') {
        this.index += 1;
        return { kind: 'as', name: token.text, pattern: this.parseAPattern(), position: token };
      }
      return { kind: 'variable', name: token.text, position: token };
    }
    if (token.text === '(') {
      this.index += 1;
      if (this.current().text === ')') {
        this.index += 1;
        return { kind: 'constructor', name: '()', args: [], position: token };
      }
      const first = this.parsePattern();
      if (this.current().text === ',') {
        const items = [first];
        while (this.current().text === ',') {
          this.index += 1;
          items.push(this.parsePattern());
        }
        this.consume(')');
        return { kind: 'tuple', items, position: token };
      }
      this.consume(')');
      return first;
    }
    if (token.text === '[') {
      this.index += 1;
      const items: Pattern[] = [];
      if (this.current().text !== ']') {
        items.push(this.parsePattern());
        while (this.current().text === ',') {
          this.index += 1;
          items.push(this.parsePattern());
        }
      }
      this.consume(']');
      return { kind: 'list', items, position: token };
    }
    return unsupported(
      token.kind === 'eof' ? 'The pattern ended before it was complete.' : `Expected a pattern, but found ${JSON.stringify(token.text)}.`,
      token,
      'A pattern is a name, a literal, _, a tuple, a list, or a constructor with its arguments, such as (x:xs).',
    );
  }

  // -------------------------------------------------------------------------
  // Expressions

  parseExpression(minimumPrecedence: number, stopWords: Set<string>): Expr {
    let left = this.parsePrefix(stopWords);

    while (true) {
      if (this.atItemEnd()) break;
      const token = this.current();
      if (stopWords.has(token.text) || [')', ']', ',', ';', '}'].includes(token.text)) break;

      const operator = this.currentOperator();
      if (operator) {
        const info = INFIX[operator.name] ?? (operator.backtick ? { precedence: DEFAULT_BACKTICK_PRECEDENCE } : undefined);
        // An operator directly before ) belongs to a left section, which the bracket parser handles.
        if (info && this.peek(operator.width).text === ')') break;
        if (info && info.precedence >= minimumPrecedence) {
          this.index += operator.width;
          const nextMinimum = info.rightAssociative ? info.precedence : info.precedence + 1;
          const right = this.parseExpression(nextMinimum, stopWords);
          left = { kind: 'infix', operator: operator.name, left, right, position: token };
          continue;
        }
        if (info) break;
      }

      if (this.startsExpression(token) && APPLICATION_PRECEDENCE >= minimumPrecedence) {
        const argument = this.parseExpression(APPLICATION_PRECEDENCE + 1, stopWords);
        left = { kind: 'application', fn: left, argument, position: left.position };
        continue;
      }

      break;
    }

    if (minimumPrecedence === 0 && this.current().text === '::' && !this.atItemEnd()) {
      const position = this.current();
      this.index += 1;
      return { kind: 'annotation', expression: left, type: this.parseType(), position };
    }

    return left;
  }

  /** The infix operator at the current token, if any: a symbol, or a function name in backticks. */
  private currentOperator(): { name: string; backtick: boolean; width: number } | undefined {
    const token = this.current();
    if (token.kind === 'operator' && !NOT_OPERATORS.has(token.text)) {
      return { name: token.text, backtick: false, width: 1 };
    }
    if (token.text === '`' && this.peek(1).kind === 'identifier' && this.peek(2).text === '`') {
      return { name: this.peek(1).text, backtick: true, width: 3 };
    }
    return undefined;
  }

  private parsePrefix(stopWords: Set<string>): Expr {
    const token = this.current();

    if (token.kind === 'number') {
      this.index += 1;
      return { kind: 'literal', value: token.isFloat ? { kind: 'double', value: token.value as number } : (token.value as number), position: token };
    }
    if (token.kind === 'string') {
      this.index += 1;
      return { kind: 'literal', value: token.value as string, position: token };
    }
    if (token.kind === 'char') {
      this.index += 1;
      return { kind: 'literal', value: { kind: 'char', value: token.value as string }, position: token };
    }
    if (token.kind === 'identifier') {
      switch (token.text) {
        case 'True':
          this.index += 1;
          return { kind: 'literal', value: true, position: token };
        case 'False':
          this.index += 1;
          return { kind: 'literal', value: false, position: token };
        case 'if':
          return this.parseIf();
        case 'let':
          return this.parseLet();
        case 'case':
          return this.parseCase();
        case 'do':
          return this.parseDo();
        default:
          if (KEYWORDS.has(token.text)) {
            unsupported(`Unexpected keyword ${JSON.stringify(token.text)}.`, token, 'Check the line above, and that each if has its then and else.');
          }
          this.index += 1;
          return { kind: 'variable', name: token.text, position: token };
      }
    }
    if (token.kind === 'operator' && token.text === '-') {
      this.index += 1;
      const argument = this.parseExpression(7, stopWords);
      return { kind: 'application', fn: { kind: 'variable', name: 'negate', position: token }, argument, position: token };
    }
    if (token.text === '\\') return this.parseLambda();
    if (token.text === '[') return this.parseList();
    if (token.text === '(') return this.parseParenthesized();

    return unsupported(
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
    const patterns: Pattern[] = [];
    while (this.startsPattern(this.current())) patterns.push(this.parseAPattern());
    if (patterns.length === 0) {
      unsupported('A lambda needs at least one parameter before ->.', start);
    }
    this.consume('->');
    return { kind: 'lambda', patterns, body: this.parseExpression(0, new Set()), position: start };
  }

  private parseLet(): Expr {
    const start = this.consume('let');
    const bindings = groupBindings(this.parseBlock(() => this.parseLocalDeclaration()).filter((item): item is Binding => item !== null));
    this.consume('in');
    return { kind: 'let', bindings, body: this.parseExpression(0, new Set()), position: start };
  }

  private parseCase(): Expr {
    const start = this.consume('case');
    const scrutinee = this.parseExpression(0, new Set(['of']));
    this.consume('of');
    const alternatives = this.parseBlock((): Alternative => {
      const position = this.current();
      const pattern = this.parsePattern();
      const { rhs, where } = this.parseRhs('->');
      return { pattern, rhs, where, position };
    });
    return { kind: 'case', scrutinee, alternatives, position: start };
  }

  private parseDo(): Expr {
    const start = this.consume('do');
    const statements = this.parseBlock((): DoStatement => this.parseDoStatement());
    return { kind: 'do', statements, position: start };
  }

  private parseDoStatement(): DoStatement {
    const token = this.current();

    if (token.kind === 'identifier' && token.text === 'let') {
      this.index += 1;
      const bindings = groupBindings(this.parseBlock(() => this.parseLocalDeclaration()).filter((item): item is Binding => item !== null));
      if (this.current().text === 'in') {
        this.index += 1;
        const body = this.parseExpression(0, new Set());
        return { kind: 'expression', expression: { kind: 'let', bindings, body, position: token }, position: token };
      }
      return { kind: 'let', bindings, position: token };
    }

    if (this.looksLikeBind()) {
      const pattern = this.parsePattern();
      this.consume('<-');
      return { kind: 'bind', pattern, expression: this.parseExpression(0, new Set()), position: token };
    }

    return { kind: 'expression', expression: this.parseExpression(0, new Set()), position: token };
  }

  private looksLikeBind(): boolean {
    let depth = 0;
    for (let i = this.index; i < this.tokens.length; i += 1) {
      if (i > this.index && this.itemEndsAt(i)) return false;
      const token = this.tokens[i];
      if (token.kind === 'eof' || token.text === ';') return false;
      if (['(', '[', '{'].includes(token.text)) depth += 1;
      else if ([')', ']', '}'].includes(token.text)) depth -= 1;
      else if (depth === 0 && token.text === '<-') return true;
    }
    return false;
  }

  private parseList(): Expr {
    const start = this.consume('[');
    if (this.current().text === ']') {
      this.index += 1;
      return { kind: 'list', items: [], position: start };
    }

    const first = this.parseExpression(0, new Set(['|']));
    if (this.current().text === '|') {
      this.index += 1;
      const qualifiers: ComprehensionQualifier[] = [];

      while (true) {
        const position = this.current();
        if (position.kind === 'identifier' && position.text === 'let') {
          this.index += 1;
          const bindings = groupBindings(this.parseBlock(() => this.parseLocalDeclaration()).filter((item): item is Binding => item !== null));
          qualifiers.push({ kind: 'let', bindings, position });
        } else if (this.isGeneratorStart()) {
          const pattern = this.parsePattern();
          const arrow = this.consume('<-');
          qualifiers.push({ kind: 'generator', pattern, source: this.parseExpression(0, new Set()), position: arrow });
        } else {
          qualifiers.push({ kind: 'guard', condition: this.parseExpression(0, new Set()), position });
        }

        if (this.current().text !== ',') break;
        this.index += 1;
      }

      if (qualifiers.length === 0 || qualifiers[0].kind === 'guard') {
        unsupported('A list comprehension needs a generator after the pipe.', start, 'Use a form such as [x * 2 | x <- [1..5]].');
      }
      this.consume(']');
      return { kind: 'comprehension', output: first, qualifiers, position: start };
    }

    if (this.current().text === '..') {
      this.index += 1;
      const end = this.current().text === ']' ? undefined : this.parseExpression(0, new Set());
      this.consume(']');
      return { kind: 'range', start: first, end, position: start };
    }

    const items = [first];
    if (this.current().text === ',') {
      this.index += 1;
      const second = this.parseExpression(0, new Set());
      if (this.current().text === '..') {
        this.index += 1;
        const end = this.current().text === ']' ? undefined : this.parseExpression(0, new Set());
        this.consume(']');
        return { kind: 'range', start: first, next: second, end, position: start };
      }
      items.push(second);
    }
    while (this.current().text === ',') {
      this.index += 1;
      items.push(this.parseExpression(0, new Set()));
    }
    this.consume(']');
    return { kind: 'list', items, position: start };
  }

  /** True when the next qualifier is a generator: a pattern followed by <- before the next comma or closing bracket. */
  private isGeneratorStart(): boolean {
    let depth = 0;
    for (let i = this.index; i < this.tokens.length; i += 1) {
      const token = this.tokens[i];
      if (token.kind === 'eof') return false;
      if (['(', '['].includes(token.text)) depth += 1;
      else if ([')', ']'].includes(token.text)) {
        if (depth === 0) return false;
        depth -= 1;
      } else if (depth === 0 && token.text === ',') return false;
      else if (depth === 0 && token.text === '<-') return true;
    }
    return false;
  }

  private parseParenthesized(): Expr {
    const start = this.consume('(');

    if (this.current().text === ')') {
      this.index += 1;
      return { kind: 'variable', name: '()', position: start };
    }

    if (this.current().text === ',') {
      let commas = 0;
      while (this.current().text === ',') {
        this.index += 1;
        commas += 1;
      }
      this.consume(')');
      return { kind: 'variable', name: `(${','.repeat(commas)})`, position: start };
    }

    // (+), (++), (`div`) as ordinary functions
    const operator = this.currentOperator();
    if (operator && this.peek(operator.width).text === ')') {
      this.index += operator.width + 1;
      return { kind: 'variable', name: operator.name, position: start };
    }

    // Right sections: (+ 1), (`div` 2). A leading minus is negation, not a section.
    if (operator && !(operator.name === '-' && !operator.backtick)) {
      const token = this.current();
      this.index += operator.width;
      const right = this.parseExpression(0, new Set());
      this.consume(')');
      const parameter = '__section';
      return {
        kind: 'lambda',
        patterns: [{ kind: 'variable', name: parameter, position: token }],
        body: { kind: 'infix', operator: operator.name, left: { kind: 'variable', name: parameter, position: token }, right, position: token },
        position: start,
      };
    }

    const first = this.parseExpression(0, new Set());

    // Left sections: (2 *), (10 `div`)
    const trailing = this.currentOperator();
    if (trailing && this.peek(trailing.width).text === ')') {
      const token = this.current();
      this.index += trailing.width + 1;
      const parameter = '__section';
      return {
        kind: 'lambda',
        patterns: [{ kind: 'variable', name: parameter, position: token }],
        body: { kind: 'infix', operator: trailing.name, left: first, right: { kind: 'variable', name: parameter, position: token }, position: token },
        position: start,
      };
    }

    if (this.current().text === ',') {
      const items = [first];
      while (this.current().text === ',') {
        this.index += 1;
        items.push(this.parseExpression(0, new Set()));
      }
      this.consume(')');
      return { kind: 'tuple', items, position: start };
    }
    this.consume(')');
    return first;
  }

  private startsExpression(token: Token): boolean {
    if (token.kind === 'number' || token.kind === 'string' || token.kind === 'char') return true;
    if (token.kind === 'identifier') return !KEYWORDS.has(token.text);
    return token.text === '(' || token.text === '[';
  }

  // -------------------------------------------------------------------------
  // Token helpers

  private consume(text: string): Token {
    const token = this.current();
    if (token.text !== text) {
      unsupported(
        `Expected ${JSON.stringify(text)}, but found ${token.kind === 'eof' ? 'the end of the program' : JSON.stringify(token.text)}.`,
        token,
      );
    }
    this.index += 1;
    return token;
  }

  private consumeIdentifier(): Token {
    const token = this.current();
    if (token.kind !== 'identifier') {
      unsupported(`Expected a name, but found ${JSON.stringify(token.text)}.`, token);
    }
    this.index += 1;
    return token;
  }

  private current() {
    return this.tokens[this.index];
  }

  private previous() {
    return this.tokens[Math.max(0, this.index - 1)];
  }

  private peek(offset: number) {
    return this.tokens[Math.min(this.index + offset, this.tokens.length - 1)];
  }
}

export function tokenize(source: string): Token[] {
  return new Tokenizer(source).tokenize();
}

export function parseProgramSource(source: string): TopDeclaration[] {
  return new Parser(tokenize(source)).parseProgram();
}
