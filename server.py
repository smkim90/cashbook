#!/usr/bin/env python3
"""가계부 서버 (파이썬 기본 기능만 사용, 따로 설치할 것 없음)

하는 일
  1. 화면 파일(index.html, style.css, *.js)을 내려준다.
  2. 가계부 데이터를 파일에 저장한다.
  3. 로그인을 확인한다. 비밀번호 + 인증 앱 6자리(TOTP) 둘 다 맞아야 한다. 한 번 로그인하면 12시간.

실행
  python3 server.py                      # http://127.0.0.1:4173, 데이터는 ./data
  python3 server.py --host 0.0.0.0       # 다른 컴퓨터에서도 접속 (반드시 앞단에 HTTPS를 둘 것)
  python3 server.py --port 8080 --data /어딘가/data

처음 한 번 (둘 다 서버 컴퓨터의 터미널에서만 한다. 화면에서 정하거나 보는 길은 없다)
  python3 server.py --set-password       # 비밀번호 정하기 · 바꾸기 (해시만 저장한다. 바꾸면 모든 로그인이 끊긴다)
  python3 server.py --show-key           # 인증 앱에 넣을 키 보기
  python3 server.py --new-key            # 키를 새로 만들기 (이전 키와 모든 로그인이 끊긴다)
  python3 server.py --hash-password      # Firebase 용: 비밀번호 해시만 출력 (Secret Manager 에 넣는다)

데이터 폴더 (이 폴더만 복사하면 통째로 백업·이사가 된다)
  cashbook.json   현재 데이터 { rev, data: { cats, methods, accounts, entries } }
  history.jsonl   모든 변경 기록. 한 줄에 한 묶음(tx). 지우지 않고 뒤에 덧붙이기만 한다.
                  rev = 마지막 묶음 번호. 이 파일을 처음부터 재생하면 cashbook.json이 그대로 나온다.
  auth.json       인증 앱과 나눠 가진 키(처음 실행할 때 서버가 만든다)와 비밀번호 해시. 이 파일 밖으로는 나가지 않는다.
  sessions.json   로그인 상태 (12시간)
"""
import argparse
import base64
import copy
import gzip
import hashlib
import hmac
import json
import os
import re
import secrets
import struct
import threading
import time
from collections import deque
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent
# 내려줘도 되는 파일만 적는다. 여기 없는 것(데이터 폴더, 이 파일 등)은 주소로 열 수 없다.
STATIC = {
    '/': 'index.html',
    '/index.html': 'index.html',
    '/style.css': 'style.css',
    '/app.js': 'app.js',
    '/history.js': 'history.js',
    '/auth.js': 'auth.js',
    '/store.js': 'store.js',
}
MIME = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8'}
COLS = ('cats', 'methods', 'accounts', 'entries', 'fixeds', 'fgroups', 'budgets')
SESSION_SEC = 12 * 60 * 60
TOTP_STEP = 30
MAX_BODY = 64 * 1024 * 1024
LOOPBACK = ('127.0.0.1', '::1', '::ffff:127.0.0.1')


