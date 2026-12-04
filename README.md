# 가계부

혼자 쓰려고 만든 웹 가계부입니다. 수입·지출을 적고, 고정지출을 달마다 챙기고, 월별로 어디에 돈이 나갔는지 봅니다.
빌드 도구·프레임워크·외부 라이브러리 없이 HTML · CSS · 자바스크립트와 파이썬 기본 기능만으로 만들었습니다.

**[데모 보기 →](https://smkim90.github.io/cashbook/)** 로그인 없이 가짜 데이터로 둘러볼 수 있습니다. 바꾼 내용은 그 브라우저에만 남고, 오른쪽 위 '데모 초기화'로 되돌립니다.

![월별 통계](docs/screenshots/stats.png)

## 화면

| 내역 관리 | 고정지출 |
|---|---|
| ![내역 관리](docs/screenshots/ledger.png) | ![고정지출](docs/screenshots/fixed.png) |
| **달력** | **대시보드** |
| ![달력](docs/screenshots/cal.png) | ![대시보드](docs/screenshots/dash.png) |

## 기능

- **내역 관리**: 달별 목록, 검색, 입력 패널(금액 · 내역 · 거래처 · 카테고리 · 수단 · 날짜). 거래처·내역은 쓰던 값을 추천합니다.
- **지출 세 갈래**: 모든 지출은 *생활지출*으로 시작하고, 고정지출 템플릿에서 넣은 것은 *고정지출*, 평소와 다른 큰 지출은 줄 끝 버튼으로 *변동지출*로 표시합니다. 변동지출은 합계에서 빼고 따로 봅니다.
- **고정지출**: 매달 나가는 지출의 템플릿. 결제일이 되면 내역 화면에 추천으로 뜨고, 넣을지 · 이번 달은 건너뛸지 고릅니다. 카드마다 최근 5개월 상태(사용 · 대기 · 미사용)를 보여주고, 그룹을 만들어 끌어다 정리할 수 있습니다.
- **월별 통계**: 수입 · 순수익 · 지출 구성(고정 · 생활 · 변동), 카테고리별 지출, 지난달 대비 금액이 바뀐 고정지출, 거래처 · 내역 TOP 5.
- **달력 · 대시보드**: 날짜별 · 주별 합계, 최근 6개월 수입 · 지출 추이.
- **일괄 추가**: 표에 여러 줄을 한 번에 입력. 다른 곳(은행 · 카드 내역 등)의 데이터는 화면에 있는 양식을 AI에게 함께 주고 CSV로 받아 붙여 넣습니다.
- **변경 기록**: 모든 변경을 지우지 않고 쌓아 두는 기록(append-only log)으로 저장합니다. 되돌리기 · 다시 실행과 어느 시점이든 복원이 이 기록 하나로 됩니다.

## 구조

```
브라우저 (index.html · style.css · app.js)
  ├─ auth.js     로그인 화면
  ├─ store.js    서버와 주고받기: 처음 한 번 전체를 받고, 그 뒤로는 바뀐 점 한 묶음(tx)만 보낸다
  └─ history.js  두 상태의 차이(diff) · 적용(apply) · 되돌리기(invert) · 재생(replay)
        │  /api/state · /api/tx · /api/history · /api/auth/*
        ▼
서버 (둘 중 하나, 같은 API)
  ├─ server.py         파이썬 기본 기능만 쓰는 단독 서버. 데이터는 파일(JSON + 변경 기록 JSONL)
  └─ functions/        Firebase Cloud Functions(파이썬) + Firestore. Hosting 이 /api 를 함수로 넘긴다
```

- **변경 묶음(tx)과 낙관적 동시성**: 화면은 직전 상태와의 차이만 보냅니다. 서버는 보낸 쪽이 알던 번호(rev)가 지금과 같을 때만 받고, 다르면 최신 상태를 돌려줘 화면이 다시 맞춥니다. 여러 탭 · 기기에서 써도 기록이 꼬이지 않습니다.
- **로그인**: 아이디는 오늘 날짜, 비밀번호는 인증 앱(Google Authenticator 등)의 6자리 번호(TOTP, RFC 6238)입니다. 인증 앱과 나눠 가진 키는 서버에만 있고(로컬은 `data/auth.json`, Firebase 는 Secret Manager) 화면으로는 어떤 경우에도 내려가지 않습니다. 한 번 쓴 번호는 다시 못 쓰고, 연속으로 틀리면 점점 길게 잠급니다. 세션은 HttpOnly · SameSite=Strict 쿠키로 12시간입니다.
- **데이터 접근**: Firestore 보안 규칙은 모든 직접 접근을 막고, 서버 코드만 읽고 씁니다.
- **배포**: `main` 에 푸시하면 GitHub Actions 가 Firebase 에 올립니다. 구글 로그인은 키 파일 없이 Workload Identity Federation 으로 하고, GitHub 에 저장한 비밀 값은 없습니다. 같은 푸시로 데모 사이트도 GitHub Pages 에 올라갑니다.
- **데모**: `demo.js` 가 브라우저 안에서 `/api` 요청을 대신 받는 가짜 서버입니다. 화면 코드는 실제와 같은 것을 그대로 씁니다.

## 직접 실행

파이썬 3만 있으면 됩니다. 따로 설치할 것은 없습니다.

```bash
python3 server.py
```

`http://127.0.0.1:4173` 에서 열리고, 데이터는 `./data` 폴더에 쌓입니다. 처음 실행하면 인증 키를 새로 만듭니다. 인증 앱에 넣을 키는 터미널에서만 확인합니다.

```bash
python3 server.py --show-key
```

데모만 보려면:

```bash
sh tools/build-demo.sh && python3 -m http.server 4181 --directory _site
```

### Firebase 에 올리기 (선택)

1. Firebase 프로젝트를 만들고 `.firebaserc.example` 을 `.firebaserc` 로 복사해 프로젝트 ID 를 적습니다.
2. 인증 키를 Secret Manager 에 넣습니다: `firebase functions:secrets:set CASHBOOK_TOTP_KEY`
3. `firebase deploy` (또는 GitHub Actions: 저장소 Variables 에 `FIREBASE_PROJECT` · `GCP_WIF_PROVIDER` · `GCP_SERVICE_ACCOUNT`)

## 파일

| 파일 | 하는 일 |
|---|---|
| `index.html` · `style.css` · `app.js` | 화면 전부 (다크 테마, PC 전용) |
| `auth.js` · `store.js` · `history.js` | 로그인 · 서버 통신 · 변경 기록 계산 |
| `server.py` | 단독 서버 (파일 저장, TOTP 로그인) |
| `functions/` | Firebase 용 서버 (`core.py` 는 server.py 와 같은 계산) |
| `demo.js` · `tools/build-demo.sh` | 데모 사이트 |
| `firestore.rules` · `firebase.json` · `.github/workflows/` | 배포 설정 |
