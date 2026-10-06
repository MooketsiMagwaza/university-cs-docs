import { SimulatorError } from './types';
import type { EvalContext, Expr, HaskellRunResult } from './types';
import { parseExpression } from './parser';
import { formatValue, makeFunction, typeName } from './values';
import { evaluate } from './evaluator';
import { createEnvironment } from './prelude';

export type Definition = { name: string; parameters: string[]; body: Expr; line: number };
export type Statement =
  | { kind: 'expression'; expression: Expr }
  | { kind: 'print'; expression: Expr }
  | { kind: 'putStrLn'; expression: Expr }
  | { kind: 'let'; name: string; expression: Expr };

export function parseProgram(source: string): { definitions: Definition[]; statements: Statement[] } {
  const definitions: Definition[] = [];
  const statements: Statement[] = [];
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  let insideMainDo = false;

  lines.forEach((originalLine, index) => {
    const lineNumber = index + 1;
    let line = originalLine.trim();
    if (!line || line.startsWith('--')) return;
    if (line.startsWith('ghci>')) line = line.slice(5).trim();
    if (!line) return;

    if (/^[A-Za-z_][A-Za-z0-9_']*\s*::/.test(line)) return;
    if (/^main\s*=\s*do\s*$/.test(line)) {
      insideMainDo = true;
      return;
    }

    if (insideMainDo) {
      const letMatch = line.match(/^let\s+([A-Za-z_][A-Za-z0-9_']*)\s*=\s*(.+)$/);
      if (letMatch) {
        statements.push({ kind: 'let', name: letMatch[1], expression: parseExpression(letMatch[2], lineNumber) });
        return;
      }
      const printMatch = line.match(/^print\s+(.+)$/);
      if (printMatch) {
        statements.push({ kind: 'print', expression: parseExpression(printMatch[1], lineNumber) });
        return;
      }
      const putStrLnMatch = line.match(/^putStrLn\s+(.+)$/);
      if (putStrLnMatch) {
        statements.push({ kind: 'putStrLn', expression: parseExpression(putStrLnMatch[1], lineNumber) });
        return;
      }
      throw new SimulatorError(
        'Parse error',
        'Inside main = do, this runner currently supports let, print, and putStrLn statements.',
        { line: lineNumber, column: 1 },
      );
    }

    const inlineMain = line.match(/^main\s*=\s*(print|putStrLn)\s+(.+)$/);
    if (inlineMain) {
      statements.push({ kind: inlineMain[1] as 'print' | 'putStrLn', expression: parseExpression(inlineMain[2], lineNumber) });
      return;
    }

    const definition = line.match(/^([a-z_][A-Za-z0-9_']*)(?:\s+([a-z_][A-Za-z0-9_']*(?:\s+[a-z_][A-Za-z0-9_']*)*))?\s*(?<![=<>/])=(?!=)\s*(.+)$/);
    if (definition) {
      definitions.push({
        name: definition[1],
        parameters: definition[2] ? definition[2].trim().split(/\s+/) : [],
        body: parseExpression(definition[3], lineNumber),
        line: lineNumber,
      });
      return;
    }

    statements.push({ kind: 'expression', expression: parseExpression(line, lineNumber) });
  });

  return { definitions, statements };
}

export function runHaskell(source: string): HaskellRunResult {
  const started = typeof performance === 'undefined' ? Date.now() : performance.now();
  try {
    if (!source.trim()) {
      throw new SimulatorError('Parse error', 'There is no code to run.', { line: 1, column: 1 }, 'Choose an example or type an expression.');
    }

    const { definitions, statements } = parseProgram(source);
    const environment = createEnvironment();
    const context: EvalContext = { steps: 0, maxSteps: 50_000 };

    for (const definition of definitions.filter((item) => item.parameters.length > 0)) {
      const closure = environment;
      const fn = makeFunction(definition.name, definition.parameters.length, (arguments_, innerContext) => {
        const local = new Map(closure);
        definition.parameters.forEach((parameter, index) => local.set(parameter, arguments_[index]));
        return evaluate(definition.body, local, innerContext);
      });
      environment.set(definition.name, fn);
    }
    for (const definition of definitions.filter((item) => item.parameters.length === 0)) {
      environment.set(definition.name, evaluate(definition.body, environment, context));
    }

    const output: string[] = [];
    for (const statement of statements) {
      if (statement.kind === 'let') {
        environment.set(statement.name, evaluate(statement.expression, environment, context));
        continue;
      }
      const value = evaluate(statement.expression, environment, context);
      if (statement.kind === 'putStrLn') {
        if (typeof value !== 'string') {
          throw new SimulatorError('Type error', `Couldn't match expected type ‘String’ with actual type ‘${typeName(value)}’.`, statement.expression.position);
        }
        output.push(value);
      } else {
        output.push(formatValue(value));
      }
    }

    if (output.length === 0) {
      output.push(definitions.length > 0 ? 'Definitions loaded. Add an expression or print statement to see a result.' : 'No output.');
    }

    const ended = typeof performance === 'undefined' ? Date.now() : performance.now();
    return { ok: true, output: output.join('\n'), elapsedMs: Math.max(0, ended - started) };
  } catch (error) {
    const ended = typeof performance === 'undefined' ? Date.now() : performance.now();
    const simulatorError = error instanceof SimulatorError
      ? error
      : error instanceof RangeError
        ? new SimulatorError(
          'Runtime error',
          'Evaluation limit exceeded.',
          undefined,
          'This usually means the recursion does not reach a base case, or an infinite list was demanded without take.',
        )
        : new SimulatorError('Runtime error', error instanceof Error ? error.message : 'Unknown simulator failure.');
    return {
      ok: false,
      output: '',
      elapsedMs: Math.max(0, ended - started),
      diagnostic: {
        kind: simulatorError.kind,
        message: simulatorError.message,
        line: simulatorError.position?.line,
        column: simulatorError.position?.column,
        hint: simulatorError.hint,
      },
    };
  }
}