def dumps(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'))


def write_atomic(path, text):
    """다 쓴 뒤에 이름을 바꿔 끼운다. 쓰는 도중 꺼져도 원래 파일은 멀쩡하다."""
    tmp = path.with_name(path.name + '.tmp')
    with open(tmp, 'w', encoding='utf-8', errors='surrogatepass') as f:
        f.write(text)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def read_json(path, fallback):
    try:
        with open(path, encoding='utf-8', errors='surrogatepass') as f:
            return json.load(f)
    except FileNotFoundError:
        return fallback


def now_iso():
    t = datetime.now(timezone.utc)
    return t.strftime('%Y-%m-%dT%H:%M:%S.') + '%03dZ' % (t.microsecond // 1000)


class BadRequest(Exception):
    pass


# ---------- 변경 적용 (history.js의 apply와 똑같이 동작해야 한다) ----------
def apply_changes(state, changes):
    for ch in changes:
        c, op = ch['c'], ch['op']
        arr = state.setdefault(c, [])
        if op == 'order':
            by_id = {x['id']: x for x in arr}
            listed = set(ch['after'])
            state[c] = [by_id[i] for i in ch['after'] if i in by_id] + [x for x in arr if x['id'] not in listed]
            continue
        at = next((i for i, x in enumerate(arr) if x['id'] == ch['id']), -1)
        if op == 'create':
            if at >= 0:
                arr.pop(at)
            arr.insert(min(ch['index'], len(arr)), copy.deepcopy(ch['after']))
        elif op == 'update':
            if at >= 0:
                arr[at] = copy.deepcopy(ch['after'])
        elif op == 'delete':
            if at >= 0:
                arr.pop(at)
    return state


def clean_tx(tx):
    """받은 묶음이 약속한 모양인지 확인하고, 아는 항목만 남긴다."""
    if not isinstance(tx, dict):
        raise BadRequest('tx')
    changes = tx.get('changes')
    if not isinstance(changes, list) or not changes:
        raise BadRequest('changes')
    for ch in changes:
        if not isinstance(ch, dict) or ch.get('c') not in COLS:
            raise BadRequest('change')
        op = ch.get('op')
        if op == 'order':
            if not isinstance(ch.get('after'), list) or not all(isinstance(i, str) for i in ch['after']):
                raise BadRequest('order')
            continue
        if op not in ('create', 'update', 'delete') or not isinstance(ch.get('id'), str):
            raise BadRequest('op')
        if op in ('create', 'update'):
            after = ch.get('after')
            if not isinstance(after, dict) or after.get('id') != ch['id']:
                raise BadRequest('after')
        if op == 'create' and (type(ch.get('index')) is not int or ch['index'] < 0):
            raise BadRequest('index')
    out = {'label': str(tx.get('label') or '변경')[:200]}
    if tx.get('base') is True:
        out['base'] = True
    for k in ('undo', 'redo'):
        if type(tx.get(k)) is int:
            out[k] = tx[k]
    out['changes'] = changes
    return out


def empty_state():
    return {c: [] for c in COLS}


class Store:
    """데이터와 변경 기록. 기록(history.jsonl)을 먼저 쓰고 데이터(cashbook.json)를 쓴다."""

    def __init__(self, folder):
        self.lock = threading.Lock()
        self.data_file = folder / 'cashbook.json'
        self.hist_file = folder / 'history.jsonl'
        self._repair_tail()
        saved = read_json(self.data_file, None) or {}
        self.rev = saved.get('rev', 0)
        self.data = {**empty_state(), **(saved.get('data') or {})}
        # 기록은 썼는데 데이터를 쓰기 전에 꺼졌다면, 뒤처진 만큼 기록을 다시 적용해 맞춘다
        behind = [tx for tx in self._read_history() if tx['seq'] > self.rev]
        if behind:
            for tx in behind:
                apply_changes(self.data, tx['changes'])
                self.rev = tx['seq']
            self._write_data()

    def _repair_tail(self):
        """쓰다 만 마지막 줄이 있으면 잘라 낸다."""
        if not self.hist_file.exists():
            return
        raw = self.hist_file.read_bytes()
        if raw and not raw.endswith(b'\n'):
            self.hist_file.write_bytes(raw[:raw.rfind(b'\n') + 1])

    def _history_lines(self):
        if not self.hist_file.exists():
            return []
        with open(self.hist_file, encoding='utf-8', errors='surrogatepass') as f:
            return [line.rstrip('\n') for line in f if line.strip()]

    def _read_history(self):
        return [json.loads(line) for line in self._history_lines()]

    def _append_history(self, records):
        with open(self.hist_file, 'a', encoding='utf-8', errors='surrogatepass') as f:
            for rec in records:
                f.write(dumps(rec) + '\n')
            f.flush()
            os.fsync(f.fileno())

    def _write_data(self):
        write_atomic(self.data_file, dumps({'rev': self.rev, 'data': self.data}))

    def counts(self):
        return {c: len(self.data[c]) for c in COLS}

    def state_json(self):
        with self.lock:
            return dumps({'rev': self.rev, 'data': self.data})

    def history_json(self):
        with self.lock:
            return '{"txs":[' + ','.join(self._history_lines()) + ']}'

    def commit(self, rev, tx):
        """rev는 보내는 쪽이 알고 있던 번호. 그 사이 다른 곳에서 바뀌었으면 받지 않는다."""
        tx = clean_tx(tx)
        with self.lock:
            if rev != self.rev:
                return None
            data = apply_changes(copy.deepcopy(self.data), tx['changes'])
            seq = self.rev + 1
            self._append_history([{'seq': seq, 'at': now_iso(), **tx}])
            self.data, self.rev = data, seq
            self._write_data()
            return {'rev': self.rev, 'counts': self.counts()}

    def import_history(self, txs):
        """비어 있을 때만: 브라우저에 있던 변경 기록을 통째로 받아 재생한다."""
        if not isinstance(txs, list) or not txs:
            raise BadRequest('txs')
        records, last = [], 0
        for tx in txs:
            seq = tx.get('seq') if isinstance(tx, dict) else None
            if type(seq) is not int or seq <= last:
                raise BadRequest('seq')
            last = seq
            at = tx.get('at') if isinstance(tx.get('at'), str) else now_iso()
            records.append({'seq': seq, 'at': at[:40], **clean_tx(tx)})
        with self.lock:
            if self.rev != 0 or self._history_lines():
                return None
            data = empty_state()
            for rec in records:
                apply_changes(data, rec['changes'])
            self._append_history(records)
            self.data, self.rev = data, last
            self._write_data()
            return {'rev': self.rev, 'counts': self.counts()}


# ---------- 로그인 ----------
def totp(secret, counter):
    key = base64.b32decode(secret + '=' * (-len(secret) % 8))
    h = hmac.new(key, struct.pack('>Q', counter), hashlib.sha1).digest()
    o = h[19] & 15
    return '%06d' % ((struct.unpack('>I', h[o:o + 4])[0] & 0x7FFFFFFF) % 1000000)


def matching_counter(secret, code, now=None):
    """맞으면 그 번호가 속한 30초 구간 번호를, 틀리면 None. 시계 오차를 감안해 앞뒤 한 구간까지 본다."""
    if not isinstance(code, str) or not re.fullmatch(r'\d{6}', code):
        return None
    base = int((time.time() if now is None else now) // TOTP_STEP)
    for d in (0, -1, 1):
        if hmac.compare_digest(totp(secret, base + d), code):
            return base + d
    return None


# 비밀번호는 그대로 저장하지 않고 PBKDF2-SHA256 해시로만 둔다: pbkdf2_sha256$<반복 횟수>$<소금>$<해시>
PW_ITER = 600000
PW_MIN = 8
PW_MAX = 256
_b64 = lambda b: base64.urlsafe_b64encode(b).decode().rstrip('=')
_unb64 = lambda s: base64.urlsafe_b64decode(s + '=' * (-len(s) % 4))


def hash_password(pw, iterations=PW_ITER):
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac('sha256', pw.encode('utf-8'), salt, iterations)
    return f'pbkdf2_sha256${iterations}${_b64(salt)}${_b64(dk)}'


def valid_pw_hash(stored):
    m = isinstance(stored, str) and re.fullmatch(r'pbkdf2_sha256\$(\d{5,7})\$([A-Za-z0-9_-]{16,})\$([A-Za-z0-9_-]{40,})', stored)
    return bool(m) and int(m.group(1)) >= 100000


def check_password(stored, pw):
    """맞으면 True. 저장된 해시가 없거나 잘못되었으면 늘 False."""
    if not valid_pw_hash(stored) or not isinstance(pw, str) or not 0 < len(pw) <= PW_MAX:
        return False
    _, it, salt, dk = stored.split('$')
    got = hashlib.pbkdf2_hmac('sha256', pw.encode('utf-8'), _unb64(salt), int(it))
    return hmac.compare_digest(got, _unb64(dk))


def valid_secret(secret):
    if not isinstance(secret, str) or not re.fullmatch(r'[A-Z2-7]{16,64}', secret):
        return False
    try:
        totp(secret, 0)
    except ValueError:
        return False
    return True


class Auth:
    """키와 비밀번호 해시는 하나뿐이고 data/auth.json 에만 있다. 화면(브라우저)으로 내보내는 길도, 화면에서 받는 길도 없다."""

    def __init__(self, folder):
        self.lock = threading.Lock()
        self.auth_file = folder / 'auth.json'
        self.sess_file = folder / 'sessions.json'
        self.auth = {}
        self.stamp = None
        self.sessions = read_json(self.sess_file, {})
        self.fails = {}              # 접속 주소별 연속 실패 { ip: [횟수, 잠금 해제 시각] }
        self.recent_fails = deque()  # 최근 10분의 전체 실패 시각
        self._sync()
        self.created = not self.auth.get('secret')
        if self.created:
            self.renew()

    def _file_stamp(self):
        try:
            st = os.stat(self.auth_file)
            return (st.st_mtime_ns, st.st_ino, st.st_size)
        except FileNotFoundError:
            return None

    def _sync(self):
        """키 파일이 밖에서 바뀌었으면(--new-key, --set-password) 다시 읽는다. 키나 비밀번호가 달라졌으면 모든 로그인을 끊는다."""
        stamp = self._file_stamp()
        if stamp == self.stamp:
            return
        old = (self.auth.get('secret'), self.auth.get('pw'))
        auth = read_json(self.auth_file, None)
        self.auth = auth if isinstance(auth, dict) and valid_secret(auth.get('secret')) else {}
        self.stamp = stamp
        if old[0] and (self.auth.get('secret'), self.auth.get('pw')) != old:
            self.sessions = {}
            write_atomic(self.sess_file, '{}')

    def _save_auth(self):
        write_atomic(self.auth_file, dumps(self.auth))
        self.stamp = self._file_stamp()

    def renew(self):
        """키를 새로 만든다. 이전 키로 한 로그인은 모두 끊긴다."""
        with self.lock:
            pw = self.auth.get('pw')  # 키를 새로 만들어도 비밀번호는 그대로
            self.auth = {'secret': base64.b32encode(secrets.token_bytes(20)).decode(), 'at': now_iso()}
            if pw:
                self.auth['pw'] = pw
            self._save_auth()
            self.sessions = {}
            write_atomic(self.sess_file, '{}')

    def key(self):
        return self.auth['secret']

    def has_password(self):
        with self.lock:
            self._sync()
            return valid_pw_hash(self.auth.get('pw'))

    def set_password(self, pw):
        """비밀번호를 정하거나 바꾼다 (해시만 저장). 지금까지의 로그인은 모두 끊긴다."""
        hashed = hash_password(pw)
        with self.lock:
            self._sync()
            self.auth['pw'] = hashed
            self.auth.pop('last', None)
            self._save_auth()
            self.sessions = {}
            write_atomic(self.sess_file, '{}')

    def session_until(self, token):
        if not token:
            return 0
        with self.lock:
            self._sync()
            until = self.sessions.get(hashlib.sha256(token.encode()).hexdigest(), 0)
        return until if until > time.time() else 0

    def locked_for(self, ip):
        """로그인 시도를 막아야 하면 남은 초, 아니면 0."""
        now = time.time()
        while self.recent_fails and self.recent_fails[0] < now - 600:
            self.recent_fails.popleft()
        wait = self.fails.get(ip, [0, 0])[1] - now
        if len(self.recent_fails) >= 40:
            wait = max(wait, self.recent_fails[0] + 600 - now)
        return max(0, int(wait) + 1) if wait > 0 else 0

    def _fail(self, ip):
        now = time.time()
        n = self.fails.get(ip, [0, 0])[0] + 1
        # 5번까지는 그냥 틀림. 그 뒤로는 30초, 1분, 2분 … 최대 1시간씩 막는다 (번호 찍어 맞히기 방지)
        self.fails[ip] = [n, now + min(3600, 30 * 2 ** (n - 5)) if n >= 5 else 0]
        self.recent_fails.append(now)

    def _open_session(self, ip):
        now = time.time()
        self.fails.pop(ip, None)
        self.sessions = {k: v for k, v in self.sessions.items() if v > now}
        token = secrets.token_urlsafe(32)
        until = now + SESSION_SEC
        self.sessions[hashlib.sha256(token.encode()).hexdigest()] = until
        write_atomic(self.sess_file, dumps(self.sessions))
        return token, until

    def login(self, ip, pw, code):
        """성공하면 (토큰, 만료 시각). 실패하면 'used'(맞지만 이미 쓴 번호), 'no_password'(아직 안 정함) 또는 None."""
        with self.lock:
            self._sync()
            secret = self.auth.get('secret')
            stored = self.auth.get('pw')
            if not valid_pw_hash(stored):
                return 'no_password'
            pw_ok = check_password(stored, pw)  # 번호가 틀려도 늘 계산한다 (어느 쪽이 틀렸는지 시간으로 드러나지 않게)
            counter = matching_counter(secret, code) if secret else None
            if counter is None or not pw_ok:
                self._fail(ip)
                return None
            if counter <= self.auth.get('last', 0):  # 한 번 쓴 번호는 다시 못 쓴다
                self._fail(ip)
                return 'used'
            self.auth['last'] = counter
            self._save_auth()
            return self._open_session(ip)

    def logout(self, token):
        with self.lock:
            self._sync()
            if token and self.sessions.pop(hashlib.sha256(token.encode()).hexdigest(), None) is not None:
                write_atomic(self.sess_file, dumps(self.sessions))


class Handler(BaseHTTPRequestHandler):
    server_version = 'cashbook'
    store = None
    auth = None
    cookie = 'cashbook'

    # ----- 응답 -----
    def send(self, status, body, ctype='application/json; charset=utf-8', headers=()):
        raw = body if isinstance(body, bytes) else body.encode('utf-8', 'surrogatepass')
        self.send_response(status)
        if len(raw) > 1024 and 'gzip' in self.headers.get('Accept-Encoding', ''):
            raw = gzip.compress(raw, 5)
            self.send_header('Content-Encoding', 'gzip')
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(raw)))
        self.send_header('Cache-Control', 'no-store' if ctype.startswith('application/json') else 'no-cache')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'same-origin')
        for k, v in headers:
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(raw)

    def json(self, status, obj, headers=()):
        self.send(status, dumps(obj), headers=headers)

    # ----- 요청 -----
    def client_ip(self):
        peer = self.client_address[0]
        xff = self.headers.get('X-Forwarded-For')
        if peer in LOOPBACK and xff:  # 같은 컴퓨터의 앞단 서버가 붙여 준 주소만 믿는다
            return xff.split(',')[-1].strip()
        return peer

    def token(self):
        for part in self.headers.get('Cookie', '').split(';'):
            name, _, value = part.strip().partition('=')
            if name == self.cookie:
                return value
        return ''

    def session_cookie(self, token, max_age):
        secure = '; Secure' if self.headers.get('X-Forwarded-Proto') == 'https' else ''
        return ('Set-Cookie', f'{self.cookie}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={max_age}{secure}')

    def body(self):
        if not self.headers.get('Content-Type', '').startswith('application/json'):
            raise BadRequest('content-type')
        # 다른 사이트가 보낸 요청은 받지 않는다
        origin = self.headers.get('Origin')
        if origin and urlsplit(origin).netloc != self.headers.get('Host'):
            raise BadRequest('origin')
        length = int(self.headers.get('Content-Length') or 0)
        if not 0 < length <= MAX_BODY:
            raise BadRequest('length')
        try:
            data = json.loads(self.rfile.read(length).decode('utf-8', 'surrogatepass'))
        except ValueError:
            raise BadRequest('json')
        if not isinstance(data, dict):
            raise BadRequest('json')
        return data

    def do_GET(self):
        url = urlsplit(self.path)
        path = url.path
        if path in STATIC:
            file = ROOT / STATIC[path]
            return self.send(200, file.read_bytes(), MIME[file.suffix])
        if path == '/api/auth/status':
            until = self.auth.session_until(self.token())
            return self.json(200, {'loggedIn': bool(until), 'until': int(until * 1000)})
        if not path.startswith('/api/'):
            return self.json(404, {'error': 'not_found'})
        if not self.auth.session_until(self.token()):
            return self.json(401, {'error': 'login'})
        if path == '/api/state':
            known = parse_qs(url.query).get('rev', [''])[0]
            if known and known == str(self.store.rev):
                return self.json(200, {'rev': self.store.rev})  # 그대로면 데이터는 다시 보내지 않는다
            return self.send(200, self.store.state_json())
        if path == '/api/history':
            return self.send(200, self.store.history_json())
        return self.json(404, {'error': 'not_found'})

    def do_POST(self):
        path = urlsplit(self.path).path
        try:
            body = self.body()
            if path == '/api/auth/login':
                return self.post_login(body)
            if path == '/api/auth/logout':
                self.auth.logout(self.token())
                return self.json(200, {'ok': True}, [self.session_cookie('', 0)])
            if not self.auth.session_until(self.token()):
                return self.json(401, {'error': 'login'})
            if path == '/api/tx':
                done = self.store.commit(body.get('rev'), body.get('tx'))
                if done is None:  # 다른 곳에서 먼저 바뀜: 최신 상태를 돌려준다
                    return self.send(409, self.store.state_json())
                return self.json(200, done)
            if path == '/api/import':
                done = self.store.import_history(body.get('txs'))
                if done is None:
                    return self.json(409, {'error': 'not_empty'})
                return self.json(200, done)
            return self.json(404, {'error': 'not_found'})
        except BadRequest as err:
            return self.json(400, {'error': 'bad_request', 'what': str(err)})

    def post_login(self, body):
        ip = self.client_ip()
        wait = self.auth.locked_for(ip)
        if wait:
            return self.json(429, {'error': 'locked', 'retry': wait})
        done = self.auth.login(ip, body.get('pw'), body.get('code'))
        if done == 'no_password':
            return self.json(503, {'error': 'no_password'})
        if not isinstance(done, tuple):
            return self.json(401, {'error': done or 'wrong', 'retry': self.auth.locked_for(ip)})
        token, until = done
        return self.json(200, {'until': int(until * 1000)}, [self.session_cookie(token, SESSION_SEC)])

    def log_message(self, fmt, *args):
        # 화면 파일 요청까지 다 찍으면 너무 많으니 API와 오류만 남긴다
        ok = len(args) > 1 and str(args[1]).startswith('2')
        if getattr(self, 'path', '').startswith('/api/') or not ok:
            super().log_message(fmt, *args)


