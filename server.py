#!/usr/bin/env python3
"""Host a KLASH game on the home network: serves the app and keeps the shared party.

    python3 server.py [--port 8000] [--new]

Players open the printed address (or "Join game" in the installed app). The party lives in
session.json; --new starts from an empty one. The game master can send characters to the
bench (bench.json, kept across games) with gm.py; players can bring their own back.
"""
import argparse
import json
import socket
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STORE = ROOT / 'session.json'
BENCH = ROOT / 'bench.json'
ROLLS_KEPT = 30

state = {'pcs': {}, 'rolls': []}  # what every phone sees: the party at the table
bench = {}  # characters off the table, kept for later
changed = threading.Condition()
version = 0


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
        super().end_headers()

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


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--port', type=int, default=8000)
    ap.add_argument('--new', action='store_true', help='start from an empty party')
    args = ap.parse_args()
    if STORE.exists() and not args.new:
        state.update(json.loads(STORE.read_text()))
    if BENCH.exists():
        bench.update(json.loads(BENCH.read_text()))
    server = ThreadingHTTPServer(('0.0.0.0', args.port), partial(Handler, directory=str(ROOT)))
    server.daemon_threads = True
    host = socket.gethostname()
    print(f'KLASH game on the home network ({len(state["pcs"])} at the table, {len(bench)} on the bench). Players open:')
    print(f'  http://{lan_ip()}:{args.port}')
    if host.endswith('.local'):
        print(f'  http://{host}:{args.port}')
    print('Ctrl+C to stop.', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
