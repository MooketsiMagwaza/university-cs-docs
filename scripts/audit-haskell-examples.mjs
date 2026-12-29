#!/usr/bin/env node
/** Run every data-driven Haskell example and compare it with its declared outcome. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runHaskell } from '../lib/haskell-simulator.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'content/playground-data/haskell.json');
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const toText = (value) => (Array.isArray(value) ? value.join('\n') : value);
const problems = [];
const exampleIds = new Set(data.examples.map((example) => example.id));
let embedCount = 0;

for (const example of data.examples ?? []) {
  const result = runHaskell(toText(example.code));
  if (example.expected !== undefined) {
    const expected = toText(example.expected);
    if (!result.ok) {
      problems.push(`${example.id}: expected success, got ${result.diagnostic.kind}: ${result.diagnostic.message}`);
    } else if (result.output !== expected) {
      problems.push(`${example.id}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(result.output)}`);
    }
    continue;
  }

  const expectedError = example.expectedError;
  if (result.ok) {
    problems.push(`${example.id}: expected ${expectedError?.kind ?? 'an error'}, but it succeeded with ${JSON.stringify(result.output)}`);
  } else if (result.diagnostic.kind !== expectedError?.kind || !result.diagnostic.message.includes(expectedError.messageIncludes)) {
    problems.push(
      `${example.id}: expected ${expectedError?.kind} containing ${JSON.stringify(expectedError?.messageIncludes)}, ` +
      `got ${result.diagnostic.kind}: ${result.diagnostic.message}`,
    );
  }
}

const notesRoot = path.join(root, 'content/docs/sem3/csi243');
const visit = (directory) => {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      visit(target);
      continue;
    }
    if (!entry.name.endsWith('.mdx')) continue;
    const source = fs.readFileSync(target, 'utf8');
    for (const match of source.matchAll(/<HaskellTryIt\b([\s\S]*?)\/>/g)) {
      embedCount += 1;
      const id = match[1].match(/\bexample="([^"]+)"/)?.[1];
      const relative = path.relative(root, target).replaceAll('\\', '/');
      if (!id) problems.push(`${relative}: HaskellTryIt must use a data-driven example id`);
      else if (!exampleIds.has(id)) problems.push(`${relative}: HaskellTryIt refers to unknown example ${JSON.stringify(id)}`);
    }
  }
};
visit(notesRoot);

if (problems.length > 0) {
  console.error(`Haskell example audit found ${problems.length} problem${problems.length === 1 ? '' : 's'}:`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log(
  `Haskell example audit passed: ${data.examples.length} examples matched their declared outcomes; ` +
  `${embedCount} Try It embeds use valid data ids.`,
);
