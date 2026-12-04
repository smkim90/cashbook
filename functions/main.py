"""가계부 서버 (Firebase용)

로컬용 server.py 와 같은 API를 Cloud Functions + Firestore 로 제공한다. 화면(app.js 등)은 어느 쪽에서도 그대로 돈다.
화면 파일은 Firebase Hosting 이 내려주고, /api/** 요청만 여기로 온다 (firebase.json 의 rewrites).
main 브랜치에 푸시하면 GitHub Actions 가 올린다 (.github/workflows/deploy.yml).

로그인: 비밀번호 + 인증 앱 6자리(TOTP) 둘 다 맞아야 한다. 한 번 로그인하면 12시간.
둘 다 Secret Manager 에만 있다 (화면으로도, Firestore 로도 나가지 않는다). 바꾼 뒤에는 다시 배포해야 새 값이 쓰인다.
  CASHBOOK_TOTP_KEY        인증 앱과 나눠 가진 키 (영문 대문자 · 숫자 2~7, 16~64자)
                             넣기/바꾸기: firebase functions:secrets:set CASHBOOK_TOTP_KEY
                             보기:       firebase functions:secrets:access CASHBOOK_TOTP_KEY
  CASHBOOK_PASSWORD_HASH   비밀번호 해시 (비밀번호 자체는 어디에도 두지 않는다)
                             만들기: python3 server.py --hash-password   → 나온 한 줄을
                             넣기:   firebase functions:secrets:set CASHBOOK_PASSWORD_HASH
키나 비밀번호를 바꾸면 이전 로그인은 모두 끊긴다.

Firestore (firestore.rules 로 밖에서는 전혀 읽고 쓸 수 없게 막는다. 여기서만 쓴다)
  cashbook/state               { rev, gz }   현재 데이터. gz = { cats, methods, accounts, entries } 를 JSON 으로 써서 gzip 한 것
  cashbook/guard               { kid, last, fails, until }   마지막으로 쓴 인증번호, 연속 실패 횟수, 잠금 해제 시각
  cashbook_history/<번호 10자리>  { seq, at, label, gz }   변경 기록. 한 문서에 한 묶음(tx). 지우지 않고 덧붙이기만 한다.
  cashbook_sessions/<토큰 해시>   { until, kid }   로그인 상태 (12시간)
"""
import gzip
import hashlib
import json
import math
import os
import secrets
import time
from urllib.parse import urlsplit

from firebase_functions import https_fn, options
from google.cloud import firestore as gfs

import core

REGION = 'asia-northeast3'    # 서울
KEY_NAME = 'CASHBOOK_TOTP_KEY'
PW_NAME = 'CASHBOOK_PASSWORD_HASH'
COOKIE = '__session'          # Firebase Hosting 은 이 이름의 쿠키만 서버 코드로 넘겨준다
SESSION_SEC = 12 * 60 * 60
MAX_BODY = 24 * 1024 * 1024
MAX_DOC = 1000 * 1000         # Firestore 문서 하나의 한도(1MiB)보다 조금 작게
FREE_FAILS = 10               # 연속으로 이만큼 틀릴 때까지는 그냥 틀림. 그 뒤로는 30초, 1분, 2분 … 최대 1시간씩 막는다

_db = None


def db():
    global _db
    if _db is None:
        # 올린 곳에서는 이 서버 코드에 주어진 권한으로, 에뮬레이터에서는 인증 없이 붙는다
        _db = gfs.Client()
    return _db


def state_ref():
    return db().document('cashbook/state')


def guard_ref():
    return db().document('cashbook/guard')


def hist():
    return db().collection('cashbook_history')


def sessions():
    return db().collection('cashbook_sessions')


class TooBig(Exception):
    pass


# ---------- 저장 모양 ----------
def pack(obj):
    raw = gzip.compress(core.dumps(obj).encode('utf-8', 'surrogatepass'), 6)
    if len(raw) > MAX_DOC:
        raise TooBig()
    return raw


