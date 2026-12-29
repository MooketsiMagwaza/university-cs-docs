import { SimulatorError } from './types';
import type {
  CharValue,
  ConValue,
  ConstructorInfo,
  DoubleValue,
  EvalContext,
  IoAction,
  LazyList,
  Position,
  SimFunction,
  TupleValue,
  Value,
} from './types';

export function makeFunction(
  name: string,
  arity: number,
  invoke: (arguments_: Value[], context: EvalContext) => Value,
  received: Value[] = [],
): SimFunction {
  return { kind: 'function', name, arity, invoke, received };
}

// ---------------------------------------------------------------------------
// Kinds of value

const isObject = (value: Value): value is Exclude<Value, number | bigint | boolean | string | Value[]> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const isFunction = (value: Value): value is SimFunction => isObject(value) && value.kind === 'function';
export const isLazyList = (value: Value): value is LazyList => isObject(value) && value.kind === 'lazy-list';
export const isChar = (value: Value): value is CharValue => isObject(value) && value.kind === 'char';
export const isDouble = (value: Value): value is DoubleValue => isObject(value) && value.kind === 'double';
export const isTuple = (value: Value): value is TupleValue => isObject(value) && value.kind === 'tuple';
export const isCon = (value: Value): value is ConValue => isObject(value) && value.kind === 'con';
export const isIo = (value: Value): value is IoAction => isObject(value) && value.kind === 'io';
export const isInteger = (value: Value): value is number | bigint => typeof value === 'number' || typeof value === 'bigint';
export const isNumeric = (value: Value): value is number | bigint | DoubleValue => isInteger(value) || isDouble(value);

export const makeChar = (value: string): CharValue => ({ kind: 'char', value });
export const makeDouble = (value: number): DoubleValue => ({ kind: 'double', value });

// ---------------------------------------------------------------------------
// Numbers: integers are JavaScript numbers while they are safe, and BigInt beyond that, so Integer never overflows.

export function normalizeInteger(value: bigint): number | bigint {
  return value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value;
}

export const toBigInt = (value: number | bigint): bigint => (typeof value === 'bigint' ? value : BigInt(value));

/** The numeric value as a JavaScript number, whatever its kind. */
export function numberOf(value: Value, position?: Position): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  if (isDouble(value)) return value.value;
  throw new SimulatorError('Type error', `No instance for Num ${typeName(value)}.`, position, 'Arithmetic operators need numeric operands.');
}

export function expectNumber(value: Value, position?: Position): number {
  return numberOf(value, position);
}

export function expectInteger(value: Value, position?: Position): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  if (isDouble(value)) {
    throw new SimulatorError('Type error', `No instance for Integral Double.`, position, 'div, mod and similar functions need whole numbers, not Double values.');
  }
  throw new SimulatorError('Type error', `No instance for Num ${typeName(value)}.`, position, 'Arithmetic operators need numeric operands.');
}

export function expectIntegerValue(value: Value, position?: Position): number | bigint {
  if (isInteger(value)) return value;
  expectInteger(value, position);
  return 0;
}

export function expectNonNegativeInteger(value: Value): number {
  return Math.max(0, expectInteger(value));
}

/** Add, subtract or multiply: a Double result if either operand is a Double, otherwise an exact integer. */
export function arithmetic(
  left: Value,
  right: Value,
  onDouble: (a: number, b: number) => number,
  onInteger: (a: bigint, b: bigint) => bigint,
  position?: Position,
): Value {
  if (isDouble(left) || isDouble(right)) return makeDouble(onDouble(numberOf(left, position), numberOf(right, position)));
  if (typeof left === 'number' && typeof right === 'number') {
    const result = onDouble(left, right);
    if (Number.isSafeInteger(result)) return result;
  }
  return normalizeInteger(onInteger(toBigInt(expectIntegerValue(left, position)), toBigInt(expectIntegerValue(right, position))));
}

export function expectBoolean(value: Value, position?: Position): boolean {
  if (typeof value !== 'boolean') {
    throw new SimulatorError('Type error', `Couldn't match expected type ‘Bool’ with actual type ‘${typeName(value)}’.`, position);
  }
  return value;
}

