import { UNIT, applyFunction, applyMany } from './evaluator';
import { Scope } from './scope';
import { SimulatorError } from './types';
import type { ConValue, ConstructorInfo, EvalContext, IoAction, Value } from './types';
import {
  arithmetic,
  compareValues,
  dropFromList,
  expectBoolean,
  expectFiniteList,
  expectFunction,
  expectInteger,
  expectIntegerValue,
  expectNonNegativeInteger,
  expectTuple,
  formatValue,
  functionName,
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
  normalizeInteger,
  numberOf,
  takeFromList,
  toBigInt,
  typeName,
  valuesEqual,
  zipLists,
} from './values';

// ---------------------------------------------------------------------------
// Data types

export function defineDataType(
  typeNameText: string,
  constructors: { name: string; arity: number }[],
  derives: string[],
  scope: Scope,
  types: Map<string, ConstructorInfo[]>,
): ConstructorInfo[] {
  const derived = new Set(derives);
  const family: ConstructorInfo[] = constructors.map((constructor, tag) => ({
    name: constructor.name,
    typeName: typeNameText,
    tag,
    arity: constructor.arity,
    family: [],
    derives: derived,
  }));
  for (const info of family) info.family = family;
  types.set(typeNameText, family);

  for (const info of family) {
    scope.set(
      info.name,
      info.arity === 0
        ? ({ kind: 'con', info, fields: [] } as ConValue)
        : makeFunction(info.name, info.arity, (fields) => ({ kind: 'con', info, fields }) as ConValue),
    );
  }
  return family;
}

const ALL_CLASSES = ['Show', 'Eq', 'Ord'];

// ---------------------------------------------------------------------------
// Small helpers

const unit = UNIT;

function floorDivide(a: bigint, b: bigint): bigint {
  if (b === 0n) throw new SimulatorError('Runtime error', 'divide by zero');
  const quotient = a / b;
  return a % b !== 0n && (a < 0n) !== (b < 0n) ? quotient - 1n : quotient;
}

function truncateDivide(a: bigint, b: bigint): bigint {
  if (b === 0n) throw new SimulatorError('Runtime error', 'divide by zero');
  return a / b;
}

/** Text of a String value, which is a JavaScript string or a list of characters. */
function asText(value: Value): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) || isLazyList(value)) {
    return expectFiniteList(value)
      .map((item) => {
        if (!isChar(item)) throw new SimulatorError('Type error', `Couldn't match expected type ‘Char’ with actual type ‘${typeName(item)}’.`);
        return item.value;
      })
      .join('');
  }
  throw new SimulatorError('Type error', `Couldn't match expected type ‘String’ with actual type ‘${typeName(value)}’.`);
}

function roundHalfEven(value: number): number {
  const rounded = Math.round(value);
  return Math.abs(value % 1) === 0.5 && rounded % 2 !== 0 ? rounded - 1 : rounded;
}

function toIntegerValue(value: number): number | bigint {
  if (!Number.isFinite(value)) throw new SimulatorError('Runtime error', 'Cannot convert an infinite or undefined Double to an Integer.');
  return Number.isSafeInteger(value) ? value : normalizeInteger(BigInt(value));
}

const emptyOutcome = (name: string) => new SimulatorError('Runtime error', `Prelude.${name}: empty list`);

// ---------------------------------------------------------------------------
// The prelude

