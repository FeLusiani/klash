#!/usr/bin/env python3
"""Host a KLASH game on the home network: serves the app and keeps the shared party.

    python3 server.py [--port 8000] [--session FILE] [--new] [--password WORD] [--public]

Players open the printed address (or "Join game" in the installed app). The party lives in
session.json (or the --session file); --new starts from an empty one. The game master can send characters to the
bench (bench.json, kept across games) with gm.py; players can bring their own back.

--public opens the game to the internet through a Cloudflare quick tunnel (needs cloudflared)
and always sets a password: the printed links carry it, anyone else is asked for it.
"""
import argparse
import json
import re
import secrets
import shutil
import signal
import socket
import subprocess
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote

ROOT = Path(__file__).resolve().parent
STORE = ROOT / 'session.json'
BENCH = ROOT / 'bench.json'
KEY_FILE = ROOT / '.password'  # for gm.py; dotfiles are never served
COOKIE = 'klash_key'
ROLLS_KEPT = 30

state = {'pcs': {}, 'rolls': []}  # what every phone sees: the party at the table
bench = {}  # characters off the table, kept for later
changed = threading.Condition()
version = 0
password = ''  # empty: anyone who reaches the server plays


def commit():
    """Call with `changed` held: save, and wake every listening client."""
    global version
    version += 1
    STORE.write_text(json.dumps(state))
    BENCH.write_text(json.dumps(bench))
    changed.notify_all()


def walk(obj, path):
    """Follow a dotted path ('abilities.STR') to its parent container and last key."""
    *parents, last = path.split('.')
    for k in parents:
        obj = obj[int(k)] if isinstance(obj, list) else obj[k]
    return obj, (int(last) if isinstance(obj, list) else last)


def apply(pc, ops):
    """ops: [[path, op, value]] with op '=', '+=' or '-='. Lists take += (append) and -= (remove)."""
    for path, op, value in ops:
        obj, key = walk(pc, path)
        if op == '=':
            obj[key] = value
        elif isinstance(obj[key], list):
            obj[key].append(value) if op == '+=' else obj[key].remove(value)
        else:
            obj[key] += value if op == '+=' else -value


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        if password and self.knows():  # a link with ?key= is remembered in a cookie
            self.send_header('Set-Cookie', f'{COOKIE}={quote(password)}; Path=/; Max-Age=2592000; SameSite=Lax')
        super().end_headers()

    def knows(self):
        """Whether the request carries the password: in ?key=, the X-Klash-Key header, or the cookie."""
        given = parse_qs(self.path.partition('?')[2]).get('key', [])
        given.append(self.headers.get('X-Klash-Key', ''))
        m = re.search(rf'(?:^|;\s*){COOKIE}=([^;]*)', self.headers.get('Cookie', ''))
        given.append(unquote(m[1]) if m else '')
        return any(secrets.compare_digest(g.encode(), password.encode()) for g in given)

    def allowed(self):
        """The app itself is public; the game behind /api/ needs the password, if there is one."""
        if not password or not self.path.startswith('/api/') or self.knows():
            return True
        self.reply(401, {'error': 'password'})
        return False

    def reply(self, code, body=None):
        data = json.dumps(body).encode() if body is not None else b''
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        if n > 1_000_000:
            raise ValueError('too large')
        return json.loads(self.rfile.read(n)) if n else None

    def do_GET(self):
        if not self.allowed():
            return
        path = self.path.split('?')[0]
        if path == '/api/state':
            with changed:
                return self.reply(200, state)
        if path == '/api/bench':
            with changed:
                return self.reply(200, bench)
        if path == '/api/events':
            return self.events()
        # the app only: no dotfiles, no session store
        if any(part.startswith('.') for part in path.split('/')) or path in ('/session.json', '/bench.json'):
            return self.reply(404, {'error': 'not found'})
        super().do_GET()

    def events(self):
        """Server-sent events: the whole state, now and after every change."""
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Connection', 'close')
        self.end_headers()
        self.close_connection = True
        seen = -1
        try:
            while True:
                with changed:
                    if seen == version:
                        changed.wait(timeout=15)
                    fresh = seen != version
                    seen = version
                    data = json.dumps(state)
                self.wfile.write(f'data: {data}\n\n'.encode() if fresh else b': keepalive\n\n')
                self.wfile.flush()
        except OSError:
            pass  # the client left

    def do_PUT(self):
        self.write('PUT')

    def do_PATCH(self):
        self.write('PATCH')

    def do_POST(self):
        self.write('POST')

    def write(self, method):
        if not self.allowed():
            return
        parts = self.path.split('?')[0].strip('/').split('/')
        try:
            data = self.body()
            with changed:
                if parts == ['api', 'roll'] and method == 'POST':
                    roll = {'id': str(data['id']), 't': int(time.time() * 1000), 'who': str(data['who']),
                            'title': str(data.get('title', '')), 'text': str(data.get('text', ''))}
                    state['rolls'] = (state['rolls'] + [roll])[-ROLLS_KEPT:]
                elif parts[:2] in (['api', 'seat'], ['api', 'unseat']) and len(parts) == 3 and method == 'POST':
                    pid = parts[2]
                    if parts[1] == 'seat':
                        state['pcs'][pid] = bench.pop(pid)
                    else:
                        bench[pid] = state['pcs'].pop(pid)
                elif parts[:2] == ['api', 'pc'] and len(parts) == 3:
                    pid = parts[2]
                    if method == 'PUT':
                        if not isinstance(data, dict) or data.get('id') != pid:
                            raise ValueError('id mismatch')
                        if pid in bench:
                            raise ValueError('on the bench: seat it first')
                        state['pcs'][pid] = data
                    elif method == 'PATCH':
                        pc = json.loads(json.dumps(state['pcs'][pid]))  # all the changes or none
                        apply(pc, data)
                        state['pcs'][pid] = pc
                    else:
                        return self.reply(405, {'error': 'method'})
                else:
                    return self.reply(404, {'error': 'not found'})
                commit()
            self.reply(200, {'ok': True})
        except (KeyError, IndexError, ValueError, TypeError) as e:
            self.reply(400, {'error': f'{type(e).__name__}: {e}'})


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('10.255.255.255', 1))  # nothing is sent: this only picks the outgoing interface
        return s.getsockname()[0]
    except OSError:
        return '127.0.0.1'
    finally:
        s.close()


