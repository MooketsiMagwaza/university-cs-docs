export type HaskellRunResult = {
  ok: boolean;
  output: string;
  elapsedMs: number;
  diagnostic?: {
    kind: 'Parse error' | 'Type error' | 'Runtime error';
    message: string;
    line?: number;
    column?: number;
    hint?: string;
  };
};

export type Position = { line: number; column: number };

export class SimulatorError extends Error {
  constructor(
    readonly kind: 'Parse error' | 'Type error' | 'Runtime error',
    message: string,
    readonly position?: Position,
    readonly hint?: string,
  ) {
    super(message);
  }
}

export type TokenKind = 'number' | 'string' | 'char' | 'identifier' | 'operator' | 'punctuation' | 'eof';

export type Token = Position & {
  kind: TokenKind;
  text: string;
  value?: number | string;
};

export type Expr =
  | { kind: 'literal'; value: Value; position: Position }
  | { kind: 'variable'; name: string; position: Position }
  | { kind: 'list'; items: Expr[]; position: Position }
  | { kind: 'comprehension'; output: Expr; qualifiers: ComprehensionQualifier[]; position: Position }
  | { kind: 'range'; start: Expr; next?: Expr; end?: Expr; position: Position }
  | { kind: 'tuple'; items: Expr[]; position: Position }
  | { kind: 'application'; fn: Expr; argument: Expr; position: Position }
  | { kind: 'infix'; operator: string; left: Expr; right: Expr; position: Position }
  | { kind: 'lambda'; parameters: string[]; body: Expr; position: Position }
  | { kind: 'if'; condition: Expr; whenTrue: Expr; whenFalse: Expr; position: Position };

export type ComprehensionPattern =
  | { kind: 'variable'; name: string; position: Position }
  | { kind: 'tuple'; names: string[]; position: Position };

export type ComprehensionQualifier =
  | { kind: 'generator'; pattern: ComprehensionPattern; source: Expr; position: Position }
  | { kind: 'guard'; condition: Expr; position: Position };

export type CharValue = { kind: 'char'; value: string };
export type TupleValue = { kind: 'tuple'; items: Value[] };
export type LazyList = {
  kind: 'lazy-list';
  description: string;
  iterator: () => Iterator<Value>;
};
export type SimFunction = {
  kind: 'function';
  name: string;
  arity: number;
  received: Value[];
  invoke: (arguments_: Value[], context: EvalContext) => Value;
};
export type Value = number | boolean | string | CharValue | TupleValue | Value[] | LazyList | SimFunction;
export type Environment = Map<string, Value>;
export type EvalContext = { steps: number; maxSteps: number };