def show_key(folder, renew):
    """키를 터미널에만 보여 준다. 화면(브라우저)으로는 어떤 경우에도 나가지 않는다."""
    auth = Auth(folder)
    made = auth.created
    if renew and not made:
        auth.renew()
        made = True
    key = auth.key()
    print()
    print('인증 앱에 넣을 키 (새로 만들었습니다)' if made else '인증 앱에 넣을 키 (지금 쓰고 있는 키입니다)')
    print()
    print('    ' + ' '.join(key[i:i + 4] for i in range(0, len(key), 4)))
    print()
    print('키에는 영문 대문자와 숫자 2~7만 있습니다. 숫자 0, 1, 8, 9는 없습니다.')
    print('  0처럼 보이면 영문 O, 1처럼 보이면 영문 I 또는 L, 8처럼 보이면 영문 B입니다.')
    print('인증 앱에서 "설정 키 입력"(직접 입력)을 골라 넣으세요. 띄어쓰기는 읽기 편하라고 넣은 것이니 빼고 넣어도 됩니다.')
    print('  계정 이름: 가계부 (아무 이름이나)    키 유형: 시간 기준    6자리 · 30초 (기본값 그대로)')
    if renew:
        print('이전 키와 지금까지의 로그인은 더 이상 통하지 않습니다. 인증 앱에 있던 예전 항목은 지우세요.')
    print('이 키를 아는 사람은 로그인할 수 있습니다. 다 넣었으면 이 터미널 화면을 지우세요 (clear).')
    print(f'(저장된 곳: {auth.auth_file})')


