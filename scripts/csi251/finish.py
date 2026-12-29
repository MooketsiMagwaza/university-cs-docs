import json,re
from pathlib import Path
root=Path('content/docs/sem4/csi251')
component=Path('components/learning/course-chapter-index.tsx')
source=component.read_text()
rows=[]
for i,p in enumerate(sorted(root.glob('[0-9]*')),1):
 path='sem4/csi251/'+p.name
 title=json.loads((p/'meta.json').read_text())['title']
 goals=json.loads((p/'index.mdx').read_text().split('items={')[1].split('}')[0])
 desc=', '.join([goals[0],goals[1].lower(),'and '+goals[2][0].lower()+goals[2][1:]])+'.'
 rows.append(dict(slug=p.name,title=f'{i}. {title}',description=desc))
 page=p/'questions.mdx'
 body=page.read_text()
 for fig,key in re.findall('(<div id="([^"]+)"><SvgFigure.*?</SvgFigure></div>)',body):
  note=sorted((p/'notes').glob('*.mdx'))[-1]
  body=body.replace(fig,f'<a href="/docs/{path}/notes/{note.stem}#{key}">See the worked diagram.</a>')
  note.write_text(note.read_text().replace('## Common mistakes','## Practice diagram\n\n'+fig+'\n\n## Common mistakes'))
 for f in (p/'notes').glob('*.mdx'):
  s=f.read_text()
  heading=re.search('^title: (.*)',s,re.M)[1]
  sub=re.findall('<h2[^>]*>(.*?)</h2>',s)
  description=json.loads(heading)+'. '+('Follow the worked examples on '+re.sub('<.*?>','',sub[0])+'.' if sub else desc)
  f.write_text(re.sub('^description: .*',lambda m:'description: '+json.dumps(description,ensure_ascii=False),s,flags=re.M))
 questions=[]
 for n in range(3,8):
  cycles=sum(2 for _ in range(n))
  variants=[
   ('A scanner reads a count from RAM and writes the updated count back for each book. For how many data transfers does the bus carry a count after scanning '+str(n)+' books? Exclude instruction fetches.',f'Each scan reads once and writes once. {n} reads + {n} writes = {cycles} transfers.',cycles),
   (f'Encode −{n} as an eight-bit two’s complement word.',f'Write {n:08b}, invert to {255-n:08b} and add one to get {256-n:08b}.',f'{-n%256:08b}'),
   (f'Place word {4*n+2} in four low-order banks numbered from zero. Give bank and row.',f'Divide {4*n+2} by four. The remainder 2 selects the bank and the quotient {n} selects the row.',f'Bank 2, row {n}'),
   (f'PC starts at 0FE hex. Trace its value after {n} sequential one-word fetches.', 'Increment once per fetch, carrying from F to 10. '+', '.join(f'{254+k:03X}' for k in range(1,n+1)),f'{254+n:03X}'),
   (f'MARIE starts with AC = {n}. Trace Add X followed by Subt Y if X holds 8 and Y holds 3.',f'Add reads 8 so AC becomes {n+8}. Subt reads 3 so AC becomes {n+8} − 3 = {n+5}.',n+5),
   (f'Evaluate postfix 20 {n} − 2 ×. Show the stack after each operator.',f'Pop {n} first, then 20. Push 20 − {n} = {20-n}. Push 2 and multiply the two entries to leave {2*(20-n)}.',2*(20-n)),
   (f'Schedule {n} independent instructions through four one-cycle stages without stalls. When does the last finish?',f'The first finishes at tick 4. Each remaining instruction finishes one tick later, giving 4 + {n-1} = {n+3}.',n+3),
   (f'RAM adds 100 ns on a miss. A lookup takes 2 ns and {n} in 100 miss. Find mean time.',f'All 100 pay 200 ns together for lookups. Add {100*n} ns for misses and divide by 100.',f'{2+n} ns'),
   (f'A disk spins at {600*n} rpm. Find the mean rotational wait for a uniformly placed sector.',f'Divide 60000 ms by {600*n} for one turn. The mean wait is half a turn, or 50/{n} ms.',f'{50/n:.3f} ms'),
   (f'A job takes {12*n} s on one processor and 15 s on {n}. Calculate speedup and efficiency.',f'Divide {12*n} by 15 for speedup. Divide again by {n} to get 0.8 efficiency.',f'{12*n/15:g}× and 80%')]
  q,a,v=variants[i-1]
  assert int(variants[1][2],2)-256==-n and divmod(4*n+2,4)==(n,2)
  assert int(variants[3][2],16)==254+n and n+5==n+8-3 and 40-2*n==2*(20-n)
  assert cycles==2*n and 4+n-1==n+3 and (2*(100-n)+102*n)/100==2+n
  assert abs(30000/(600*n)-50/n)<1e-8 and 12*n/15/n==0.8 or abs(12*n/15/n-.8)<1e-8
  questions.append(dict(title=f'Calculation {n-2} (2 marks)',prompt=q,steps=[dict(title='Working (1 mark)',body=a)],answer=f'Result (1 mark) — {v}'))
 data=Path('content/practice-data')/path/'questions.json'
 data.parent.mkdir(parents=True,exist_ok=True)
 data.write_text(json.dumps(dict(groups=dict(calculations=dict(title='Calculations',questions=questions))),indent=2,ensure_ascii=False)+'\n')
 page.write_text(body.rstrip()+f'\n\n## Calculations\n\n<PracticeRef src="{path}/questions" group="calculations" />\n')
if '  CSI251:' not in source:
 component.write_text(source.replace('  COM141:', '  CSI251: [\n'+''.join('    { slug: %r, title: %r, description: %r },\n'%tuple(row.values()) for row in rows)+'  ],\n  COM141:'))
