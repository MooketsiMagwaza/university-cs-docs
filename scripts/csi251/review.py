lines=Path('scripts/csi251/cards.txt').read_text().strip().split('\n\n')[i].splitlines()
goals=lines[0].split('|')
cards=[]
quiz=[]
for r,line in enumerate(lines[1:]):
 q,x,a,u,y,b=line.split('|')
 for side,(prompt,answer,reason,other) in enumerate([(q,x,a,b),(u,y,b,a)]):
  cards.append(dict(front=prompt,back=answer+'. '+reason))
  third,hint=Path('scripts/csi251/choices.txt').read_text().splitlines()[8*i+r].split('|')
  idx=(2*r+side)%3
  pairs=[(y if not side else x,other),(third,hint)]
  pairs.insert(idx,(answer,reason))
  quiz.append(dict(id=f'case-{r+1}-{side+1}',question=prompt,options=[v for v,_ in pairs],correctIndex=idx,explanation=reason,optionFeedback=[v for _,v in pairs],group=goals[r*3//8],level='foundation' if r<3 else 'developing'))
for j,name in enumerate(names):
 subset=cards[j*16//len(names):(j+1)*16//len(names)]
 goals.append([subset[0]['front']]+[[c['front'],c['back']] for c in subset[:4]])
quizpath=base+'/'+d+'/review'
save(Path('content/quiz-data')/(quizpath+'.json'),json.dumps(dict(quizzes=dict(review=dict(title=t,questions=quiz[::2]+quiz[1::2]))),ensure_ascii=False,indent=2))
q,a,m=practice[0]
page(p/'review','Review',goals[2]+'.',f"""## Flashcards

<FlashcardDeck cards={{{J(cards)}}} />

## Quiz

<QuizRef src="{quizpath}" id="review" />

## Decoding the questions

Read the command first. Circle the values and units it gives you. Then decide what your last line needs to show.

<CommandWords />

<DecodeQuestion title="{t}" source="Chapter practice" question={{{J(plain(q))}}} plain={{{J(goals[0]+'.')}}}>

{convert(a)}

</DecodeQuestion>""")
