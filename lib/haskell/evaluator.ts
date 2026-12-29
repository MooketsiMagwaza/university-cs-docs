import { Scope, force, makeThunk } from './scope';
import { SimulatorError } from './types';
import type {
  Binding,
  Clause,
  ConValue,
  ConstructorInfo,
  EvalContext,
  Expr,
  Pattern,
  Position,
  Rhs,
  Thunk,
  TypeAliasInfo,
  TypeNode,
  Value,
} from './types';
import {
  expectBoolean,
  expectInteger,
  formatValue,
  isChar,
  isCon,
  isDouble,
  isFunction,
  isInteger,
  isIo,
  isLazyList,
  isNumeric,
  isTuple,
  iterable,
  makeChar,
  makeDouble,
  makeFunction,
  numberOf,
  typeName,
  uncons,
  valuesEqual,
} from './values';

const unitInfo: ConstructorInfo = { name: '()', typeName: '()', tag: 0, arity: 0, family: [], derives: new Set(['Show', 'Eq', 'Ord']) };
unitInfo.family.push(unitInfo);
export const UNIT: ConValue = { kind: 'con', info: unitInfo, fields: [] };

const NO_MATCH = Symbol('no matching guard');

// ---------------------------------------------------------------------------
// Application

export function applyFunction(fn: Value, argument: Value, context: EvalContext, position?: Position): Value {
  if (!isFunction(fn)) {
    throw new SimulatorError(
      'Type error',
      `Couldn't match expected type ‘a -> b’ with actual type ‘${typeName(fn)}’.`,
      position,
      `The value ${formatValue(fn, 0, 'a call')} is being used like a function. Check the argument order.`,
    );
  }
  const received = [...fn.received, argument];
  if (received.length < fn.arity) return makeFunction(fn.name, fn.arity, fn.invoke, received);
  return fn.invoke(received, context);
}
export function applyMany(fn: Value, arguments_: Value[], context: EvalContext, position?: Position): Value {
  return arguments_.reduce((current, argument) => applyFunction(current, argument, context, position), fn);
}

// ---------------------------------------------------------------------------
// Pattern matching

export function patternVariables(pattern: Pattern): string[] {
  switch (pattern.kind) {
    case 'variable':
      return [pattern.name];
    case 'as':
      return [pattern.name, ...patternVariables(pattern.pattern)];
    case 'constructor':
      return pattern.args.flatMap(patternVariables);
    case 'tuple':
    case 'list':
      return pattern.items.flatMap(patternVariables);
    case 'cons':
      return [...patternVariables(pattern.head), ...patternVariables(pattern.tail)];
    default:
      return [];
  }
}
/** Try to match a value against a pattern, binding variables into `scope`. */
export function matchPattern(pattern: Pattern, value: Value, scope: Scope): boolean {
  switch (pattern.kind) {
    case 'wildcard':
      return true;
    case 'variable':
      scope.set(pattern.name, value);
      return true;
    case 'as':
      scope.set(pattern.name, value);
      return matchPattern(pattern.pattern, value, scope);
    case 'literal': {
      const literal = pattern.value;
      if (isNumeric(literal)) return isNumeric(value) && valuesEqual(literal, value);
      if (isChar(literal)) return isChar(value) && value.value === literal.value;
      if (typeof literal === 'string') {
        if (typeof value === 'string') return value === literal;
        return (Array.isArray(value) || isLazyList(value)) && valuesEqual(literal, value as Value);
      }
      return valuesEqual(literal, value);
    }
    case 'tuple': {
      if (!isTuple(value)) {
        throw new SimulatorError('Type error', `Couldn't match expected type ‘(a, b)’ with actual type ‘${typeName(value)}’.`, pattern.position);
      }
      if (value.items.length !== pattern.items.length) {
        throw new SimulatorError(
          'Type error',
          `Couldn't match a ${pattern.items.length}-tuple pattern with a ${value.items.length}-tuple.`,
          pattern.position,
        );
      }
      return pattern.items.every((item, index) => matchPattern(item, value.items[index], scope));
    }
    case 'list': {
      const expected = pattern.items.length;
      const items: Value[] = [];
      for (const item of iterable(value)) {
        items.push(item);
        if (items.length > expected) return false;
      }
      return items.length === expected && pattern.items.every((item, index) => matchPattern(item, items[index], scope));
    }
    case 'cons': {
      const split = uncons(value);
      return split !== undefined && matchPattern(pattern.head, split.head, scope) && matchPattern(pattern.tail, split.tail, scope);
    }
    case 'constructor': {
      const name = pattern.name;
      if (name === 'True' || name === 'False') {
        if (typeof value !== 'boolean') throw new SimulatorError('Type error', `Couldn't match expected type ‘Bool’ with actual type ‘${typeName(value)}’.`, pattern.position);
        return value === (name === 'True');
      }
      if (scope.get(name) === undefined && name !== '()') {
        throw new SimulatorError('Type error', `Data constructor not in scope: ${name}`, pattern.position, 'Declare the type with data, or check the spelling and capital letters.');
      }
      if (!isCon(value)) {
        throw new SimulatorError('Type error', `Couldn't match expected type ‘${name}’ with actual type ‘${typeName(value)}’.`, pattern.position);
      }
      if (value.info.name !== name) {
        if (!value.info.family.some((member) => member.name === name)) {
          throw new SimulatorError('Type error', `Couldn't match expected type ‘${value.info.typeName}’ with the constructor ‘${name}’.`, pattern.position);
        }
        return false;
      }
      if (pattern.args.length !== value.fields.length) {
        throw new SimulatorError(
          'Type error',
          `The constructor ‘${name}’ should have ${value.fields.length} argument${value.fields.length === 1 ? '' : 's'}, but has been given ${pattern.args.length}.`,
          pattern.position,
        );
      }
      return pattern.args.every((arg, index) => matchPattern(arg, value.fields[index], scope));
    }
  }
}