def tunnel(port):
    """Start a Cloudflare quick tunnel to this server; return the process and its public address."""
    proc = subprocess.Popen(['cloudflared', 'tunnel', '--no-autoupdate', '--url', f'http://localhost:{port}'],
                            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    for line in proc.stderr:  # cloudflared logs the address on stderr
        m = re.search(r'https://[a-z0-9-]+\.trycloudflare\.com', line)
        if m:
            threading.Thread(target=lambda: [None for _ in proc.stderr], daemon=True).start()  # keep draining
            return proc, m[0]
    raise SystemExit('cloudflared stopped before giving an address.')


def main():
    global password, STORE
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--port', type=int, default=8000)
    ap.add_argument('--session', type=Path, help='keep the party in this file instead of session.json')
    ap.add_argument('--new', action='store_true', help='start from an empty party')
    ap.add_argument('--password', default='', help='players must give it to join (links carry it)')
    ap.add_argument('--public', action='store_true', help='open the game to the internet (cloudflared)')
    args = ap.parse_args()
    if args.public and not shutil.which('cloudflared'):
        raise SystemExit('--public needs cloudflared: brew install cloudflared')
    password = args.password or (secrets.token_urlsafe(6) if args.public else '')
    if password:
        KEY_FILE.write_text(password)
    else:
        KEY_FILE.unlink(missing_ok=True)
    if args.session:
        STORE = args.session.resolve()
    if STORE.exists() and not args.new:
        state.update(json.loads(STORE.read_text()))
    if BENCH.exists():
        bench.update(json.loads(BENCH.read_text()))
    server = ThreadingHTTPServer(('0.0.0.0', args.port), partial(Handler, directory=str(ROOT)))
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    key = f'/?key={quote(password)}' if password else ''
    host = socket.gethostname()
    print(f'KLASH game ({len(state["pcs"])} at the table, {len(bench)} on the bench). Players open:')
    print(f'  http://{lan_ip()}:{args.port}{key}')
    if host.endswith('.local'):
        print(f'  http://{host}:{args.port}{key}')
    proc = None
    signal.signal(signal.SIGTERM, lambda *_: exit())  # a kill closes the tunnel too
    if args.public:
        print('Opening a public tunnel…', flush=True)
        proc, public = tunnel(args.port)
        print(f'  {public}{key}   (from anywhere)')
    if password:
        print(f'Password: {password}')
    print('Ctrl+C to stop.', flush=True)
    try:
        threading.Event().wait()
    except (KeyboardInterrupt, SystemExit):
        pass
    finally:
        if proc:
            proc.terminate()


if __name__ == '__main__':
    main()