export function expectFunction(value: Value): asserts value is SimFunction {
  if (!isFunction(value)) throw new SimulatorError('Type error', `Expected a function, but received ${typeName(value)}.`);
}

export function expectTuple(value: Value, size: number): TupleValue {
  if (isTuple(value) && value.items.length === size) return value;
  throw new SimulatorError('Type error', `Expected a ${size}-tuple, but received ${typeName(value)}.`);
}

// ---------------------------------------------------------------------------
// Lists

export function expectFiniteList(value: Value): Value[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return [...value].map(makeChar);
  if (isLazyList(value)) {
    throw new SimulatorError(
      'Runtime error',
      `Cannot demand the whole infinite list ${value.description}.`,
      undefined,
      'Use take to request a finite prefix, for example: take 5 (map (*2) [1..]).',
    );
  }
  throw new SimulatorError('Type error', `Couldn't match expected type ‘[a]’ with actual type ‘${typeName(value)}’.`);
}

export function iterable(value: Value): Iterable<Value> {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return [...value].map(makeChar);
  if (isLazyList(value)) return { [Symbol.iterator]: value.iterator };
  throw new SimulatorError('Type error', `Couldn't match expected type ‘[a]’ with actual type ‘${typeName(value)}’.`);
}

export function takeFromList(value: Value, count: number): Value[] {
  if (Array.isArray(value)) return value.slice(0, count);
  const result: Value[] = [];
  for (const item of iterable(value)) {
    if (result.length >= count) break;
    result.push(item);
  }
  return result;
}

export function dropFromList(value: Value, count: number): Value {
  if (Array.isArray(value)) return value.slice(count);
  if (typeof value === 'string') return [...value].slice(count).join('');
  const lazy = value as LazyList;
  return {
    kind: 'lazy-list',
    description: `drop ${count} ${lazy.description}`,
    iterator: function* () {
      let skipped = 0;
      for (const item of iterable(lazy)) {
        if (skipped++ < count) continue;
        yield item;
      }
    },
  };
}

/** Split a list into its first element and the rest, or undefined for the empty list. */
export function uncons(value: Value): { head: Value; tail: Value } | undefined {
  if (Array.isArray(value)) return value.length === 0 ? undefined : { head: value[0], tail: value.slice(1) };
  if (typeof value === 'string') {
    if (value.length === 0) return undefined;
    const [first] = value;
    return { head: makeChar(first), tail: value.slice(first.length) };
  }
  if (isLazyList(value)) {
    const first = value.iterator().next();
    return first.done ? undefined : { head: first.value, tail: dropFromList(value, 1) };
  }
  throw new SimulatorError('Type error', `Couldn't match expected type ‘[a]’ with actual type ‘${typeName(value)}’.`);
}

export function isEmptyList(value: Value): boolean {
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'string') return value.length === 0;
  if (isLazyList(value)) return value.iterator().next().done === true;
  return false;
}

export function zipLists(left: Value, right: Value, combine: (left: Value, right: Value) => Value): Value {
  if (!isLazyList(left) && !isLazyList(right)) {
    const leftItems = expectFiniteList(left);
    const rightItems = expectFiniteList(right);
    return Array.from({ length: Math.min(leftItems.length, rightItems.length) }, (_, index) => combine(leftItems[index], rightItems[index]));
  }
  return {
    kind: 'lazy-list',
    description: 'zipped list',
    iterator: function* () {
      const leftIterator = iterable(left)[Symbol.iterator]();
      const rightIterator = iterable(right)[Symbol.iterator]();
      while (true) {
        const leftNext = leftIterator.next();
        const rightNext = rightIterator.next();
        if (leftNext.done || rightNext.done) return;
        yield combine(leftNext.value, rightNext.value);
      }
    },
  };
}

export const isCharList = (value: Value[]) => value.every((item) => isChar(item));

// ---------------------------------------------------------------------------
// Equality and ordering

function requireClass(info: ConstructorInfo, className: 'Eq' | 'Ord', operator: string) {
  if (!info.derives.has(className) && !(className === 'Eq' && info.derives.has('Ord'))) {
    throw new SimulatorError(
      'Type error',
      `No instance for (${className} ${info.typeName}) arising from a use of ‘${operator}’.`,
      undefined,
      `Add deriving (${className}) to the data declaration so ${info.typeName} values can be compared.`,
    );
  }
}