export function createPrelude(types: Map<string, ConstructorInfo[]>): Scope {
  const scope = new Scope();
  const define = (name: string, value: Value) => scope.set(name, value);
  const fn = (name: string, arity: number, invoke: (args: Value[], context: EvalContext) => Value) =>
    define(name, makeFunction(name, arity, invoke));
  const unary = (name: string, implementation: (value: Value, context: EvalContext) => Value) =>
    fn(name, 1, ([value], context) => implementation(value, context));
  const binary = (name: string, implementation: (left: Value, right: Value, context: EvalContext) => Value) =>
    fn(name, 2, ([left, right], context) => implementation(left, right, context));

  // Standard data types
  defineDataType('Maybe', [{ name: 'Nothing', arity: 0 }, { name: 'Just', arity: 1 }], ALL_CLASSES, scope, types);
  defineDataType('Either', [{ name: 'Left', arity: 1 }, { name: 'Right', arity: 1 }], ALL_CLASSES, scope, types);
  const ordering = defineDataType(
    'Ordering',
    [{ name: 'LT', arity: 0 }, { name: 'EQ', arity: 0 }, { name: 'GT', arity: 0 }],
    [...ALL_CLASSES, 'Enum', 'Bounded'],
    scope,
    types,
  );
  define('()', unit);
  const nothing = scope.get('Nothing') as ConValue;
  const just = (value: Value): ConValue => ({ kind: 'con', info: (types.get('Maybe') as ConstructorInfo[])[1], fields: [value] });
  const orderingOf = (result: number): ConValue => ({ kind: 'con', info: ordering[result < 0 ? 0 : result > 0 ? 2 : 1], fields: [] });
  const orderingToNumber = (value: Value): number => {
    if (!isCon(value) || value.info.typeName !== 'Ordering') throw new SimulatorError('Type error', `Couldn't match expected type ‘Ordering’ with actual type ‘${typeName(value)}’.`);
    return value.info.tag - 1;
  };

  define('otherwise', true);
  define('pi', makeDouble(Math.PI));

  // Arithmetic
  binary('+', (left, right) => arithmetic(left, right, (a, b) => a + b, (a, b) => a + b));
  binary('-', (left, right) => arithmetic(left, right, (a, b) => a - b, (a, b) => a - b));
  binary('*', (left, right) => arithmetic(left, right, (a, b) => a * b, (a, b) => a * b));
  binary('/', (left, right) => makeDouble(numberOf(left) / numberOf(right)));
  binary('div', (left, right) => normalizeInteger(floorDivide(toBigInt(expectIntegerValue(left)), toBigInt(expectIntegerValue(right)))));
  binary('mod', (left, right) => {
    const a = toBigInt(expectIntegerValue(left));
    const b = toBigInt(expectIntegerValue(right));
    return normalizeInteger(a - floorDivide(a, b) * b);
  });
  binary('quot', (left, right) => normalizeInteger(truncateDivide(toBigInt(expectIntegerValue(left)), toBigInt(expectIntegerValue(right)))));
  binary('rem', (left, right) => {
    const a = toBigInt(expectIntegerValue(left));
    const b = toBigInt(expectIntegerValue(right));
    return normalizeInteger(a - truncateDivide(a, b) * b);
  });
  binary('divMod', (left, right) => {
    const a = toBigInt(expectIntegerValue(left));
    const b = toBigInt(expectIntegerValue(right));
    const q = floorDivide(a, b);
    return { kind: 'tuple', items: [normalizeInteger(q), normalizeInteger(a - q * b)] };
  });
  binary('quotRem', (left, right) => {
    const a = toBigInt(expectIntegerValue(left));
    const b = toBigInt(expectIntegerValue(right));
    const q = truncateDivide(a, b);
    return { kind: 'tuple', items: [normalizeInteger(q), normalizeInteger(a - q * b)] };
  });
  binary('^', (base, exponent) => {
    const power = expectIntegerValue(exponent);
    if (power < 0) throw new SimulatorError('Runtime error', 'Negative exponent');
    if (isDouble(base)) return makeDouble(base.value ** Number(power));
    const result = toBigInt(expectIntegerValue(base)) ** toBigInt(power);
    return normalizeInteger(result);
  });
  binary('**', (base, exponent) => makeDouble(numberOf(base) ** numberOf(exponent)));
  binary('gcd', (left, right) => {
    let a = toBigInt(expectIntegerValue(left));
    let b = toBigInt(expectIntegerValue(right));
    if (a < 0n) a = -a;
    if (b < 0n) b = -b;
    while (b !== 0n) [a, b] = [b, a % b];
    return normalizeInteger(a);
  });
  binary('lcm', (left, right) => {
    const a = toBigInt(expectIntegerValue(left));
    const b = toBigInt(expectIntegerValue(right));
    if (a === 0n || b === 0n) return 0;
    let x = a < 0n ? -a : a;
    let y = b < 0n ? -b : b;
    const product = x * y;
    while (y !== 0n) [x, y] = [y, x % y];
    return normalizeInteger(product / x);
  });
  binary('subtract', (amount, value) => arithmetic(value, amount, (a, b) => a - b, (a, b) => a - b));

  unary('negate', (value) => (isDouble(value) ? makeDouble(-value.value) : typeof value === 'bigint' ? normalizeInteger(-value) : -expectInteger(value)));
  unary('abs', (value) => {
    if (isDouble(value)) return makeDouble(Math.abs(value.value));
    const integer = expectIntegerValue(value);
    return typeof integer === 'bigint' ? normalizeInteger(integer < 0n ? -integer : integer) : Math.abs(integer);
  });
  unary('signum', (value) => {
    if (isDouble(value)) return makeDouble(Math.sign(value.value));
    const integer = expectIntegerValue(value);
    return integer > 0 ? 1 : integer < 0 ? -1 : 0;
  });
  unary('sqrt', (value) => makeDouble(Math.sqrt(numberOf(value))));
  unary('exp', (value) => makeDouble(Math.exp(numberOf(value))));
  unary('log', (value) => makeDouble(Math.log(numberOf(value))));
  unary('sin', (value) => makeDouble(Math.sin(numberOf(value))));
  unary('cos', (value) => makeDouble(Math.cos(numberOf(value))));
  unary('tan', (value) => makeDouble(Math.tan(numberOf(value))));
  unary('floor', (value) => (isInteger(value) ? value : toIntegerValue(Math.floor(numberOf(value)))));
  unary('ceiling', (value) => (isInteger(value) ? value : toIntegerValue(Math.ceil(numberOf(value)))));
  unary('truncate', (value) => (isInteger(value) ? value : toIntegerValue(Math.trunc(numberOf(value)))));
  unary('round', (value) => (isInteger(value) ? value : toIntegerValue(roundHalfEven(numberOf(value)))));
  for (const name of ['fromIntegral', 'toInteger', 'fromInteger', 'realToFrac']) unary(name, (value) => value);
  unary('even', (value) => toBigInt(expectIntegerValue(value)) % 2n === 0n);
  unary('odd', (value) => toBigInt(expectIntegerValue(value)) % 2n !== 0n);

  // Comparison and logic
  binary('==', (left, right) => valuesEqual(left, right));
  binary('/=', (left, right) => !valuesEqual(left, right));
  binary('<', (left, right) => compareValues(left, right) < 0);
  binary('<=', (left, right) => compareValues(left, right) <= 0);
  binary('>', (left, right) => compareValues(left, right) > 0);
  binary('>=', (left, right) => compareValues(left, right) >= 0);
  binary('&&', (left, right) => expectBoolean(left) && expectBoolean(right));
  binary('||', (left, right) => expectBoolean(left) || expectBoolean(right));
  unary('not', (value) => !expectBoolean(value));
  binary('compare', (left, right) => orderingOf(compareValues(left, right)));
  binary('max', (left, right) => (compareValues(left, right) >= 0 ? left : right));
  binary('min', (left, right) => (compareValues(left, right) <= 0 ? left : right));

  // Enumerations
  unary('fromEnum', (value) => {
    if (isChar(value)) return value.value.codePointAt(0) ?? 0;
    if (typeof value === 'boolean') return Number(value);
    if (isCon(value)) return value.info.tag;
    return isDouble(value) ? toIntegerValue(Math.trunc(value.value)) : (expectIntegerValue(value) as number | bigint);
  });
  const step = (direction: 1 | -1, name: string) =>
    unary(name, (value) => {
      if (isChar(value)) return makeChar(String.fromCodePoint((value.value.codePointAt(0) ?? 0) + direction));
      if (typeof value === 'boolean') {
        if (value === (direction === 1)) throw new SimulatorError('Runtime error', `Prelude.Enum.Bool.${name}: bad argument`);
        return direction === 1;
      }
      if (isCon(value)) {
        const target = value.info.family[value.info.tag + direction];
        if (!target) throw new SimulatorError('Runtime error', `Prelude.Enum.${value.info.typeName}.${name}: bad argument`);
        return { kind: 'con', info: target, fields: [] } as ConValue;
      }
      if (isDouble(value)) return makeDouble(value.value + direction);
      return normalizeInteger(toBigInt(expectIntegerValue(value)) + BigInt(direction));
    });
  step(1, 'succ');
  step(-1, 'pred');

  // Functions
  binary('.', (outer, inner) => {
    expectFunction(outer);
    expectFunction(inner);
    return makeFunction(`${functionName(outer)} . ${functionName(inner)}`, 1, ([value], context) =>
      applyFunction(outer, applyFunction(inner, value, context), context),
    );
  });
  binary('$', (f, argument, context) => applyFunction(f, argument, context));
  unary('id', (value) => value);
  fn('const', 2, ([value]) => value);
  fn('flip', 1, ([f]) => {
    expectFunction(f);
    return makeFunction(`flip ${functionName(f)}`, 2, ([left, right], context) => applyMany(f, [right, left], context));
  });
  fn('uncurry', 2, ([f, tuple], context) => {
    expectFunction(f);
    return applyMany(f, expectTuple(tuple, 2).items, context);
  });
  fn('curry', 3, ([f, a, b], context) => applyFunction(f, { kind: 'tuple', items: [a, b] }, context));
  fn('until', 3, ([predicate, f, start], context) => {
    let value = start;
    for (let count = 0; !expectBoolean(applyFunction(predicate, value, context)); count += 1) {
      if (count > 10_000) throw new SimulatorError('Runtime error', 'until did not finish within 10,000 steps.');
      value = applyFunction(f, value, context);
    }
    return value;
  });
  binary('seq', (_first, second) => second);
  unary('error', (message) => {
    throw new SimulatorError('Runtime error', asText(message));
  });
  define('undefined', makeFunction('undefined', 1, () => { throw new SimulatorError('Runtime error', 'Prelude.undefined'); }));

  // Tuples
  define('(,)', makeFunction('(,)', 2, (items) => ({ kind: 'tuple', items })));
  define('(,,)', makeFunction('(,,)', 3, (items) => ({ kind: 'tuple', items })));
  unary('fst', (value) => expectTuple(value, 2).items[0]);
  unary('snd', (value) => expectTuple(value, 2).items[1]);

  // Lists
  binary(':', (head, tail) => {
    if (isLazyList(tail)) {
      return { kind: 'lazy-list', description: `${formatValue(head)} : ${tail.description}`, iterator: function* () { yield head; yield* iterable(tail); } };
    }
    return [head, ...expectFiniteList(tail)];
  });
  binary('++', (left, right) => {
    if (typeof left === 'string' && typeof right === 'string') return left + right;
    if (isLazyList(left)) return left;
    return [...expectFiniteList(left), ...(isLazyList(right) ? [] : expectFiniteList(right))];
  });
  binary('!!', (list, index) => {
    const position = expectInteger(index);
    if (position < 0) throw new SimulatorError('Runtime error', 'Prelude.!!: negative index');
    let count = 0;
    for (const item of iterable(list)) {
      if (count === position) return item;
      count += 1;
    }
    throw new SimulatorError('Runtime error', 'Prelude.!!: index too large');
  });
  unary('length', (value) => expectFiniteList(value).length);
  unary('null', (value) => takeFromList(value, 1).length === 0);
  unary('head', (value) => {
    const items = takeFromList(value, 1);
    if (items.length === 0) throw emptyOutcome('head');
    return items[0];
  });
  unary('tail', (value) => {
    if (takeFromList(value, 1).length === 0) throw emptyOutcome('tail');
    return dropFromList(value, 1);
  });
  unary('last', (value) => {
    const items = expectFiniteList(value);
    if (items.length === 0) throw emptyOutcome('last');
    return items[items.length - 1];
  });
  unary('init', (value) => {
    const items = expectFiniteList(value);
    if (items.length === 0) throw emptyOutcome('init');
    return items.slice(0, -1);
  });
  unary('reverse', (value) => [...expectFiniteList(value)].reverse());
  unary('sum', (value) => expectFiniteList(value).reduce<Value>((total, item) => arithmetic(total, item, (a, b) => a + b, (a, b) => a + b), 0));
  unary('product', (value) => expectFiniteList(value).reduce<Value>((total, item) => arithmetic(total, item, (a, b) => a * b, (a, b) => a * b), 1));
  unary('maximum', (value) => {
    const items = expectFiniteList(value);
    if (items.length === 0) throw emptyOutcome('maximum');
    return items.reduce((best, item) => (compareValues(item, best) >= 0 ? item : best));
  });
  unary('minimum', (value) => {
    const items = expectFiniteList(value);
    if (items.length === 0) throw emptyOutcome('minimum');
    return items.reduce((best, item) => (compareValues(item, best) < 0 ? item : best));
  });
  binary('elem', (needle, list) => {
    for (const item of iterable(list)) if (valuesEqual(needle, item)) return true;
    return false;
  });
  binary('notElem', (needle, list) => {
    for (const item of iterable(list)) if (valuesEqual(needle, item)) return false;
    return true;
  });
  binary('take', (count, list) => takeFromList(list, expectNonNegativeInteger(count)));
  binary('drop', (count, list) => dropFromList(list, expectNonNegativeInteger(count)));
  binary('splitAt', (count, list) => {
    const n = expectNonNegativeInteger(count);
    return { kind: 'tuple', items: [takeFromList(list, n), dropFromList(list, n)] };
  });
  binary('replicate', (count, value) => Array.from({ length: expectNonNegativeInteger(count) }, () => value));
  unary('concat', (value) => {
    const parts = expectFiniteList(value);
    if (parts.length > 0 && parts.every((part) => typeof part === 'string')) return parts.join('');
    return parts.flatMap((part) => expectFiniteList(part));
  });
  binary('concatMap', (f, list, context) => expectFiniteList(list).flatMap((item) => expectFiniteList(applyFunction(f, item, context))));
  unary('and', (value) => {
    for (const item of iterable(value)) if (!expectBoolean(item)) return false;
    return true;
  });
  unary('or', (value) => {
    for (const item of iterable(value)) if (expectBoolean(item)) return true;
    return false;
  });
  binary('any', (predicate, list, context) => {
    for (const item of iterable(list)) if (expectBoolean(applyFunction(predicate, item, context))) return true;
    return false;
  });
  binary('all', (predicate, list, context) => {
    for (const item of iterable(list)) if (!expectBoolean(applyFunction(predicate, item, context))) return false;
    return true;
  });
  binary('lookup', (key, pairs) => {
    for (const pair of iterable(pairs)) {
      const [name, value] = expectTuple(pair, 2).items;
      if (valuesEqual(key, name)) return just(value);
    }
    return nothing;
  });
  unary('unzip', (pairs) => {
    const items = expectFiniteList(pairs).map((pair) => expectTuple(pair, 2).items);
    return { kind: 'tuple', items: [items.map(([a]) => a), items.map(([, b]) => b)] };
  });

  binary('map', (f, list, context) => {
    expectFunction(f);
    if (isLazyList(list)) {
      return { kind: 'lazy-list', description: `map ${functionName(f)} ${list.description}`, iterator: function* () { for (const item of iterable(list)) yield applyFunction(f, item, context); } };
    }
    return expectFiniteList(list).map((item) => applyFunction(f, item, context));
  });
  binary('filter', (predicate, list, context) => {
    expectFunction(predicate);
    if (isLazyList(list)) {
      return {
        kind: 'lazy-list',
        description: `filter ${functionName(predicate)} ${list.description}`,
        iterator: function* () { for (const item of iterable(list)) if (expectBoolean(applyFunction(predicate, item, context))) yield item; },
      };
    }
    return expectFiniteList(list).filter((item) => expectBoolean(applyFunction(predicate, item, context)));
  });
  binary('zip', (left, right) => zipLists(left, right, (a, b) => ({ kind: 'tuple', items: [a, b] })));
  fn('zip3', 3, ([a, b, c]) => {
    const [x, y, z] = [expectFiniteList(a), expectFiniteList(b), expectFiniteList(c)];
    return Array.from({ length: Math.min(x.length, y.length, z.length) }, (_, i) => ({ kind: 'tuple', items: [x[i], y[i], z[i]] }) as Value);
  });
  fn('zipWith', 3, ([f, left, right], context) => {
    expectFunction(f);
    return zipLists(left, right, (a, b) => applyMany(f, [a, b], context));
  });
  binary('takeWhile', (predicate, list, context) => {
    expectFunction(predicate);
    const result: Value[] = [];
    for (const item of iterable(list)) {
      if (!expectBoolean(applyFunction(predicate, item, context))) break;
      result.push(item);
      if (result.length > 10_000) throw new SimulatorError('Runtime error', 'takeWhile produced too many values.');
    }
    return result;
  });
  binary('dropWhile', (predicate, list, context) => {
    expectFunction(predicate);
    if (isLazyList(list)) {
      return {
        kind: 'lazy-list',
        description: `dropWhile ${functionName(predicate)} ${list.description}`,
        iterator: function* () {
          let dropping = true;
          for (const item of iterable(list)) {
            if (dropping && expectBoolean(applyFunction(predicate, item, context))) continue;
            dropping = false;
            yield item;
          }
        },
      };
    }
    const items = expectFiniteList(list);
    let index = 0;
    while (index < items.length && expectBoolean(applyFunction(predicate, items[index], context))) index += 1;
    return items.slice(index);
  });
  const splitWhile = (name: string, negate: boolean) =>
    binary(name, (predicate, list, context) => {
      const items = expectFiniteList(list);
      let index = 0;
      while (index < items.length && expectBoolean(applyFunction(predicate, items[index], context)) !== negate) index += 1;
      return { kind: 'tuple', items: [items.slice(0, index), items.slice(index)] };
    });
  splitWhile('span', false);
  splitWhile('break', true);
  fn('iterate', 2, ([f, start], context) => ({
    kind: 'lazy-list',
    description: `iterate ${functionName(f)} ...`,
    iterator: function* () { let value = start; while (true) { yield value; value = applyFunction(f, value, context); } },
  }));
  unary('repeat', (value) => ({ kind: 'lazy-list', description: 'repeat ...', iterator: function* () { while (true) yield value; } }));
  unary('cycle', (list) => {
    const items = expectFiniteList(list);
    if (items.length === 0) throw emptyOutcome('cycle');
    return { kind: 'lazy-list', description: 'cycle ...', iterator: function* () { while (true) yield* items; } };
  });
  fn('foldl', 3, ([f, initial, list], context) => {
    expectFunction(f);
    return expectFiniteList(list).reduce((accumulator, item) => applyMany(f, [accumulator, item], context), initial);
  });
  fn('foldr', 3, ([f, initial, list], context) => {
    expectFunction(f);
    return expectFiniteList(list).reduceRight((accumulator, item) => applyMany(f, [item, accumulator], context), initial);
  });
  binary('foldl1', (f, list, context) => {
    const items = expectFiniteList(list);
    if (items.length === 0) throw emptyOutcome('foldl1');
    return items.slice(1).reduce((accumulator, item) => applyMany(f, [accumulator, item], context), items[0]);
  });
  binary('foldr1', (f, list, context) => {
    const items = expectFiniteList(list);
    if (items.length === 0) throw emptyOutcome('foldr1');
    return items.slice(0, -1).reduceRight((accumulator, item) => applyMany(f, [item, accumulator], context), items[items.length - 1]);
  });
  fn('scanl', 3, ([f, initial, list], context) => {
    const results = [initial];
    for (const item of expectFiniteList(list)) results.push(applyMany(f, [results[results.length - 1], item], context));
    return results;
  });
  fn('scanr', 3, ([f, initial, list], context) => {
    const results = [initial];
    for (const item of [...expectFiniteList(list)].reverse()) results.unshift(applyMany(f, [item, results[0]], context));
    return results;
  });

  // Data.List
  unary('sort', (list) => [...expectFiniteList(list)].sort(compareValues));
  binary('sortBy', (compare, list, context) =>
    [...expectFiniteList(list)].sort((a, b) => orderingToNumber(applyMany(compare, [a, b], context))),
  );
  binary('sortOn', (key, list, context) =>
    expectFiniteList(list)
      .map((item) => ({ item, key: applyFunction(key, item, context) }))
      .sort((a, b) => compareValues(a.key, b.key))
      .map((entry) => entry.item),
  );
  unary('nub', (list) => {
    const seen: Value[] = [];
    for (const item of expectFiniteList(list)) if (!seen.some((other) => valuesEqual(item, other))) seen.push(item);
    return seen;
  });
  unary('group', (list) => {
    const groups: Value[][] = [];
    for (const item of expectFiniteList(list)) {
      const last = groups[groups.length - 1];
      if (last && valuesEqual(last[0], item)) last.push(item);
      else groups.push([item]);
    }
    return groups;
  });
  binary('partition', (predicate, list, context) => {
    const yes: Value[] = [];
    const no: Value[] = [];
    for (const item of expectFiniteList(list)) (expectBoolean(applyFunction(predicate, item, context)) ? yes : no).push(item);
    return { kind: 'tuple', items: [yes, no] };
  });
  binary('isPrefixOf', (prefix, list) => {
    const [a, b] = [expectFiniteList(prefix), expectFiniteList(list)];
    return a.length <= b.length && a.every((item, index) => valuesEqual(item, b[index]));
  });
  binary('isSuffixOf', (suffix, list) => {
    const [a, b] = [expectFiniteList(suffix), expectFiniteList(list)];
    return a.length <= b.length && a.every((item, index) => valuesEqual(item, b[b.length - a.length + index]));
  });
  binary('isInfixOf', (needle, list) => {
    const [a, b] = [expectFiniteList(needle), expectFiniteList(list)];
    for (let start = 0; start + a.length <= b.length; start += 1) {
      if (a.every((item, index) => valuesEqual(item, b[start + index]))) return true;
    }
    return false;
  });
  binary('intersperse', (separator, list) => expectFiniteList(list).flatMap((item, index) => (index === 0 ? [item] : [separator, item])));
  binary('intercalate', (separator, lists) => {
    const parts = expectFiniteList(lists);
    if (typeof separator === 'string' && parts.every((part) => typeof part === 'string')) return parts.join(separator);
    return parts.flatMap((part, index) => (index === 0 ? expectFiniteList(part) : [...expectFiniteList(separator), ...expectFiniteList(part)]));
  });

  // Text
  unary('show', (value) => formatValue(value, 0, 'show'));
  unary('words', (value) => asText(value).split(/\s+/).filter((word) => word.length > 0));
  unary('unwords', (value) => expectFiniteList(value).map(asText).join(' '));
  unary('lines', (value) => {
    const text = asText(value);
    if (text === '') return [];
    const parts = text.split('\n');
    if (parts[parts.length - 1] === '') parts.pop();
    return parts;
  });
  unary('unlines', (value) => expectFiniteList(value).map((line) => `${asText(line)}\n`).join(''));
  unary('read', (value) => {
    const text = asText(value).trim();
    if (/^-?\d+$/.test(text)) return normalizeInteger(BigInt(text));
    if (/^-?\d+\.\d+(e-?\d+)?$/i.test(text)) return makeDouble(Number(text));
    if (text === 'True' || text === 'False') return text === 'True';
    throw new SimulatorError('Runtime error', 'Prelude.read: no parse');
  });

  // Characters
  const charTest = (name: string, test: (character: string) => boolean) =>
    unary(name, (value) => {
      if (!isChar(value)) throw new SimulatorError('Type error', `Couldn't match expected type ‘Char’ with actual type ‘${typeName(value)}’.`);
      return test(value.value);
    });
  charTest('isDigit', (c) => /[0-9]/.test(c));
  charTest('isAlpha', (c) => /\p{L}/u.test(c));
  charTest('isLetter', (c) => /\p{L}/u.test(c));
  charTest('isAlphaNum', (c) => /[\p{L}\p{N}]/u.test(c));
  charTest('isUpper', (c) => /\p{Lu}/u.test(c));
  charTest('isLower', (c) => /\p{Ll}/u.test(c));
  charTest('isSpace', (c) => /\s/.test(c));
  charTest('isPunctuation', (c) => /\p{P}/u.test(c));
  unary('toUpper', (value) => makeChar(isChar(value) ? value.value.toUpperCase() : asText(value)));
  unary('toLower', (value) => makeChar(isChar(value) ? value.value.toLowerCase() : asText(value)));
  unary('ord', (value) => (isChar(value) ? (value.value.codePointAt(0) ?? 0) : expectInteger(value)));
  unary('chr', (value) => makeChar(String.fromCodePoint(expectInteger(value))));
  unary('digitToInt', (value) => {
    if (!isChar(value) || !/^[0-9a-fA-F]$/.test(value.value)) throw new SimulatorError('Runtime error', 'Char.digitToInt: not a digit');
    return parseInt(value.value, 16);
  });
  unary('intToDigit', (value) => makeChar(expectInteger(value).toString(16)));

  // Maybe and Either
  binary('fromMaybe', (fallback, value) => (isCon(value) && value.info.name === 'Just' ? value.fields[0] : fallback));
  fn('maybe', 3, ([fallback, f, value], context) => (isCon(value) && value.info.name === 'Just' ? applyFunction(f, value.fields[0], context) : fallback));
  unary('isJust', (value) => isCon(value) && value.info.name === 'Just');
  unary('isNothing', (value) => isCon(value) && value.info.name === 'Nothing');
  unary('fromJust', (value) => {
    if (isCon(value) && value.info.name === 'Just') return value.fields[0];
    throw new SimulatorError('Runtime error', 'Maybe.fromJust: Nothing');
  });
  fn('either', 3, ([onLeft, onRight, value], context) =>
    isCon(value) && value.info.name === 'Left' ? applyFunction(onLeft, value.fields[0], context) : applyFunction(onRight, (value as ConValue).fields[0], context),
  );

  // Input and output
  const io = (run: (context: EvalContext) => Value): IoAction => ({ kind: 'io', run });
  unary('putStrLn', (text) => io((context) => { context.output.push(`${asText(text)}\n`); return unit; }));
  unary('putStr', (text) => io((context) => { context.output.push(asText(text)); return unit; }));
  unary('print', (value) => io((context) => { context.output.push(`${formatValue(value, 0, 'print')}\n`); return unit; }));
  unary('return', (value) => io(() => value));
  unary('pure', (value) => io(() => value));
  binary('mapM_', (f, list, context) =>
    io((runContext) => {
      for (const item of expectFiniteList(list)) {
        const action = applyFunction(f, item, context);
        if (!isIo(action)) throw new SimulatorError('Type error', `Couldn't match expected type ‘IO b’ with actual type ‘${typeName(action)}’.`);
        action.run(runContext);
      }
      return unit;
    }),
  );
  unary('sequence_', (actions) =>
    io((context) => {
      for (const action of expectFiniteList(actions)) {
        if (!isIo(action)) throw new SimulatorError('Type error', `Couldn't match expected type ‘IO a’ with actual type ‘${typeName(action)}’.`);
        action.run(context);
      }
      return unit;
    }),
  );
  binary('when', (condition, action) => (expectBoolean(condition) ? action : io(() => unit)));
  binary('unless', (condition, action) => (expectBoolean(condition) ? io(() => unit) : action));
  define(
    'getLine',
    io(() => {
      throw new SimulatorError('Runtime error', 'getLine is not available in the browser runner.', undefined, 'Pass the text as a value in the program instead, or run the program with GHCi or a compiled .hs file.');
    }),
  );

  // minBound and maxBound only make sense with a type annotation, handled by the evaluator.
  define('minBound', 0);
  define('maxBound', 0);

  void isFunction;
  void isNumeric;
  void isTuple;
  void makeDouble;
  return scope;
}
