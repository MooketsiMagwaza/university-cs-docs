import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { runHaskell } from '../../lib/haskell-simulator.ts';

/** Short programs from the CSI243 notes, each with the output or error it must give. */
const examples = JSON.parse(fs.readFileSync(new URL('../fixtures/haskell-examples.json', import.meta.url), 'utf8'));
const text = (value) => (Array.isArray(value) ? value.join('\n') : value);

// GHC rejects `pairUp 1 'a'` (Char is not a number); the practice runner does not check that yet.
const NOT_CHECKED_YET = new Set(['polymorphic-mismatch']);

for (const example of examples) {
  test(`example: ${example.id}`, { todo: NOT_CHECKED_YET.has(example.id) }, () => {
    const result = runHaskell(text(example.code));
    if (example.expected !== undefined) {
      assert.equal(result.ok, true, result.ok ? '' : result.diagnostic.message);
      assert.equal(result.output, text(example.expected));
    } else {
      assert.equal(result.ok, false, `expected an error, got ${result.output}`);
      assert.equal(result.diagnostic.kind, example.expectedError.kind);
    }
  });
}