// ---------------------------------------------------------------------------
// Bindings and equations

function evaluateRhs(rhs: Rhs, scope: Scope, context: EvalContext): Value | typeof NO_MATCH {
  if (rhs.kind === 'plain') return evaluate(rhs.body, scope, context);
  for (const guard of rhs.guards) {
    if (guard.conditions.every((condition) => expectBoolean(evaluate(condition, scope, context), condition.position))) {
      return evaluate(guard.body, scope, context);
    }
  }
  return NO_MATCH;
}

/** Define local bindings in `scope`. Values are evaluated on first use, so definition order does not matter. */
export function defineBindings(bindings: Binding[], scope: Scope, context: EvalContext) {
  for (const binding of bindings) {
    if (binding.kind === 'function') {
      scope.set(binding.name, makeClauseValue(binding.name, binding.clauses, scope, context));
      continue;
    }

    const whole = makeThunk(() => {
      const result = evaluateRhs(binding.rhs, scopeWithWhere(binding.where, scope, context), context);
      if (result === NO_MATCH) throw new SimulatorError('Runtime error', 'Non-exhaustive guards in a pattern binding.', binding.position);
      return result;
    });
    for (const name of patternVariables(binding.pattern)) {
      scope.set(
        name,
        makeThunk(() => {
          const matched = scope.extend();
          if (!matchPattern(binding.pattern, force(whole), matched)) {
            throw new SimulatorError('Runtime error', 'Irrefutable pattern failed for a pattern binding.', binding.position);
          }
          return force(matched.get(name)!);
        }),
      );
    }
  }
}

function scopeWithWhere(where: Binding[], scope: Scope, context: EvalContext): Scope {
  if (where.length === 0) return scope;
  const local = scope.extend();
  defineBindings(where, local, context);
  return local;
}

