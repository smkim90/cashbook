#!/bin/sh
# 가계부를 Firebase에 올린다 (직접 올릴 때만 쓴다. 평소에는 GitHub에 푸시하면 올라간다).
# 이 폴더에 고정된 프로젝트(.firebaserc)와 이 저장소의 계정(git 로컬 메일)으로만 올리고, 다르면 올리지 않고 멈춘다.
#   tools/deploy.sh                      전부
#   tools/deploy.sh --only hosting       화면만
cd "$(dirname "$0")/.." || exit 1
PROJECT=$(python3 -c "import json; print(json.load(open('.firebaserc'))['projects']['default'])") || exit 1
ACCOUNT=$(git config --local --get user.email)
if [ -z "$ACCOUNT" ]; then
  echo "이 저장소에 개인 메일(git config --local user.email)이 설정되어 있지 않습니다. 올리지 않았습니다."
  exit 1
fi
if ! firebase login:list 2>/dev/null | grep -qiF "$ACCOUNT"; then
  echo "Firebase에 이 저장소의 계정으로 로그인되어 있지 않습니다. 올리지 않았습니다. (firebase login:list 로 확인)"
  exit 1
fi
echo "올리는 곳: $PROJECT"
exec firebase deploy --project "$PROJECT" --account "$ACCOUNT" "$@"
