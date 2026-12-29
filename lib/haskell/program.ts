import { applySignature, defineBindings, evaluate } from './evaluator';
import { parseProgramSource } from './parser';
import type { TopDeclaration } from './parser';
import { createPrelude, defineDataType } from './prelude';
import { force, isThunk, makeThunk } from './scope';
import { SimulatorError } from './types';
import type { Binding, ConstructorInfo, EvalContext, HaskellRunResult, TypeAliasInfo, TypeNode, Value } from './types';
import { formatValue, isIo, typeName } from './values';

const MAX_STEPS = 300_000;

/** Remove GHCi prompts so a pasted session such as "ghci> double 3" runs as plain expressions. */
function stripPrompts(source: string): string {
  return source.replace(
    /^[ \t]*(?:ghci|Prelude(?: [\w.*]+)*)>[ \t]?(.*)$/gm,
    (_prompt, expression: string) => (expression.includes('::') ? `(${expression})` : expression),
  );
}

export function runHaskell(source: string): HaskellRunResult {
  const started = typeof performance === 'undefined' ? Date.now() : performance.now();
  const elapsed = () => Math.max(0, (typeof performance === 'undefined' ? Date.now() : performance.now()) - started);

  const types = new Map<string, ConstructorInfo[]>();
  const aliases = new Map<string, TypeAliasInfo>();
  const context: EvalContext = { steps: 0, maxSteps: MAX_STEPS, output: [], types, aliases };
  const finish = () => {
    const text = context.output.join('');
    return text.endsWith('\n') ? text.slice(0, -1) : text;
  };

  try {
    if (!source.trim()) {
      throw new SimulatorError('Parse error', 'There is no code to run.', { line: 1, column: 1 }, 'Choose an example or type an expression.');
    }

    const declarations = parseProgramSource(stripPrompts(source));
    const prelude = createPrelude(types);
    const base = prelude.extend();

    // Type declarations and signatures first, so definitions can use them wherever they appear.
    const signatures = new Map<string, TypeNode>();
    for (const declaration of declarations) {
      if (declaration.kind === 'type-alias') {
        aliases.set(declaration.name, { parameters: declaration.parameters, type: declaration.type });
      } else if (declaration.kind === 'data') {
        defineDataType(declaration.typeName, declaration.constructors, declaration.derives, base, types);
      } else if (declaration.kind === 'signature') {
        for (const name of declaration.names) signatures.set(name, declaration.type);
      }
    }

    // Bindings before the first expression share one scope, so functions may refer to ones defined later.
    // After that, each group gets its own scope, which is how a GHCi session rebinds a name with a new let.
    let current = base;
    let firstGroup = true;
    let hasMain = false;
    let sawStatement = false;
    let outputProduced = false;

    const defineGroup = (bindings: Binding[]) => {
      const target = firstGroup ? current : current.extend();
      firstGroup = false;
      defineBindings(bindings, target, context);
      for (const binding of bindings) {
        if (binding.kind !== 'function') continue;
        if (binding.name === 'main') hasMain = true;
        const type = signatures.get(binding.name);
        const entry = target.get(binding.name);
        if (type && entry !== undefined) {
          target.set(
            binding.name,
            isThunk(entry)
              ? makeThunk(() => applySignature(binding.name, force(entry), type, aliases))
              : applySignature(binding.name, entry, type, aliases),
          );
        }
      }
      current = target;
    };

    let pending: Binding[] = [];
    const flush = () => {
      if (pending.length > 0) {
        defineGroup(pending);
        pending = [];
      }
    };

    for (const declaration of declarations as TopDeclaration[]) {
      if (declaration.kind === 'function' || declaration.kind === 'pattern') {
        // Bindings that come after an expression start a new group.
        if (sawStatement) {
          flush();
          sawStatement = false;
        }
        pending.push(declaration);
      } else if (declaration.kind === 'statement') {
        flush();
        sawStatement = true;
        const value = evaluate(declaration.expression, current, context);
        if (isIo(value)) {
          value.run(context);
        } else {
          context.output.push(`${formatValue(value, 0, 'print')}\n`);
        }
        outputProduced = true;
      }
    }
    flush();

    if (hasMain) {
      const entry = current.get('main');
      const main = entry === undefined ? undefined : force(entry);
      if (main === undefined || !isIo(main)) {
        throw new SimulatorError(
          'Type error',
          `Couldn't match expected type ‘IO t0’ with actual type ‘${main === undefined ? 'nothing' : typeName(main as Value)}’.`,
          undefined,
          'main must be an action, such as main = print 42 or main = do ...',
        );
      }
      main.run(context);
      outputProduced = true;
    }

    let output = finish();
    if (!outputProduced) {
      output = declarations.some((item) => item.kind === 'function' || item.kind === 'pattern')
        ? 'Definitions loaded. Add an expression or print statement to see a result.'
        : 'No output.';
    }
    return { ok: true, output, elapsedMs: elapsed() };
  } catch (error) {
    const simulatorError =
      error instanceof SimulatorError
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
      output: finish(),
      elapsedMs: elapsed(),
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