def ask_password():
    """터미널에서 비밀번호를 두 번 받는다 (화면에 보이지 않게)."""
    import getpass
    while True:
        pw = getpass.getpass('새 비밀번호: ')
        if not PW_MIN <= len(pw) <= PW_MAX:
            print(f'{PW_MIN}자 이상 {PW_MAX}자 이하로 정해 주세요.')
            continue
        if getpass.getpass('한 번 더: ') != pw:
            print('두 번 넣은 것이 다릅니다. 다시 정해 주세요.')
            continue
        return pw


def set_password(folder):
    auth = Auth(folder)
    had = auth.has_password()
    auth.set_password(ask_password())
    print('비밀번호를 바꿨습니다. 지금까지의 로그인은 모두 끊겼습니다.' if had else '비밀번호를 정했습니다.')
    if auth.created:
        print('인증 키도 새로 만들었습니다. 인증 앱에 넣을 키는 python3 server.py --show-key 로 확인하세요.')


def print_password_hash():
    """Firebase 용. 해시만 표준 출력으로 내보낸다 (안내는 표준 오류로). 비밀번호 자체는 어디에도 남지 않는다."""
    import sys
    print('Firebase(Secret Manager)에 넣을 비밀번호 해시를 만듭니다.', file=sys.stderr)
    hashed = hash_password(ask_password())
    print(hashed)
    print('위 한 줄을 firebase functions:secrets:set CASHBOOK_PASSWORD_HASH 에 붙여 넣으세요.', file=sys.stderr)


