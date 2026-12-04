// 가계부 데모: 서버 없이 브라우저 안에서만 돌아가는 가짜 서버 + 데모 데이터
//
// 데모용으로 만든 사이트(tools/build-demo.sh)에서만 쓴다. 실제 가계부(server.py · Firebase)에는 들어가지 않는다.
// index.html 의 다른 스크립트보다 먼저 불러와, 화면이 부르는 /api/... 요청을 여기서 대신 받는다.
//   - 로그인은 늘 된 상태로 본다 (로그인 화면이 뜨지 않는다).
//   - 데이터는 이 브라우저의 localStorage 에만 저장된다. 어디로도 보내지 않는다.
//   - 데모 데이터는 오늘을 기준으로 지난 5개월 + 이번 달을 만든다. 달이 바뀌면 새로 만든다.
//   - 오른쪽 위 '데모 초기화'를 누르면 처음 데이터로 돌아간다.
// 받는 요청은 store.js · auth.js 머리말에 적힌 것과 같다 (server.py 와 같은 모양으로 답한다).
(() => {
  'use strict';

  const KEY = 'cashbook:demo:v1';
  const pad = (n) => String(n).padStart(2, '0');
  const ymOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const clone = (x) => JSON.parse(JSON.stringify(x));

  // ---------- 데모 데이터 ----------
  function seed() {
    let s = 20261125; // 늘 같은 데이터가 나오도록 정해 둔 난수
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    const between = (a, b, step = 100) => Math.round((a + rnd() * (b - a)) / step) * step;
    let n = 0;
    const id = (p) => `${p}${(++n).toString(36).padStart(3, '0')}`;

    const now = new Date();
    const at = (y, m, d, h, mi) => `${y}-${pad(m + 1)}-${pad(d)}T${pad(h)}:${pad(mi)}`;
    const nowIso = at(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());

    // 카테고리
    const cat = (type, emoji, name, subs) => ({ id: id('c'), type, emoji, name, subs: subs.map((x) => ({ id: id('s'), name: x })) });
    const C = {
      food: cat('expense', '🍚', '식비', ['식당', '카페', '장보기', '배달']),
      move: cat('expense', '🚌', '교통', ['대중교통', '택시', '주유']),
      home: cat('expense', '🏠', '주거', ['월세', '관리비', '렌탈']),
      tel: cat('expense', '📱', '통신·구독', ['휴대폰', '인터넷', '구독']),
      fun: cat('expense', '🎬', '문화·여가', ['영화', '취미', '도서']),
      shop: cat('expense', '🛍️', '쇼핑', ['의류', '생활용품', '전자기기']),
      health: cat('expense', '💊', '건강', ['병원', '약국', '운동', '보험']),
      gift: cat('expense', '🎁', '경조사·선물', ['선물', '경조사비', '가족']),
      trip: cat('expense', '✈️', '여행', ['숙소', '항공', '현지']),
      pay: cat('income', '💼', '급여', ['월급']),
      side: cat('income', '💰', '부수입', ['이자', '중고판매']),
    };
    const sub = (c, name) => c.subs.find((x) => x.name === name).id;
    const methods = ['신용카드', '체크카드', '계좌이체', '현금'].map((name) => ({ id: id('m'), name }));
    const [CREDIT, CHECK, BANK, CASH] = methods.map((x) => x.id);
    const accounts = ['급여 통장', '생활비 통장', '저축 통장'].map((name) => ({ id: id('a'), name }));
    const [SALARY_ACC, , SAVE_ACC] = accounts.map((x) => x.id);

    // 달: 5개월 전 ~ 이번 달
    const months = [];
    for (let k = 5; k >= 0; k--) months.push(new Date(now.getFullYear(), now.getMonth() - k, 1));
    const ymBack = (k) => ymOf(months[5 - k]);

    // 고정지출 그룹 · 템플릿
    const fgroups = ['주거·생활', '통신·구독', '건강·보험'].map((name) => ({ id: id('g'), name }));
    const [G_HOME, G_TEL, G_HEALTH] = fgroups.map((g) => g.id);
    const fx = (memo, payee, amount, c, subName, methodId, day, time, back, group, more = {}) => ({
      id: id('f'), memo, payee, amount, catId: c.id, subId: sub(c, subName), methodId, day, time,
      from: ymBack(back), skips: [], ...(group ? { group } : {}), ...more,
    });
    const fixeds = [
      fx('월세', '집주인', 650000, C.home, '월세', BANK, 25, '10:00', 5, G_HOME),
      fx('관리비', '관리사무소', 128000, C.home, '관리비', BANK, 27, '10:00', 5, G_HOME),
      fx('정수기 렌탈', '정수기 렌탈', 29900, C.home, '렌탈', CREDIT, 18, '09:00', 5, G_HOME),
      fx('휴대폰 요금', '통신사', 49500, C.tel, '휴대폰', CREDIT, 15, '09:00', 5, G_TEL),
      fx('인터넷', '통신사', 33000, C.tel, '인터넷', CREDIT, 15, '09:00', 5, G_TEL),
      fx('영상 스트리밍', '영상 스트리밍', 13500, C.tel, '구독', CREDIT, 5, '09:00', 5, G_TEL),
      fx('음악 스트리밍', '음악 스트리밍', 10900, C.tel, '구독', CREDIT, 12, '09:00', 4, G_TEL),
      fx('클라우드 저장공간', '클라우드', 4400, C.tel, '구독', CREDIT, 20, '09:00', 3, G_TEL),
      fx('전자책 구독', '전자책', 9900, C.tel, '구독', CREDIT, 8, '09:00', 5, G_TEL, { off: true, offAt: ymBack(1) }),
      fx('헬스장', '동네 헬스장', 59000, C.health, '운동', CHECK, 1, '07:00', 5, G_HEALTH),
      fx('실손 보험', '보험사', 38700, C.health, '보험', BANK, 10, '09:00', 5, G_HEALTH),
      fx('부모님 용돈', '부모님', 200000, C.gift, '가족', BANK, 1, '12:00', 5, ''),
    ];
    const byMemo = (m) => fixeds.find((t) => t.memo === m);
    byMemo('헬스장').skips.push(ymBack(2)); // 두 달 전에는 쉬었다
    byMemo('정수기 렌탈').skips.push(ymBack(3));

    const entries = [];
    const add = (e) => { if (e.at <= nowIso) entries.push({ id: id('e'), ...e }); };
    const spend = (c, subName, amount, payee, memo, when, methodId, more = {}) =>
      add({ type: 'expense', amount, payee, at: when, catId: c.id, subId: subName ? sub(c, subName) : null, memo, methodId, fixed: false, ...more });
    const earn = (c, subName, amount, payee, memo, when, accountId) =>
      add({ type: 'income', amount, payee, at: when, catId: c.id, subId: sub(c, subName), memo, accountId });

    // 달마다 바뀌는 고정지출 금액 (지난달 대비 변동 내역에 나온다)
    const vary = {
      관리비: [118000, 124500, 121000, 119800, 131500, 128000],
      '휴대폰 요금': [55000, 55000, 55000, 55000, 55000, 49500],
      헬스장: [55000, 55000, 55000, 55000, 55000, 59000],
    };

    months.forEach((first, mi) => {
      const y = first.getFullYear();
      const m = first.getMonth();
      const ym = ymOf(first);
      const last = new Date(y, m + 1, 0).getDate();
      const day = (d) => Math.min(d, last);

      // 고정지출로 넣은 내역
      fixeds.forEach((t) => {
        if (ym < t.from || t.skips.includes(ym) || (t.off && ym >= t.offAt)) return;
        const [h, mi2] = t.time.split(':').map(Number);
        const amount = vary[t.memo] ? vary[t.memo][mi] : t.amount;
        add({ type: 'expense', amount, payee: t.payee, at: at(y, m, day(t.day), h, mi2), catId: t.catId, subId: t.subId,
          memo: t.memo, methodId: t.methodId, fixed: true, fixedId: t.id });
      });

      // 수입
      earn(C.pay, '월급', 3200000, '회사', '월급', at(y, m, 1, 9, 0), SALARY_ACC);
      earn(C.side, '이자', between(3000, 9000, 10), '은행', '예금 이자', at(y, m, day(20), 6, 0), SAVE_ACC);
      if (mi % 2 === 1) earn(C.side, '중고판매', between(15000, 90000, 1000), '중고거래', pick(['안 쓰는 모니터', '겨울 코트', '책 묶음', '자전거 용품']), at(y, m, day(12), 19, 30), SALARY_ACC);

      // 생활지출
      for (let d = 1; d <= last; d++) {
        const h = () => 8 + Math.floor(rnd() * 14);
        const mm = () => Math.floor(rnd() * 60);
        if (rnd() < 0.75) spend(C.food, '식당', between(8000, 16000), pick(['동네 김밥집', '국밥집', '분식집', '회사 앞 식당', '칼국수집']), '점심', at(y, m, d, 12, mm()), CHECK);
        if (rnd() < 0.45) spend(C.food, '카페', between(3500, 6800), pick(['골목 카페', '회사 앞 카페', '빵집']), pick(['커피', '라떼', '빵']), at(y, m, d, 15, mm()), CHECK);
        if (rnd() < 0.18) spend(C.food, '배달', between(18000, 32000), '배달 앱', pick(['치킨', '피자', '족발', '마라탕']), at(y, m, d, 19, mm()), CREDIT);
        if (d % 7 === 6) spend(C.food, '장보기', between(35000, 90000), pick(['동네 마트', '대형 마트']), '장보기', at(y, m, d, 17, mm()), CREDIT);
        if (rnd() < 0.6) spend(C.move, '대중교통', between(1400, 2900), pick(['버스', '지하철']), '출퇴근', at(y, m, d, 8, mm()), CHECK);
        if (rnd() < 0.06) spend(C.move, '택시', between(9000, 21000), '택시', '야근 귀가', at(y, m, d, 23, mm()), CREDIT);
        if (rnd() < 0.05) spend(C.shop, pick(['의류', '생활용품']), between(15000, 70000), pick(['온라인 쇼핑몰', '생활용품점', '옷가게']), pick(['티셔츠', '수건', '세제', '양말', '운동화']), at(y, m, d, h(), mm()), CREDIT);
        if (rnd() < 0.04) spend(C.fun, pick(['영화', '도서', '취미']), between(12000, 38000), pick(['영화관', '서점', '공방']), pick(['영화', '소설책', '원데이 클래스']), at(y, m, d, h(), mm()), CREDIT);
        if (rnd() < 0.03) spend(C.health, pick(['병원', '약국']), between(5000, 25000), pick(['동네 의원', '약국']), pick(['감기', '진료', '영양제']), at(y, m, d, h(), mm()), CHECK);
        if (rnd() < 0.02) spend(C.food, '식당', between(5000, 9000), '편의점', '간식', at(y, m, d, h(), mm()), CASH);
      }
      if (mi % 3 === 0) spend(C.gift, '선물', between(30000, 80000), '선물 가게', '친구 생일 선물', at(y, m, day(9), 18, 20), CREDIT);
    });

    // 변동지출 (평소와 다른 큰 지출: 합계에서 빼고 따로 본다)
    const back = (k, d, h) => { const f = months[5 - k]; return at(f.getFullYear(), f.getMonth(), Math.min(d, new Date(f.getFullYear(), f.getMonth() + 1, 0).getDate()), h, 0); };
    spend(C.shop, '전자기기', 1450000, '전자제품 매장', '노트북 교체', back(4, 14, 15), CREDIT, { skip: true });
    spend(C.trip, '숙소', 380000, '숙박 예약', '가족 여행 숙소', back(2, 8, 21), CREDIT, { skip: true });
    spend(C.trip, '현지', 164000, '여행지', '여행 식비', back(2, 10, 13), CREDIT, { skip: true });
    spend(C.gift, '경조사비', 100000, '친구', '결혼 축의금', back(1, 16, 11), BANK, { skip: true });
    spend(C.health, '병원', 230000, '치과', '치과 치료', back(0, 2, 10), CREDIT, { skip: true });

    entries.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    return {
      cats: Object.values(C),
      methods,
      accounts,
      entries,
      fixeds,
      fgroups,
      budgets: [{ id: 'monthly', life: 900000, vary: 300000 }],
    };
  }

  // ---------- 저장 (이 브라우저의 localStorage) ----------
  const isoNow = () => new Date().toISOString();
  function fresh() {
    const data = seed();
    const changes = [];
    Object.keys(data).forEach((c) => data[c].forEach((after, index) => changes.push({ c, op: 'create', id: after.id, index, after })));
    return { month: ymOf(new Date()), rev: 1, data, txs: [{ seq: 1, at: isoNow(), label: '데모 데이터', base: true, changes }] };
  }
  let db = null;
  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (saved && saved.month === ymOf(new Date()) && saved.data) return saved;
    } catch (err) { /* 새로 만든다 */ }
    return fresh();
  }
  function keep() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (err) { /* 저장이 안 되면 이 탭에서만 유지 */ }
  }
  db = load();
  keep();

  // ---------- 가짜 서버 ----------
  const reply = (status, body) =>
    Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
  const state = () => ({ rev: db.rev, data: db.data });
  const counts = () => Object.fromEntries(Object.keys(db.data).map((c) => [c, db.data[c].length]));

  function handle(path, query, body) {
    if (path === 'auth/status') return reply(200, { loggedIn: true, until: Date.now() + 12 * 3600 * 1000 });
    if (path === 'auth/login') return reply(200, { ok: true, until: Date.now() + 12 * 3600 * 1000 });
    if (path === 'auth/logout') {
      try { localStorage.removeItem(KEY); } catch (err) { /* 무시 */ }
      return reply(200, { ok: true });
    }
    if (path === 'state') {
      if (query.get('rev') === String(db.rev)) return reply(200, { rev: db.rev });
      return reply(200, state());
    }
    if (path === 'history') return reply(200, { txs: db.txs });
    if (path === 'import') return reply(409, { error: 'not_empty' });
    if (path === 'tx') {
      if (!body || body.rev !== db.rev || !body.tx || !Array.isArray(body.tx.changes)) return reply(409, state());
      const tx = clone(body.tx);
      window.CashbookHistory.apply(db.data, tx.changes);
      db.rev += 1;
      db.txs.push({ seq: db.rev, at: isoNow(), ...tx });
      keep();
      return reply(200, { rev: db.rev, counts: counts() });
    }
    return reply(404, { error: 'not_found' });
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    const m = url.origin === location.origin && url.pathname.match(/\/api\/(.+)$/);
    if (!m) return realFetch(input, init);
    let body = null;
    try { body = init.body ? JSON.parse(init.body) : null; } catch (err) { body = null; }
    return handle(m[1], url.searchParams, body);
  };

  // ---------- 화면: 데모 표시 ----------
  document.addEventListener('DOMContentLoaded', () => {
    document.documentElement.classList.add('demo');
    const brand = document.querySelector('.topbar .brand');
    if (brand) brand.insertAdjacentHTML('beforeend', ' <span class="demo-badge" title="가짜 데이터로 둘러보는 데모입니다. 바꾼 내용은 이 브라우저에만 남습니다.">데모</span>');
    const out = document.getElementById('logoutBtn');
    if (out) {
      out.textContent = '데모 초기화';
      out.title = '처음 데모 데이터로 되돌립니다';
    }
    // 화면 캡처용: 주소에 ?prev=N 이 있으면 지금 화면에서 '이전 달'을 N번 누른다 (README 그림을 꽉 찬 달로 찍으려고)
    const prev = Number(new URLSearchParams(location.search).get('prev')) || 0;
    if (prev > 0) {
      setTimeout(() => {
        for (let i = 0; i < Math.min(prev, 5); i++) {
          const btn = [...document.querySelectorAll('[aria-label="이전 달"]')].find((x) => x.offsetParent !== null);
          if (btn) btn.click();
        }
      }, 800);
    }
  });
})();
