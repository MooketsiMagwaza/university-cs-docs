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

// ---------------------------------------------------------------------------
// Tokens

export type TokenKind = 'number' | 'string' | 'char' | 'identifier' | 'operator' | 'punctuation' | 'eof';

export type Token = Position & {
  kind: TokenKind;
  text: string;
  value?: number | string;
  /** True for a number written with a decimal point, which makes it a Double. */
  isFloat?: boolean;
};

// ---------------------------------------------------------------------------
// Types (only used for signatures and annotations)

export type TypeNode =
  | { kind: 'con'; name: string; args: TypeNode[] }
  | { kind: 'var'; name: string }
  | { kind: 'fun'; from: TypeNode; to: TypeNode }
  | { kind: 'list'; element: TypeNode }
  | { kind: 'tuple'; items: TypeNode[] };

export type TypeAliasInfo = {
  parameters: string[];
  type: TypeNode;
};

// ---------------------------------------------------------------------------
// Patterns

export type Pattern =
  | { kind: 'wildcard'; position: Position }
  | { kind: 'variable'; name: string; position: Position }
  | { kind: 'literal'; value: Value; position: Position }
  | { kind: 'constructor'; name: string; args: Pattern[]; position: Position }
  | { kind: 'tuple'; items: Pattern[]; position: Position }
  | { kind: 'list'; items: Pattern[]; position: Position }
  | { kind: 'cons'; head: Pattern; tail: Pattern; position: Position }
  | { kind: 'as'; name: string; pattern: Pattern; position: Position };

// ---------------------------------------------------------------------------
// Expressions

export type Expr =
  | { kind: 'literal'; value: Value; position: Position }
  | { kind: 'variable'; name: string; position: Position }
  | { kind: 'list'; items: Expr[]; position: Position }
  | { kind: 'comprehension'; output: Expr; qualifiers: ComprehensionQualifier[]; position: Position }
  | { kind: 'range'; start: Expr; next?: Expr; end?: Expr; position: Position }
  | { kind: 'tuple'; items: Expr[]; position: Position }
  | { kind: 'application'; fn: Expr; argument: Expr; position: Position }
  | { kind: 'infix'; operator: string; left: Expr; right: Expr; position: Position }
  | { kind: 'lambda'; patterns: Pattern[]; body: Expr; position: Position }
  | { kind: 'if'; condition: Expr; whenTrue: Expr; whenFalse: Expr; position: Position }
  | { kind: 'let'; bindings: Binding[]; body: Expr; position: Position }
  | { kind: 'case'; scrutinee: Expr; alternatives: Alternative[]; position: Position }
  | { kind: 'do'; statements: DoStatement[]; position: Position }
  | { kind: 'annotation'; expression: Expr; type: TypeNode; position: Position };

export type ComprehensionQualifier =
  | { kind: 'generator'; pattern: Pattern; source: Expr; position: Position }
  | { kind: 'guard'; condition: Expr; position: Position }
  | { kind: 'let'; bindings: Binding[]; position: Position };

/** The right-hand side of an equation or case alternative: one body, or a list of guarded bodies. */
export type Rhs =
  | { kind: 'plain'; body: Expr }
  | { kind: 'guarded'; guards: { conditions: Expr[]; body: Expr }[] };

export type Clause = {
  patterns: Pattern[];
  rhs: Rhs;
  where: Binding[];
  position: Position;
};

export type Alternative = {
  pattern: Pattern;
  rhs: Rhs;
  where: Binding[];
  position: Position;
};

export type Binding =
  | { kind: 'function'; name: string; clauses: Clause[]; position: Position }
  | { kind: 'pattern'; pattern: Pattern; rhs: Rhs; where: Binding[]; position: Position };

export type DoStatement =
  | { kind: 'expression'; expression: Expr; position: Position }
  | { kind: 'bind'; pattern: Pattern; expression: Expr; position: Position }
  | { kind: 'let'; bindings: Binding[]; position: Position };

// ---------------------------------------------------------------------------
// Values

export type CharValue = { kind: 'char'; value: string };
export type DoubleValue = { kind: 'double'; value: number };
export type TupleValue = { kind: 'tuple'; items: Value[] };

/** What the compiler knows about one constructor of a data type. */
export type ConstructorInfo = {
  name: string;
  typeName: string;
  tag: number;
  arity: number;
  /** Every constructor of the type, in declaration order. */
  family: ConstructorInfo[];
  /** Classes named in the deriving clause, such as Show, Eq, Ord, Enum and Bounded. */
  derives: Set<string>;
};

export type ConValue = { kind: 'con'; info: ConstructorInfo; fields: Value[] };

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

/** An action that does input/output when run. */
export type IoAction = {
  kind: 'io';
  run: (context: EvalContext) => Value;
};

export type Value =
  | number
  | bigint
  | boolean
  | string
  | CharValue
  | DoubleValue
  | TupleValue
  | ConValue
  | Value[]
  | LazyList
  | SimFunction
  | IoAction;

/** A binding that is evaluated the first time it is needed and then remembered. */
export type Thunk = {
  kind: 'thunk';
  compute: () => Value;
  value?: Value;
  evaluating?: boolean;
};

export type EvalContext = {
  steps: number;
  maxSteps: number;
  /** Everything written by putStr, putStrLn and print, in order. */
  output: string[];
  /** The data types in scope, by type name, each as its constructors in declaration order. */
  types: Map<string, ConstructorInfo[]>;
  /** Type synonyms declared by the learner, used by signatures and expression annotations. */
  aliases: Map<string, TypeAliasInfo>;
};
