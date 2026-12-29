import assert from 'node:assert/strict';
import { globSync, readFileSync, existsSync } from 'node:fs';
import test from 'node:test';
import { slug } from 'github-slugger';
import katex from 'katex';

const read = file => readFileSync(file, 'utf8');
const json = file => JSON.parse(read(file));
const src = 'scripts/mat212/source';
const kit = json(src + '/kit.json');
const pages = globSync('content/docs/sem4/**/*.mdx').map(read);
const all = pages.join('\n');
const ledger = read('docs/plans/mat212-migration.md');

test('Both books, navigation and clip references', () => {
  const rows = ledger.split('\n').slice(4).filter(Boolean);
  let count = 0;
  for (const file of globSync(src + '/{methods,concepts}/*.txt')) {
    for (const [, heading] of read(file).matchAll(/^## (.+)$/gm)) {
      const row = rows.find(line => line.startsWith('| ' + file.slice(src.length + 1) + ' · ' + heading + ' |'));
      assert.ok(row, file + heading);
      count++;
    }
  }
  assert.equal(count, rows.length);
  for (const [, url] of (all+'\n'+ledger).matchAll(/\]\((\/docs\/[^)]+)\)/g)) {
    const [path, anchor] = url.split('#');
    const name = 'content' + path;
    const target = existsSync(name+'.mdx') ? name+'.mdx' : name+'/index.mdx';
    assert.ok(existsSync(target), url);
    if (anchor) assert.ok([...read(target).matchAll(/^## (.+)$/gm)].some(m => slug(m[1])===anchor), url);
  }
  const names = [...all.matchAll(/<MathClip name="([^"]+)" \/>/g)].map(m=>m[1]);
  assert.deepEqual(names.sort(), Object.keys(json('content/figure-data/mat212-clips.json')).sort());
  assert.equal(names.length, 17);
  const drawings = json('content/figure-data/mat212.json');
  for (const key of Object.keys(json(src+'/pictures.json'))) {
    const id = key.replaceAll('_','-');
    assert.ok(drawings[id].alt && drawings[id].svg.includes('aria-label=') && all.includes('id="'+id+'"'), id);
  }
});

const data = kind => globSync('content/'+kind+'-data/sem4/**/*.json').map(json);
test('Recall and practice preserve identifiers and answer keys', () => {
  const cards = [...all.matchAll(/<FlashcardDeck cards=\{(.*)\} \/>/g)].flatMap(m=>JSON.parse(m[1]));
  assert.deepEqual(cards.map(c=>c.id).sort(),kit.cards.map(c=>c.id).sort());
  const questions = data('quiz').flatMap(d=>d.quizzes.review.questions);
  const problems = data('practice').flatMap(d=>Object.values(d.groups).flatMap(g=>g.questions));
  assert.deepEqual([...questions,...problems].map(q=>q.id).filter(Boolean).sort(),kit.questions.map(q=>q.id).sort());
  for (const q of questions) {
    const source = kit.questions.find(s=>s.id===q.id);
    const flags = source.options?.map(o=>o.correct) ?? [source.answer,!source.answer];
    assert.equal(flags.filter(Boolean).length,1);
    assert.equal(flags.indexOf(true),q.correctIndex);
    assert.deepEqual(q.options,source.options?.map(o=>o.text) ?? ['True','False']);
    assert.equal(q.optionFeedback.length,q.options.length);
    assert.ok(q.explanation && q.steps.length);
  }
  for (const p of problems) assert.ok(p.prompt && p.steps.length && p.steps.every(s=>s.body),p.title);
  console.log(cards.length,'cards,',questions.length,'quiz questions,',problems.length,'practice questions');
});

test('Render the converted mathematics', () => {
  const counts = {bmatrix:0, array:0, vmatrix:0, xrightarrow:0, frac:0};
  let total=0;
  function check(value) {
    if (typeof value==='object' && value) return Object.values(value).forEach(check);
    if (typeof value !== 'string') return;
    for (const [, delimiter, tex] of value.matchAll(/(\$\$?)([^$]+?)\1/g)) {
      katex.renderToString(tex,{throwOnError:true,strict:false,displayMode:delimiter.length===2});
      total++;
      for (const key in counts) if(tex.includes(key)) counts[key]++;
    }
  }
  check(all.replace(/^<.*=\{.*$/gm,''));
  check([kit.cards,kit.questions,...data('practice'),...data('quiz')]);
  console.log(total, counts);
  for (const count of Object.values(counts)) assert.ok(count>=10);
});
