"""Build tasks.json from tasks.txt (Theraply task analysis).

Usage:  python build_tasks.py            (reads tasks.txt, writes tasks.json)
        python build_tasks.py in.txt out.json

tasks.txt holds sections 5.1 to 5.4 (profiles, modules, tasks, detailed
scenarios, priorities) and section 6 (one use-case fiche per task).
Run it again after editing tasks.txt, then reload the page.
"""
import json
import re
import sys

src = sys.argv[1] if len(sys.argv) > 1 else 'tasks.txt'
out = sys.argv[2] if len(sys.argv) > 2 else 'tasks.json'
all_lines = open(src, encoding='utf-8').read().split('\n')

# Section 6 (use-case fiches) is parsed on its own, after the task tree
fiche_start = next(i for i, line in enumerate(all_lines) if line.startswith('6. FICHES'))
lines = all_lines[:fiche_start - 1]
fiche_lines = all_lines[fiche_start + 1:]

tasks = []
by_title = {}  # (profile title, task title) -> task


def add(task):
    task.setdefault('status', 'todo')
    task.setdefault('dependsOn', [])
    tasks.append(task)
    return task


def take_block(i, first):
    """Text after a label, continued on the following indented lines."""
    parts = [first.strip()]
    j = i + 1
    while j < len(lines) and lines[j].startswith('  ') and not lines[j].lstrip().startswith(('|', '-')):
        parts.append(lines[j].strip())
        j += 1
    return ' '.join(parts), j


def split_items(text):
    return [p.strip() for p in text.split(' / ') if p.strip()]


# Short titles for long one-line steps (the full sentence stays in the description)
STEP_TITLES = {
    '5.3.3': ['Accéder au chatbot', 'Décrire sa préoccupation', 'Envoyer le message', 'Analyser la demande',
              'Générer une réponse', 'Afficher la réponse', 'Poursuivre l’échange', 'Déclencher l’orientation'],
    '5.3.4': ['Consulter les notifications', 'Ouvrir les demandes en attente', 'Consulter le rendez-vous',
              'Vérifier la disponibilité', 'Accepter, refuser ou proposer', 'Mettre à jour le statut',
              'Actualiser les disponibilités', 'Notifier le patient', 'Tracer dans l’historique']
}
# 5.3 headings → the task of 5.1 they detail
SCENARIO_TASK = {
    '5.3.1': ('Patient', 'Réserver une séance'),
    '5.3.2': ('Thérapeute', 'Mener une consultation'),
    '5.3.3': ('Patient', 'Interagir avec le chatbot'),
    '5.3.4': ('Thérapeute', 'Gérer les demandes de rendez-vous'),
}