def unpack_text(raw):
    return gzip.decompress(raw).decode('utf-8', 'surrogatepass')


def read_state(snap):
    """(rev, 데이터를 JSON 으로 쓴 글자)"""
    d = snap.to_dict() if snap.exists else None
    if not d:
        return 0, core.dumps(core.empty_state())
    return d['rev'], unpack_text(d['gz'])


def state_json(rev, data_text):
    return '{"rev":%d,"data":%s}' % (rev, data_text)


def counts(data):
    return {c: len(data[c]) for c in core.COLS}


def hist_id(seq):
    return '%010d' % seq


def hist_doc(rec):
    return {'seq': rec['seq'], 'at': rec['at'], 'label': rec['label'], 'gz': pack(rec)}


# ---------- 데이터 ----------
@gfs.transactional
def _commit(tr, rev, tx):
    """rev 는 보내는 쪽이 알고 있던 번호. 그 사이 다른 곳에서 바뀌었으면 받지 않고 최신 상태를 돌려준다."""
    cur, text = read_state(state_ref().get(transaction=tr))
    if type(rev) is not int or rev != cur:
        return None, state_json(cur, text)
    data = {**core.empty_state(), **json.loads(text)}
    core.apply_changes(data, tx['changes'])
    seq = cur + 1
    tr.set(hist().document(hist_id(seq)), hist_doc({'seq': seq, 'at': core.now_iso(), **tx}))
    tr.set(state_ref(), {'rev': seq, 'gz': pack(data)})
    return {'rev': seq, 'counts': counts(data)}, None


def commit(rev, tx):
    return _commit(db().transaction(), rev, core.clean_tx(tx))


@gfs.transactional
def _set_first_state(tr, rev, data):
    if state_ref().get(transaction=tr).exists:
        return False
    tr.set(state_ref(), {'rev': rev, 'gz': pack(data)})
    return True


def clear_history():
    while True:
        docs = list(hist().limit(300).stream())
        if not docs:
            return
        batch = db().batch()
        for d in docs:
            batch.delete(d.reference)
        batch.commit()


def import_history(txs):
    """비어 있을 때만: 지금까지의 변경 기록을 통째로 받아 재생한다."""
    if not isinstance(txs, list) or not txs:
        raise core.BadRequest('txs')
    records, last = [], 0
    for tx in txs:
        seq = tx.get('seq') if isinstance(tx, dict) else None
        if type(seq) is not int or seq <= last:
            raise core.BadRequest('seq')
        last = seq
        at = tx.get('at') if isinstance(tx.get('at'), str) else core.now_iso()
        records.append({'seq': seq, 'at': at[:40], **core.clean_tx(tx)})
    if state_ref().get().exists:
        return None
    data = core.empty_state()
    for rec in records:
        core.apply_changes(data, rec['changes'])
    pack(data)        # 너무 크면 아무것도 쓰기 전에 여기서 멈춘다
    clear_history()   # 지난번에 옮기다 만 것이 남아 있으면 지운다
    batch, size, n = db().batch(), 0, 0
    for rec in records:
        doc = hist_doc(rec)
        if n and (n >= 200 or size + len(doc['gz']) > 4 * 1024 * 1024):
            batch.commit()
            batch, size, n = db().batch(), 0, 0
        batch.set(hist().document(hist_id(rec['seq'])), doc)
        size += len(doc['gz'])
        n += 1
    batch.commit()
    # 기록을 다 쓴 뒤에 데이터를 쓴다. 그 사이 다른 곳에서 먼저 채웠다면 방금 쓴 기록은 다시 지우지 않는다(그쪽 것과 섞이므로 손대지 않음)
    if not _set_first_state(db().transaction(), last, data):
        return None
    return {'rev': last, 'counts': counts(data)}


def history_json():
    return '{"txs":[' + ','.join(unpack_text(d.get('gz')) for d in hist().order_by('seq').stream()) + ']}'


