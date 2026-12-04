#!/bin/sh
# 가계부를 Firebase에 올린다 (직접 올릴 때만 쓴다. 평소에는 GitHub에 푸시하면 올라간다).
# 이 폴더에 고정된 프로젝트(.firebaserc, git 에는 올리지 않음)와 이 저장소에 적어 둔 Firebase 계정으로만 올리고,
# 다르면 올리지 않고 멈춘다. 계정은 git config --local cashbook.firebaseAccount (없으면 git 로컬 메일).
#   처음 한 번: cp .firebaserc.example .firebaserc 후 프로젝트 ID 적기
#              git config --local cashbook.firebaseAccount <Firebase 에 로그인한 메일>
#   tools/deploy.sh                      전부
#   tools/deploy.sh --only hosting       화면만
cd "$(dirname "$0")/.." || exit 1
if [ ! -f .firebaserc ]; then
  echo ".firebaserc 가 없습니다. .firebaserc.example 을 복사해 프로젝트 ID 를 적으세요. 올리지 않았습니다."
  exit 1
fi
PROJECT=$(python3 -c "import json; print(json.load(open('.firebaserc'))['projects']['default'])") || exit 1
ACCOUNT=$(git config --local --get cashbook.firebaseAccount || git config --local --get user.email)
if [ -z "$ACCOUNT" ]; then
  echo "이 저장소에 Firebase 계정(git config --local cashbook.firebaseAccount)이 설정되어 있지 않습니다. 올리지 않았습니다."
  exit 1
fi
if ! firebase login:list 2>/dev/null | grep -qiF "$ACCOUNT"; then
  echo "Firebase에 이 저장소의 계정으로 로그인되어 있지 않습니다. 올리지 않았습니다. (firebase login:list 로 확인)"
  exit 1
fi
echo "올리는 곳: $PROJECT"
exec firebase deploy --project "$PROJECT" --account "$ACCOUNT" "$@"