/** A function defined by one or more equations, or a value defined with no arguments. */
export function makeClauseValue(name: string, clauses: Clause[], scope: Scope, context: EvalContext): Value | Thunk {
  const arity = clauses[0].patterns.length;

  if (arity === 0) {
    // A plain value: evaluated when first needed.
    const thunk = makeThunk(() => {
      for (const clause of clauses) {
        const result = evaluateRhs(clause.rhs, scopeWithWhere(clause.where, scope, context), context);
        if (result !== NO_MATCH) return result;
      }
      throw new SimulatorError('Runtime error', `Non-exhaustive guards in the definition of ${name}.`, clauses[0].position);
    });
    return thunk;
  }

  return makeFunction(name, arity, (arguments_, innerContext) => {
    for (const clause of clauses) {
      const local = scope.extend();
      let matched = true;
      for (let index = 0; index < arity && matched; index += 1) matched = matchPattern(clause.patterns[index], arguments_[index], local);
      if (!matched) continue;

      let environment = local;
      if (clause.where.length > 0) {
        environment = local.extend();
        defineBindings(clause.where, environment, innerContext);
      }
      const result = evaluateRhs(clause.rhs, environment, innerContext);
      if (result !== NO_MATCH) return result;
    }
    throw new SimulatorError(
      'Runtime error',
      `Non-exhaustive patterns in function ${name}`,
      clauses[0].position,
      'No equation matched these arguments. Add an equation for the missing case, ending with a catch-all such as _ or otherwise.',
    );
  });
}

// ---------------------------------------------------------------------------
// Types and numeric coercion

const DOUBLE_TYPES = new Set(['Double', 'Float']);

function substituteType(type: TypeNode, substitutions: Map<string, TypeNode>): TypeNode {
  switch (type.kind) {
    case 'var':
      return substitutions.get(type.name) ?? type;
    case 'con':
      return { ...type, args: type.args.map((argument) => substituteType(argument, substitutions)) };
    case 'fun':
      return { kind: 'fun', from: substituteType(type.from, substitutions), to: substituteType(type.to, substitutions) };
    case 'list':
      return { kind: 'list', element: substituteType(type.element, substitutions) };
    case 'tuple':
      return { kind: 'tuple', items: type.items.map((item) => substituteType(item, substitutions)) };
  }
}

/** Expand aliases such as `Metres = Double`, including aliases with type parameters. */
export function resolveTypeAliases(
  type: TypeNode,
  aliases: Map<string, TypeAliasInfo>,
  resolving = new Set<string>(),
): TypeNode {
  if (type.kind === 'con') {
    const alias = aliases.get(type.name);
    if (alias && !resolving.has(type.name)) {
      const substitutions = new Map(alias.parameters.map((parameter, index) => [parameter, type.args[index] ?? { kind: 'var', name: parameter } as TypeNode]));
      const nextResolving = new Set(resolving).add(type.name);
      return resolveTypeAliases(substituteType(alias.type, substitutions), aliases, nextResolving);
    }
    return { ...type, args: type.args.map((argument) => resolveTypeAliases(argument, aliases, resolving)) };
  }
  if (type.kind === 'fun') {
    return { kind: 'fun', from: resolveTypeAliases(type.from, aliases, resolving), to: resolveTypeAliases(type.to, aliases, resolving) };
  }
  if (type.kind === 'list') return { kind: 'list', element: resolveTypeAliases(type.element, aliases, resolving) };
  if (type.kind === 'tuple') return { kind: 'tuple', items: type.items.map((item) => resolveTypeAliases(item, aliases, resolving)) };
  return type;
}

export function typeMentionsDouble(type: TypeNode): boolean {
  switch (type.kind) {
    case 'con':
      return DOUBLE_TYPES.has(type.name) || type.args.some(typeMentionsDouble);
    case 'fun':
      return typeMentionsDouble(type.from) || typeMentionsDouble(type.to);
    case 'list':
      return typeMentionsDouble(type.element);
    case 'tuple':
      return type.items.some(typeMentionsDouble);
    default:
      return false;
  }
}

/** Where the declared type says Double, turn whole numbers into Doubles so they are displayed as 2.0 rather than 2. */
export function coerceValue(value: Value, type: TypeNode): Value {
  switch (type.kind) {
    case 'con':
      if (DOUBLE_TYPES.has(type.name)) return isInteger(value) ? makeDouble(Number(value)) : value;
      if (type.name === 'Maybe' && type.args.length === 1 && isCon(value) && value.fields.length === 1) {
        return { ...value, fields: [coerceValue(value.fields[0], type.args[0])] };
      }
      return value;
    case 'list':
      return Array.isArray(value) ? value.map((item) => coerceValue(item, type.element)) : value;
    case 'tuple':
      return isTuple(value) && value.items.length === type.items.length
        ? { kind: 'tuple', items: value.items.map((item, index) => coerceValue(item, type.items[index])) }
        : value;
    default:
      return value;
  }
}