profile = module = None
p_count = 0
i = 0
section = None
scenario_task = None
step_count = 0
priorities = []
dashboards = {}
while i < len(lines):
    line = lines[i]
    m = re.match(r'^5\.1\.(\d) PROFIL (\S+)', line)
    if m:
        p_count += 1
        title = m.group(2).capitalize() if m.group(2) == 'PATIENT' else 'Thérapeute'
        desc = []
        j = i + 1
        while not lines[j].startswith('====='):
            desc.append(lines[j].strip())
            j += 1
        profile = add({'id': f'T{p_count}', 'ref': f'5.1.{m.group(1)}', 'type': 'profil', 'title': title,
                       'description': ' '.join(desc), 'parent': None, 'source': f'§ 5.1.{m.group(1)}, § 5.2'})
        profile['_modules'] = 0
        i = j + 1
        continue

    m = re.match(r'^([A-E])\. (.+?)  \(Module (\d) : (.+)\)$', line)
    if m:
        letter, group, num, name = m.groups()
        module = add({'id': f"{profile['id']}.{num}", 'ref': f'Module {num}', 'type': 'module', 'title': name,
                      'group': f'{letter}. {group}', 'description': '', 'parent': profile['id'],
                      'source': f"§ {profile['ref']} {letter}, § 5.2"})
        module['_tasks'] = 0
        module['_letter'] = letter
        i += 1
        continue

    if module and line.startswith('Objectif :') and section is None:
        module['objective'] = line.split(':', 1)[1].strip()
        i += 1
        continue

    if line.startswith('| '):
        title, desc, freq, prio = [c.strip() for c in line[2:].split(' | ')]
        module['_tasks'] += 1
        task = add({'id': f"{module['id']}.{module['_tasks']}", 'ref': f"{module['_letter']}{module['_tasks']}",
                    'type': 'tache', 'title': title, 'description': desc, 'frequency': freq, 'priority': prio,
                    'parent': module['id'], 'source': f"§ {profile['ref']} {module['_letter']}"})
        by_title[(profile['title'], title)] = task
        i += 1
        continue

    if module and line.startswith('Remarque'):
        parts = [line.split(':', 1)[1].strip()]
        j = i + 1
        while lines[j].strip() and not lines[j].startswith('Module '):
            parts.append(lines[j].strip())
            j += 1
        module['note'] = ' '.join(parts)
        i = j
        continue

    m = re.match(r'^Module \d \(5\.2\.\d\) : (.+)$', line)
    if m:
        parts = [m.group(1)]
        j = i + 1
        while lines[j].strip():
            parts.append(lines[j].strip())
            j += 1
        module['useCases'] = [u.strip().rstrip('.') for u in ' '.join(parts).split(' ; ')]
        i = j
        continue

    # ---- 5.3 detailed scenarios
    m = re.match(r'^(5\.3\.\d) (Patient|Thérapeute) : (.+)$', line)
    if m:
        section = m.group(1)
        scenario_task = by_title[SCENARIO_TASK[section]]
        scenario_task['scenario'] = {'title': m.group(3)}
        scenario_task['source'] += f', § {section}'
        step_count = 0
        i += 1
        continue

    if section and section.startswith('5.3'):
        sc = scenario_task['scenario']
        if line.startswith('Objectif :'):
            text, j = line.split(':', 1)[1].strip(), i + 1
            while not re.match(r'^\d\. ', lines[j]):  # the objective wraps until step 1
                text += ' ' + lines[j].strip()
                j += 1
            sc['objective'] = text
            i = j
            continue
        m = re.match(r'^(\d)\. (.+)$', line)
        if m:
            text, i = take_block(i, m.group(2))
            step_count += 1
            if ' : ' in text and ' / ' in text:
                title, rest = text.split(' : ', 1)
                actions = [a.rstrip('.') + '.' for a in split_items(rest)]
                desc = title + '.'
            else:
                title = STEP_TITLES[section][step_count - 1]
                actions = []
                desc = text
            step = add({'id': f"{scenario_task['id']}.{step_count}", 'ref': f'Étape {step_count}', 'type': 'etape',
                        'title': title, 'description': desc, 'parent': scenario_task['id'],
                        'source': f'§ {section}'})
            if actions:
                step['actions'] = actions
            if step_count > 1:
                step['dependsOn'] = [f"{scenario_task['id']}.{step_count - 1}"]
            continue
        for label, key in (('Préconditions :', 'preconditions'), ('Postconditions :', 'postconditions'),
                           ('Cas alternatifs :', 'alternatives')):
            if line.startswith(label):
                text, i = take_block(i, line[len(label):])
                sc[key] = split_items(text)
                break
        else:
            if line.startswith(('Dans ces situations', 'La plateforme doit')):
                text, j = line.strip(), i + 1
                while lines[j].strip() and not lines[j].startswith(('5.', '====')):
                    text += ' ' + lines[j].strip()
                    j += 1
                sc['note'] = text
                i = j
                continue
            if line.startswith('5.4 '):
                section = '5.4'
            i += 1
        continue

    # ---- 5.4 priorities and dashboards
    if section == '5.4':
        m = re.match(r'^(Critique|Haute|Moyenne|Basse) : (.+?) → (.+)$', line)
        if m:
            priorities.append({'level': m.group(1), 'criterion': m.group(2), 'interface': m.group(3)})
        m = re.match(r'^Tableau de bord (patient|thérapeute) : (.+)$', line)
        if m:
            text, i = take_block(i, m.group(2))
            dashboards[m.group(1)] = [d.strip().rstrip('.') for d in text.split(' ; ')]
            continue
    i += 1

# Module description: its objective, or the name of its group in 5.1
for t in tasks:
    if t['type'] == 'module':
        t['description'] = t.get('objective') or f"Tâches du groupe « {t['group']} »."
    if t['type'] == 'profil':
        t['dashboard'] = dashboards[t['title'].lower()]

# Preconditions written in 5.3 that point to another task (option chosen by the user)
PRECONDITIONS = [
    (('Patient', 'Réserver une séance'), ('Thérapeute', 'Compléter son profil'),
     'Précondition : le thérapeute dispose d’un profil publiable et validé.'),
    (('Patient', 'Réserver une séance'), ('Thérapeute', 'Soumettre ses justificatifs'),
     'Précondition : le thérapeute dispose d’un profil publiable et validé.'),
    (('Patient', 'Réserver une séance'), ('Thérapeute', 'Définir ses disponibilités'),
     'Précondition : un créneau est disponible.'),
    (('Patient', 'Réserver une séance'), ('Patient', 'Se connecter'),
     'Précondition : le patient est authentifié avant la confirmation finale.'),
    (('Thérapeute', 'Mener une consultation'), ('Thérapeute', 'Créer un compte professionnel'),
     'Précondition : le compte professionnel est actif et autorisé à exercer sur la plateforme.'),
    (('Thérapeute', 'Mener une consultation'), ('Patient', 'Réserver une séance'),
     'Précondition : le rendez-vous est confirmé.'),
    (('Thérapeute', 'Gérer les demandes de rendez-vous'), ('Patient', 'Réserver une séance'),
     'Précondition : la demande existe dans le système.'),
]
for source, target, why in PRECONDITIONS:
    a, b = by_title[source], by_title[target]
    a['dependsOn'].append(b['id'])
    a.setdefault('dependsOnReasons', {})[b['id']] = why



