#!/bin/sh
# 데모 사이트를 만든다: 화면 파일 + demo.js (가짜 서버와 데모 데이터). 서버·Firebase·실제 데이터는 들어가지 않는다.
#   tools/build-demo.sh            → _site/
#   tools/build-demo.sh 어딘가/     → 그 폴더
# 만든 폴더는 아무 정적 호스팅(GitHub Pages 등)에 그대로 올리면 된다. 로컬에서 보려면:
#   python3 -m http.server 4181 --directory _site
set -e
cd "$(dirname "$0")/.."
OUT=${1:-_site}
rm -rf "$OUT"
mkdir -p "$OUT"
cp style.css app.js history.js auth.js store.js demo.js "$OUT/"
# demo.js 를 다른 스크립트보다 먼저 불러오게 head 맨 앞에 넣는다
python3 - "$OUT/index.html" <<'PY'
import sys
html = open('index.html', encoding='utf-8').read()
head = '<head>\n'
assert html.count(head) == 1
html = html.replace(head, head + '  <script src="demo.js"></script>\n', 1)
html = html.replace('<title>가계부</title>', '<title>가계부 데모</title>', 1)
open(sys.argv[1], 'w', encoding='utf-8').write(html)
PY
touch "$OUT/.nojekyll"
echo "데모 사이트: $OUT"