# ---------- 로그인 ----------
def key():
    """인증 앱과 나눠 가진 키. 띄어쓰기를 넣어 저장했어도 받아 준다."""
    secret = ''.join((os.environ.get(KEY_NAME) or '').split()).upper()
    return secret if core.valid_secret(secret) else ''


def password_hash():
    stored = (os.environ.get(PW_NAME) or '').strip()
    return stored if core.valid_pw_hash(stored) else ''


def key_id(secret, pw_hash):
    """키나 비밀번호가 바뀌면 달라지는 표식. 바꾸면 이전 로그인이 모두 끊기게 하는 데 쓴다."""
    return hashlib.sha256(('cashbook:' + secret + ':' + pw_hash).encode()).hexdigest()[:16]


def token_id(token):
    return hashlib.sha256(token.encode()).hexdigest()


def session_until(token):
    secret = key()
    pw_hash = password_hash()
    if not token or not secret or not pw_hash:
        return 0
    snap = sessions().document(token_id(token)).get()
    d = snap.to_dict() if snap.exists else None
    if not d or d.get('kid') != key_id(secret, pw_hash) or d.get('until', 0) <= time.time():
        return 0
    return d['until']


@gfs.transactional
def _login(tr, secret, pw_hash, pw_ok, code):
    """('ok', 토큰, 만료 시각) | ('locked', 남은 초) | ('wrong' 또는 'used', 다음 시도까지 남은 초)"""
    kid = key_id(secret, pw_hash)
    g = guard_ref().get(transaction=tr).to_dict() or {}
    now = time.time()
    fails = g.get('fails', 0)
    if g.get('until', 0) > now:
        return 'locked', math.ceil(g['until'] - now)
    last = g.get('last', 0) if g.get('kid') == kid else 0
    counter = core.matching_counter(secret, code)
    right = counter is not None and pw_ok
    if not right or counter <= last:   # 한 번 쓴 번호는 다시 못 쓴다
        fails += 1
        until = now + min(3600, 30 * 2 ** (fails - FREE_FAILS)) if fails >= FREE_FAILS else 0
        tr.set(guard_ref(), {'kid': g.get('kid', kid), 'last': g.get('last', 0), 'fails': fails, 'until': until})
        return ('used' if right else 'wrong'), (math.ceil(until - now) if until else 0)
    token = secrets.token_urlsafe(32)
    until = now + SESSION_SEC
    tr.set(guard_ref(), {'kid': kid, 'last': counter, 'fails': 0, 'until': 0})
    tr.set(sessions().document(token_id(token)), {'until': until, 'kid': kid})
    return 'ok', token, until


def drop_expired_sessions():
    batch, n = db().batch(), 0
    for d in sessions().where(filter=gfs.FieldFilter('until', '<', time.time())).limit(100).stream():
        batch.delete(d.reference)
        n += 1
    if n:
        batch.commit()


# ---------- 요청 / 응답 ----------
def reply(status, body, cookie=None):
    raw = body if isinstance(body, str) else core.dumps(body)
    headers = {
        # private 가 없으면 Firebase Hosting 이 Set-Cookie 를 지워 버린다 (로그인이 안 된다)
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'same-origin',
    }
    if cookie is not None:
        headers['Set-Cookie'] = cookie
    return https_fn.Response(raw.encode('utf-8', 'surrogatepass'), status=status, headers=headers,
                             content_type='application/json; charset=utf-8')


def session_cookie(token, max_age):
    secure = '' if os.environ.get('FUNCTIONS_EMULATOR') == 'true' else '; Secure'
    return f'{COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={max_age}{secure}'