def parse_fiches(block):
    """'@@ Profil | Tâche' blocks → {(profil, tâche): fiche}"""
    fiches, current, key = {}, None, None
    for line in block:
        if line.startswith('@@ '):
            profile, title = [x.strip() for x in line[3:].split('|')]
            current = fiches.setdefault((profile, title), {'nominal': [], 'alternatives': [], 'exceptions': []})
            key = None
            continue
        if current is None or not line.strip() or line.startswith('====='):
            continue
        m = re.match(r'^(Nature|Acteur principal|Acteurs secondaires|Préconditions|Postconditions) : (.+)$', line)
        if m:
            label, value = m.groups()
            if label == 'Nature':
                parts = [part.strip() for part in value.split('|')]
                current['nature'] = parts[0]
                current['origin'] = parts[1] if len(parts) > 1 else None
            elif label == 'Acteur principal':
                current['actor'] = value.strip()
            elif label == 'Acteurs secondaires':
                current['secondary'] = [a.strip() for a in value.split(',')]
            else:
                current['preconditions' if label == 'Préconditions' else 'postconditions'] = split_items(value)
            key = None
            continue
        if line.startswith(('Nominal :', 'Alternatifs :', 'Exceptions :')):
            key = {'Nominal': 'nominal', 'Alternatifs': 'alternatives', 'Exceptions': 'exceptions'}[line.split(' :')[0]]
            continue
        m = re.match(r'^(?:\d+\. |- )(.+)$', line)
        if m and key:
            item = m.group(1).strip()
            current[key].append({'text': item} if key == 'nominal' else item)
    return fiches


# Attach one use-case fiche to every task (UML / DDS format)
fiches = parse_fiches(fiche_lines)
by_id = {t['id']: t for t in tasks}
for t in tasks:
    if t['type'] != 'tache':
        continue
    profile = by_id[by_id[t['parent']]['parent']]['title']
    fiche = fiches.get((profile, t['title']))
    assert fiche, f'missing fiche for {profile} | {t["title"]}'
    uc = {'code': f"UC-{profile[0]}-{t['ref']}", 'nature': fiche['nature']}
    sc = t.pop('scenario', None)
    if fiche['nature'] == 'concret':
        uc.update({'origin': fiche['origin'], 'actor': fiche.get('actor'), 'secondary': fiche.get('secondary', []),
                   'alternatives': fiche['alternatives'], 'exceptions': fiche['exceptions']})
        if fiche['origin'] == 'document':
            # Pre / post / steps come from section 5.3; the fiche only sorts the alternatives
            steps = [step for step in tasks if step['parent'] == t['id']]
            uc.update({'objective': sc.get('objective'), 'note': sc.get('note'),
                       'preconditions': sc.get('preconditions', []), 'postconditions': sc.get('postconditions', []),
                       'nominal': [{'text': step['title'] + '.' if step.get('actions') else step['description'],
                                    'actions': step.get('actions', [])} for step in steps]})
        else:
            uc.update({'preconditions': fiche.get('preconditions', []),
                       'postconditions': fiche.get('postconditions', []), 'nominal': fiche['nominal']})
        assert uc['nominal'] and uc['preconditions'] and uc['postconditions'], uc['code']
    t['usecase'] = uc

for t in tasks:
    for k in [k for k in t if k.startswith('_')]:
        del t[k]

# Checks: unique ids, references exist, no cycles
ids = {t['id'] for t in tasks}
assert len(ids) == len(tasks)
for t in tasks:
    assert t['parent'] is None or t['parent'] in ids
    assert all(d in ids for d in t['dependsOn'])
graph = {t['id']: t['dependsOn'] for t in tasks}
state = {}


def visit(n):
    assert state.get(n) != 1, 'cycle at ' + n
    if state.get(n) == 2:
        return
    state[n] = 1
    for d in graph[n]:
        visit(d)
    state[n] = 2


for n in graph:
    visit(n)

data = {
    'project': {'name': 'Theraply', 'tagline': 'Votre paix, notre priorité.',
                'source': 'Analyse des tâches et décomposition par profil utilisateur (section 5)'},
    'priorities': priorities,
    'tasks': tasks,
}
with open(out, 'w', encoding='utf-8', newline='\n') as f:
    json.dump(data, f, ensure_ascii=False, indent=2)
    f.write('\n')

count = lambda kind: sum(1 for t in tasks if t['type'] == kind)
print('profils', count('profil'), 'modules', count('module'), 'taches', count('tache'), 'etapes', count('etape'),
      'dependances', sum(len(t['dependsOn']) for t in tasks), 'priorites', len(priorities),
      'fiches concretes', sum(1 for t in tasks if t.get('usecase', {}).get('nature') == 'concret'),
      'abstraites', sum(1 for t in tasks if t.get('usecase', {}).get('nature') == 'abstrait'),
      'issues du document', sum(1 for t in tasks if t.get('usecase', {}).get('origin') == 'document'))
