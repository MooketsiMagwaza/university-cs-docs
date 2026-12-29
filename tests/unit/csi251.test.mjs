import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import katex from 'katex';

const read = file => readFileSync(file, 'utf8');
const root = 'content/docs/sem4/csi251';
const pages = readdirSync(root, {recursive:true}).filter(f => f.endsWith('.mdx')).map(f => read(root+'/'+f)).join('\n');
const topics = readdirSync(root).filter(f => /^\d/.test(f));

test('section destinations and diagrams', () => {
  for (const [, dest] of read('docs/plans/csi251-migration.md').matchAll(/\]\(([^)]+)\)/g)) {
    const [page, anchor] = dest.replace('/docs/sem4/csi251/', '').split('#');
    const file = root+'/'+page;
    const body = read(existsSync(file+'.mdx') ? file+'.mdx' : file+'/index.mdx');
    if (anchor) assert.ok(body.split('\n').some(line => line.startsWith('### ') && line.slice(4).toLowerCase().replace(/[^\w -]/g,'').replaceAll(' ','-')===anchor) || body.includes('id="'+anchor+'"') || body.includes('## Summary') && anchor==='summary', dest);
  }
  for (const key of Object.keys(JSON.parse(read('content/figure-data/sem4/csi251/book.json')))) {
    assert.ok(pages.includes('<SvgFigure src="sem4/csi251/book" id="'+key+'"'),key);
  }
});

test('internal links and strict maths', () => {
  for (const [, path] of pages.matchAll(/(?:href="|\]\()(\/docs\/[^")#]+)/g)) {
    const file='content'+path;
    assert.ok(existsSync(file+'.mdx') || existsSync(file+'/index.mdx'),path);
  }
  for (const [, display, inline] of pages.replace(/<code>.*?<\/code>/gs,"").matchAll(/\$\$([^$]+)\$\$|\$([^$\n]+)\$/g)) {
    katex.renderToString(display ?? inline,{strict:'error',throwOnError:true});
  }
});

test('review and marked practice', () => {
  assert.equal(topics.length,10);
  for (const topic of topics) {
    const questions=JSON.parse(read('content/quiz-data/sem4/csi251/'+topic+'/review.json')).quizzes.review.questions;
    assert.ok(questions.length>=15);
    for (const q of questions) {
      assert.equal(new Set(q.options).size,q.options.length);
      assert.ok(q.options.length>=3 && q.options.filter((_,i)=>i===q.correctIndex).length===1);
      assert.equal(q.optionFeedback.length,q.options.length);
      assert.ok(q.optionFeedback.every(Boolean) && q.group && q.level);
    }
    const extra=JSON.parse(read('content/practice-data/sem4/csi251/'+topic+'/questions.json')).groups.calculations.questions;
    assert.ok(extra.length+read(root+'/'+topic+'/questions.mdx').split('<ExamQuestion ').length-1>=15);
  }
});
