import { SimulatorError } from './types';
import type { CharValue, EvalContext, LazyList, Position, SimFunction, TupleValue, Value } from './types';

export function makeFunction(
  name: string,
  arity: number,
  invoke: (arguments_: Value[], context: EvalContext) => Value,
  received: Value[] = [],
): SimFunction {
  return { kind: 'function', name, arity, invoke, received };
}

export function isFunction(value: Value): value is SimFunction {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && value.kind === 'function';
}

export function isLazyList(value: Value): value is LazyList {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && value.kind === 'lazy-list';
}

export function expectFunction(value: Value): asserts value is SimFunction {
  if (!isFunction(value)) throw new SimulatorError('Type error', `Expected a function, but received ${typeName(value)}.`);
}

export function expectNumber(value: Value, position?: Position): number {
  if (typeof value !== 'number') {
    throw new SimulatorError('Type error', `No instance for Num ${typeName(value)}.`, position, 'Arithmetic operators need numeric operands.');
  }
  return value;
}

export function expectInteger(value: Value, position?: Position): number {
  const number = expectNumber(value, position);
  if (!Number.isInteger(number)) throw new SimulatorError('Type error', `Expected an Integer, but received ${number}.`, position);
  return number;
}

export function expectNonNegativeInteger(value: Value): number {
  return Math.max(0, expectInteger(value));
}

export function expectBoolean(value: Value, position?: Position): boolean {
  if (typeof value !== 'boolean') {
    throw new SimulatorError('Type error', `Couldn't match expected type ‘Bool’ with actual type ‘${typeName(value)}’.`, position);
  }
  return value;
}

export function expectFiniteList(value: Value): Value[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return [...value].map((character) => ({ kind: 'char', value: character }));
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

export function expectTuple(value: Value, size: number): TupleValue {
  if (typeof value === 'object' && value !== null && !Array.isArray(value) && value.kind === 'tuple' && value.items.length === size) {
    return value;
  }
  throw new SimulatorError('Type error', `Expected a ${size}-tuple, but received ${typeName(value)}.`);
}

export function iterable(value: Value): Iterable<Value> {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return [...value].map((character) => ({ kind: 'char', value: character }));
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

export function compareValues(left: Value, right: Value): number {
  const leftComparable = comparableValue(left);
  const rightComparable = comparableValue(right);
  if (typeof leftComparable !== typeof rightComparable) {
    throw new SimulatorError('Type error', `Cannot compare ${typeName(left)} with ${typeName(right)}.`);
  }
  return leftComparable < rightComparable ? -1 : leftComparable > rightComparable ? 1 : 0;
}

export function comparableValue(value: Value): number | string | boolean {
  if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'object' && !Array.isArray(value) && value.kind === 'char') return value.value;
  throw new SimulatorError('Type error', `No instance for Ord ${typeName(value)}.`);
}

export function valuesEqual(left: Value, right: Value): boolean {
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, index) => valuesEqual(item, right[index]));
  }
  if (typeof left === 'object' && left !== null && typeof right === 'object' && right !== null) {
    if (!Array.isArray(left) && !Array.isArray(right) && left.kind === 'char' && right.kind === 'char') return left.value === right.value;
    if (!Array.isArray(left) && !Array.isArray(right) && left.kind === 'tuple' && right.kind === 'tuple') {
      return valuesEqual(left.items, right.items);
    }
  }
  return left === right;
}

export function functionName(value: Value): string {
  return isFunction(value) ? value.name : '<not a function>';
}

export function typeName(value: Value): string {
  if (typeof value === 'number') return Number.isInteger(value) ? 'Integer' : 'Double';
  if (typeof value === 'boolean') return 'Bool';
  if (typeof value === 'string') return 'String';
  if (Array.isArray(value)) return value.length === 0 ? '[a]' : `[${typeName(value[0])}]`;
  if (isFunction(value)) return 'function';
  if (isLazyList(value)) return '[Integer]';
  if (value.kind === 'char') return 'Char';
  return `(${value.items.map(typeName).join(', ')})`;
}

export function formatValue(value: Value): string {
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    if (value.every((item) => typeof item === 'object' && item !== null && !Array.isArray(item) && item.kind === 'char')) {
      return JSON.stringify(value.map((item) => (item as CharValue).value).join(''));
    }
    return `[${value.map(formatValue).join(',')}]`;
  }
  if (isFunction(value)) return `<function ${value.name}>`;
  if (isLazyList(value)) {
    throw new SimulatorError(
      'Runtime error',
      `Cannot print the infinite list ${value.description}.`,
      undefined,
      'Use take to request a finite prefix before printing it.',
    );
  }
  if (value.kind === 'char') return `'${value.value.replace(/'/g, "\\'")}'`;
  return `(${value.items.map(formatValue).join(',')})`;
}
