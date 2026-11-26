#!/usr/bin/env python3
"""data 폴더의 가계부를 Firebase에 올린 가계부로 옮긴다 (처음 한 번만 쓰는 도구).

  python3 tools/upload.py https://<프로젝트>.web.app            # ./data 를 올린다
  python3 tools/upload.py https://<프로젝트>.web.app --data /어딘가/data

하는 일
  1. data/history.jsonl 을 재생한 결과가 data/cashbook.json 과 같은지 먼저 확인한다.
  2. 인증 앱 번호를 물어 로그인한다 (가계부 화면에서 로그인하는 것과 같다. 키는 필요 없다).
  3. 올린 쪽이 비어 있을 때만 변경 기록을 통째로 보낸다. 내역·카테고리·수단·계좌가 그 기록에서 만들어진다.
  4. 올라간 결과가 data 폴더의 것과 꼭 같은지 다시 받아서 대조한다.
data 폴더는 읽기만 하고 바꾸지 않는다.
"""
import argparse
import json
import sys
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'functions'))
import core  # noqa: E402  (서버와 같은 계산을 쓴다)


def canon(obj):
    return json.dumps(obj, sort_keys=True, ensure_ascii=False)


def stop(msg):
    print('중단: ' + msg)
    sys.exit(1)


class Site:
    def __init__(self, base):
        self.base = base.rstrip('/')
        self.cookie = ''

    def call(self, path, body=None):
        headers = {'Cookie': self.cookie} if self.cookie else {}
        data = None
        if body is not None:
            headers['Content-Type'] = 'application/json'
            data = json.dumps(body, ensure_ascii=False).encode('utf-8', 'surrogatepass')
        req = urllib.request.Request(self.base + path, data=data, headers=headers)
        try:
            res = urllib.request.urlopen(req, timeout=120)
            status = res.status
        except urllib.error.HTTPError as err:
            res, status = err, err.code
        text = res.read().decode('utf-8', 'surrogatepass')
        cookie = res.headers.get('Set-Cookie')
        if cookie:
            self.cookie = cookie.split(';')[0]
        try:
            return status, json.loads(text)
        except ValueError:
            return status, {'raw': text[:200]}


def main():
    ap = argparse.ArgumentParser(description='data 폴더의 가계부를 Firebase에 올린 가계부로 옮긴다')
    ap.add_argument('url', help='가계부 주소 (예: https://내프로젝트.web.app)')
    ap.add_argument('--data', default=str(ROOT / 'data'))
    args = ap.parse_args()
    if not args.url.startswith('https://') and not args.url.startswith(('http://localhost', 'http://127.0.0.1')):
        stop('주소는 https:// 로 시작해야 합니다.')

    # 1) 올릴 것 읽기 + 스스로 대조
    folder = Path(args.data).expanduser()
    saved = json.loads((folder / 'cashbook.json').read_text(encoding='utf-8', errors='surrogatepass'))
    lines = (folder / 'history.jsonl').read_text(encoding='utf-8', errors='surrogatepass').splitlines()
    txs = [json.loads(line) for line in lines if line.strip()]
    local = {**core.empty_state(), **(saved.get('data') or {})}
    replayed = core.empty_state()
    for tx in txs:
        core.apply_changes(replayed, tx['changes'])
    if not txs or txs[-1]['seq'] != saved.get('rev') or canon(replayed) != canon(local):
        stop('data 폴더의 변경 기록과 현재 데이터가 서로 맞지 않습니다. 올리지 않았습니다.')
    n = {c: len(local[c]) for c in core.COLS}
    print(f'올릴 것: 내역 {n["entries"]}건 · 카테고리 {n["cats"]}개 · 수단 {n["methods"]}개 · 계좌 {n["accounts"]}개 · 변경 기록 {len(txs)}건')
    print(f'올릴 곳: {args.url}')

    # 2) 로그인
    site = Site(args.url)
    status, body = site.call('/api/auth/status')
    if status != 200 or 'loggedIn' not in body:
        stop(f'가계부 서버가 응답하지 않습니다 ({status}). 주소와 배포 상태를 확인하세요.')
    now = datetime.now().astimezone()
    code = input('인증 앱의 6자리 번호: ').strip().replace(' ', '')
    status, body = site.call('/api/auth/login', {
        'id': now.strftime('%Y%m%d'),
        'code': code,
        'tz': -int(now.utcoffset().total_seconds() // 60),
    })
    if status != 200:
        stop(f'로그인하지 못했습니다 ({status} {body.get("error", "")}). 번호를 확인하고 다시 실행하세요.')

    try:
        # 3) 비어 있을 때만 보낸다
        status, state = site.call('/api/state')
        if status != 200:
            stop(f'올린 쪽의 상태를 읽지 못했습니다 ({status}).')
        if state.get('rev') != 0:
            stop(f'올린 쪽에 이미 데이터가 있습니다 (기록 {state.get("rev")}번까지). 덮어쓰지 않습니다.')
        status, body = site.call('/api/import', {'txs': txs})
        if status != 200:
            stop(f'서버가 받지 않았습니다 ({status} {body}).')

        # 4) 다시 받아서 대조
        status, state = site.call('/api/state')
        status2, history = site.call('/api/history')
        same_data = status == 200 and state.get('rev') == saved['rev'] and canon(state.get('data')) == canon(local)
        same_hist = status2 == 200 and canon(history.get('txs')) == canon(txs)
        if not (same_data and same_hist):
            stop('올라간 결과가 data 폴더의 것과 다릅니다. data 폴더는 그대로 있으니 알려 주세요.')
        print(f'옮겼습니다. 올라간 데이터와 변경 기록이 data 폴더의 것과 같습니다 (기록 {state["rev"]}번까지).')
    finally:
        site.call('/api/auth/logout', {})


if __name__ == '__main__':
    main()
