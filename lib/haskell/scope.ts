import { SimulatorError } from './types';
import type { Thunk, Value } from './types';

/** A chain of name tables. Looking a name up walks outwards, so extending a scope is cheap. */
export class Scope {
  private readonly names = new Map<string, Value | Thunk>();

  constructor(readonly parent?: Scope) {}

  get(name: string): Value | Thunk | undefined {
    let scope: Scope | undefined = this;
    while (scope) {
      const entry = scope.names.get(name);
      if (entry !== undefined) return entry;
      scope = scope.parent;
    }
    return undefined;
  }

  set(name: string, value: Value | Thunk) {
    this.names.set(name, value);
  }

  extend(): Scope {
    return new Scope(this);
  }
}

export function isThunk(entry: Value | Thunk): entry is Thunk {
  return typeof entry === 'object' && entry !== null && !Array.isArray(entry) && entry.kind === 'thunk';
}

export function makeThunk(compute: () => Value): Thunk {
  return { kind: 'thunk', compute };
}

/** Evaluate a thunk on first use and remember the answer. Other values pass through. */
export function force(entry: Value | Thunk): Value {
  if (!isThunk(entry)) return entry;
  if (entry.value !== undefined) return entry.value;
  if (entry.evaluating) {
    throw new SimulatorError(
      'Runtime error',
      '<<loop>>',
      undefined,
      'A value was defined in terms of itself with no way to finish, so evaluating it would never stop.',
    );
  }
  entry.evaluating = true;
  try {
    entry.value = entry.compute();
  } finally {
    entry.evaluating = false;
  }
  return entry.value;
}