function typeText(type: TypeNode): string {
  switch (type.kind) {
    case 'var':
      return type.name;
    case 'con':
      return type.args.length === 0 ? type.name : `${type.name} ${type.args.map(typeText).join(' ')}`;
    case 'fun':
      return `${typeText(type.from)} -> ${typeText(type.to)}`;
    case 'list':
      return `[${typeText(type.element)}]`;
    case 'tuple':
      return `(${type.items.map(typeText).join(', ')})`;
  }
}

function runtimeTypeKey(value: Value): string | undefined {
  if (Array.isArray(value)) {
    if (value.length === 0) return undefined;
    const keys = value.map(runtimeTypeKey).filter((key): key is string => key !== undefined);
    return keys.length === 0 ? undefined : `[${keys[0]}]`;
  }
  if (isTuple(value)) {
    const keys = value.items.map(runtimeTypeKey);
    return keys.some((key) => key === undefined) ? undefined : `(${keys.join(',')})`;
  }
  if (typeof value === 'string') return '[Char]';
  if (isLazyList(value)) return undefined;
  return typeName(value);
}

function signatureMismatch(name: string, expected: TypeNode, value: Value, role: 'argument' | 'result'): never {
  throw new SimulatorError(
    'Type error',
    `Couldn't match expected type ‘${typeText(expected)}’ with actual type ‘${typeName(value)}’ in the ${role} of ‘${name}’.`,
    undefined,
    'The declared type signature is a contract: every use of one type variable must choose the same type for that call.',
  );
}

/** Validate a runtime value against the teaching subset of a declared Haskell type. */
function checkSignatureValue(
  name: string,
  value: Value,
  type: TypeNode,
  variables: Map<string, string>,
  role: 'argument' | 'result',
): Value {
  if (type.kind === 'var') {
    const actual = runtimeTypeKey(value);
    const previous = variables.get(type.name);
    if (actual !== undefined && previous !== undefined && previous !== actual) signatureMismatch(name, type, value, role);
    if (actual !== undefined && previous === undefined) variables.set(type.name, actual);
    return value;
  }

  if (type.kind === 'fun') {
    if (!isFunction(value)) signatureMismatch(name, type, value, role);
    return value;
  }

  if (type.kind === 'list') {
    if (typeof value === 'string') {
      for (const character of value) checkSignatureValue(name, makeChar(character), type.element, variables, role);
      return value;
    }
    if (isLazyList(value)) return value;
    if (!Array.isArray(value)) signatureMismatch(name, type, value, role);
    return value.map((item) => checkSignatureValue(name, item, type.element, variables, role));
  }

  if (type.kind === 'tuple') {
    if (!isTuple(value) || value.items.length !== type.items.length) signatureMismatch(name, type, value, role);
    return {
      kind: 'tuple',
      items: value.items.map((item, index) => checkSignatureValue(name, item, type.items[index], variables, role)),
    };
  }

  if (DOUBLE_TYPES.has(type.name)) {
    if (!isNumeric(value)) signatureMismatch(name, type, value, role);
    return isInteger(value) ? makeDouble(Number(value)) : value;
  }
  if (type.name === 'Int' || type.name === 'Integer') {
    if (!isInteger(value)) signatureMismatch(name, type, value, role);
    return value;
  }
  if (type.name === 'Bool') {
    if (typeof value !== 'boolean') signatureMismatch(name, type, value, role);
    return value;
  }
  if (type.name === 'Char') {
    if (!isChar(value)) signatureMismatch(name, type, value, role);
    return value;
  }
  if (type.name === 'String') {
    if (typeof value === 'string') return value;
    if (!Array.isArray(value) || !value.every(isChar)) signatureMismatch(name, type, value, role);
    return value;
  }
  if (type.name === 'IO') {
    if (!isIo(value)) signatureMismatch(name, type, value, role);
    return value;
  }
  if (type.name === 'Maybe') {
    if (!isCon(value) || value.info.typeName !== 'Maybe') signatureMismatch(name, type, value, role);
    if (value.fields.length === 1 && type.args[0]) {
      return { ...value, fields: [checkSignatureValue(name, value.fields[0], type.args[0], variables, role)] };
    }
    return value;
  }
  if (type.name === '()') {
    if (!isCon(value) || value.info.typeName !== '()') signatureMismatch(name, type, value, role);
    return value;
  }
  if (!isCon(value) || value.info.typeName !== type.name) signatureMismatch(name, type, value, role);
  return value;
}

