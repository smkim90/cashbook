# Firebase 에 올려 쓰기

화면은 Firebase Hosting, 서버는 Cloud Functions(파이썬), 데이터는 Firestore 에 둡니다.
화면 코드는 로컬 서버(`server.py`)와 똑같고, 서버 쪽만 `functions/` 가 맡습니다.

## 준비물

- Firebase 프로젝트 하나. **Blaze(종량제) 요금제**여야 합니다. Cloud Functions 와 Secret Manager 를 쓰기 때문입니다. 혼자 쓰는 정도면 무료 사용량 안에서 거의 끝납니다.
- [Firebase CLI](https://firebase.google.com/docs/cli) (`npm install -g firebase-tools`)와 `firebase login`
- 파이썬 3.11 (Cloud Functions 런타임과 맞춥니다)

## 1. 프로젝트 연결

```bash
cp .firebaserc.example .firebaserc     # 열어서 프로젝트 ID 를 적는다
```

Firebase 콘솔에서 **Firestore 데이터베이스를 만듭니다** (기본 모드, 위치는 서울 `asia-northeast3` 권장).

서버 지역은 서울(`asia-northeast3`)로 정해져 있습니다. 다른 지역을 쓰려면 아래 두 곳을 같이 바꿉니다.

- `functions/main.py` 의 `REGION`
- `firebase.json` 의 `rewrites` 안 `region`

## 2. 인증 앱 키 넣기

키를 하나 만들어 인증 앱에 넣고, 같은 값을 Secret Manager 에 넣습니다.

```bash
python3 -c "import base64, secrets; print(base64.b32encode(secrets.token_bytes(20)).decode())"
firebase functions:secrets:set CASHBOOK_TOTP_KEY      # 위에서 나온 값을 붙여 넣는다
```

인증 앱에서는 "설정 키 입력"으로 같은 값을 넣습니다 (시간 기준 · 6자리 · 30초). 다 넣었으면 터미널 화면을 지웁니다.

## 3. 비밀번호 넣기

비밀번호 자체는 어디에도 두지 않고, 해시만 Secret Manager 에 넣습니다.

```bash
python3 server.py --hash-password                    # 비밀번호를 두 번 넣으면 해시 한 줄이 나온다
firebase functions:secrets:set CASHBOOK_PASSWORD_HASH  # 그 한 줄을 붙여 넣는다
```

나중에 비밀번호를 바꿀 때도 같은 두 줄을 실행하고 다시 배포합니다. 바꾸면 이전 로그인은 모두 끊깁니다.

## 4. 배포

서버 코드가 쓸 패키지를 먼저 설치합니다 (처음 한 번).

```bash
python3.11 -m venv functions/venv
functions/venv/bin/pip install -r functions/requirements.txt
```

그다음 배포합니다.

```bash
firebase deploy --only firestore:rules,functions,hosting
```

`https://<프로젝트 ID>.web.app` 에서 비밀번호와 인증 앱 번호로 로그인합니다.

- 직접 배포할 때는 `tools/deploy.sh` 를 써도 됩니다. 이 스크립트는 `.firebaserc` 의 프로젝트와 `git config --local cashbook.firebaseAccount` 에 적은 계정으로만 올리고, 다르면 멈춥니다.
- 내 컴퓨터의 `data` 폴더에 쓰던 가계부가 있으면, 처음 한 번 `python3 tools/upload.py https://<프로젝트 ID>.web.app` 으로 옮깁니다. 올리는 쪽이 비어 있을 때만 옮깁니다.

## (선택) main 에 푸시하면 자동 배포

`.github/workflows/deploy.yml` 이 GitHub Actions 로 배포합니다.

- **구글 로그인:** 키 파일 없이 [Workload Identity Federation](https://github.com/google-github-actions/auth#workload-identity-federation-through-a-service-account) 으로 합니다. 순서는 이렇습니다.
  1. 배포용 서비스 계정을 만들고 Firebase 배포에 필요한 권한을 줍니다.
  2. GitHub 용 Workload Identity 풀과 공급자를 만듭니다. 조건은 "이 저장소의 main 브랜치"로만 제한합니다.
  3. 그 공급자가 서비스 계정을 쓸 수 있게 연결합니다.
- **저장소 설정:** Settings → Secrets and variables → Actions 의 **Secrets** 에 아래 세 개를 넣고, **Variables** 에 `DEPLOY` = `on` 을 넣습니다. 세 값은 비밀번호가 아니지만, 공개 저장소는 실행 로그도 공개되므로 로그에서 가려지도록 Secrets 에 둡니다.

| 이름 | 값 |
|---|---|
| `FIREBASE_PROJECT` | 프로젝트 ID |
| `GCP_WIF_PROVIDER` | `projects/<프로젝트 번호>/locations/global/workloadIdentityPools/<풀>/providers/<공급자>` |
| `GCP_SERVICE_ACCOUNT` | 배포용 서비스 계정 메일 |

`DEPLOY` 가 `on` 이 아니면 워크플로는 배포하지 않고 건너뜁니다 (포크한 저장소 등).
