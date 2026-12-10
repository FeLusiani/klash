#!/usr/bin/env python3
"""Game master's hand on a running KLASH game (server.py). Changes show on every phone at once.

    gm.py                               the party at a glance
    gm.py bench                         who waits off the table
    gm.py seat <pc>                     bring someone from the bench to the table
    gm.py unseat <pc>                   send someone from the table to the bench
    gm.py show <pc>                     one full sheet, as JSON
    gm.py set <pc> hp-=3 wounds+=1      change fields: = += -= (dotted paths: abilities.STR=2)
    gm.py set <pc> 'small+=Silver ring' lists take += and -=
    gm.py item <pc> <name> [slots]      put an item in the first free slots
    gm.py drop <pc> <item name>         remove an item
    gm.py put <pc> < sheet.json         replace a whole sheet
    gm.py say <text>                    a line on the table feed
    gm.py rolls                         the table feed

<pc> is the start of a name, any case. The game is at $KLASH_URL (default http://localhost:8000).
A game with a password: gm.py reads it from the .password file server.py leaves, or $KLASH_KEY.
The bench outlives the game: characters there can be seated again in any later game.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import uuid

URL = os.environ.get('KLASH_URL', 'http://localhost:8000').rstrip('/')
KEY_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.password')
KEY = os.environ.get('KLASH_KEY') or (open(KEY_FILE).read().strip() if os.path.exists(KEY_FILE) else '')
SECTIONS = {'hands': 2, 'quick': 2, 'pack': 6}  # as in items.js
WEAPON_SLOTS = {'fast': 1, 'slow': 2, 'bow': 2, 'thrown': 1}
ARMOR_SLOTS = {'light': 1, 'medium': 2, 'heavy': 3}


def call(method, path, body=None):
    req = urllib.request.Request(f'{URL}/api/{path}', method=method,
                                 data=None if body is None else json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json', 'X-Klash-Key': KEY})
    try:
        with urllib.request.urlopen(req, timeout=5) as res:
            return json.load(res)
    except urllib.error.HTTPError as e:
        sys.exit(f'refused: {e.read().decode()}')
    except OSError as e:
        sys.exit(f'no game at {URL} ({e}). Start one with: python3 server.py')


def find(pcs, who):
    hits = [p for p in pcs.values() if p['name'].lower().startswith(who.lower()) or p['id'] == who]
    if len(hits) != 1:
        sys.exit(f'{"no" if not hits else "more than one"} character matches "{who}": {", ".join(p["name"] for p in pcs.values())}')
    return hits[0]


def slots_of(it):
    kind = it.get('kind')
    if kind == 'weapon':
        return WEAPON_SLOTS[it['wtype']]
    if kind == 'armor':
        return ARMOR_SLOTS[it['level']]
    if kind in ('shield', 'spell'):
        return 1
    return max(1, min(3, it.get('slots') or 1))


def find_place(items, n, order=('pack', 'quick', 'hands')):
    for sec in order:
        taken = {it['pos'] + i for it in items if it['sec'] == sec for i in range(slots_of(it))}
        for pos in range(SECTIONS[sec] - n + 1):
            if not taken & set(range(pos, pos + n)):
                return sec, pos
    return None


def line(p):
    a = p['abilities']
    title = f' [{p["title"]}]' if p.get('title') else ''
    title += f' ({p["owner"]})' if p.get('owner') else ''
    md = f' · MD {a["INT"] - p["mdSpent"]}/{a["INT"]}' if a['INT'] else ''
    return (f'{p["name"]}{title}: STR {a["STR"]} DEX {a["DEX"]} INT {a["INT"]} · HP {p["hp"]}/{p["hpMax"]}'
            f' · Wounds {p["wounds"]}/{4 + a["STR"]}{md} · {p["cp"]} cp')


def main():
    args = sys.argv[1:]
    cmd = args[0] if args else 'list'
    if cmd in ('-h', '--help', 'help'):
        return print(__doc__)
    state = call('GET', 'state')
    pcs = state['pcs']
    if cmd == 'list':
        print('\n'.join(line(p) for p in pcs.values()) or 'No one at the table yet.')
    elif cmd == 'bench':
        print('\n'.join(line(p) for p in call('GET', 'bench').values()) or 'The bench is empty.')
    elif cmd in ('seat', 'unseat'):
        pc = find(call('GET', 'bench') if cmd == 'seat' else pcs, args[1])
        call('POST', f'{cmd}/{pc["id"]}')
        print(f'{pc["name"]} {"joins the table" if cmd == "seat" else "goes to the bench"}.')
    elif cmd == 'rolls':
        for r in state['rolls']:
            print(f'{time.strftime("%H:%M", time.localtime(r["t"] / 1000))} {r["who"]}: {r["title"]} {r["text"]}'.rstrip())
    elif cmd == 'say':
        call('POST', 'roll', {'id': str(uuid.uuid4()), 'who': 'GM', 'title': ' '.join(args[1:])})
    elif cmd == 'show':
        pc = find(pcs, args[1])
        print(json.dumps({k: v for k, v in pc.items() if k != 'log'}, indent=1, ensure_ascii=False))
    elif cmd == 'set':
        pc = find(pcs, args[1])
        ops = []
        for a in args[2:]:
            m = re.fullmatch(r'([\w.]+)([+-]?=)(.*)', a, re.S)
            if not m:
                sys.exit(f'not a change: {a}')
            try:
                value = json.loads(m[3])
            except ValueError:
                value = m[3]
            ops.append([m[1], m[2], value])
        call('PATCH', f'pc/{pc["id"]}', ops)
        print(line(find(call('GET', 'state')['pcs'], pc['id'])))
    elif cmd == 'item':
        pc = find(pcs, args[1])
        n = int(args[3]) if len(args) > 3 else 1
        place = find_place(pc['items'], n)
        if not place:
            sys.exit(f'{pc["name"]} has no room for {n} slot(s).')
        item = {'id': str(uuid.uuid4()), 'kind': 'item', 'name': args[2], 'slots': n, 'note': '', 'sec': place[0], 'pos': place[1]}
        call('PATCH', f'pc/{pc["id"]}', [['items', '+=', item]])
        print(f'{pc["name"]}: {args[2]} in {place[0]}.')
    elif cmd == 'drop':
        pc = find(pcs, args[1])
        hits = [it for it in pc['items'] if it['name'].lower().startswith(args[2].lower())]
        if len(hits) != 1:
            sys.exit(f'{"no" if not hits else "more than one"} item matches "{args[2]}": {", ".join(it["name"] for it in pc["items"])}')
        call('PATCH', f'pc/{pc["id"]}', [['items', '-=', hits[0]]])
        print(f'{pc["name"]}: {hits[0]["name"]} gone.')
    elif cmd == 'put':
        pc = find(pcs, args[1])
        new = json.load(sys.stdin)
        new['id'] = pc['id']
        new.setdefault('log', pc.get('log', []))  # `show` leaves the creation log out
        call('PUT', f'pc/{pc["id"]}', new)
        print(line(new))
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main()