/** Apply a declared signature as a runtime contract and preserve Double display semantics. */
export function applySignature(name: string, value: Value, type: TypeNode, aliases = new Map<string, TypeAliasInfo>()): Value {
  const resolved = resolveTypeAliases(type, aliases);
  const parameters: TypeNode[] = [];
  let result = resolved;
  while (result.kind === 'fun') {
    parameters.push(result.from);
    result = result.to;
  }
  if (parameters.length === 0) return checkSignatureValue(name, value, result, new Map(), 'result');
  if (!isFunction(value)) signatureMismatch(name, resolved, value, 'result');
  return makeFunction(name, parameters.length, (arguments_, context) => {
    const variables = new Map<string, string>();
    const checkedArguments = arguments_.map((argument, index) =>
      checkSignatureValue(name, argument, parameters[index], variables, 'argument'),
    );
    return checkSignatureValue(name, applyMany(value, checkedArguments, context), result, variables, 'result');
  });
}

function annotate(value: Value, type: TypeNode, expression: Expr, context: EvalContext): Value {
  const resolved = resolveTypeAliases(type, context.aliases);
  if (expression.kind === 'variable' && (expression.name === 'minBound' || expression.name === 'maxBound') && resolved.kind === 'con') {
    return bound(expression.name === 'minBound', resolved.name, context, expression.position);
  }
  return checkSignatureValue('type annotation', value, resolved, new Map(), 'result');
}

function bound(lowest: boolean, typeNameText: string, context: EvalContext, position: Position): Value {
  const family = context.types.get(typeNameText);
  if (family) return { kind: 'con', info: family[lowest ? 0 : family.length - 1], fields: [] };
  if (typeNameText === 'Bool') return !lowest;
  if (typeNameText === 'Int') return lowest ? -(2n ** 63n) : 2n ** 63n - 1n;
  if (typeNameText === 'Char') return makeChar(lowest ? '\u0000' : '\u{10FFFF}');
  throw new SimulatorError('Type error', `No instance for (Bounded ${typeNameText}) arising from a use of ‘${lowest ? 'minBound' : 'maxBound'}’.`, position, 'Add deriving (Bounded) to the data declaration.');
}

// ---------------------------------------------------------------------------
// Evaluation

function outOfScope(name: string, position: Position): never {
  if (/^[A-Z]/.test(name)) {
    throw new SimulatorError('Type error', `Data constructor not in scope: ${name}`, position, 'Declare the type with data, or check the spelling and capital letters.');
  }
  throw new SimulatorError('Type error', `Variable not in scope: ${name}`, position, 'Check the spelling, or define the function before the expression that uses it.');
}