export function valuesEqual(left: Value, right: Value): boolean {
  if (isNumeric(left) && isNumeric(right)) {
    if (isDouble(left) || isDouble(right)) return numberOf(left) === numberOf(right);
    return toBigInt(left) === toBigInt(right);
  }
  const leftIsList = Array.isArray(left) || typeof left === 'string';
  const rightIsList = Array.isArray(right) || typeof right === 'string';
  if (leftIsList && rightIsList) {
    if (typeof left === 'string' && typeof right === 'string') return left === right;
    const a = expectFiniteList(left);
    const b = expectFiniteList(right);
    return a.length === b.length && a.every((item, index) => valuesEqual(item, b[index]));
  }
  if (isChar(left) && isChar(right)) return left.value === right.value;
  if (isTuple(left) && isTuple(right)) return valuesEqual(left.items, right.items);
  if (isCon(left) && isCon(right)) {
    requireClass(left.info, 'Eq', '==');
    return left.info.name === right.info.name && valuesEqual(left.fields, right.fields);
  }
  if (isFunction(left) || isFunction(right)) {
    throw new SimulatorError('Type error', 'No instance for (Eq (a -> b)) arising from a use of ‘==’.');
  }
  return left === right;
}

export function compareValues(left: Value, right: Value): number {
  if (isNumeric(left) && isNumeric(right)) {
    if (isDouble(left) || isDouble(right)) {
      const a = numberOf(left);
      const b = numberOf(right);
      return a < b ? -1 : a > b ? 1 : 0;
    }
    const a = toBigInt(left);
    const b = toBigInt(right);
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof left === 'boolean' && typeof right === 'boolean') return Number(left) - Number(right);
  if (isChar(left) && isChar(right)) return left.value < right.value ? -1 : left.value > right.value ? 1 : 0;
  if (typeof left === 'string' && typeof right === 'string') return left < right ? -1 : left > right ? 1 : 0;
  if ((Array.isArray(left) || typeof left === 'string') && (Array.isArray(right) || typeof right === 'string')) {
    const a = expectFiniteList(left);
    const b = expectFiniteList(right);
    for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
      const result = compareValues(a[index], b[index]);
      if (result !== 0) return result;
    }
    return a.length - b.length < 0 ? -1 : a.length - b.length > 0 ? 1 : 0;
  }
  if (isTuple(left) && isTuple(right)) return compareValues(left.items, right.items);
  if (isCon(left) && isCon(right)) {
    requireClass(left.info, 'Ord', 'compare');
    if (left.info.tag !== right.info.tag) return left.info.tag < right.info.tag ? -1 : 1;
    return compareValues(left.fields, right.fields);
  }
  throw new SimulatorError('Type error', `Cannot compare ${typeName(left)} with ${typeName(right)}.`);
}

// ---------------------------------------------------------------------------
// Names and display

export function functionName(value: Value): string {
  return isFunction(value) ? value.name : '<not a function>';
}

export function typeName(value: Value): string {
  if (typeof value === 'number' || typeof value === 'bigint') return 'Integer';
  if (isDouble(value)) return 'Double';
  if (typeof value === 'boolean') return 'Bool';
  if (typeof value === 'string') return 'String';
  if (Array.isArray(value)) return value.length === 0 ? '[a]' : `[${typeName(value[0])}]`;
  if (isFunction(value)) return 'function';
  if (isLazyList(value)) return '[Integer]';
  if (isIo(value)) return 'IO a';
  if (isChar(value)) return 'Char';
  if (isCon(value)) return value.info.typeName;
  return `(${(value as TupleValue).items.map(typeName).join(', ')})`;
}

export function formatDouble(value: number): string {
  if (Number.isNaN(value)) return 'NaN';
  if (!Number.isFinite(value)) return value > 0 ? 'Infinity' : '-Infinity';
  if (value === 0) return Object.is(value, -0) ? '-0.0' : '0.0';
  const magnitude = Math.abs(value);
  if (magnitude >= 0.1 && magnitude < 1e7) {
    const text = String(value);
    return text.includes('.') ? text : `${text}.0`;
  }
  const [mantissa, exponent] = value.toExponential().split('e');
  return `${mantissa.includes('.') ? mantissa : `${mantissa}.0`}e${exponent.replace('+', '')}`;
}

