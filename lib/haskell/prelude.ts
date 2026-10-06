import { SimulatorError } from './types';
import type { Environment, EvalContext, Value } from './types';
import { compareValues, dropFromList, expectBoolean, expectFiniteList, expectFunction, expectInteger, expectNonNegativeInteger, expectNumber, expectTuple, formatValue, functionName, isLazyList, iterable, makeFunction, takeFromList, valuesEqual, zipLists } from './values';
import { applyFunction, applyMany } from './evaluator';

export function createEnvironment(): Environment {
  const environment = new Map<string, Value>();
  const binary = (name: string, implementation: (left: Value, right: Value, context: EvalContext) => Value) =>
    environment.set(name, makeFunction(name, 2, ([left, right], context) => implementation(left, right, context)));
  const unary = (name: string, implementation: (value: Value, context: EvalContext) => Value) =>
    environment.set(name, makeFunction(name, 1, ([value], context) => implementation(value, context)));

  binary('+', (left, right) => expectNumber(left) + expectNumber(right));
  binary('-', (left, right) => expectNumber(left) - expectNumber(right));
  binary('*', (left, right) => expectNumber(left) * expectNumber(right));
  binary('/', (left, right) => {
    const divisor = expectNumber(right);
    if (divisor === 0) throw new SimulatorError('Runtime error', 'divide by zero');
    return expectNumber(left) / divisor;
  });
  binary('div', (left, right) => {
    const divisor = expectInteger(right);
    if (divisor === 0) throw new SimulatorError('Runtime error', 'divide by zero');
    return Math.floor(expectInteger(left) / divisor);
  });
  binary('mod', (left, right) => {
    const divisor = expectInteger(right);
    if (divisor === 0) throw new SimulatorError('Runtime error', 'divide by zero');
    const value = expectInteger(left);
    return value - Math.floor(value / divisor) * divisor;
  });
  binary('^', (left, right) => expectNumber(left) ** expectInteger(right));
  binary('==', (left, right) => valuesEqual(left, right));
  binary('/=', (left, right) => !valuesEqual(left, right));
  binary('<', (left, right) => compareValues(left, right) < 0);
  binary('<=', (left, right) => compareValues(left, right) <= 0);
  binary('>', (left, right) => compareValues(left, right) > 0);
  binary('>=', (left, right) => compareValues(left, right) >= 0);
  binary('&&', (left, right) => expectBoolean(left) && expectBoolean(right));
  binary('||', (left, right) => expectBoolean(left) || expectBoolean(right));
  binary(':', (head, tail) => [head, ...expectFiniteList(tail)]);
  binary('++', (left, right) => {
    if (typeof left === 'string' && typeof right === 'string') return left + right;
    return [...expectFiniteList(left), ...expectFiniteList(right)];
  });
  binary('.', (outer, inner) => {
    expectFunction(outer);
    expectFunction(inner);
    return makeFunction(`${functionName(outer)} . ${functionName(inner)}`, 1, ([value], context) =>
      applyFunction(outer, applyFunction(inner, value, context), context),
    );
  });
  binary('$', (fn, argument, context) => applyFunction(fn, argument, context));

  unary('negate', (value) => -expectNumber(value));
  unary('abs', (value) => Math.abs(expectNumber(value)));
  unary('not', (value) => !expectBoolean(value));
  unary('even', (value) => expectInteger(value) % 2 === 0);
  unary('odd', (value) => Math.abs(expectInteger(value) % 2) === 1);
  unary('show', (value) => formatValue(value));
  unary('length', (value) => expectFiniteList(value).length);
  unary('sum', (value) => expectFiniteList(value).reduce<number>((total, item) => total + expectNumber(item), 0));
  unary('product', (value) => expectFiniteList(value).reduce<number>((total, item) => total * expectNumber(item), 1));
  unary('reverse', (value) => [...expectFiniteList(value)].reverse());
  unary('head', (value) => {
    const list = takeFromList(value, 1);
    if (list.length === 0) throw new SimulatorError('Runtime error', 'Prelude.head: empty list');
    return list[0];
  });
  unary('tail', (value) => {
    if (isLazyList(value)) return dropFromList(value, 1);
    const list = expectFiniteList(value);
    if (list.length === 0) throw new SimulatorError('Runtime error', 'Prelude.tail: empty list');
    return list.slice(1);
  });
  unary('null', (value) => takeFromList(value, 1).length === 0);
  unary('fst', (value) => expectTuple(value, 2).items[0]);
  unary('snd', (value) => expectTuple(value, 2).items[1]);
  unary('id', (value) => value);

  environment.set('const', makeFunction('const', 2, ([value]) => value));
  environment.set('max', makeFunction('max', 2, ([left, right]) => (compareValues(left, right) >= 0 ? left : right)));
  environment.set('min', makeFunction('min', 2, ([left, right]) => (compareValues(left, right) <= 0 ? left : right)));
  environment.set('(,)', makeFunction('(,)', 2, (items) => ({ kind: 'tuple', items })));
  environment.set('flip', makeFunction('flip', 1, ([fn]) => {
    expectFunction(fn);
    return makeFunction(`flip ${functionName(fn)}`, 2, ([left, right], context) => applyMany(fn, [right, left], context));
  }));
  environment.set('uncurry', makeFunction('uncurry', 2, ([fn, tuple], context) => {
    expectFunction(fn);
    return applyMany(fn, expectTuple(tuple, 2).items, context);
  }));

  environment.set('map', makeFunction('map', 2, ([fn, list], context) => {
    expectFunction(fn);
    if (isLazyList(list)) {
      return {
        kind: 'lazy-list',
        description: `map ${functionName(fn)} ${list.description}`,
        iterator: function* () {
          for (const item of iterable(list)) yield applyFunction(fn, item, context);
        },
      };
    }
    return expectFiniteList(list).map((item) => applyFunction(fn, item, context));
  }));
  environment.set('filter', makeFunction('filter', 2, ([predicate, list], context) => {
    expectFunction(predicate);
    if (isLazyList(list)) {
      return {
        kind: 'lazy-list',
        description: `filter ${functionName(predicate)} ${list.description}`,
        iterator: function* () {
          for (const item of iterable(list)) {
            if (expectBoolean(applyFunction(predicate, item, context))) yield item;
          }
        },
      };
    }
    return expectFiniteList(list).filter((item) => expectBoolean(applyFunction(predicate, item, context)));
  }));
  environment.set('zip', makeFunction('zip', 2, ([left, right]) => zipLists(left, right, (a, b) => ({ kind: 'tuple', items: [a, b] }))));
  environment.set('zipWith', makeFunction('zipWith', 3, ([fn, left, right], context) => {
    expectFunction(fn);
    return zipLists(left, right, (a, b) => applyMany(fn, [a, b], context));
  }));
  environment.set('take', makeFunction('take', 2, ([count, list]) => takeFromList(list, expectNonNegativeInteger(count))));
  environment.set('drop', makeFunction('drop', 2, ([count, list]) => dropFromList(list, expectNonNegativeInteger(count))));
  environment.set('takeWhile', makeFunction('takeWhile', 2, ([predicate, list], context) => {
    expectFunction(predicate);
    const result: Value[] = [];
    for (const item of iterable(list)) {
      if (!expectBoolean(applyFunction(predicate, item, context))) break;
      result.push(item);
      if (result.length > 10_000) throw new SimulatorError('Runtime error', 'takeWhile produced too many values.');
    }
    return result;
  }));
  environment.set('dropWhile', makeFunction('dropWhile', 2, ([predicate, list], context) => {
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
  }));
  environment.set('foldl', makeFunction('foldl', 3, ([fn, initial, list], context) => {
    expectFunction(fn);
    return expectFiniteList(list).reduce((accumulator, item) => applyMany(fn, [accumulator, item], context), initial);
  }));
  environment.set('foldr', makeFunction('foldr', 3, ([fn, initial, list], context) => {
    expectFunction(fn);
    return expectFiniteList(list).reduceRight((accumulator, item) => applyMany(fn, [item, accumulator], context), initial);
  }));
  environment.set('scanl', makeFunction('scanl', 3, ([fn, initial, list], context) => {
    expectFunction(fn);
    const results = [initial];
    for (const item of expectFiniteList(list)) results.push(applyMany(fn, [results[results.length - 1], item], context));
    return results;
  }));
  environment.set('scanr', makeFunction('scanr', 3, ([fn, initial, list], context) => {
    expectFunction(fn);
    const results = [initial];
    for (const item of [...expectFiniteList(list)].reverse()) results.unshift(applyMany(fn, [item, results[0]], context));
    return results;
  }));

  return environment;
}