function evaluateRange(expression: Extract<Expr, { kind: 'range' }>, scope: Scope, context: EvalContext): Value {
  const start = evaluate(expression.start, scope, context);
  const next = expression.next ? evaluate(expression.next, scope, context) : undefined;
  const end = expression.end ? evaluate(expression.end, scope, context) : undefined;
  const position = expression.position;

  if (isCon(start)) {
    const family = start.info.family;
    const from = start.info.tag;
    const second = next && isCon(next) ? next.info.tag : undefined;
    const to = end && isCon(end) ? end.info.tag : family.length - 1;
    const step = second === undefined ? 1 : second - from;
    if (step === 0) throw new SimulatorError('Runtime error', 'A stepped range cannot use a zero step.', position);
    const result: Value[] = [];
    for (let tag = from; step > 0 ? tag <= to : tag >= to; tag += step) result.push({ kind: 'con', info: family[tag], fields: [] });
    return result;
  }

  if (isChar(start)) {
    const from = start.value.codePointAt(0)!;
    const second = next && isChar(next) ? next.value.codePointAt(0)! : undefined;
    const to = end && isChar(end) ? end.value.codePointAt(0)! : 0x10ffff;
    const step = second === undefined ? 1 : second - from;
    if (step === 0) throw new SimulatorError('Runtime error', 'A stepped range cannot use a zero step.', position);
    const result: Value[] = [];
    for (let code = from; step > 0 ? code <= to : code >= to; code += step) {
      result.push(makeChar(String.fromCodePoint(code)));
      if (result.length > 10_001) throw new SimulatorError('Runtime error', 'Finite ranges are limited to 10,001 values in the practice runner.', position);
    }
    return result;
  }

  const fractional = isDouble(start) || (next !== undefined && isDouble(next)) || (end !== undefined && isDouble(end));
  if (fractional) {
    const from = numberOf(start, position);
    const step = next === undefined ? 1 : numberOf(next, position) - from;
    if (step === 0) throw new SimulatorError('Runtime error', 'A stepped range cannot use a zero step.', position);
    if (end === undefined) {
      return { kind: 'lazy-list', description: `[${from}..]`, iterator: function* () { for (let x = from; ; x += step) yield makeDouble(x); } };
    }
    const limit = numberOf(end, position) + step / 2;
    const result: Value[] = [];
    for (let x = from; step > 0 ? x <= limit : x >= limit; x += step) {
      result.push(makeDouble(x));
      if (result.length > 10_001) throw new SimulatorError('Runtime error', 'Finite ranges are limited to 10,001 values in the practice runner.', position);
    }
    return result;
  }

  const from = expectInteger(start, position);
  const second = next === undefined ? from + 1 : expectInteger(next, position);
  const step = second - from;
  if (end !== undefined) {
    const to = expectInteger(end, position);
    if (step === 0) {
      throw new SimulatorError(
        'Runtime error',
        'A finite stepped range cannot use a zero step in the practice runner.',
        position,
        'Change the second value so it differs from the first, for example [1,2..5].',
      );
    }
    if ((step > 0 && to < from) || (step < 0 && to > from)) return [];
    const length = Math.floor((to - from) / step) + 1;
    if (length > 10_001) {
      throw new SimulatorError('Runtime error', 'Finite ranges are limited to 10,001 values in the practice runner.', position);
    }
    return Array.from({ length }, (_, index) => from + index * step);
  }
  return {
    kind: 'lazy-list',
    description: next === undefined ? `[${from}..]` : `[${from},${second}..]`,
    iterator: function* () {
      let current = from;
      while (true) {
        yield current;
        current += step;
      }
    },
  };
}

function requireAction(value: Value, position: Position) {
  if (!isIo(value)) {
    throw new SimulatorError(
      'Type error',
      `Couldn't match expected type ‘IO a’ with actual type ‘${typeName(value)}’.`,
      position,
      'Every statement in a do block must be an action such as print or putStrLn. A plain value needs print, or return, to become one.',
    );
  }
  return value;
}