const CHARACTER_NAMES: Record<number, string> = {
  0: '\\NUL', 1: '\\SOH', 2: '\\STX', 3: '\\ETX', 4: '\\EOT', 5: '\\ENQ', 6: '\\ACK', 7: '\\a', 8: '\\b', 9: '\\t', 10: '\\n',
  11: '\\v', 12: '\\f', 13: '\\r', 14: '\\SO', 15: '\\SI', 16: '\\DLE', 17: '\\DC1', 18: '\\DC2', 19: '\\DC3', 20: '\\DC4',
  21: '\\NAK', 22: '\\SYN', 23: '\\ETB', 24: '\\CAN', 25: '\\EM', 26: '\\SUB', 27: '\\ESC', 28: '\\FS', 29: '\\GS', 30: '\\RS',
  31: '\\US', 127: '\\DEL',
};

function showCharacterBody(character: string, inString: boolean, next?: string): string {
  const code = character.codePointAt(0) ?? 0;
  if (character === '\\') return '\\\\';
  if (inString && character === '"') return '\\"';
  if (!inString && character === "'") return "\\'";
  if (code in CHARACTER_NAMES) {
    const name = CHARACTER_NAMES[code];
    // \SO followed by H would read as \SOH, so Haskell separates them with \&.
    return name === '\\SO' && next === 'H' ? '\\SO\\&' : name;
  }
  if (code > 126) {
    const escape = `\\${code}`;
    return next !== undefined && /\d/.test(next) ? `${escape}\\&` : escape;
  }
  return character;
}

export function showString(text: string): string {
  const characters = [...text];
  return `"${characters.map((character, index) => showCharacterBody(character, true, characters[index + 1])).join('')}"`;
}

/**
 * Haskell's show. `precedence` is 11 when the value is an argument of a constructor, so negative numbers
 * and constructor applications are bracketed.
 */
export function formatValue(value: Value, precedence = 0, usedBy = 'print'): string {
  if (typeof value === 'number' || typeof value === 'bigint') {
    return value < 0 && precedence > 6 ? `(${value})` : String(value);
  }
  if (isDouble(value)) {
    const text = formatDouble(value.value);
    return (value.value < 0 || Object.is(value.value, -0)) && precedence > 6 ? `(${text})` : text;
  }
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  if (typeof value === 'string') return showString(value);
  if (Array.isArray(value)) {
    if (value.length > 0 && isCharList(value)) return showString(value.map((item) => (item as CharValue).value).join(''));
    return `[${value.map((item) => formatValue(item, 0, usedBy)).join(',')}]`;
  }
  if (isChar(value)) return `'${showCharacterBody(value.value, false)}'`;
  if (isTuple(value)) return `(${value.items.map((item) => formatValue(item, 0, usedBy)).join(',')})`;
  if (isCon(value)) {
    if (!value.info.derives.has('Show')) {
      throw new SimulatorError(
        'Type error',
        `No instance for (Show ${value.info.typeName}) arising from a use of ‘${usedBy}’.`,
        undefined,
        `Add deriving (Show) to the data declaration so ${value.info.typeName} values can be displayed.`,
      );
    }
    if (value.info.name === '()') return '()';
    if (value.fields.length === 0) return value.info.name;
    const text = `${value.info.name} ${value.fields.map((field) => formatValue(field, 11, usedBy)).join(' ')}`;
    return precedence > 10 ? `(${text})` : text;
  }
  if (isFunction(value)) {
    throw new SimulatorError(
      'Type error',
      `No instance for (Show (a -> b)) arising from a use of ‘${usedBy}’.`,
      undefined,
      'A function cannot be displayed. Apply it to arguments first.',
    );
  }
  if (isIo(value)) {
    throw new SimulatorError('Type error', `No instance for (Show (IO a)) arising from a use of ‘${usedBy}’.`, undefined, 'An IO action is performed by main, not displayed.');
  }
  if (isLazyList(value)) {
    throw new SimulatorError(
      'Runtime error',
      `Cannot print the infinite list ${value.description}.`,
      undefined,
      'Use take to request a finite prefix before printing it.',
    );
  }
  return String(value);
}