def main():
    ap = argparse.ArgumentParser(description='가계부 서버')
    ap.add_argument('--host', default=os.environ.get('CASHBOOK_HOST', '127.0.0.1'))
    ap.add_argument('--port', type=int, default=int(os.environ.get('CASHBOOK_PORT', '4173')))
    ap.add_argument('--data', default=os.environ.get('CASHBOOK_DATA', str(ROOT / 'data')))
    ap.add_argument('--show-key', action='store_true', help='인증 앱에 넣을 키를 보여 주고 끝낸다')
    ap.add_argument('--new-key', action='store_true', help='인증 앱에 넣을 키를 새로 만들어 보여 주고 끝낸다')
    ap.add_argument('--set-password', action='store_true', help='로그인 비밀번호를 정하거나 바꾸고 끝낸다')
    ap.add_argument('--hash-password', action='store_true', help='Firebase 용 비밀번호 해시를 출력하고 끝낸다 (데이터 폴더는 건드리지 않는다)')
    args = ap.parse_args()

    if args.hash_password:
        return print_password_hash()
    os.umask(0o077)  # 데이터 파일은 실행한 사용자만 읽고 쓴다
    folder = Path(args.data).expanduser().resolve()
    folder.mkdir(parents=True, exist_ok=True)
    if args.set_password:
        return set_password(folder)
    if args.show_key or args.new_key:
        return show_key(folder, args.new_key)
    Handler.store = Store(folder)
    Handler.auth = Auth(folder)
    Handler.cookie = f'cashbook_{args.port}'  # 같은 컴퓨터에서 포트를 달리해 여러 개 띄워도 로그인이 섞이지 않게

    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f'가계부: http://{args.host}:{args.port}')
    print(f'데이터: {folder} (기록 {Handler.store.rev}번까지, 내역 {len(Handler.store.data["entries"])}건)')
    if Handler.auth.created:
        print('인증 키를 새로 만들었습니다. 인증 앱에 넣을 키는 이 컴퓨터의 터미널에서 --show-key 로 확인하세요.')
    if not Handler.auth.has_password():
        print('비밀번호가 아직 없습니다. 정하기 전에는 로그인할 수 없습니다: python3 server.py --set-password')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\n종료합니다')


if __name__ == '__main__':
    main()
