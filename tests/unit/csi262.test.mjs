import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parse} from 'parse5';
import katex from 'katex';

const read=f=>fs.readFileSync(f,'utf8');
const root='sem4/csi262';
const base='content/docs/'+root;
const pages=fs.readdirSync(base,{recursive:true}).filter(f=>f.endsWith('.mdx')).map(f=>read(base+'/'+f)).join('\n');
const ledger=read('docs/plans/csi262-migration.md');
const normalize=s=>s.replace(/\s+/g,' ').trim();
test('source coverage',()=>{
  const source=process.env.CSI262_SOURCE;
  const headings=[];
  const figures=[];
  function visit(node){
    const label=node.value??(node.childNodes??[]).map(visit).join('');
    if(/^h[123]$/.test(node.tagName) && !node.attrs.some(a=>a.value==='cover-note-title'))headings.push(normalize(label));
    if(node.tagName==='figcaption')figures.push(normalize(label));
    return label;
  }
  if(source){
    visit(parse(read(source)));
    for(const h of headings)assert.ok(normalize(ledger).includes(h.replace(/^Chapter (\d+): /,'Chapter $1: ').replaceAll('|','\\|')),h);
    for(const caption of figures)assert.ok(normalize(pages).includes(caption),caption);
  }
  assert.equal([...pages.matchAll(/<SvgFigure /g)].length,45);
  assert.equal([...ledger.matchAll(/\| Converted \|/g)].length,355);
});
test('links and maths',()=>{
  for(const [,url] of (pages+ledger).matchAll(/(?:href="|\]\()\/docs\/([^"\s)]+)/g)){
    const [path,anchor]=url.split('#');
    const f='content/docs/'+path;
    const doc=read(fs.existsSync(f+'.mdx')?f+'.mdx':f+'/index.mdx');
    if(anchor)assert.ok(doc.split('\n').some(line=>line.startsWith('#')&&line.replace(/^#+ /,'').toLowerCase().replace(/[^\p{L}\p{N} _-]/gu,'').replaceAll(' ','-')===anchor),url);
  }
  for(const [,math] of pages.matchAll(/\$([^$]+)\$/g))katex.renderToString(math,{strict:'error'});
});
test('one keyed choice with distinct alternatives and feedback',()=>{
  for(const topic of JSON.parse(read(base+'/meta.json')).pages.slice(1,-1)){
    const file=JSON.parse(read('content/quiz-data/'+root+'/'+topic+'/review.json'));
    for(const q of Object.values(file.quizzes)[0].questions){
      assert.equal(new Set(q.options).size,4,q.question);
      assert.equal(q.optionFeedback.length,4);
      assert.ok(q.explanation.startsWith(q.options[q.correctIndex]+'.'));
    }
  }
});
