"""Run with the book directory as the sole argument."""
from pathlib import Path
import html,json,re,sys
book=Path(sys.argv[1])
sys.path.insert(0,str(book))
from figures import FIGS
J=lambda x:json.dumps(x,ensure_ascii=False)
base='sem4/csi251'
root=Path('content/docs')/base
def save(p,s):
 p.parent.mkdir(parents=True,exist_ok=True)
 p.write_text(s.strip()+'\n')
def meta(p,t,pages):
 save(p/'meta.json',json.dumps(dict(title=t,pages=pages),indent=2))
def page(p,t,d,s):
 save(p.with_suffix('.mdx'),f'---\ntitle: {J(t)}\ndescription: {J(d)}\n---\n\n'+s)
def read(folder):
 return next((book/folder).glob('*.html')).read_text()
def plain(s):
 return ' '.join(html.unescape(re.sub('<[^>]*>','',s)).split())
files=sorted((book/'chapters').glob('*.html'))
dirs=[f.stem for f in files]
titles=[plain(f.read_text().split('</h1>')[0]) for f in files]
urls=['/docs/'+base+'/'+d for d in dirs]
meta(root,'CSI251: Computer Architecture',['index',*dirs,'resources'])
page(root/'index','CSI251: Computer Architecture','Follow one scan from the counter to the circuits that update it.',"""A library kiosk adds one to 18. Where does it keep the 18, and how does it know to add? Follow that count through the processor, memory and the buses between them.

Use Review to test recall. Practice gives marks and worked answers, including questions from a personal practice paper.

## Topics

"""+ "\n".join(f"{k}. [{title}]({u})" for k,(title,u) in enumerate(zip(titles,urls),1)))
figs={}
anchors={}
manifest=['# CSI251 migration','', 'Converted from the student’s own chapters and study materials.','']
def record(name,url):
 manifest.append(f'- {name} → [{url}]({url}) · converted')
def figure(m):
 name,key,cap=m.groups()
 svg=FIGS[name]().replace('<svg ','<svg style="background:white;color:#202124" ')
 alt=re.search('aria-label="([^"]+)"',svg)
 if not alt:
  svg=svg.replace('<svg ',f'<svg role="img" aria-label="{html.escape(plain(cap))}" ')
 figs[key]=dict(svg=svg,alt=html.unescape(alt[1]) if alt else plain(cap))
 return f'\n\n<div id="{key}"><SvgFigure src="{base}/book" id="{key}">{cap}</SvgFigure></div>\n\n'
def convert(s):
 s=re.sub(r"</?(?:section|div)[^>]*>",lambda m:m[0] if "div" in m[0] else "",s)
 s=re.sub(r'<x-ref to="([^"]+)"\s*/>',lambda m:f'<a href="{anchors.get(m[1],"#"+m[1])}">'+('the figure' if 'fig-' in m[1] or 'sol-' in m[1] else 'the example')+'</a>',s)
 s=re.sub(r'\b([Cc]hapter) (10|[1-9])\b',lambda m:f'<a href="{urls[int(m[2])-1]}">{m[0]}</a>',s)
 s=re.sub(r'<x-work>(.*?)</x-work>',lambda m:'<table><tbody>'+''.join('<tr><td>'+line.replace(' :: ','</td><td>',1)+'</td></tr>' for line in m[1].strip().splitlines())+'</tbody></table>',s,flags=re.S)
 s=re.sub(r'<x-definition name="([^"]*)">',r'<KeyTerm title="\1">',s).replace('</x-definition>','</KeyTerm>')
 s=s.replace('<x-warn','<Callout type="caution"').replace('</x-warn>','</Callout>')
 s=s.replace('<x-example','<div').replace('</x-example>','</div>')
 s=re.sub(r' (style|class)="[^"]*"','',s).replace('<br>','<br />')
 s=re.sub(r'<pre>(.*?)</pre>',lambda m:'<pre><code>{'+J(html.unescape(m[1]))+'}</code></pre>',s,flags=re.S)
 s=re.sub(r'<x-fig name="([^"]+)" id="([^"]+)">(.*?)</x-fig>',figure,s,flags=re.S)
 return s.strip()
def exam(i,q,a,marks):
 return f'\n\n<ExamQuestion title="Question {i} [{marks} marks]">\n<SubQuestion prompt={{<>{convert(q)}</>}} solution={{<>{convert(a)}</>}} />\n</ExamQuestion>\n'
cheats=['']*10
for i,block in zip([2,2,7,3,4,5,5,5,5,4,6,6,6,6,6,7,8,8,9,10],re.split('<h2>',read('cheat'))[1:],strict=True):
 title,body=block.split('</h2>')
 cheats[i-1]+='\n\n## '+plain(title)+'\n\n'+convert(re.split('</?div[^>]*>|</section>',body)[0])
mock=re.split('<div class="q">',read('mock'))[1:]
solutions=re.split('<h2[^>]*>',read('solutions'))[2:]
solutions=[s.split('</h2>')[1] for s in solutions if not s.startswith(('Section','What to revise'))]
extras=[[] for _ in files]
for n,(q,a,i,m) in enumerate(zip(mock,solutions,[3,3,3,1,3,2,8,8,9,10,6,5,6,8,7],[2,2,3,5,1,1,1,1,1,1,5,8,15,15,15],strict=True)):
 q=re.split('<h[23]',q)[0].strip().removesuffix('</div>')
 extras[i-1].append((q,a,m))
