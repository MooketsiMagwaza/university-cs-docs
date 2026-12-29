import fs from 'node:fs';
const read=f=>fs.readFileSync(f,'utf8');
const write=(f,s)=>fs.writeFileSync(f,s);
const save=(f,data)=>write(f,JSON.stringify(data,null,2)+'\n');
const descriptions=[
'Compare file storage with a shared database and trace a query through the DBMS.',
'Draw entities, attributes and relationships and show which links are required.',
'Choose between an attribute, an entity and a relationship when modelling a fact.',
'Identify keys and check whether a row satisfies the constraints on a table.',
'Turn each relationship into tables and foreign keys using its cardinality.',
'Combine selection, projection and joins to answer questions about sets of rows.',
'Write SQL to change records, join tables and calculate totals for each group.',
'Use functional dependencies to split a table without losing facts.',
'Follow each business rule from a sample database to its keys and queries.',
'Practise key selection, ER modelling, SQL and normalization on a student-written mock paper.'
];
const grid='components/learning/course-chapter-index.tsx';
let index=0;
write(grid,read(grid).replace(/("description":)"[^"]*"/g,(_,key)=>key+JSON.stringify(descriptions[index++])));
const root='sem4/csi262';
for(const [i,slug] of JSON.parse(read('content/docs/'+root+'/meta.json')).pages.slice(1,-1).entries()){
  const dir=root+'/'+slug;
  const base='content/docs/'+dir;
  const quiz='content/quiz-data/'+dir+'/review.json';
  const data=JSON.parse(read(quiz));
  const items=Object.values(data.quizzes)[0].questions;
  const terms=items.map(q=>q.options[q.correctIndex]);
  for(const [j,q] of items.entries()){
    const choices=[j,j^1,(j+4)%16,(j+9)%16];
    q.correctIndex=(i+j)%4;
    choices.unshift(...choices.splice(4-q.correctIndex));
    q.options=choices.map(k=>terms[k]);
    q.optionFeedback=choices.map(k=>k===j?q.explanation:items[k].question+' '+items[k].explanation);
  }
  save(quiz,data);
  for(const file of ['index.mdx',...fs.readdirSync(base+'/notes').filter(f=>f.endsWith('.mdx')).map(f=>'notes/'+f)]){
    const f=base+'/'+file;
    const title=read(f).split('\n')[1];
    const subject=JSON.parse(title.slice(7)).replace(/ in (context|practice)$/,'');
    const desc=file==='index.mdx'||subject.length>100?descriptions[i]:'Study '+subject+' through examples of '+Object.values(data.quizzes)[0].title.toLowerCase()+'.';
    write(f,read(f).replace(/^description: .*/m,'description: '+JSON.stringify(desc)).replace(/^title: ".{120,}"/m,'title: "Reading the example databases"'));
  }
  const page=base+'/questions.mdx';
  const questions=[];
  let content=read(page).replace(/<ExamQuestion title=\{"(Exercise \d+ \[2 marks\])"\}>\s*<SubQuestion prompt=\{<>\s*([^<]+?)\s*<\/>\} solution=\{<>\s*([^<]+?)\s*<\/>\} \/>\s*<\/ExamQuestion>/g,(_,title,prompt,solution)=>{
    const [answer,reason]=solution.split(' [1]. ');
    questions.push({title,prompt,steps:[{title:'Identify the concept (1 mark)',body:answer},{title:'Explain the choice (1 mark)',body:reason.replace(' [1]','')}]});
    return '';
  });
  if(questions.length){
    const folder='content/practice-data/'+dir;
    fs.mkdirSync(folder,{recursive:true});
    save(folder+'/questions.json',{groups:{cases:{title:'Short cases',questions}}});
    content=content.trim()+'\n\n<PracticeRef src="'+dir+'/questions" group="cases" />\n';
  }
  content=content.replace(/<SvgFigure .*?<\/SvgFigure>/g,figure=>{
    const lesson=JSON.parse(read(base+'/notes/meta.json')).pages.at(-1);
    const f=base+'/notes/'+lesson+'.mdx';
    if(!read(f).includes(figure))write(f,read(f).replace('## Common mistakes','## Worked diagram\n\n'+figure+'\n\n## Common mistakes'));
    return '['+figure.split('>')[1].split('<')[0]+'](/docs/'+dir+'/notes/'+lesson+'#worked-diagram)';
  });
  write(page,content);
}
const lessons=read('scripts/csi262/lessons.txt').trim().split('\n');
const examples='content/docs/'+root+'/09-example-databases';
const files=JSON.parse(read(examples+'/notes/meta.json')).pages;
let overview=read(examples+'/index.mdx');
for(const [j,file] of files.entries()){
  const f=examples+'/notes/'+file+'.mdx';
  if(!j){
    overview=overview.replace(/\[The previous eight chapters.*?\]\(/,'[Reading the example databases](');
    continue;
  }
  const [title,...parts]=lessons[20+j].split('|');
  const goals=parts.slice(0,3);
  const checks=parts.slice(3).map(pair=>pair.split('? '));
  const tail='## Common mistakes\n\n<Callout type="mistake">\n\n'+checks[0].join('? ')+'\n\n</Callout>\n\n## Summary\n\n<Callout type="key">\n\n'+checks.slice(1).map(pair=>pair[1]).join(' ')+'\n\n</Callout>\n\n## Check your understanding\n\n<CheckQuestions>\n'+checks.map(([q,a])=>'<CheckQuestion question={'+JSON.stringify(q+'?')+'}>'+a+'</CheckQuestion>').join('\n')+'\n</CheckQuestions>\n';
  write(f,read(f).replace(/^description: .*/m,'description: "'+goals.join(', ').replace(', '+goals[2],' and '+goals[2]).replace(', '+goals[1],', '+goals[1].toLowerCase()).replace(' and '+goals[2],' and '+goals[2].toLowerCase())+'."').replace(/<LearningObjectives .*\/>/,'<LearningObjectives items={'+JSON.stringify(goals)+'} />').replace(/## Common mistakes[\s\S]*/,tail));
  overview=overview.split('\n').map(l=>l.includes('/notes/'+file+')')?l.split(' | ')[0]+' | '+checks[0][0]+'? |':l).join('\n');
}
write(examples+'/index.mdx',overview);
