from pathlib import Path
import re, json, html
from collections import defaultdict

src = Path(__file__).parent / 'source'
root = Path('content/docs/sem4')
course = root/'mat212'
kit = json.loads((src/'kit.json').read_text())
pictures = json.loads((src/'pictures.json').read_text())
topics = [''] + [f'{i:02}-{name}' for i,name in enumerate('linear-systems matrix-algebra inverses determinants vectors vector-spaces span independence basis-dimension row-column-null-spaces linear-transformations kernel-range matrix-of-a-transformation eigenvalues diagonalisation'.split(),1)]
base = '/docs/sem4/mat212'
figures = {}
ledger = ['# MAT212 migration','', '| Source | Destination | Status |','|---|---|---|']
dumps = lambda x: json.dumps(x,ensure_ascii=False)
def save(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(data.strip()+'\n' if isinstance(data,str) else json.dumps(data,ensure_ascii=False,indent=2)+'\n')

def page(path,title,desc,body):
    save(path.with_suffix('.mdx'),f'---\ntitle: {dumps(title)}\ndescription: {dumps(desc)}\n---\n\n'+body.strip())

def meta(path,title,pages):
    save(path/'meta.json',dict(title=title,pages=pages))

def matrix(m):
    name,body=m[0][:-1].split('{',1)
    if name=='OP':
        return r'\xrightarrow{'+re.sub(r'R(\d)',r'R_{\1}',body)+'}'
    rows=[]
    for row in body.split(';'):
        cells=re.sub('[%!@#^]','',row).split()
        rows.append(' & '.join(c for c in cells if c!='|'))
    value=r' \\ '.join(rows)
    if '|' in body:
        spec=''.join('|' if c=='|' else 'c' for c in body.split(';')[0].split())
        return r'\left[\begin{array}{'+spec+'}'+value+r'\end{array}\right]'
    env='vmatrix' if name=='D' else 'bmatrix'
    return r'\begin{'+env+'}'+value+r'\end{'+env+'}'

macro=r'(?:OP|[MADV])\{[^{}]*\}'
fraction=r'\{((?:'+macro+r'|[^{}])*)//((?:'+macro+r'|[^{}])*)\}'
def math(s):
    s=re.sub(r'\{[rgbo]:([^{}]*)\}',r'\1',s)
    s=re.sub(fraction,r'\\frac{\1}{\2}',s)
    s=re.sub(macro,matrix,s)
    s=re.sub(r'\*\*(.+?)\*\*',r'\\mathbf{\1}',s)
    s=s.replace(r'\(','').replace(r'\)','').replace('~',r'\quad ')
    s=re.sub(r'_([A-Za-z])_',r'\1',s)
    s=re.sub(r'([a-zA-Z]{3,}(?: [a-zA-Z]{2,})*)(?![a-zA-Z])',lambda m:m[0] if m.start() and s[m.start()-1] in '\\{' else r'\text{'+m[0]+'}',s)
    return s.replace(r'|\text{ccc}', '|ccc')

def inline(s):
    s=re.sub(r'\{[rgbo]:([^{}]*)\}',r'\1',s)
    s=re.sub(r'\{[0-9]+%\}','',s)
    s=re.sub(r'\\\((.*?)\\\)|'+fraction+'|'+macro+r'|[a-zA-Z0-9λ][_^]\{[^{}]*\}',lambda m:' $'+(m[1] or math(m[0]))+'$ ',s)
    parts=s.split('$')
    for i in range(0,len(parts),2):
        parts[i]=parts[i].replace('{','&#123;').replace('}','&#125;').replace('<','&lt;').replace('>','&gt;')
    s='$'.join(parts)
    s=re.sub(r' +(\$[^$]+\$) +([,.;:?!])',r' \1\2',s)
    s=re.sub(r'\*\* +(\$[^$]+\$) +\*\*',r'**\1**',s)
    s=re.sub(r' +',' ',s)
    s=re.sub(r'(?<=[A-Zλ])\*\*([a-z])\*\*',lambda m:' $\\mathbf{'+m[1]+'}$',s)
    return s.replace('~',' ').replace(r' \\ ','  \n').strip()

def display(s):
    rows=s.split(r' \\ ')
    value=math(s) if len(rows)==1 else r'\begin{gathered}'+r' \\ '.join(map(math,rows))+r'\end{gathered}'
    return '$$\n'+value+'\n$$'

def rich(s):
    return '\n\n'.join('$'+display(l[2:]).strip('$\n')+'$' if l.startswith('$ ') else inline(l).replace('&#123;','{').replace('&#125;','}').replace('&lt;','<').replace('&gt;','>') for l in s.strip().splitlines() if l.strip())

def render(lines):
    out=[]
    summary=False
    cols=False
    working=False
    for line in lines:
        s=line.strip()
        if s.startswith('!summary'):
            # These condensed entries are repeated in the prose that follows.
            summary=True
            continue
        if summary and re.match('^(means|method|formula|symbols|theorem) :: ',s):continue
        summary=False
        if ' :: ' in s and len(s.split(' :: ')[0])<65:
            label,step=s.split(' :: ',1)
            out.append('**'+inline(label)+'** '+inline(step))
            continue
        if not s or s.startswith(('---page','<hr','!summary')):continue
        if s.startswith('[['):
            working=True
            cols=s=='[[cols'
            continue
        if s==']]':
            working=False
            continue
        if s.startswith('!fig'):
            name,caption=s[5:].split(': ',1)
            alt=re.sub(r'["*_{}]','',caption)
            svg= pictures[name]
            svg=re.sub('aria-label="[^"]*"','',svg).replace('<svg ',f'<svg aria-label="{html.escape(alt)}" style="background:#fff;color:#222;max-width:100%;height:auto" ')
            figures[name.replace('_','-')]=dict(alt=alt,svg=svg)
            out.append(f'<SvgFigure src="mat212" id="{name.replace("_","-")}">{inline(caption)}</SvgFigure>')
        elif s.startswith('|') and not working:
            row=inline(s).replace(' | ',' | ')
            if out and out[-1].startswith('|'):
                out[-1]+='\n'+row
            else:out.append(row+'\n|'+' --- |'*(row.count('|')-1))
        elif s.startswith('$ '):out.append(display(s[2:]))
        elif working and not s.startswith('> '):
            if s.startswith('---'):out.append('---')
            else:out.append(display(s.removeprefix('box ').replace('|','~') if cols else s.removeprefix('box ')))
        elif s.startswith('<x-definition'):
            out.append(re.sub('<[^>]*>',' ',s))
        else:
            s=re.sub('^(= |> )','',s)
            
            out.append(inline(s))
    return '\n\n'.join(out)

def topic(n):
    return f'{base}/{topics[n]}'

def items(name,values):
    return '<'+name+' items={'+dumps(values)+'} />'

def section_title(h):
    return re.sub(r' \{[\w ]+\}$','',h.removeprefix('! ')).replace('**','')

def book_topic(ch,h):
    if ch==7 and h.startswith('Can this'):return 7
    if ch==8 and h.startswith('Enough'):return 9
    if ch==11 and h=='Kernel and range':return 12
    if ch==12 and h=='Powers become easy':return 15

clips={'Row operations':'row-reduction','What AB does':'composition','The inverse matrix':'inverse-undo','The 2 × 2 determinant':'determinant-area','What a vector is':'vector-operations','Reading a system down its columns':'ax-b','Can this vector be reached?':'consistency-span','A test that does not need spotting':'homogeneous-loop','Coordinates':'coordinates','A space inside a space':'subspaces','A basis for the null space':'free-variables','Kernel and range':'kernel-range','A matrix as a machine':'linear-grid','What it looks like':'eigenvectors','When a matrix is diagonalisable':'repeated-roots','Diagonalising a matrix':'diagonalisation','Arrows and the dot product':'projection'}
lessons=defaultdict(list)
for book in ['concepts','methods']:
    for path in sorted((src/book).glob('*.txt')):
        ch=int(path.name[:2])
        n=[0,1,1,1,2,3,4,5,8,6,10,11,14][ch] if book=='concepts' else ch
        head,*sections=re.split('^## ',path.read_text(),flags=re.M)
        intro,body=head.split('<hr class="overview">')
        goals=[s[2].upper()+s[3:] for s in intro.splitlines() if s.startswith('- ')]
        opening=intro.splitlines()[2]
        group=[]
        for section in sections:
            raw,_,rest=section.partition('\n')
            h=section_title(raw)
            target=book_topic(ch,h) if book=='concepts' else None
            if group and (target or (len(group)>=3 or sum(len(r) for _,_,r in group)>4900) and not h.startswith('Answers')):
                lessons[n].append((book,path,goals,group))
                group=[]
            n=target or n
            if body.strip():
                group.append((intro.splitlines()[0][2:],'',opening+'\n'+body))
                body=''
            group.append((h,raw,rest))
        lessons[n].append((book,path,goals,group))

def bank(key,n):
    return [q for q in kit[key] if q['chapter']==f'c{n}']

def split_labels(s,pattern):
    parts=re.split(pattern,s,flags=re.M)
    return parts[0],list(zip(parts[1::2],parts[2::2]))

def practice(n,folder):
    path=next((src/folder).glob(f'{n:02}*'))
    first,last=path.read_text().split('## ! Answers')
    _,prompts=split_labels(first,r'^\*\*Question ([\d.]+)\.\*\*')
    prefix,answers=split_labels(last,r'^\*\*(\d+(?:\.\d+|\([a-z]\))?)\*\*')
    result=[]
    for number,prompt in prompts:
        steps=[]
        for j,(label,body) in enumerate(answers):
            if label.split('(')[0]!=number:continue
            start=prefix if j==0 else ''
            steps.append(dict(title=label,body=rich(start+body)))
        assert steps,(path,number)
        marks=sum(map(int,re.findall(r'\[(\d+)\]',prompt))) if folder=='exam' else 0
        result.append(dict(title='Question '+number+(f' · {marks} marks' if marks else ''),prompt=rich(prompt),steps=steps))
    return result

decoding = [
    'Eliminate x from rows two and three, then eliminate y from the last row. Keep the right side with each row.',
    'Multiply A by itself once. Each entry comes from a row of the first copy and a column of the second.',
    'Put the identity beside A. Every operation you use on A must also act on the identity.',
    'Reduce the determinant to a polynomial in k. Keep track of any row swaps or scaling.',
    'Start at A and end at B. Subtract each coordinate of A from the corresponding one of B.',
    'Check zero, then take two arbitrary members of the set and show that their sum and scalar multiples still satisfy its equation.',
    'Find how much of each vector makes b. The two coefficients are your unknowns.',
    'Put the three vectors in a square matrix. Keep k in the determinant so you can spot every value that makes it zero.',
    'Use the equation to remove one unknown. Split the result by free parameter and check the resulting vectors are independent.',
    'Make every pivot a one, then clear its column above and below it.',
    'Take arbitrary inputs u and v. Compare the image of au + bv with aT(u) + bT(v).',
    'Read the coefficients of the three inputs from each output. Each output gives one row.',
    'Apply T to the two standard basis vectors. Write the answers side by side as columns.',
    'Look at the entries above the diagonal. For a triangular matrix you can read the roots straight from the diagonal.',
    'Find the two numbers that make the determinant of A minus a scalar multiple of I vanish.'
]

def assessment(n):
    cards=bank('cards',n)
    qs=[]
    exams=[]
    for q in bank('questions',n):
        kind=q['kind']
        if kind=='exam':
            steps=[dict(title=p['label']+' · '+str(p['marks'])+' marks',body='\n\n'.join(p['working'])) for p in q['parts']]
            exams.append(dict(id=q['id'],title=f'Problem {len(exams)+1} · {q["marks"]} marks',prompt=q['stem'],steps=steps))
            continue
        if kind=='truefalse':
            opts=['True','False']
            idx=int(not q['answer'])
            feedback=[q['why']]*2
        else:
            opts=[o['text'] for o in q['options']]
            idx,=[i for i,o in enumerate(q['options']) if o['correct']]
            feedback=[o['why'] for o in q['options']]
        qs.append(dict(id=q['id'],question=q.get('statement',q.get('stem')),options=opts,correctIndex=idx,optionFeedback=feedback,explanation=feedback[idx],steps=q.get('working') or [feedback[idx]],group={'truefalse':'True or false','concept':'Concepts','calculation':'Calculations'}[kind],level='foundation' if kind=='truefalse' or q.get('level')=='basic' else 'developing'))
    slug=f'sem4/mat212/{topics[n]}'
    dest=course/topics[n]
    save(Path('content/quiz-data')/slug/'review.json',dict(quizzes=dict(review=dict(title=title,questions=qs))))
    deck=[{k:c[k] for k in ['id','front','back']} for c in cards]
    sample=next(x for x in bank('questions',n) if x['kind']=='exam')
    prompt=sample['stem'].split('['+str(sample['parts'][0]['marks'])+']')[0].replace('$$','$').replace('\n',' ').strip()
    page(dest/'review','Review',f'Recall the main ideas in {title.lower()} and check your calculations.',f"""## Flashcards

<FlashcardDeck cards={{{dumps(deck)}}} />

## Quiz

<QuizRef src="{slug}/review" id="review" />

## Decoding the questions

<CommandWords />

<DecodeQuestion question={{{dumps(prompt)}}} plain={{{dumps(decoding[n-1])}}}>

{exams[0]['steps'][0]['body']}

</DecodeQuestion>""")
    groups={}
    body='These are practice problems. Try each one before opening the working.'
    for key,label,data in [('methods','Method questions',practice(n,'practice')),('exam-style','Exam-style questions',practice(n,'exam')),('mixed','Mixed problems',exams)]:
        groups[key]=dict(title=label,questions=data)
        body+=f'\n\n## {label}\n\n<PracticeRef src="{slug}/questions" group="{key}" />'
    save(Path('content/practice-data')/slug/'questions.json',dict(groups=groups))
    page(dest/'questions','Practice',f'Work through {title.lower()} with full solutions.',body)

def clean(s):
    return re.sub(r'\s+',' ',re.sub(r'[*_\\$~{}]','',s)).strip()

def footer(n,sections):
    lines=[l.removeprefix('= ') for _,_,body in sections for l in body.splitlines() if 35<len(l)<280 and re.match('^(= )?[A-Z*]',l) and l.endswith('.') and not re.search(r'::|chapter|\*\*\d|[<>]|\\{2}',l,re.I)]
    lines=[l for l in lines if not l.startswith(('**Worked','**The steps','**The facts','**The theorem','**Step','**Check'))]
    lines.sort(key=lambda l:0 if '**' in l or ' means ' in l else 1)
    words=lambda s:set(re.findall('[a-z]{4,}',s.lower()))-set('that this what with have from these those your when find they then each their there which number only'.split())
    terms=words(' '.join(h for h,_,_ in sections))
    def relevance(s):
        return len(terms & words(s))
    cards=sorted(bank('cards',n),key=lambda c:-relevance(c['front']+' '+c['back']))
    lines.sort(key=lambda s:-relevance(s))
    summary=inline(lines[0]) if lines else cards[0]['back']
    condensed=[]
    for heading,_,section in sections:
        entries=re.findall(r'^(means|method|formula|symbols|theorem) :: (.+)$',section,re.M)
        if entries:
            condensed.append('**'+heading+'**\n\n'+'\n\n'.join('- '+{'means':'Meaning','formula':'Formula','symbols':'Notation','method':'Steps','theorem':'Result'}[key]+' — '+inline(text) for key,text in entries))
    if condensed:
        summary='\n\n'.join(condensed)
    cautions=[
        'Check the answer in every original equation. A pair that solves just one equation can lie anywhere on its line.',
        'Check the inside sizes before multiplying. A product in one order can exist even when the reverse product does not.',
        'Keep the order of the factors. In AX = B, multiplying on the right puts the inverse next to X instead of A.',
        'A row swap changes the sign of the determinant. Count the swaps before you report the final value.',
        'Subtract the starting point from the end point. Swapping them reverses the arrow.',
        'Check that the zero vector belongs to the set before testing addition and scaling. Passing the zero test alone is insufficient.',
        'Use the given vectors as columns. A pivot in every column still leaves some targets out if a row has no pivot.',
        'When testing independence, set the right side to zero. A single nonzero choice of coefficients that gives zero proves dependence.',
        'Spanning alone leaves room for extra vectors. Check independence before calling a spanning set a basis.',
        'Read pivot positions from the reduced matrix, then take the corresponding columns from the original matrix.',
        'Check the image of zero first. Getting zero rules out one mistake, but you still have to check addition and scaling.',
        'Keep the spaces straight. The kernel consists of inputs and the range consists of outputs.',
        'Write the images of the basis vectors as columns in the order of the basis. Swapping two columns changes the rule.',
        'The zero vector solves every homogeneous system. An eigenvector must be nonzero.',
        'Match each column of P with the eigenvalue in the same position on the diagonal of D. Check AP = PD.'
    ]
    warning=next((inline(l) for l in lines[1:] if re.search(r'\b(never|must|cannot|careful|wrong|forget|unless)\b',l) and not l.startswith(('It ','This ','These ','They ','So ','Then '))),cautions[n-1])
    checks=[]
    for l in lines:
        m=re.search(r'\*\*([^*]{2,38})\*\*',l)
        if m and len(l)<165 and len(m[1])>=4 and not m[1].endswith('.') and not re.search(r'[\\{}$]',m[1]) and len(checks)<3:
            checks.append(('Which words complete this statement? '+clean(l.replace(m[0],'…')),inline(l)))
    for c in cards:
        if len(checks)>=3:break
        checks.append((c['front'],c['back']))
    if n==1 and sections[-1][0]=='Substitution' and sections[0][1]=='':
        summary='The intersection gives the pair that works in both equations. Substitution finds it by replacing one letter with an equal expression.'
        checks=[('Why set the two expressions for y equal?', 'At the crossing both lines have the same y for the same x.'),('Once x = 3, how do you recover y?', 'Use the first equation. Subtract 3 from 5 to get 2.'),('Does (3, 2) also satisfy the second equation?', 'Yes. Twice 3 plus three times 2 gives 12.')]
    if n==3 and sections[0][0]=='The inverse matrix':
        summary='Multiplying by the inverse on the left turns the coefficient matrix into the identity. The same row operations turn the identity beside it into the inverse.'
        checks=[('Why multiply on the left?', 'The inverse must sit next to A to undo it.'),('What does the left half become?', 'It becomes the identity matrix.'),('How can you check the right half?', 'Multiply the original matrix by it. You should get the identity.')]
    if n==5 and sections[0][0]=='Arrows and the dot product':
        warning='Before dividing by a length, check that the vector is nonzero. The zero vector has no direction to keep.'
        summary='The dot product tests for a right angle. A normal vector supplies the coefficients of a plane, and a point on the plane fixes the constant.'
        checks=[('What dot product means two nonzero vectors are perpendicular?', 'Zero.'),('Which sides should you use to check the angle at A?', 'Use AB and AC, both starting at A.'),('Where does (3, 2) project onto the horizontal axis?', 'At (3, 0). The gap points straight up.')]
    return f"""## Common mistakes

<Callout type="mistake">

{warning}

</Callout>

## Summary

<Callout type="key">

{summary}

</Callout>

## Check your understanding

<CheckQuestions>

"""+'\n\n'.join('<CheckQuestion question={'+dumps(q)+'}>\n\n'+a+'\n\n</CheckQuestion>' for q,a in checks)+'\n\n</CheckQuestions>'

# Resolve the original book numbering against the order of its headings.
def references(body,book):
    def link(m):
        ch=int(m[2])
        if not 1<=ch<=(12 if book=='concepts' else 15):return m[0]
        section=int(m[3] or 1)
        rows=[row for row in ledger[4:] if row.startswith(f'| {book}/{ch:02}-')]
        if not rows or section>len(rows):return m[0]
        url=rows[section-1].split('](')[-1].split(')')[0]
        return '['+rows[section-1].split('| [')[1].split('](')[0]+']('+url+')'
    body=body.replace('of this whole chapter','of this topic').replace('the rest of the book','the later topics').replace('The rest of the book','The later topics').replace('This chapter','This topic').replace('this chapter','this topic')
    if book=='methods':
        body=re.sub(r'\((\d+\.\d+)\)',lambda m:'('+link(re.match(r'(section) (\d+)\.(\d+)','section '+m[1]))+')',body)
    for numbers in ['1 and 4','7 and 8','5, 8 and 10']:
        replacements=re.sub(r'\d+',lambda m:link(re.match(r'(chapter) (\d+)(?:\.(\d+))?','chapter '+m[0])),numbers)
        body=body.replace('chapters '+numbers,replacements).replace('Chapters '+numbers,replacements)
    return re.sub(r'\b([Cc]hapter|[Ss]ection) (\d+)(?:\.(\d+))?',link,body)

meta(root,'Semester IV',['index','mat212'])
page(root/'index','Semester IV','Study linear algebra in Semester IV.',f'[MAT212: Linear Algebra]({base})')
meta(course,'MAT212: Linear Algebra',['index',*topics[1:],'resources'])
page(course/'index','Course Overview','Solve linear systems and use matrices to describe how vectors change.',f"""## MAT212 Linear Algebra

Start with two equations in two unknowns. The same elimination you use to find their solution tells you which vectors you can reach, what a transformation loses and when you can undo it.

<CourseChapterIndex course="MAT212" base="{base}" />

## Assessment

Use Review for flashcards and short quizzes. Practice has method questions and exam-style problems with worked solutions and marks where supplied.""")
page(course/'resources','Course Resources','Find the two sets of notes and the practice material.',f"""The topic pages bring together the student's own *Concepts* and *Methods* notes. Start with [solving systems]({topic(1)}) to see how the two fit together.

The cards, quizzes, drawings and practice problems come from the same study collection, supplied for this course on 29 December 2026. The exam-style problems are for practice.""")
questions="""Why can you set the two expressions for y equal?|Which multiple removes the first unknown?|Why start back substitution in the last row?|Which unknown can you choose freely?|How can the last row rule out every solution?|How can three points fix the coefficients of a curve?|How can changing one number move the crossing point?|Which value makes the next division unsafe?|Can a system have either one solution or none, but never a whole line of solutions?|Which value of k needs its own calculation?|What changes when every right side is zero?|Can there be a solution besides zero?|When does a parameter allow a nonzero solution?|How many pivots would force the zero solution?|Which terms can appear in a linear equation?|What do the columns of the augmented matrix represent?|How far do you need to go to read off the answers?|Which pivots decide the number of solutions?|How do points turn into equations for a polynomial?|How can you solve for several right sides at once?
How do you check a proposed solution in one multiplication?|Which row meets which column in a product?|What changes when you reverse the factors?|How can two nonzero matrices multiply to zero?|Which order does a word problem require?|Which entries can you add together?|How do you get the size and entries of a product?|When does a matrix have a square and a cube?|How do you prove a rule for every positive power?
Can you divide both sides of a system by a matrix?|How do row operations undo a matrix?|Which number goes under the inverse formula?|In which order do you undo two operations?|Can you check an inverse by multiplying back?|How do you decide whether an inverse exists?|Where do the signs and transpose enter the adjugate?|On which side should you multiply by the inverse?
How does the area change when the columns move?|How do you get a smaller determinant from one entry?|Which diagonals do you subtract?|Which column do you replace to solve for y?|Which expansion saves the most work?|Where does the minus sign in ad − bc come from?|How do you use a row of zeros to shorten the calculation?|Which values of the letter make the matrix singular?|Do three different methods give the same value?|How do you find all nine cofactors?|How does the size of A affect the determinant of its adjugate?
How do you read a system down its columns?|How do you add arrows and scale their entries?|How can a dot product tell you where a right angle is?
How can a polynomial be written as a list?|Which operations keep you inside the set?|How many independent vectors describe this subspace?|What do the ten rules have in common?|What single example can rule out a subspace?
Can you make the target from the given columns?|How do you read spanning vectors from free parameters?|Which right sides can a linear combination reach?|How do you check spanning with polynomial coefficients?
Can you remove a vector without losing any combinations?|Which values of k make one column redundant?|What does a nonzero solution of the homogeneous system prove?|How do you check independence without drawing arrows?
How do you keep just enough vectors to span the space?|What is the difference between finding a basis and giving coordinates?|Why must a basis both span and be independent?|How do you extend an independent list?
Which inputs disappear when you multiply by A?|Which original columns form a basis?|How do the pivot and free columns divide up the unknowns?|Can you recover all three spaces from one reduction?|Which operations preserve the row space?|How can you check the dimension of the null space?
What does a matrix do to a grid?|What can you learn from the images of two inputs?|Which rules preserve addition and scaling?|How can you recover T from two known outputs?
Which inputs go to zero and which outputs can you reach?|Can you decide whether the rule is one-to-one or onto?|How do you solve for every input that goes to zero?|How do the dimensions of the kernel and range fit together?
Where do you put the images of the standard basis vectors?|How do you recover an input from its output?|How do two given inputs determine the matrix?|Which way does the change of coordinates go?
Which arrows stay on their original line?|How can you find a scale factor without knowing the vector?|What happens when two roots coincide?|Why does the characteristic equation have to be zero?|How many independent eigenvectors come from a repeated root?|How do the coefficients relate to the trace and determinant?
How does changing coordinates simplify a power?|When do you have enough eigenvectors to change basis?|What stays the same when you change the basis?|How do you use the diagonal matrix to compute a high power?""".splitlines()
origins={}
index=[]
used=set()
for chapter in kit['chapters']:
    n=chapter['n']
    title=chapter['title'][0].upper()+chapter['title'][1:]
    dest=course/topics[n]
    meta(dest,title,['index','notes','review','questions'])
    method=next((src/'methods').glob(f'{n:02}*')).read_text()
    goals=[l[2].upper()+l[3:] for l in method.split('<hr')[0].splitlines() if l.startswith('- ')]
    if n==5:
        goals.append('Use the dot product for lengths, angles, projections and distances')
    desc=method.splitlines()[2].split('. ')[0]+'.'
    index.append(dict(slug=topics[n],title=title,description=desc.replace('**','')))
    prereq='Nothing beyond the start of the course' if n==1 else kit['chapters'][n-2]['title']
    overview=desc+' '+method.splitlines()[2].partition('. ')[2].replace('This chapter','This topic')+'\n\n'+items('LearningObjectives',goals[:6])+'\n\n'+items('Prerequisites',[prereq])+'\n\n## Pages in this topic\n\n| Page | Question |\n| --- | --- |'
    slugs=[]
    for j,(book,path,outcomes,group) in enumerate(lessons[n],1):
        heads=[h for h,raw,r in group if raw]
        name=heads[0]
        if name in ['Questions to try','What the question is asking for']:
            name+=' · '+path.stem[3:].replace('-',' ')
        slug=f'{j:02}-'+re.sub('[^a-z0-9]+','-',name.lower()).strip('-')
        slugs.append(slug)
        url=topic(n)+'/notes/'+slug
        question=questions[n-1].split('|')[j-1]
        overview+=f'\n| [{name}]({url}) | '+inline(question).replace('|',r'\|')+' |'
        terms=set(re.findall('[a-z]{4,}',' '.join(heads).lower()))
        ranked=sorted(outcomes,key=lambda s:-len(terms.intersection(re.findall('[a-z]{4,}',s.lower()))))
        if (n,j)==(1,1):
            ranked=['Graph two equations and read their common point','Make one unknown the subject and substitute into the other equation','Check the pair in both original equations']
        if (n,j)==(3,2):
            ranked=['Check a proposed inverse by multiplying','Solve a system by multiplying on the left','Find the inverse by reducing the augmented matrix']
        if n==5 and j==3:
            ranked=['Use a dot product to test for a right angle','Find a unit vector and a projection','Write the equation of a plane and find the distance to it']
        body=items('LearningObjectives',ranked[:max(3,min(len(ranked),5) if j==1 else 3)])
        for h,raw,r in group:
            if raw:
                body+='\n\n## '+h
                anchor=re.sub(r'[^\w -]','',h.lower()).replace(' ','-')
                ledger.append(f'| {path.relative_to(src)} · {raw} | [{h}]({url}#{anchor}) | Converted |')
            body+='\n\n'+render(r.splitlines())
            if h in clips and h not in used and (h!='Coordinates' or n==9):
                used.add(h)
                if clips[h]=='projection':
                    body+='\n\n### Projection onto a line\n\nFor a nonzero direction $u$, write the closest point to $v$ as $tu$. The gap is perpendicular to the line, so $(v-tu)\\cdot u=0$. Solving gives $t=(v\\cdot u)/(u\\cdot u)$. For $v=(3,2)$ and $u=(1,0)$, the point is $(3,0)$.'
                body+=f'\n\n<MathClip name="{clips[h]}" />'
        body+='\n\n'+footer(n,group)
        origins[dest/'notes'/(slug+'.mdx')]=book
        page(dest/'notes'/slug,('Concepts' if book=='concepts' else 'Methods')+' · '+name,f'{chapter["title"]}: {", ".join(heads)}.',body)
    meta(dest/'notes','Notes',slugs)
    overview+=f'\n| [Review]({topic(n)}/review) | Can you explain the ideas and spot a wrong answer? |\n| [Practice]({topic(n)}/questions) | Can you solve a full problem and check the result? |'
    origins[dest/'index.mdx']='methods'
    page(dest/'index',title,desc,overview)
    assessment(n)
for file,book in origins.items():
    save(file,references(file.read_text(),book))
component=Path('components/learning/course-chapter-index.tsx')
source=component.read_text()
source=re.sub(r'  MAT212: \[\n.*?\n  \],\n','',source,flags=re.S)
if '  MAT212: [' not in source:
    entries='  MAT212: [\n'+''.join('    '+dumps(row)+',\n' for row in index)+'  ],\n'
    save(component,source.replace('  COM141: [',entries+'  COM141: ['))
save(Path('content/figure-data/mat212.json'),figures)
save(Path('docs/plans/mat212-migration.md'),'\n'.join(ledger))
print(len(ledger)-4,len(figures),clips.keys()-used)

