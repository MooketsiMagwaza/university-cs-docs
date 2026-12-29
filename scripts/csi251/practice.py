"""Write the practice questions in practice.json into content/practice-data.
Run it after the conversion scripts: python scripts/csi251/practice.py"""
import json
from pathlib import Path

here = Path(__file__).parent
root = here.parents[1]
for topic, questions in json.loads((here / 'practice.json').read_text(encoding='utf-8')).items():
    file = root / 'content/practice-data/sem4/csi251' / topic / 'questions.json'
    data = json.loads(file.read_text(encoding='utf-8'))
    (group,) = data['groups'].values()
    group['title'] = 'More practice'
    group['questions'] = [
        dict(title=f"Exercise {n} · {q['marks']} marks", prompt=q['prompt'], steps=q['steps'], answer=q['answer'])
        for n, q in enumerate(questions, 1)
    ]
    file.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
