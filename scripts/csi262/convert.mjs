import fs from 'node:fs';
import path from 'node:path';
import {parse,serializeOuter} from 'parse5';

const read = f => fs.readFileSync(f,'utf8');
const write = (file,data) => {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,data.trim()+'\n');
};
const json = JSON.stringify;
const save = (f,data)=>write(f+'.json',json(data,null,2));
const html = read(process.argv[2]);
const children = n=>n.childNodes??[];
const value = n=>n.value??children(n).map(value).join('');
const cls = n=>n.attrs?.find(a=>a.name==='class')?.value??'';
const blocks = [];
function collect(n){
  if(n.tagName==='article') blocks.push(...children(n).filter(x=>x.tagName));
  else children(n).forEach(collect);
}
collect(parse(html));
const chunks = (list,start)=>list.reduce((out,n)=>{
  if(start(n)||!out.length)out.push([]);
  out.at(-1).push(n);
  return out;
},[]);
const slug = s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const clean = n=>value(n).replace(/^\d+\. /,'');
const root='sem4/csi262';
const base='content/docs/'+root;
const front=(title,desc)=>'---\ntitle: '+json(title)+'\ndescription: '+json(desc)+'\n---\n\n';
const chapters=chunks(blocks,n=>n.tagName==='h1').map(([h,...body],i)=>{
  const title=value(h).split(': ')[1];
  const dir=root+'/'+String(i+1).padStart(2,'0')+'-'+slug(title);
  return {title,dir,sections:chunks(body,n=>n.tagName==='h2')};
});
const banks=read('scripts/csi262/cases.txt').trim().split('\n\n').map(group=>group.split('\n').map(row=>{
  const [term,line]=row.split('|');
  const [prompt,reason]=line.split('? ');
  return {term,question:prompt+'?',reason};
}));
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('{','&#123;').replaceAll('}','&#125;').replaceAll('$','&#36;');
const refs=s=>esc(s).replace(/\b([Cc]hapter (10|[1-9]))\b/g,(_,label,k)=>'<a href="/docs/'+chapters[k-1].dir+'">'+label+'</a>');
const links=chapters.map(c=>'- ['+c.title+'](/docs/'+c.dir+')').join('\n');
const course='CSI262: Database Concepts';
save(base+'/meta',{title:course,pages:['index',...chapters.map(c=>path.basename(c.dir)),'resources']});
write(base+'/index.mdx',front(course,'Follow a fact from a paper file to a table you can query.')+
'When two offices keep the same address, a move means two edits. Follow the address through a shared database, draw the rules behind it and write queries that bring related facts together.\n\n<CourseChapterIndex course="CSI262" base="/docs/sem4/csi262" />\n\n## Assessment\n\nUse Review for recall and Practice for worked answers. The [student-written mock](/docs/'+chapters[9].dir+'/questions) gives you two hours for 50 marks.\n\n[Course resources](/docs/sem4/csi262/resources)');
write(base+'/resources.mdx',front('Course Resources','Find the worked databases and the practice paper.')+'The examples and practice paper come from the student’s own Database Systems Notes. Dates and question numbers identify examples in those notes. The mock is an independent study exercise.\n\n'+links);
const cards=chapters.map(({dir,title},i)=>({slug:path.basename(dir),title,description:banks[i][0].question}));
const grid='components/learning/course-chapter-index.tsx';
write(grid,read(grid).replace(/  CSI262: \[\n[\s\S]*?  \],\n/,'').replace('  COM141: [','  CSI262: [\n'+cards.map(c=>'    '+json(c)+',').join('\n')+'\n  ],\n  COM141: ['));
const ledger=['# CSI262 migration','','Each heading links to its converted section. Repeated headings follow source order.','','| Source section | Destination | Status |','| --- | --- | --- |'];
let page,figures,figureCount=0;
function render(n){
  const tag=n.tagName;
  if(!tag)return refs(value(n));
  const inner=()=>children(n).map(render).join('');
  if(tag==='figure'){
    const [art,caption]=children(n).filter(x=>x.tagName);
    const id='figure-'+(++figureCount);
    const alt=value(caption)+'. Labels: '+children(art).filter(x=>x.tagName==='text').map(value).join(', ');
    const svg=serializeOuter(art).replace('<svg ','<svg aria-label="'+esc(alt).replaceAll('"','&quot;')+'" style="background:white;color:black;font-family:Arial,sans-serif;max-width:100%;height:auto" ');
    figures[id]={alt,svg};
    return '<SvgFigure src="'+page+'" id="'+id+'">'+innerCaption(caption)+'</SvgFigure>';
  }
  if(tag==='aside'){
    const [heading,...rest]=children(n).filter(x=>x.tagName);
    const component=cls(n).endsWith('-def')?'KeyTerm':'Callout';
    const kind=cls(n).endsWith('-warn')?' type="caution"':cls(n).endsWith('-idea')?' type="analogy"':'';
    return '<'+component+kind+' title={'+json(value(heading))+'}>\n\n'+rest.map(render).join('\n\n')+'\n\n</'+component+'>';
  }
  if(tag==='pre'&&cls(n)==='sql')return '```sql title="Query.sql"\n'+value(n)+'\n```';
  if(tag==='h2'||tag==='h3')return (tag==='h2'?'## ':'### ')+refs(value(n));
  if(tag==='span')return inner();
  if(tag==='code')return '<code>'+esc(value(n))+'</code>';
  const attrs=n.attrs.filter(a=>a.name!=='class').map(a=>' '+a.name+'="'+a.value+'"').join('');
  return '<'+tag+attrs+'>'+inner()+'</'+tag+'>';
}
function innerCaption(n){return children(n).map(render).join('')}
const body=nodes=>nodes.map(render).join('\n\n');
const question=(label,prompt,solution)=>'<ExamQuestion title={'+json(label)+'}>\n<SubQuestion prompt={<>\n\n'+prompt+'\n\n</>} solution={<>\n\n'+solution+'\n\n</>} />\n</ExamQuestion>';
const learning=items=>'<LearningObjectives items={'+json(items)+'} />';
const notesEnd=rows=>'\n\n## Common mistakes\n\n<Callout type="mistake">\n\n'+rows[1].question+' **'+rows[1].term+'.** '+rows[1].reason+'\n\n</Callout>\n\n## Summary\n\n<Callout type="key">\n\n'+rows.map(r=>'**'+r.term+'.** '+r.reason).join(' ')+'\n\n</Callout>\n\n## Check your understanding\n\n<CheckQuestions>\n'+rows.map(r=>'<CheckQuestion question={'+json(r.question)+'}>'+r.term+'. '+r.reason+'</CheckQuestion>').join('\n')+'\n</CheckQuestions>';
for(const [i,{title,sections,dir}] of chapters.entries()){
  const bank=banks[i];
  const dest='content/docs/'+dir;
  save(dest+'/meta',{title,pages:['index','notes','review','questions']});
  const lessons=[],practice=[];
  let current;
  for(const section of sections){
    const heading=clean(section[0]);
    if(/^Practice Questions|Quick-Fire|Mock Exam|Solutions$/.test(heading)){
      practice.push(section);
      continue;
    }
    if(!current||current.size+section.map(value).join('').length>10500||i===8){
      current={nodes:[],size:0,title:heading,slug:slug(heading)};
      lessons.push(current);
    }
    current.nodes.push(...section);
    current.size+=section.map(value).join('').length;
  }
  const intro=sections.flat().find(n=>n.tagName==='p'&&value(n).length>45);
  const opening=value(intro).split(/(?<=\.) /)[0];
  const goals=bank.filter((_,j)=>j%5===0).map(r=>'Explain when to use '+r.term+'.');
  write(dest+'/index.mdx',front(title,bank[0].reason)+refs(opening)+' '+bank[0].question+'\n\n'+learning(goals)+'\n\n<Prerequisites items={'+json([i?chapters[i-1].title:'Nothing beyond the start of the course'])+'} />\n\n## Pages in this topic\n\n| Page | Question |\n| --- | --- |\n'+lessons.map((l,j)=>'| ['+l.title+'](/docs/'+dir+'/notes/'+l.slug+') | '+bank[Math.floor(j*16/lessons.length)].question+' |').join('\n')+'\n| [Review](/docs/'+dir+'/review) | '+bank[1].question+' |\n| [Practice](/docs/'+dir+'/questions) | '+bank[2].question+' |');
  save(dest+'/notes/meta',{title:'Notes',pages:lessons.map(l=>l.slug)});
  function publish(content,nodes){
    write('content/docs/'+page+'.mdx',content);
    if(Object.keys(figures).length)save('content/figure-data/'+page,figures);
    for(const node of nodes.filter(n=>/^h[123]$/.test(n.tagName))){
      const heading=value(node);
      const anchor=heading.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu,'').replaceAll(' ','-');
      ledger.push('| '+heading.replaceAll('|','\\|')+' | [section](/docs/'+page+'#'+anchor+') | Converted |');
    }
  }
  for(const [j,l] of lessons.entries()){
    page=dir+'/notes/'+l.slug;
    figures={};
    const rows=Array.from({length:3},(_,k)=>bank[(Math.floor(j*16/lessons.length)+k)%16]);
    const name=lessons.length===1?title+' in practice':l.title+' in context';
    const objectives=rows.map(r=>'Recognise '+r.term+' in a worked example.');
    publish(front(name,rows[0].reason)+learning(objectives)+'\n\n'+body(l.nodes)+notesEnd(rows),l.nodes);
  }
  const quizId='topic-'+(i+1);
  const questions=bank.map(({term,question:prompt,reason},j)=>{
    const other=bank[j^1];
    const correctIndex=(j+i+Math.floor(j/3))%2;
    const options=[term,other.term],optionFeedback=[reason,other.term+' fits a different case. '+other.question+' '+other.reason];
    if(correctIndex){ options.reverse();optionFeedback.reverse(); }
    return {id:'case-'+(j+1),question:prompt,options,correctIndex,optionFeedback,explanation:term+'. '+reason,group:j<8?'Core concepts':'Applications',level:['foundation','developing','exam'][Math.floor(j/6)]};
  });
  save('content/quiz-data/'+dir+'/review',{quizzes:{[quizId]:{title,questions}}});
  const deck=bank.map(r=>({front:r.question,back:r.term+'. '+r.reason}));
  write(dest+'/review.mdx',front('Review','Test your recall of '+title+'.')+'## Flashcards\n\n<FlashcardDeck cards={'+json(deck)+'} title={'+json(title)+'} />\n\n## Quiz\n\n<QuizRef src="'+dir+'/review" id="'+quizId+'" />\n\n## Decoding the questions\n\nUnderline the command, identify the facts it applies to, then give a reason that uses those facts.\n\n<CommandWords />\n\n<DecodeQuestion question={'+json(bank[0].question)+'} plain={'+json('Which clue points to '+bank[0].term+'?')+'}>\n\n'+bank[0].reason+'\n\n</DecodeQuestion>');
  page=dir+'/questions';
  figures={};
  let practiceText=front('Practice','Work through '+title+' with solutions.')+'Give the answer and the reason for it. The mock is a student-written exercise.\n\n';
  let count=0;
  for(const section of practice){
    const [heading,...rest]=section;
    practiceText+=render(heading)+'\n\n';
    if(/Mock Exam|Solutions/.test(clean(heading))){
      practiceText+=body(rest)+'\n\n';
      continue;
    }
    const groups=chunks(rest,n=>/^(Q\d+\.|\d+\. )/.test(value(n))||/^Question \d+/.test(value(n))&&n.tagName==='h3');
    for(const group of groups){
      if(!/^(Q\d+\.|\d+\. |Question \d+)/.test(value(group[0]))){
        practiceText+=body(group)+'\n\n';
        continue;
      }
      const label=group[0].tagName==='h3'?render(group.shift())+'\n\n':'';
      let cut=group.findIndex((n,k)=>k>0&&(/^(Answer|Solution|Hint)/i.test(value(n))||n.tagName==='pre'&&i===6));
      if(cut<1)cut=1;
      practiceText+=label+question('Exercise '+(++count)+' [4 marks]',body(group.slice(0,cut)),body(group.slice(cut)))+'\n\n';
    }
  }
  for(const row of bank.slice(0,Math.max(0,15-count))){
    practiceText+=question('Exercise '+(++count)+' [2 marks]',row.question+' Explain your choice.',row.term+' [1]. '+row.reason+' [1]')+'\n\n';
  }
  publish(practiceText,practice.flat());
  ledger.push('| Chapter '+(i+1)+': '+title+' | [overview](/docs/'+dir+') | Converted |');
}
write('docs/plans/csi262-migration.md',ledger.join('\n'));
console.log(blocks.length,figureCount);