for i,(f,d,t,url) in enumerate(zip(files,dirs,titles,urls)):
 p=root/d
 src=f.read_text()
 sections=re.split('<h2[^>]*>',src)
 intro=sections.pop(0).split('</h1>')[1]
 parts=[s.split('</h2>') for s in sections]
 summary=dict(parts)['Summary']
 lessons=[]
 for h,b in parts:
  if h=="Practice": continue
  if h=="Summary": continue
  if not lessons or len(lessons[-1][1])+len(b)>31000:
   lessons.append([h,''])
  lessons[-1][1]+='<h2>'+h+'</h2>'+b
 names=[re.sub('[^a-z0-9]+','-',plain(h).lower()).strip('-') for h,b in lessons]
 for name,(_,body) in zip(names,lessons):
  for key in re.findall(' id="([^"]+)"',body):
   anchors[key]=url+'/notes/'+name+'#'+key
 meta(p/'notes','Notes',names)
 meta(p,t,['index','notes']+(['cheat-sheet'] if cheats[i] else [])+['review','questions'])
 record(t,url)
 questions=re.findall(r'<x-q marks="(\d+)">(.*?)<x-answer>(.*?)</x-answer>\s*</x-q>',src,re.S)
 assert len(questions)==src.count('<x-q'),d
 practice=[(q,a,m) for m,q,a in questions]+extras[i]
 print(d,len(practice),len(names))
 exec(Path("scripts/csi251/review.py").read_text())
 objs='<LearningObjectives items={'+J(goals[:3])+'} />'
 links='| Page | Question |\n| --- | --- |\n'
 for j,((h,b),name) in enumerate(zip(lessons,names)):
  dest=url+'/notes/'+name
  heads=re.findall('<h2>(.*?)</h2>',b)
  links+=f'| [{plain(h)}]({dest}) | {goals[3+j][0]} |\n'
  b=re.sub('<x-q .*?</x-q>','',b,flags=re.S).replace("<h3>Try this</h3>","").replace("<h3>Try these</h3>","")
  b=re.sub('<x-try>(.*?)<x-answer>(.*?)</x-answer></x-try>',r'<details><summary>\1</summary>\2</details>',b,flags=re.S)
  b=b.replace('<h2>'+h+'</h2>','',1)
  for k,heading in enumerate(heads):
   record(heading,d+'/notes/'+name+('#section-'+str(k) if k else ''))
   b=b.replace('<h2>'+heading+'</h2>',f'\n\n<h2 id="section-{k}">{plain(heading)}</h2>\n\n')
  b=re.sub('<h3>(.*?)</h3>',lambda m:'\n\n### '+plain(m[1])+'\n\n',b)
  checks=goals[3+j][1:]
  end='\n\n## Common mistakes\n\n<Callout type="mistake">'+checks[0][1]+'</Callout>\n\n## Summary\n\n<Callout type="key">'+(convert(summary) if j==len(names)-1 else ' '.join(a for q,a in checks))+'</Callout>\n\n## Check your understanding\n\n<CheckQuestions>\n'+''.join('<CheckQuestion question={'+J(q)+'}>'+a+'</CheckQuestion>\n' for q,a in checks)+'</CheckQuestions>'
  page(p/'notes'/name,plain(h),checks[0][0],objs+'\n\n'+convert((intro if not j else '')+b)+end)
 if cheats[i]:
  page(p/'cheat-sheet','Cheat sheet',goals[0]+'.',cheats[i])
  links+=f'| [Cheat sheet]({url}/cheat-sheet) | Which rules do I need at hand? |\n'
 page(p/'index',t,goals[0]+'.',plain(intro.split('</p>')[0])+'\n\n'+objs+'\n\n<Prerequisites items={'+J([titles[i-1] if i else 'Nothing beyond the start of the course'])+'} />\n\n## Pages in this topic\n\n'+links+f'| [Review]({url}/review) | Can I explain the rules from memory? |\n| [Practice]({url}/questions) | Can I show the working for each mark? |')
 record('Practice',d+'/questions')
 record('Summary',d+'/notes/'+names[-1]+'#summary')
 page(p/'questions','Practice',goals[1]+'.','## Worked questions\n\nQuestions labelled Q or B come from a personal practice paper.\n'+''.join(exam(k,*v) for k,v in enumerate(practice,1)))
save(Path('content/figure-data')/base/'book.json',json.dumps(figs,ensure_ascii=False,indent=2))
save(Path('docs/plans/csi251-migration.md'),'\n'.join(manifest))
page(root/'resources','Course resources','Find the worked paper and revision sheets.',"""The notes, drawings, revision sheets and personal practice paper are the student’s own work, supplied for publication on 29 December 2026.

## Personal practice paper

This is a personal study exercise. The university did not set or approve it. Allow two hours for 60 marks. Answer all twelve short questions and two of the three longer questions. Each solution includes the allocation of marks.

"""+'\n'.join(f'- [{titles[k]}]({u}/questions)'+(f' · [Cheat sheet]({u}/cheat-sheet)' if cheats[k] else '') for k,u in enumerate(urls)))
