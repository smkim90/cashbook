"""가계부 서버의 계산 부분 (저장 방식과 무관한 것만).

로컬용 server.py에 있는 같은 이름의 함수를 그대로 옮겨 온 것이다. 한쪽을 고치면 다른 쪽도 똑같이 고쳐야 한다.
특히 apply_changes 는 화면 쪽 history.js 의 apply 와 똑같이 동작해야 한다.
"""
import base64
import copy
import hashlib
import hmac
import json
import re
import secrets
import struct
import time
from datetime import datetime, timezone

COLS = ('cats', 'methods', 'accounts', 'entries', 'fixeds', 'fgroups', 'budgets')
TOTP_STEP = 30


def dumps(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'))


def now_iso():
    t = datetime.now(timezone.utc)
    return t.strftime('%Y-%m-%dT%H:%M:%S.') + '%03dZ' % (t.microsecond // 1000)


class BadRequest(Exception):
    pass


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