export function evaluate(expression: Expr, scope: Scope, context: EvalContext): Value {
  context.steps += 1;
  if (context.steps > context.maxSteps) {
    throw new SimulatorError(
      'Runtime error',
      'Evaluation limit exceeded.',
      expression.position,
      'This usually means the recursion does not reach a base case, or an infinite list was demanded without take.',
    );
  }

  switch (expression.kind) {
    case 'literal':
      return expression.value;

    case 'variable': {
      const entry = scope.get(expression.name);
      if (entry === undefined) outOfScope(expression.name, expression.position);
      return force(entry);
    }

    case 'list':
      return expression.items.map((item) => evaluate(item, scope, context));

    case 'tuple':
      return { kind: 'tuple', items: expression.items.map((item) => evaluate(item, scope, context)) };

    case 'range':
      return evaluateRange(expression, scope, context);

    case 'comprehension': {
      const results: Value[] = [];

      const collect = (index: number, local: Scope): void => {
        if (results.length > 10_000) {
          throw new SimulatorError(
            'Runtime error',
            'The list comprehension produced more than 10,000 values.',
            expression.position,
            'Use a smaller range or add a condition that bounds the result.',
          );
        }
        if (index === expression.qualifiers.length) {
          results.push(evaluate(expression.output, local, context));
          return;
        }

        const qualifier = expression.qualifiers[index];
        if (qualifier.kind === 'guard') {
          if (expectBoolean(evaluate(qualifier.condition, local, context), qualifier.position)) collect(index + 1, local);
          return;
        }
        if (qualifier.kind === 'let') {
          const inner = local.extend();
          defineBindings(qualifier.bindings, inner, context);
          collect(index + 1, inner);
          return;
        }

        const source = evaluate(qualifier.source, local, context);
        for (const value of iterable(source)) {
          const next = local.extend();
          if (matchPattern(qualifier.pattern, value, next)) collect(index + 1, next);
        }
      };

      collect(0, scope);
      return results;
    }

    case 'application': {
      const fn = evaluate(expression.fn, scope, context);
      const argument = evaluate(expression.argument, scope, context);
      return applyFunction(fn, argument, context, expression.position);
    }

    case 'lambda': {
      const patterns = expression.patterns;
      return makeFunction('lambda', patterns.length, (arguments_, innerContext) => {
        const local = scope.extend();
        for (let index = 0; index < patterns.length; index += 1) {
          if (!matchPattern(patterns[index], arguments_[index], local)) {
            throw new SimulatorError('Runtime error', 'Non-exhaustive patterns in lambda', expression.position);
          }
        }
        return evaluate(expression.body, local, innerContext);
      });
    }

    case 'if': {
      const condition = expectBoolean(evaluate(expression.condition, scope, context), expression.condition.position);
      return evaluate(condition ? expression.whenTrue : expression.whenFalse, scope, context);
    }

    case 'infix': {
      if (expression.operator === '&&') {
        const left = expectBoolean(evaluate(expression.left, scope, context), expression.left.position);
        return left && expectBoolean(evaluate(expression.right, scope, context), expression.right.position);
      }
      if (expression.operator === '||') {
        const left = expectBoolean(evaluate(expression.left, scope, context), expression.left.position);
        return left || expectBoolean(evaluate(expression.right, scope, context), expression.right.position);
      }
      const entry = scope.get(expression.operator);
      if (entry === undefined) outOfScope(expression.operator, expression.position);
      const operator = force(entry);
      const left = evaluate(expression.left, scope, context);
      const right = evaluate(expression.right, scope, context);
      return applyMany(operator, [left, right], context, expression.position);
    }

    case 'let': {
      const local = scope.extend();
      defineBindings(expression.bindings, local, context);
      return evaluate(expression.body, local, context);
    }

    case 'case': {
      const value = evaluate(expression.scrutinee, scope, context);
      for (const alternative of expression.alternatives) {
        const local = scope.extend();
        if (!matchPattern(alternative.pattern, value, local)) continue;
        const environment = scopeWithWhere(alternative.where, local, context);
        const result = evaluateRhs(alternative.rhs, environment, context);
        if (result !== NO_MATCH) return result;
      }
      throw new SimulatorError(
        'Runtime error',
        'Non-exhaustive patterns in case',
        expression.position,
        'No alternative matched the value. Add a final alternative with _ to catch everything else.',
      );
    }

    case 'do': {
      return {
        kind: 'io',
        run: (runContext: EvalContext) => {
          let local = scope.extend();
          let result: Value = UNIT;
          for (const statement of expression.statements) {
            if (statement.kind === 'let') {
              const next = local.extend();
              defineBindings(statement.bindings, next, runContext);
              local = next;
              continue;
            }
            const action = requireAction(evaluate(statement.expression, local, runContext), statement.position);
            result = action.run(runContext);
            if (statement.kind === 'bind') {
              const next = local.extend();
              if (!matchPattern(statement.pattern, result, next)) {
                throw new SimulatorError('Runtime error', 'Pattern match failure in a do block.', statement.position);
              }
              local = next;
            }
          }
          return result;
        },
      };
    }

    case 'annotation':
      return annotate(evaluate(expression.expression, scope, context), expression.type, expression.expression, context);
  }
}
