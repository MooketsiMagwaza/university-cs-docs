import { SimulatorError } from './types';
import type { Environment, EvalContext, Expr, Position, Value } from './types';
import { expectBoolean, expectInteger, expectTuple, formatValue, isFunction, iterable, makeFunction, typeName } from './values';

export function applyFunction(fn: Value, argument: Value, context: EvalContext, position?: Position): Value {
  if (!isFunction(fn)) {
    throw new SimulatorError(
      'Type error',
      `Couldn't match expected type ‘a -> b’ with actual type ‘${typeName(fn)}’.`,
      position,
      `The value ${formatValue(fn)} is being used like a function. Check the argument order.`,
    );
  }
  const received = [...fn.received, argument];
  if (received.length < fn.arity) return makeFunction(fn.name, fn.arity, fn.invoke, received);
  return fn.invoke(received, context);
}

export function applyMany(fn: Value, arguments_: Value[], context: EvalContext, position?: Position): Value {
  return arguments_.reduce((current, argument) => applyFunction(current, argument, context, position), fn);
}

export function evaluate(expression: Expr, environment: Environment, context: EvalContext): Value {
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
      const value = environment.get(expression.name);
      if (value === undefined) {
        throw new SimulatorError(
          'Type error',
          `Variable not in scope: ${expression.name}`,
          expression.position,
          'Check the spelling, or define the function before the expression that uses it.',
        );
      }
      return value;
    }
    case 'list':
      return expression.items.map((item) => evaluate(item, environment, context));
    case 'comprehension': {
      const results: Value[] = [];

      const collect = (qualifierIndex: number, local: Environment): void => {
        if (results.length > 10_000) {
          throw new SimulatorError(
            'Runtime error',
            'The list comprehension produced more than 10,000 values.',
            expression.position,
            'Use a smaller range or add a condition that bounds the result.',
          );
        }
        if (qualifierIndex === expression.qualifiers.length) {
          results.push(evaluate(expression.output, local, context));
          return;
        }

        const qualifier = expression.qualifiers[qualifierIndex];
        if (qualifier.kind === 'guard') {
          if (expectBoolean(evaluate(qualifier.condition, local, context), qualifier.position)) {
            collect(qualifierIndex + 1, local);
          }
          return;
        }

        const source = evaluate(qualifier.source, local, context);
        for (const value of iterable(source)) {
          const next = new Map(local);
          if (qualifier.pattern.kind === 'variable') {
            next.set(qualifier.pattern.name, value);
          } else {
            const tuple = expectTuple(value, qualifier.pattern.names.length);
            qualifier.pattern.names.forEach((name, index) => next.set(name, tuple.items[index]));
          }
          collect(qualifierIndex + 1, next);
        }
      };

      collect(0, new Map(environment));
      return results;
    }
    case 'tuple':
      return { kind: 'tuple', items: expression.items.map((item) => evaluate(item, environment, context)) };
    case 'range': {
      const start = expectInteger(evaluate(expression.start, environment, context), expression.position);
      const next = expression.next
        ? expectInteger(evaluate(expression.next, environment, context), expression.position)
        : start + 1;
      const step = next - start;
      if (expression.end) {
        const end = expectInteger(evaluate(expression.end, environment, context), expression.position);
        if (step === 0) {
          throw new SimulatorError(
            'Runtime error',
            'A finite stepped range cannot use a zero step in the practice runner.',
            expression.position,
            'Change the second value so it differs from the first, for example [1,2..5].',
          );
        }
        if ((step > 0 && end < start) || (step < 0 && end > start)) return [];
        const length = Math.floor((end - start) / step) + 1;
        if (length > 10_001) {
          throw new SimulatorError('Runtime error', 'Finite ranges are limited to 10,001 values in the practice runner.', expression.position);
        }
        return Array.from({ length }, (_, index) => start + index * step);
      }
      return {
        kind: 'lazy-list',
        description: expression.next ? `[${start},${next}..]` : `[${start}..]`,
        iterator: function* () {
          let current = start;
          while (true) {
            yield current;
            current += step;
          }
        },
      };
    }
    case 'application': {
      const fn = evaluate(expression.fn, environment, context);
      const argument = evaluate(expression.argument, environment, context);
      return applyFunction(fn, argument, context, expression.position);
    }
    case 'lambda': {
      const closure = new Map(environment);
      return makeFunction('lambda', expression.parameters.length, (arguments_, innerContext) => {
        const local = new Map(closure);
        expression.parameters.forEach((parameter, index) => local.set(parameter, arguments_[index]));
        return evaluate(expression.body, local, innerContext);
      });
    }
    case 'if': {
      const condition = expectBoolean(evaluate(expression.condition, environment, context), expression.condition.position);
      return evaluate(condition ? expression.whenTrue : expression.whenFalse, environment, context);
    }
    case 'infix': {
      if (expression.operator === '&&') {
        const left = expectBoolean(evaluate(expression.left, environment, context), expression.left.position);
        return left && expectBoolean(evaluate(expression.right, environment, context), expression.right.position);
      }
      if (expression.operator === '||') {
        const left = expectBoolean(evaluate(expression.left, environment, context), expression.left.position);
        return left || expectBoolean(evaluate(expression.right, environment, context), expression.right.position);
      }
      const operator = environment.get(expression.operator);
      if (!operator) throw new SimulatorError('Runtime error', `Unsupported operator: ${expression.operator}`, expression.position);
      const left = evaluate(expression.left, environment, context);
      if (expression.operator === '$') {
        const right = evaluate(expression.right, environment, context);
        return applyFunction(left, right, context, expression.position);
      }
      const right = evaluate(expression.right, environment, context);
      return applyMany(operator, [left, right], context, expression.position);
    }
  }
}