def read_body(req):
    if not (req.headers.get('Content-Type') or '').startswith('application/json'):
        raise core.BadRequest('content-type')
    # 다른 사이트가 보낸 요청은 받지 않는다
    origin = req.headers.get('Origin')
    if origin and urlsplit(origin).netloc not in (req.headers.get('X-Forwarded-Host'), req.headers.get('Host')):
        raise core.BadRequest('origin')
    raw = req.get_data(cache=False)
    if not 0 < len(raw) <= MAX_BODY:
        raise core.BadRequest('length')
    try:
        data = json.loads(raw.decode('utf-8', 'surrogatepass'))
    except ValueError:
        raise core.BadRequest('json')
    if not isinstance(data, dict):
        raise core.BadRequest('json')
    return data


def do_get(req, path):
    token = req.cookies.get(COOKIE)
    if path == '/api/auth/status':
        until = session_until(token)
        return reply(200, {'loggedIn': bool(until), 'until': int(until * 1000)})
    if not session_until(token):
        return reply(401, {'error': 'login'})
    if path == '/api/state':
        rev, text = read_state(state_ref().get())
        if req.args.get('rev') == str(rev):
            return reply(200, {'rev': rev})   # 그대로면 데이터는 다시 보내지 않는다
        return reply(200, state_json(rev, text))
    if path == '/api/history':
        return reply(200, history_json())
    return reply(404, {'error': 'not_found'})


def do_post(req, path):
    body = read_body(req)
    token = req.cookies.get(COOKIE)
    if path == '/api/auth/login':
        secret = key()
        if not secret:
            print(f'{KEY_NAME} 이 없거나 형식이 잘못되었습니다. firebase functions:secrets:set {KEY_NAME} 로 넣고 다시 배포하세요.')
            return reply(503, {'error': 'no_key'})
        pw_hash = password_hash()
        if not pw_hash:
            print(f'{PW_NAME} 이 없거나 형식이 잘못되었습니다. python3 server.py --hash-password 로 만든 값을 '
                  f'firebase functions:secrets:set {PW_NAME} 로 넣고 다시 배포하세요.')
            return reply(503, {'error': 'no_password'})
        # 비밀번호 확인(일부러 느린 계산)은 트랜잭션 밖에서 한 번만 한다. 번호가 틀려도 늘 계산한다.
        pw_ok = core.check_password(pw_hash, body.get('pw'))
        done = _login(db().transaction(), secret, pw_hash, pw_ok, body.get('code'))
        if done[0] == 'ok':
            drop_expired_sessions()
            return reply(200, {'until': int(done[2] * 1000)}, session_cookie(done[1], SESSION_SEC))
        if done[0] == 'locked':
            return reply(429, {'error': 'locked', 'retry': done[1]})
        return reply(401, {'error': done[0], 'retry': done[1]})
    if path == '/api/auth/logout':
        if token:
            sessions().document(token_id(token)).delete()
        return reply(200, {'ok': True}, session_cookie('', 0))
    if not session_until(token):
        return reply(401, {'error': 'login'})
    if path == '/api/tx':
        done, current = commit(body.get('rev'), body.get('tx'))
        if done is None:   # 다른 곳에서 먼저 바뀜: 최신 상태를 돌려준다
            return reply(409, current)
        return reply(200, done)
    if path == '/api/import':
        done = import_history(body.get('txs'))
        if done is None:
            return reply(409, {'error': 'not_empty'})
        return reply(200, done)
    return reply(404, {'error': 'not_found'})


@https_fn.on_request(region=REGION, secrets=[KEY_NAME, PW_NAME], memory=options.MemoryOption.MB_256, max_instances=3, timeout_sec=60)
def api(req: https_fn.Request) -> https_fn.Response:
    path = req.path.rstrip('/') or '/'
    try:
        if req.method == 'GET':
            return do_get(req, path)
        if req.method == 'POST':
            return do_post(req, path)
        return reply(405, {'error': 'method'})
    except core.BadRequest as err:
        return reply(400, {'error': 'bad_request', 'what': str(err)})
    except TooBig:
        return reply(507, {'error': 'too_big'})
