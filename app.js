(() => {
  'use strict';

  // ---------- 유틸 ----------
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  // 카테고리 이모지 고르기 목록 (묶음 이름, 이모지들). 여기 없는 것은 입력 칸에 직접 넣으면 된다.
  const EMOJI_GROUPS = [
    ['먹을 것', '🍚 🍜 🍱 🍞 🥩 🍗 🍕 🍔 🍣 🥗 🍎 🍰 🍪 ☕ 🧋 🥤 🍺 🍷 🍶 🏪 🛒 🛍️'],
    ['집 · 생활', '🏠 🏢 🔑 🛋️ 🛏️ 🚿 🧻 🧴 🧼 🧹 🧺 🪴 💡 🔥 💧 📱 💻 📺 🌐 📶 🔧 🔨 📦 📮'],
    ['교통 · 차', '🚌 🚇 🚕 🚗 🛵 🚲 🚄 ✈️ 🚢 ⛽ 🅿️ 🛣️ 🔋'],
    ['건강 · 운동', '🏥 💊 🦷 👓 💉 🩺 🧘 💪 🏃 ⚽ 🏊 ⛳ 🎾 🏋️'],
    ['옷 · 꾸밈', '👕 👖 👗 👟 👜 🧢 💄 💍 ⌚ ✂️ 💇 💅 🧖'],
    ['여가 · 여행', '🎬 🎮 🎵 🎤 📚 🎨 📷 🎫 🎡 🏕️ 🏖️ ⛰️ 🧳 🏨 🗺️ 🎣 🎳'],
    ['가족 · 사람', '👶 🧒 🍼 🧸 🎒 🎓 ✏️ 🏫 👨‍👩‍👧 👵 👴 💑 🤝 🐶 🐱 🐾 🎁 💝 🎂 🎉 💐 🙏'],
    ['돈', '💰 💵 💴 💳 🏦 🏧 🪙 💸 📈 📉 📊 💼 🧾 📝 🛡️ 🏛️ ⚖️ 🎰 🥕 📲 🔄 ↩️'],
    ['기타', '🚬 ⭐ ❤️ 🔔 🎯 🏷️ 📌 ➕ ❓'],
  ].map(([name, list]) => [name, list.split(' ')]);
  const CHEV_L = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
  const CHEV_R = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

  const $ = (sel, root = document) => root.querySelector(sel);
  // 변동지출 켜고 끄기 버튼 (데이터에서는 skip). 내역이 보이는 곳마다 줄 끝에 붙인다 (누르면 맨 아래 toggleSkip이 받는다).
  // 변동지출은 합계에서 빠지고, 월별 통계 카드에서는 따로 센다. 수입에 켜면 '변동수입'으로 부른다.
  const SKIP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12c1.5-4 3-4 4.5 0s3 4 4.5 0 3-4 4.5 0 3 4 4.5 0"/></svg>';
  const skipName = (e) => (e.type === 'income' ? '변동수입' : '변동지출');
  const skipTo = (e) => (e.type === 'income' ? '변동수입으로' : '변동지출로');
  const skipBtn = (e) =>
    `<button type="button" class="skip-btn" data-skip="${e.id}" aria-pressed="${!!e.skip}" aria-label="${skipName(e)}" ` +
    `title="${e.skip ? `${skipName(e)} · 누르면 해제` : `${skipTo(e)} 표시`}">${SKIP_ICON}</button>`;
  const skipTag = (e) => `<span class="tag skip">${skipName(e)}</span>`;
  const pad = (n) => String(n).padStart(2, '0');
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const won = (n) => n.toLocaleString('ko-KR');
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toISO = (d) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const fromISO = (s) => {
    const [date, time] = s.split('T');
    const [y, m, d] = date.split('-').map(Number);
    const [h, mi] = time.split(':').map(Number);
    return new Date(y, m - 1, d, h, mi);
  };
  const ymOf = (y, m) => `${y}-${pad(m + 1)}`; // m은 0부터 (Date와 같음)
  const ymText = (ym) => `${ym.slice(0, 4)}.${ym.slice(5, 7)}`;
  const addYm = (ym, n) => {
    const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1);
    return ymOf(d.getFullYear(), d.getMonth());
  };
  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const firstGrapheme = (s) => {
    s = s.trim();
    if (!s) return '';
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const it = new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(s)[Symbol.iterator]();
      return it.next().value.segment;
    }
    return Array.from(s)[0];
  };

  // ---------- 데이터 ----------
  // cats:     [{ id, type: 'income'|'expense', emoji, name, subs: [{ id, name }] }]
  // methods:  [{ id, name }]   지출 수단
  // accounts: [{ id, name }]   수입 계좌
  // entries:  [{ id, type, amount, memo (내역), payee (거래처), at: 'YYYY-MM-DDTHH:mm', catId, subId,
  //              methodId, fixed (지출) | accountId (수입), skip (합계 제외, 켰을 때만 true로 들어 있다),
  //              fixedId (고정지출에서 넣은 내역이면 그 고정지출 id) }]
  // fixeds:   [{ id, memo, payee, amount, catId, subId, methodId, day, time, from, skips, off, offAt, hidden, group }]  고정지출 템플릿 (아래 '고정지출')
  //            group 은 fgroups 의 id (고정지출 탭의 카드는 결제일 순)
  // fgroups:  [{ id, name }]  고정지출 그룹 (배열 순서가 화면 순서)
  // budgets:  [{ id: 'monthly', life, vary }]  대시보드의 한 달 목표 생활지출 · 변동지출 (0이면 목표 없음)
  //
  // 데이터는 서버에 있다 (store.js → server.py). 시작할 때 받아 온 것을 그대로 쓰고,
  // 바꿀 때마다 직전과 달라진 점만 한 묶음으로 서버에 보낸다. 서버가 그 묶음을 변경 기록에 남긴다.
  const Store = window.CashbookStore;
  const H = window.CashbookHistory;
  const db = Store.data;
  let histSnapshot = H.clone(H.pickState(db)); // 마지막으로 보낸 시점의 데이터 사본 (다음 저장 때 이것과 비교한다)

  // label은 무슨 일이었는지(예: '내역 추가'), extra는 되돌리기/다시 실행 표시({ undo: 번호 } 등).
  function save(label, extra) {
    const changes = H.diff(histSnapshot, db);
    if (!changes.length) return;
    histSnapshot = H.clone(H.pickState(db));
    Store.commit({ label: label || '변경', ...extra, changes });
  }

  // 서버의 데이터로 통째로 바뀌었을 때 (다른 탭·기기에서 바뀜, 저장 충돌 등) 화면을 다시 맞춘다
  Store.onReplace = () => {
    histSnapshot = H.clone(H.pickState(db));
    renderForm();
    refresh();
  };
  Store.onNotice = (msg) => toast(msg);
  if (Store.startNotice) setTimeout(() => toast(Store.startNotice), 400);

  // ---------- 히스토리 (history.js) ----------
  // 화면에서는 쓰지 않는다. 모든 생성·수정·삭제가 서버에 남아 있어 나중에 되돌리기·다시 실행·특정 시점 복원을 할 수 있다.
  // 히스토리로 데이터를 옮긴 뒤 화면을 다시 맞춘다
  function afterHistoryJump() {
    resetForm();
    refresh();
  }
  // 콘솔용: await cashbook.history.undo() 처럼 쓴다 (서버에서 기록을 받아 오므로 모두 await가 필요하다)
  window.cashbook = {
    history: {
      list: () => Store.history(),
      stacks: async () => H.stacks(await Store.history()),
      replay: async (upTo) => H.replay(await Store.history(), upTo),
      // 가장 최근 변경 한 묶음을 되돌린다. 되돌린 것도 기록으로 남는다.
      async undo() {
        const txs = await Store.history();
        const { undo } = H.stacks(txs);
        const seq = undo[undo.length - 1];
        const tx = txs.find((t) => t.seq === seq);
        if (!tx) return null;
        H.apply(db, H.invert(tx.changes));
        save(`되돌리기: ${tx.label}`, { undo: seq });
        afterHistoryJump();
        return seq;
      },
      // 방금 되돌린 묶음을 다시 실행한다
      async redo() {
        const txs = await Store.history();
        const { redo } = H.stacks(txs);
        const seq = redo[redo.length - 1];
        const tx = txs.find((t) => t.seq === seq);
        if (!tx) return null;
        H.apply(db, tx.changes);
        save(`다시 실행: ${tx.label}`, { redo: seq });
        afterHistoryJump();
        return seq;
      },
      // seq번 묶음까지만 적용된 상태로 되돌린다. 이것도 새 기록으로 남아 다시 되돌릴 수 있다.
      async rollbackTo(seq) {
        const txs = await Store.history();
        if (!Number.isInteger(seq) || seq < 1 || !txs.some((t) => t.seq === seq)) return false;
        const state = H.replay(txs, seq);
        H.COLS.forEach((c) => { db[c] = state[c]; });
        save(`${seq}번 기록 시점으로 롤백`);
        afterHistoryJump();
        return true;
      },
    },
  };
  const now = new Date();

  // 입력 폼 상태 (금액·메모·고정지출은 DOM 값이 원본)
  // fixedId: 고정지출로 넣은 내역을 고치는 중이면 그 고정지출 id. 고정지출 · 합계 제외는 폼에서 바꾸지 않는다
  // (고정지출은 고정지출 탭에서, 합계 제외는 줄 끝 버튼으로). 고쳐 저장해도 원래 값을 그대로 둔다.
  const f = { id: null, type: 'expense', dt: new Date(), catId: null, subId: null, payId: null, fixedId: null };
  // 새 내역용 날짜/시간. 처음엔 페이지를 연 시각이고, 수정하러 갔다 와도 유지된다.
  let draftDt = f.dt;
  // 칩 편집 UI 상태
  const ui = { edit: { cat: false, sub: false, pay: false }, editor: null, err: { cat: false, sub: false, pay: false } };
  // 달력이 보여주는 달 / 내역이 보여주는 달
  let calY = now.getFullYear();
  let calM = now.getMonth();
  let viewY = now.getFullYear();
  let viewM = now.getMonth();
  let filter = 'all';
  let query = ''; // 내역 검색어

  const el = {
    form: $('#entryForm'),
    amount: $('#amount'),
    amountErr: $('#amountErr'),
    payeeErr: $('#payeeErr'),
    memoErr: $('#memoErr'),
    payee: $('#payee'),
    hh: $('#hh'),
    mm: $('#mm'),
    memo: $('#memo'),
    groups: $('#groups'),
    list: $('#list'),
  };

  // ---------- 날짜 · 시간 ----------
  function setDt(d) {
    f.dt = d;
    if (!f.id) draftDt = d;
    calY = d.getFullYear();
    calM = d.getMonth();
    renderDt();
  }

  function renderDt() {
    const d = f.dt;
    $('#dateLabel').textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`;
    renderCal();
    if (document.activeElement !== el.hh) el.hh.value = pad(d.getHours());
    if (document.activeElement !== el.mm) el.mm.value = pad(d.getMinutes());
  }

  function renderCal() {
    const startWd = new Date(calY, calM, 1).getDay();
    const days = new Date(calY, calM + 1, 0).getDate();
    const today = new Date();
    let h =
      `<div class="cal-head">` +
      `<button type="button" class="icon-btn sm" data-nav="-1" aria-label="이전 달">${CHEV_L}</button>` +
      `<span>${calY}년 ${calM + 1}월</span>` +
      `<button type="button" class="icon-btn sm" data-nav="1" aria-label="다음 달">${CHEV_R}</button>` +
      `</div><div class="cal-grid">`;
    h += WD.map((w, i) => `<span class="cal-wd ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</span>`).join('');
    h += '<span></span>'.repeat(startWd);
    for (let day = 1; day <= days; day++) {
      const dt = new Date(calY, calM, day);
      const on = sameDay(dt, f.dt);
      const cls = [
        'cal-day',
        on ? 'on' : '',
        sameDay(dt, today) ? 'today' : '',
        dt.getDay() === 0 ? 'sun' : dt.getDay() === 6 ? 'sat' : '',
      ].join(' ');
      h += `<button type="button" class="${cls}" data-day="${day}" aria-label="${calM + 1}월 ${day}일" aria-pressed="${on}">${day}</button>`;
    }
    $('#cal').innerHTML = h + '</div>';
  }

  $('#cal').addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      const d = new Date(calY, calM + Number(nav.dataset.nav), 1);
      calY = d.getFullYear();
      calM = d.getMonth();
      renderCal();
      return;
    }
    const day = e.target.closest('[data-day]');
    if (day) setDt(new Date(calY, calM, Number(day.dataset.day), f.dt.getHours(), f.dt.getMinutes()));
  });

  // 시/분 입력: 숫자만 치면 자동으로 다음 칸으로, ↑↓·휠로 1씩 조절
  function bindTime(input, max, next) {
    const get = () => (input === el.hh ? f.dt.getHours() : f.dt.getMinutes());
    const apply = (n) => {
      const d = new Date(f.dt);
      if (input === el.hh) d.setHours(n);
      else d.setMinutes(n);
      setDt(d);
    };
    const step = (delta) => {
      const n = (get() + delta + max + 1) % (max + 1);
      apply(n);
      input.value = pad(n);
      input.select();
    };

    input.addEventListener('focus', () => input.select());
    input.addEventListener('blur', () => { input.value = pad(get()); });
    input.addEventListener('input', () => {
      const v = input.value.replace(/\D/g, '').slice(0, 2);
      input.value = v;
      if (!v) return;
      const n = Math.min(parseInt(v, 10), max);
      apply(n);
      if (v.length === 2 || n * 10 > max) {
        input.value = pad(n);
        if (next) next.focus();
      }
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); step(-1); }
      else if (e.key === ':' && next) { e.preventDefault(); next.focus(); }
    });
    input.addEventListener('wheel', (e) => {
      if (document.activeElement !== input) return;
      e.preventDefault();
      step(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });
  }
  bindTime(el.hh, 23, el.mm);
  bindTime(el.mm, 59, null);

  // ---------- 금액 ----------
  el.amount.addEventListener('input', () => {
    const a = el.amount;
    const digitsBefore = a.value.slice(0, a.selectionStart).replace(/\D/g, '').length;
    const digits = a.value.replace(/\D/g, '').slice(0, 13);
    a.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
    let pos = 0;
    for (let seen = 0; seen < digitsBefore && pos < a.value.length; pos++) {
      if (/\d/.test(a.value[pos])) seen++;
    }
    a.setSelectionRange(pos, pos);
    setFieldErr(el.amountErr, false);
  });
  el.payee.addEventListener('input', () => setFieldErr(el.payeeErr, false));
  el.memo.addEventListener('input', () => setFieldErr(el.memoErr, false));

  // ---------- 필수값 에러 표시 ----------
  function setFieldErr(errEl, on) {
    errEl.hidden = !on;
    errEl.closest('.card').classList.toggle('invalid', on);
  }
  function clearErrors() {
    setFieldErr(el.amountErr, false);
    setFieldErr(el.payeeErr, false);
    setFieldErr(el.memoErr, false);
    ui.err = { cat: false, sub: false, pay: false };
  }

  // ---------- 자동완성 (내역 · 거래처) ----------
  // 한글은 조합 중인 글자("스타"를 치는 도중의 "슽")도 맞도록 자모로 풀어서 비교한다.
  const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
  const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅗㅏ', 'ㅗㅐ', 'ㅗㅣ', 'ㅛ', 'ㅜ', 'ㅜㅓ', 'ㅜㅔ', 'ㅜㅣ', 'ㅠ', 'ㅡ', 'ㅡㅣ', 'ㅣ'];
  const JONG = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  const COMPOUND = {
    ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ',
    ㅘ: 'ㅗㅏ', ㅙ: 'ㅗㅐ', ㅚ: 'ㅗㅣ', ㅝ: 'ㅜㅓ', ㅞ: 'ㅜㅔ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ',
  };
  const syllable = (ch) => {
    const c = ch.charCodeAt(0) - 0xac00;
    return c >= 0 && c <= 11171 ? c : -1;
  };
  function toJamo(str) {
    let out = '';
    for (const ch of str.toLowerCase()) {
      const c = syllable(ch);
      out += c < 0 ? COMPOUND[ch] || ch : CHO[Math.floor(c / 588)] + JUNG[Math.floor((c % 588) / 28)] + JONG[c % 28];
    }
    return out;
  }
  function toCho(str) {
    let out = '';
    for (const ch of str.toLowerCase()) {
      const c = syllable(ch);
      out += c < 0 ? ch : CHO[Math.floor(c / 588)];
    }
    return out;
  }

  // 지금 종류(수입/지출)에서 써 본 값 중 입력과 맞는 것. 앞에서부터 맞는 것 먼저, 그다음 최근 순.
  function suggestValues(field, query) {
    const q = query.trim();
    if (!q) return [];
    const choOnly = /^[ㄱ-ㅎ]+$/.test(q); // "ㅅㅌㅂㅅ"처럼 초성만 친 경우
    const needle = choOnly ? q : toJamo(q);
    const latest = new Map();
    for (const e of db.entries) {
      const v = e[field];
      if (e.type !== f.type || !v) continue;
      if (!latest.has(v) || latest.get(v) < e.at) latest.set(v, e.at);
    }
    const hits = [];
    for (const [v, at] of latest) {
      if (v === q) continue;
      const i = (choOnly ? toCho(v) : toJamo(v)).indexOf(needle);
      if (i >= 0) hits.push({ v, at, rank: i === 0 ? 0 : 1 });
    }
    hits.sort((x, y) => x.rank - y.rank || (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));
    return hits.slice(0, 8).map((x) => x.v);
  }

  const suggestClosers = [];
  const closeSuggests = () => suggestClosers.forEach((close) => close());

  function attachSuggest(input, field, errEl, onChoose) {
    const box = document.createElement('ul');
    box.className = 'suggest';
    box.id = `${input.id}Suggest`;
    box.setAttribute('role', 'listbox');
    box.hidden = true;
    input.closest('.card').appendChild(box);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', box.id);
    input.setAttribute('aria-expanded', 'false');

    let items = [];
    let active = -1;
    const paint = () => {
      box.innerHTML = items
        .map((v, i) => `<li role="option" id="${box.id}-${i}" data-i="${i}" class="${i === active ? 'on' : ''}" aria-selected="${i === active}">${esc(v)}</li>`)
        .join('');
      box.hidden = !items.length;
      input.setAttribute('aria-expanded', String(items.length > 0));
      if (active >= 0) {
        input.setAttribute('aria-activedescendant', `${box.id}-${active}`);
        box.children[active].scrollIntoView({ block: 'nearest' });
      } else {
        input.removeAttribute('aria-activedescendant');
      }
    };
    const close = () => {
      items = [];
      active = -1;
      paint();
    };
    const choose = (i) => {
      input.value = items[i];
      setFieldErr(errEl, false);
      close();
      if (onChoose) onChoose(input.value);
    };
    suggestClosers.push(close);

    input.addEventListener('input', () => {
      items = suggestValues(field, input.value);
      active = -1;
      paint();
    });
    input.addEventListener('blur', close);
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || !items.length) return; // 한글 조합 중 키는 건드리지 않는다
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = items.length;
        active = e.key === 'ArrowDown' ? (active + 1) % n : active <= 0 ? n - 1 : active - 1;
        paint();
      } else if (e.key === 'Enter' && active >= 0) {
        e.preventDefault(); // 고른 값만 넣고, 저장은 하지 않는다
        choose(active);
      } else if (e.key === 'Escape') {
        close();
      }
    });
    // mousedown에서 막아야 입력칸 포커스가 유지된다
    box.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const li = e.target.closest('li');
      if (li) choose(Number(li.dataset.i));
    });
  }
  attachSuggest(el.memo, 'memo', el.memoErr);
  attachSuggest(el.payee, 'payee', el.payeeErr, applyPayeeDefaults);

  // 거래처를 목록에서 고르면, 그 거래처의 가장 최근 내역대로 카테고리 · 수단(계좌) · 고정지출을 채운다
  function applyPayeeDefaults(payee) {
    let last = null;
    for (const e of db.entries) {
      if (e.type !== f.type || e.payee !== payee || e.id === f.id) continue;
      if (!last || e.at >= last.at) last = e;
    }
    if (!last) return;

    // 그 사이 삭제된 카테고리·수단이면 지금 고른 값을 건드리지 않는다
    const cat = db.cats.find((c) => c.id === last.catId && c.type === f.type);
    if (cat) {
      f.catId = cat.id;
      f.subId = cat.subs.some((x) => x.id === last.subId) ? last.subId : null;
      ui.err.cat = false;
      if (f.subId) ui.err.sub = false;
    }
    const payId = f.type === 'expense' ? last.methodId : last.accountId;
    if (payList().some((x) => x.id === payId)) {
      f.payId = payId;
      ui.err.pay = false;
    }
    ui.editor = null;
    renderGroups();
  }

  // ---------- 카테고리 대/소 · 수단 · 계좌 ----------
  const payKey = () => (f.type === 'expense' ? 'methodId' : 'accountId');
  const payList = () => (f.type === 'expense' ? db.methods : db.accounts);
  const curCat = () => db.cats.find((c) => c.id === f.catId && c.type === f.type);

  // 히스토리 설명에 쓰는 이름
  const kindLabel = (kind) => (kind === 'cat' ? '카테고리 대' : kind === 'sub' ? '카테고리 소' : f.type === 'expense' ? '수단' : '계좌');

  function groupItems(kind) {
    if (kind === 'cat') return db.cats.filter((c) => c.type === f.type);
    if (kind === 'sub') return curCat() ? curCat().subs : [];
    return payList();
  }

  function renderGroups() {
    const cat = curCat();
    const defs = [{ kind: 'cat', label: '카테고리 대', sel: f.catId }];
    if (cat) defs.push({ kind: 'sub', label: `카테고리 소${f.type === 'income' ? ' (선택)' : ''} · ${cat.emoji} ${cat.name}`, sel: f.subId });
    defs.push({ kind: 'pay', label: f.type === 'expense' ? '수단' : '계좌', sel: f.payId });

    const blocks = defs
      .map(({ kind, label, sel }) => {
        const items = groupItems(kind);
        const editing = ui.edit[kind];
        const ed = ui.editor && ui.editor.kind === kind ? ui.editor : null;
        const chips = items
          .map((it) => {
            const cls = [
              'chip',
              !editing && it.id === sel ? 'on' : '',
              editing ? 'editing' : '',
              ed && ed.id === it.id ? 'target' : '',
            ].join(' ');
            const text = kind === 'cat' ? `${esc(it.emoji)} ${esc(it.name)}` : esc(it.name);
            return `<button type="button" class="${cls}" data-id="${it.id}" ${editing ? 'draggable="true"' : ''} aria-pressed="${!editing && it.id === sel}">${text}</button>`;
          })
          .join('');
        return (
          `<div class="group" data-kind="${kind}">` +
          `<div class="field-head"><span class="label ${kind === 'pay' ? 'k-pay' : 'k-cat'}">${esc(label)}</span>` +
          `<button type="button" class="link-btn ${editing ? 'on' : ''}" data-act="toggle-edit">${editing ? '완료' : '편집'}</button>` +
          `</div>` +
          `<div class="chips">${chips}` +
          (editing ? `<button type="button" class="chip add" data-act="add">+ 추가</button>` : '') +
          (!editing && !items.length ? `<span class="hint">아직 없어요. 편집을 눌러 추가하세요.</span>` : '') +
          `</div>` +
          (ui.err[kind]
            ? `<p class="error">${kind === 'cat' ? '카테고리 대를' : kind === 'sub' ? '카테고리 소를' : f.type === 'expense' ? '수단을' : '계좌를'} 선택하세요</p>`
            : '') +
          (editing && items.length > 1 && !ed ? `<p class="hint">눌러서 수정 · 끌어서 순서 변경</p>` : '') +
          (ed ? editorHtml(kind, ed) : '') +
          `</div>`
        );
      });
    const payBlock = blocks.pop();
    el.groups.innerHTML =
      `<div class="card ${ui.err.cat || (ui.err.sub && cat) ? 'invalid' : ''}">${blocks.join('')}</div>` +
      `<div class="card ${ui.err.pay ? 'invalid' : ''}">${payBlock}</div>`;
  }

  function editorHtml(kind, ed) {
    const items = groupItems(kind);
    const item = ed.id ? items.find((it) => it.id === ed.id) : null;
    const idx = items.indexOf(item);
    const isCat = kind === 'cat';
    return (
      `<div class="editor"><div class="editor-row">` +
      (isCat
        ? `<input class="text-in emoji-in" value="${item ? esc(item.emoji) : ''}" placeholder="🙂" aria-label="이모지">`
        : '') +
      `<input class="text-in name-in" value="${item ? esc(item.name) : ''}" placeholder="이름" maxlength="20" aria-label="이름">` +
      `<button type="button" class="btn small primary" data-act="ed-save">${item ? '저장' : '추가'}</button>` +
      (item ? `<button type="button" class="btn small danger" data-act="ed-del">삭제</button>` : '') +
      `<button type="button" class="btn small" data-act="ed-cancel">취소</button>` +
      `</div>` +
      (item && items.length > 1
        ? `<div class="editor-row order-row"><span class="hint">순서</span>` +
          `<button type="button" class="btn small" data-act="ed-move" data-dir="-1" ${idx === 0 ? 'disabled' : ''}>◀ 앞으로</button>` +
          `<button type="button" class="btn small" data-act="ed-move" data-dir="1" ${idx === items.length - 1 ? 'disabled' : ''}>뒤로 ▶</button>` +
          `</div>`
        : '') +
      (isCat
        ? `<div class="emoji-grid">${EMOJI_GROUPS.map(([name, list]) =>
            `<span class="emoji-label">${name}</span>` +
            list.map((m) => `<button type="button" data-emoji="${m}" aria-label="${m}">${m}</button>`).join('')).join('')}</div>`
        : '') +
      `</div>`
    );
  }

  function openEditor(kind, id) {
    ui.editor = { kind, id };
    renderGroups();
    const name = $(`[data-kind="${kind}"] .name-in`, el.groups);
    name.focus();
    name.select();
  }

  function saveEditor() {
    const { kind, id } = ui.editor;
    const box = $(`[data-kind="${kind}"] .editor`, el.groups);
    const nameIn = $('.name-in', box);
    const emojiIn = $('.emoji-in', box);
    const name = nameIn.value.trim();
    const emoji = emojiIn ? firstGrapheme(emojiIn.value) : '';

    if (emojiIn) emojiIn.classList.toggle('invalid', !emoji);
    nameIn.classList.toggle('invalid', !name);
    if (emojiIn && !emoji) return emojiIn.focus();
    if (!name) return nameIn.focus();

    const items = groupItems(kind);
    if (id) {
      const it = items.find((x) => x.id === id);
      it.name = name;
      if (kind === 'cat') it.emoji = emoji;
    } else {
      const it = { id: uid(), name };
      if (kind === 'cat') Object.assign(it, { type: f.type, emoji, subs: [] });
      // groupItems('cat')은 필터된 복사본이라 원본에 직접 넣는다
      (kind === 'cat' ? db.cats : items).push(it);
      // 새로 만든 항목은 바로 선택
      if (kind === 'cat') { f.catId = it.id; f.subId = null; }
      else if (kind === 'sub') f.subId = it.id;
      else f.payId = it.id;
      ui.err[kind] = false;
      if (kind === 'cat') ui.err.sub = false;
    }
    ui.editor = null;
    save(`${kindLabel(kind)} ${id ? '수정' : '추가'}`);
    renderGroups();
    renderLedger();
  }

  // id 항목을 targetId 항목의 앞(after=false) 또는 뒤(after=true)로 옮긴다
  function moveItem(kind, id, targetId, after) {
    const arr = kind === 'cat' ? db.cats : kind === 'sub' ? curCat().subs : payList();
    const from = arr.findIndex((x) => x.id === id);
    if (from < 0 || id === targetId) return;
    const [item] = arr.splice(from, 1);
    const to = arr.findIndex((x) => x.id === targetId);
    if (to < 0) { arr.splice(from, 0, item); return; }
    arr.splice(to + (after ? 1 : 0), 0, item);
    save(`${kindLabel(kind)} 순서 변경`);
  }

  function moveEditorItem(dir) {
    const { kind, id } = ui.editor;
    const items = groupItems(kind);
    const neighbor = items[items.findIndex((x) => x.id === id) + dir];
    if (!neighbor) return;
    // 편집기에 치던 값은 다시 그려도 남겨 둔다
    const box = $(`[data-kind="${kind}"] .editor`, el.groups);
    const typed = { name: $('.name-in', box).value, emoji: $('.emoji-in', box) ? $('.emoji-in', box).value : null };
    moveItem(kind, id, neighbor.id, dir > 0);
    renderGroups();
    const next = $(`[data-kind="${kind}"] .editor`, el.groups);
    $('.name-in', next).value = typed.name;
    if (typed.emoji !== null) $('.emoji-in', next).value = typed.emoji;
    const btn = $(`[data-act="ed-move"][data-dir="${dir}"]:not(:disabled)`, next) || $('[data-act="ed-move"]:not(:disabled)', next);
    if (btn) btn.focus();
  }

  function deleteEditorItem() {
    const { kind, id } = ui.editor;
    const key = kind === 'cat' ? 'catId' : kind === 'sub' ? 'subId' : payKey();
    const used = db.entries.filter((e) => e[key] === id).length;
    const what = kind === 'cat' ? '카테고리(하위 카테고리 포함)' : kind === 'sub' ? '카테고리' : f.type === 'expense' ? '수단' : '계좌';
    const msg = used
      ? `이 ${what}를 삭제할까요?\n사용 중인 내역 ${used}건은 해당 항목이 비워집니다.`
      : `이 ${what}를 삭제할까요?`;
    if (!confirm(msg)) return;

    if (kind === 'cat') {
      db.cats = db.cats.filter((c) => c.id !== id);
      db.entries.forEach((e) => { if (e.catId === id) { e.catId = null; e.subId = null; } });
      db.fixeds.forEach((t) => { if (t.catId === id) { t.catId = null; t.subId = null; } });
      if (f.catId === id) { f.catId = null; f.subId = null; }
    } else if (kind === 'sub') {
      const cat = curCat();
      cat.subs = cat.subs.filter((s) => s.id !== id);
      db.entries.forEach((e) => { if (e.subId === id) e.subId = null; });
      db.fixeds.forEach((t) => { if (t.subId === id) t.subId = null; });
      if (f.subId === id) f.subId = null;
    } else {
      const listKey = f.type === 'expense' ? 'methods' : 'accounts';
      db[listKey] = db[listKey].filter((p) => p.id !== id);
      db.entries.forEach((e) => { if (e[key] === id) e[key] = null; });
      if (listKey === 'methods') db.fixeds.forEach((t) => { if (t.methodId === id) t.methodId = null; });
      if (f.payId === id) f.payId = null;
    }
    ui.editor = null;
    save(`${kindLabel(kind)} 삭제`);
    renderGroups();
    renderLedger();
  }

  el.groups.addEventListener('click', (e) => {
    const group = e.target.closest('[data-kind]');
    if (!group) return;
    const kind = group.dataset.kind;

    const emojiBtn = e.target.closest('[data-emoji]');
    if (emojiBtn) {
      $('.emoji-in', group).value = emojiBtn.dataset.emoji;
      $('.emoji-in', group).classList.remove('invalid');
      $('.name-in', group).focus();
      return;
    }

    const act = e.target.closest('[data-act]');
    if (act) {
      switch (act.dataset.act) {
        case 'add': return openEditor(kind, null);
        case 'toggle-edit':
          ui.edit[kind] = !ui.edit[kind];
          ui.editor = null;
          return renderGroups();
        case 'ed-save': return saveEditor();
        case 'ed-del': return deleteEditorItem();
        case 'ed-move': return moveEditorItem(Number(act.dataset.dir));
        case 'ed-cancel':
          ui.editor = null;
          return renderGroups();
      }
    }

    const chip = e.target.closest('.chip[data-id]');
    if (!chip) return;
    const id = chip.dataset.id;
    if (ui.edit[kind]) return openEditor(kind, id);

    // 선택 / 다시 누르면 선택 해제
    if (kind === 'cat') {
      f.catId = f.catId === id ? null : id;
      f.subId = null;
      ui.edit.sub = false;
      ui.err.sub = false;
      if (f.catId) ui.err.cat = false;
    } else if (kind === 'sub') {
      f.subId = f.subId === id ? null : id;
      if (f.subId) ui.err.sub = false;
    } else {
      f.payId = f.payId === id ? null : id;
      if (f.payId) ui.err.pay = false;
    }
    ui.editor = null;
    renderGroups();
  });

  let drag = null; // { kind, id }
  const clearDropMarks = () =>
    el.groups.querySelectorAll('.drop-before, .drop-after').forEach((c) => c.classList.remove('drop-before', 'drop-after'));
  function dropTarget(e) {
    if (!drag) return null;
    const chip = e.target.closest('.chip[data-id]');
    if (!chip || chip.dataset.id === drag.id || chip.closest('[data-kind]').dataset.kind !== drag.kind) return null;
    const r = chip.getBoundingClientRect();
    return { chip, after: e.clientX > r.left + r.width / 2 };
  }
  el.groups.addEventListener('dragstart', (e) => {
    const chip = e.target.closest && e.target.closest('.chip[data-id]');
    if (!chip) return;
    drag = { kind: chip.closest('[data-kind]').dataset.kind, id: chip.dataset.id };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', chip.dataset.id);
    chip.classList.add('dragging');
  });
  el.groups.addEventListener('dragover', (e) => {
    const t = dropTarget(e);
    clearDropMarks();
    if (!t) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    t.chip.classList.add(t.after ? 'drop-after' : 'drop-before');
  });
  el.groups.addEventListener('drop', (e) => {
    const t = dropTarget(e);
    if (!t) return;
    e.preventDefault();
    moveItem(drag.kind, drag.id, t.chip.dataset.id, t.after);
    drag = null;
    ui.editor = null;
    renderGroups();
  });
  el.groups.addEventListener('dragend', () => {
    drag = null;
    clearDropMarks();
    el.groups.querySelectorAll('.dragging').forEach((c) => c.classList.remove('dragging'));
  });

  el.groups.addEventListener('keydown', (e) => {
    if (!ui.editor || !e.target.closest('.editor')) return;
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
      if (e.isComposing) return; // 한글 조합 중 Enter는 무시
      e.preventDefault();
      saveEditor();
    } else if (e.key === 'Escape') {
      ui.editor = null;
      renderGroups();
    }
  });

  // ---------- 입력 폼 ----------
  function renderForm() {
    const editing = !!f.id;
    $('#panelTitle').textContent = editing ? `${f.type === 'expense' ? '지출' : '수입'} 내역 수정` : '새 내역';
    $('#panel').classList.toggle('editing', editing);
    document.querySelectorAll('#typeSeg button').forEach((b) => {
      const on = b.dataset.type === f.type;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
    $('#saveBtn').textContent = editing ? '수정 저장' : '저장';
    // 이미 등록된 내역은 지출/수입을 바꿀 수 없다. 그 자리에 삭제·취소가 온다.
    $('#typeSeg').hidden = editing;
    $('#editActions').hidden = !editing;
    el.payee.placeholder = f.type === 'expense' ? '예: 스타벅스' : '예: 회사';
    closeSuggests();
    renderGroups();
    renderDt();
  }

  function resetForm() {
    f.id = null;
    f.catId = f.subId = f.payId = null;
    f.fixedId = null;
    f.dt = draftDt; // 새 내역은 마지막으로 고른 날짜/시간을 그대로 이어간다
    calY = f.dt.getFullYear();
    calM = f.dt.getMonth();
    el.amount.value = '';
    el.payee.value = '';
    el.memo.value = '';
    clearErrors();
    ui.editor = null;
    ui.edit = { cat: false, sub: false, pay: false };
    renderForm();
  }

  function startEdit(id) {
    const e = db.entries.find((x) => x.id === id);
    if (!e) return;
    f.id = e.id;
    f.type = e.type;
    f.dt = fromISO(e.at);
    f.catId = e.catId || null;
    f.subId = e.subId || null;
    f.payId = (e.type === 'expense' ? e.methodId : e.accountId) || null;
    f.fixedId = fixedById(e.fixedId) ? e.fixedId : null;
    calY = f.dt.getFullYear();
    calM = f.dt.getMonth();
    el.amount.value = won(e.amount);
    el.payee.value = e.payee || '';
    el.memo.value = e.memo || '';
    clearErrors();
    ui.editor = null;
    ui.edit = { cat: false, sub: false, pay: false };
    renderForm();
    renderLedger();
    el.amount.focus();
  }

  $('#typeSeg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (!b || b.dataset.type === f.type) return;
    f.type = b.dataset.type;
    f.catId = f.subId = f.payId = null; // 카테고리·수단/계좌는 수입/지출별로 따로
    f.fixedId = null;
    ui.err = { cat: false, sub: false, pay: false };
    ui.editor = null;
    ui.edit = { cat: false, sub: false, pay: false };
    renderForm();
  });

  // Enter로 낸 저장인지 구분한다 (버튼 클릭과 동작이 다르다)
  let enterDown = false;
  el.form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
    enterDown = true;
    setTimeout(() => { enterDown = false; }, 0);
  });

  el.form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const byEnter = enterDown;
    enterDown = false;
    const amount = parseInt(el.amount.value.replace(/\D/g, ''), 10);
    // 금액 · 내역 · 거래처 · 카테고리 대/소 · 수단(수입은 계좌)은 필수. 단, 수입의 카테고리 소는 비워도 된다.
    const bad = {
      amount: !amount,
      memo: !el.memo.value.trim(),
      payee: !el.payee.value.trim(),
      cat: !curCat(),
      sub: f.type === 'expense' && !!curCat() && !curCat().subs.some((x) => x.id === f.subId), // 수입은 소가 선택 사항
      pay: !payList().some((p) => p.id === f.payId),
    };
    setFieldErr(el.amountErr, bad.amount);
    setFieldErr(el.payeeErr, bad.payee);
    setFieldErr(el.memoErr, bad.memo);
    ui.err = { cat: bad.cat, sub: bad.sub, pay: bad.pay };
    if (bad.amount || bad.memo || bad.payee || bad.cat || bad.sub || bad.pay) {
      renderGroups();
      if (bad.amount) el.amount.focus();
      else if (bad.memo) el.memo.focus();
      else if (bad.payee) el.payee.focus();
      else {
        const g = $(`[data-kind="${bad.cat ? 'cat' : bad.sub ? 'sub' : 'pay'}"]`, el.groups);
        ($('.chip[data-id]', g) || $('[data-act="toggle-edit"]', g)).focus();
        g.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    const entry = {
      id: f.id || uid(),
      type: f.type,
      amount,
      payee: el.payee.value.trim(),
      at: toISO(f.dt),
      catId: curCat() ? f.catId : null,
      subId: curCat() ? f.subId : null,
      memo: el.memo.value.trim(),
    };
    const prev = db.entries.find((x) => x.id === entry.id) || null;
    let note = ''; // 토스트 뒤에 붙일 고정지출 안내
    let label = prev ? '내역 수정' : '내역 추가';
    if (f.type === 'expense') {
      entry.methodId = f.payId;
      // 고정지출 표시와 연결은 원래 내역 그대로
      entry.fixed = !!(prev && prev.fixed);
      if (prev && prev.fixedId) entry.fixedId = prev.fixedId;
      const t = f.fixedId ? fixedById(f.fixedId) : null; // 연결된 고정지출 (지운 것이면 null)
      if (t) {
        // 이번에 바꾼 값이 고정지출과 다르면 고정지출도 바꿀지 묻는다
        const diffs = fixedDiffs(t, entry, prev);
        if (diffs.length) {
          const v = await ask({
            title: `'${t.memo}' 고정지출도 바꿀까요?`,
            desc: '고정지출을 바꾸면 앞으로 넣는 달부터 적용돼요. 이미 넣은 다른 내역은 그대로예요.',
            body:
              `<div class="ask-list">` +
              diffs
                .map((d) =>
                  `<div class="ask-row"><span class="ask-k">${d.label}</span><span class="ask-from">${esc(d.from)}</span>` +
                  `<span class="ask-arrow" aria-hidden="true">→</span><span class="ask-to">${esc(d.to)}</span></div>`,
                )
                .join('') +
              `</div>`,
            buttons: [
              { label: '이 내역만', value: 'one' },
              { label: '고정지출도 바꾸기', value: 'both', cls: 'primary' },
            ],
          });
          if (!v) return; // 창을 그냥 닫으면 저장하지 않고 고치던 그대로 둔다
          if (v === 'both') {
            diffs.forEach((d) => d.apply());
            note = ' · 고정지출도 바꿨어요';
            label += ' · 고정지출 수정';
          }
        }
      }
    } else {
      entry.accountId = f.payId;
    }
    if (prev && prev.skip) entry.skip = true; // 합계 제외도 원래 내역 그대로

    const idx = db.entries.findIndex((x) => x.id === entry.id); // 묻는 사이에 바뀌었을 수 있어 다시 찾는다
    if (idx >= 0) db.entries[idx] = entry;
    else db.entries.push(entry);
    save(label);

    viewY = f.dt.getFullYear();
    viewM = f.dt.getMonth();
    toast((idx >= 0 ? '수정했어요' : '저장했어요') + note);
    // 수정 중에 Enter로 저장했으면 폼을 닫지 않고 그 내역에 그대로 머문다
    if (idx >= 0 && byEnter) {
      closeSuggests();
      renderLedger(entry.id);
      return;
    }
    resetForm();
    renderLedger(entry.id);
    el.amount.focus();
  });

  $('#cancelBtn').addEventListener('click', () => {
    resetForm();
    renderLedger();
  });

  $('#deleteBtn').addEventListener('click', async () => {
    if (!f.id) return;
    const cur = db.entries.find((x) => x.id === f.id);
    const t = cur && cur.fixedId ? fixedById(cur.fixedId) : null;
    if (t) {
      const v = await ask({
        title: '이 내역을 삭제할까요?',
        desc: `'${t.memo}' 고정지출로 넣은 내역이에요. 지우면 ${Number(cur.at.slice(5, 7))}월은 다시 대기로 돌아가요.`,
        buttons: [
          { label: '취소', value: '' },
          { label: '삭제', value: 'del', cls: 'danger' },
        ],
      });
      if (!v) return;
    } else if (!confirm('이 내역을 삭제할까요?')) return;
    db.entries = db.entries.filter((x) => x.id !== f.id);
    save('내역 삭제');
    toast('삭제했어요');
    resetForm();
    renderLedger();
  });

  // ---------- 월별 내역 ----------
  function renderLedger(flashId) {
    const catById = new Map(db.cats.map((c) => [c.id, c]));
    const nameOf = (list, id) => (list.find((x) => x.id === id) || {}).name;
    const payOf = (e) => (e.type === 'expense' ? nameOf(db.methods, e.methodId) : nameOf(db.accounts, e.accountId));

    // 검색어가 있으면 달과 상관없이 전체 기간에서 찾는다. 띄어 쓴 단어는 모두 들어 있어야 한다.
    const terms = query.trim().split(/\s+/).filter(Boolean);
    const searching = terms.length > 0;
    const matches = (e) => {
      const cat = catById.get(e.catId);
      const sub = cat && cat.subs.find((x) => x.id === e.subId);
      const text = [e.memo, e.payee, cat && cat.name, sub && sub.name, payOf(e), e.fixed ? '고정지출' : '', e.skip ? skipName(e) : '']
        .filter(Boolean)
        .join('\n');
      const jamo = toJamo(text);
      return terms.every((t) => {
        const digits = t.replace(/[,원]/g, '');
        if (/^\d+$/.test(digits) && String(e.amount).includes(digits)) return true; // 금액
        if (/^[ㄱ-ㅎ]+$/.test(t)) return toCho(text).includes(t); // 초성만
        return jamo.includes(toJamo(t));
      });
    };

    const ym = `${viewY}-${pad(viewM + 1)}`;
    const month = searching ? db.entries.filter(matches) : db.entries.filter((e) => e.at.startsWith(ym));
    $('.ledger').classList.toggle('searching', searching);
    const total = sumOf; // 합계 제외 내역은 빼고 더한다

    // 최신이 위. 날짜·시간이 같으면 나중에 등록한 것(목록 뒤쪽)이 위로 온다.
    const order = new Map(db.entries.map((e, i) => [e.id, i]));
    const shown = month
      .filter((e) => filter === 'all' || e.type === filter)
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : order.get(b.id) - order.get(a.id)));
    $('#monthLabel').textContent = searching ? `검색 결과 ${shown.length}건` : `${viewY}년 ${viewM + 1}월`;
    // 고정지출의 예상 (아직 넣지 않은 것). 검색 중이거나 수입만 볼 때는 뺀다. 합계에는 넣지 않는다.
    const plans = searching || filter === 'income' ? [] : plansOf(ym);

    if (!shown.length && !plans.length) {
      el.list.innerHTML = searching
        ? `<div class="empty"><strong>검색 결과가 없어요</strong>다른 단어로 찾아보세요.</div>`
        : `<div class="empty"><strong>내역이 없어요</strong>수입·지출을 입력해 보세요.</div>`;
      return;
    }

    const today = new Date();
    const byDay = new Map();
    const put = (k, x) => {
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push(x);
    };
    // 내역과 예상을 날짜(최신이 위)대로 섞는다. 같은 시각이면 예상이 아래.
    const items = [...shown.map((e) => ({ e, at: e.at })), ...plans.map((p) => ({ p, at: p.at }))];
    items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.p ? 1 : b.p ? -1 : 0));
    items.forEach((x) => put(x.at.slice(0, 10), x.e || x));

    let h = '';
    for (const [k, list] of byDay) {
      const d = fromISO(k + 'T00:00');
      const wd = d.getDay();
      const real = list.filter((x) => !x.p);
      const dInc = total(real, 'income');
      const dExp = total(real, 'expense');
      h +=
        `<div class="day"><div class="day-head">` +
        (searching ? `<span class="day-ym">${d.getFullYear()}년 ${d.getMonth() + 1}월</span>` : '') +
        `<span class="day-num">${d.getDate()}</span>` +
        `<span class="day-wd ${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''}">${WD[wd]}요일</span>` +
        (sameDay(d, today) ? `<span class="day-today">오늘</span>` : '') +
        `<span class="day-sum">` +
        (dInc ? `<span class="income">+${won(dInc)}원</span>` : '') +
        (dExp ? `<span>-${won(dExp)}원</span>` : '') +
        `</span></div>`;

      for (let i = 0; i < list.length; i++) {
        // 시각이 같은 내역이 이어지면 시간은 첫 줄에만 적는다 (상자나 선 없이, 같은 시각끼리 묶여 보이게)
        const samePrev = i > 0 && list[i - 1].at === list[i].at;
        if (list[i].p) {
          const p = list[i].p;
          h +=
            `<div class="row-wrap plan">` +
            `<div class="row">` +
            `<span class="row-time">${samePrev ? '' : p.at.slice(11)}</span>` +
            fixedMain(p.t, '<span class="tag ai">추천</span>') +
            `<span class="row-amt">-${won(p.t.amount)}원</span>` +
            `</div>` +
            `<span class="plan-acts"><button type="button" class="btn small" data-plan-skip="${planKey(p)}">미사용</button>` +
            `<button type="button" class="btn small ai" data-plan-add="${planKey(p)}">넣기</button></span>` +
            `</div>`;
          continue;
        }
        const e = list[i];
        const cat = catById.get(e.catId);
        const sub = cat && cat.subs.find((s) => s.id === e.subId);
        const pay = payOf(e);
        // 제목은 내역. 아랫줄에 거래처 · 카테고리(대·소) · 수단/계좌 · 고정지출을 종류별 색 칩으로
        const meta =
          (e.payee ? `<span class="tag payee">${esc(e.payee)}</span>` : '') +
          (cat ? `<span class="tag cat">${esc(cat.name)}${sub ? ` · ${esc(sub.name)}` : ''}</span>` : '') +
          (pay ? `<span class="tag pay">${esc(pay)}</span>` : '') +
          (e.fixed ? `<span class="tag fixed">고정지출</span>` : '') +
          (e.skip ? skipTag(e) : '');
        const title = e.memo
          ? `<span class="row-title">${esc(e.memo)}</span>`
          : `<span class="row-title none">내역 없음</span>`;
        const sign = e.type === 'income' ? '+' : '-';
        h +=
          `<div class="row-wrap ${e.skip ? 'skipped' : ''}">` +
          `<button type="button" class="row ${e.id === f.id ? 'selected' : ''}" data-id="${e.id}">` +
          `<span class="row-time">${samePrev ? '' : e.at.slice(11)}</span>` +
          (cat
            ? `<span class="row-emoji" aria-hidden="true">${esc(cat.emoji)}</span>`
            : `<span class="row-emoji none" aria-hidden="true">${sign}</span>`) +
          `<span class="row-main">` +
          title +
          (meta ? `<span class="row-meta">${meta}</span>` : '') +
          `</span>` +
          `<span class="row-amt ${e.type}">${sign}${won(e.amount)}원</span>` +
          `</button>` +
          skipBtn(e) +
          `</div>`;
      }
      h += `</div>`;
    }
    el.list.innerHTML = h;

    if (flashId) {
      const row = $(`.row[data-id="${flashId}"]`, el.list);
      if (row) {
        row.classList.add('flash');
        row.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  el.list.addEventListener('click', (e) => {
    const row = e.target.closest('.row[data-id]');
    if (row) startEdit(row.dataset.id);
  });

  // 검색
  const searchEl = $('#search');
  function setQuery(v) {
    query = v;
    if (searchEl.value !== v) searchEl.value = v;
    $('#searchClear').hidden = !v;
    renderLedger();
  }
  searchEl.addEventListener('input', () => setQuery(searchEl.value));
  searchEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && query) setQuery('');
  });
  $('#searchClear').addEventListener('click', () => {
    setQuery('');
    searchEl.focus();
  });

  function moveMonth(delta) {
    const d = new Date(viewY, viewM + delta, 1);
    viewY = d.getFullYear();
    viewM = d.getMonth();
    refresh();
  }
  function goThisMonth() {
    const t = new Date();
    viewY = t.getFullYear();
    viewM = t.getMonth();
    refresh();
  }
  $('#monthPrev').addEventListener('click', () => moveMonth(-1));
  $('#monthNext').addEventListener('click', () => moveMonth(1));
  $('#monthToday').addEventListener('click', goThisMonth);
  $('#statsPrev').addEventListener('click', () => moveMonth(-1));
  $('#statsNext').addEventListener('click', () => moveMonth(1));
  $('#statsToday').addEventListener('click', goThisMonth);

  $('#filterTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-filter]');
    if (!b) return;
    filter = b.dataset.filter;
    document.querySelectorAll('#filterTabs button').forEach((x) => x.classList.toggle('on', x === b));
    renderLedger();
  });

  // ---------- 통계 ----------
  let statsType = 'expense'; // 카테고리별·수단별에서 볼 종류
  const openCats = new Set(); // 펼쳐 둔 대분류
  const statsTop = { payee: [], memo: [] }; // 지금 그려진 TOP 5의 이름들

  const monthEntries = (y, m) => {
    const ym = `${y}-${pad(m + 1)}`;
    return db.entries.filter((e) => e.at.startsWith(ym));
  };
  // 합계 제외(skip)를 켠 내역은 합계에 넣지 않는다. 내역 자체는 어느 목록에서도 빠지지 않는다.
  // 달력과 월별 통계는 화면 위의 '합계 제외 내역 포함' 스위치(withSkip)를 켜면 그 금액까지 더해서 보여준다.
  let withSkip = false;
  const counts = (e) => withSkip || !e.skip;
  const sumOf = (list, type, all = false) => list.reduce((acc, e) => (e.type === type && (all || !e.skip) ? acc + e.amount : acc), 0);
  const signed = (n) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${won(Math.abs(n))}원`;
  const pct = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : '');
  // 지출은 셋으로 나눈다: 변동지출(줄 끝 버튼) → 고정지출(고정지출에서 넣은 것) → 나머지는 생활지출
  const kindsOf = (list) => {
    const k = { fixed: 0, life: 0, vary: 0 };
    list.forEach((e) => {
      if (e.type === 'expense') k[e.skip ? 'vary' : e.fixed || e.fixedId ? 'fixed' : 'life'] += e.amount;
    });
    return k;
  };
  // 축 눈금용 짧은 표기: 1,200,000 → 120만
  const compactWon = (n) =>
    n >= 1e8 ? `${+(n / 1e8).toFixed(1)}억` : n >= 1e4 ? `${won(Math.round(n / 1e4))}만` : won(n);

  function renderStats() {
    $('#statsLabel').textContent = `${viewY}년 ${viewM + 1}월`;
    document.querySelectorAll('#statsType button').forEach((b) => {
      const on = b.dataset.type === statsType;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
    const typeName = statsType === 'expense' ? '지출' : '수입';

    const cur = monthEntries(viewY, viewM);
    const pd = new Date(viewY, viewM - 1, 1);
    const prev = monthEntries(pd.getFullYear(), pd.getMonth());
    // 카드는 '변동지출 포함' 스위치와 상관없이 모든 내역으로 센다.
    const inc = sumOf(cur, 'income', true);
    const exp = sumOf(cur, 'expense', true);
    const kind = kindsOf(cur);
    const kindPrev = kindsOf(prev);
    const vsPrev = (now, before) => `지난달보다 ${signed(now - before)}`;
    const tile = (k, v, sub, cls = '') =>
      `<div class="sum-card kpi"><div class="k">${k}</div><div class="v ${cls}">${v}</div><div class="sub">${sub}</div></div>`;
    // 남는 돈: 플러스면 초록, 마이너스면 빨강 (플러스 기호는 붙이지 않는다)
    const net = (n) => [signed(n).replace('+', ''), n > 0 ? 'plus' : n < 0 ? 'minus' : ''];
    const [netAll, netAllCls] = net(inc - exp);
    const [netBase, netBaseCls] = net(inc - kind.fixed - kind.life);
    $('#kpis').innerHTML =
      `<div class="kpi-row">` +
      tile('수입', `${won(inc)}원`, vsPrev(inc, sumOf(prev, 'income', true))) +
      tile('이번달 순수익', netAll, '수입 − 지출합계', netAllCls) +
      tile('이번달 수익 <small>(변동지출 제외했다면)</small>', netBase, '수입 − (지출합계 − 변동지출)', netBaseCls) +
      `</div><div class="kpi-row">` +
      tile('지출합계', `${won(exp)}원`, vsPrev(exp, sumOf(prev, 'expense', true))) +
      tile('고정지출', `${won(kind.fixed)}원`, vsPrev(kind.fixed, kindPrev.fixed)) +
      tile('생활지출', `${won(kind.life)}원`, vsPrev(kind.life, kindPrev.life)) +
      tile('변동지출', `${won(kind.vary)}원`, vsPrev(kind.vary, kindPrev.vary)) +
      `</div>`;

    // --- 카테고리별 / 수단별 (고른 종류만)
    // 합계 제외 내역도 묶음에는 들어가되(눌러서 내역을 볼 수 있게) 금액은 0으로 친다
    const typed = cur.filter((e) => e.type === statsType);
    const amt = (e) => (counts(e) ? e.amount : 0);
    const whole = sumOf(cur, statsType, withSkip);
    const catById = new Map(db.cats.map((c) => [c.id, c]));
    $('#catTitle').textContent = `카테고리별 ${typeName}`;
    $('#catTotal').textContent = whole ? `${won(whole)}원` : '';

    const empty = `<p class="stats-empty">이 달에는 ${typeName} 내역이 없어요.</p>`;
    if (!typed.length) {
      $('#catBars').innerHTML = empty;
    } else {
      // 대분류 → 소분류 합계
      const groups = new Map();
      for (const e of typed) {
        const cat = catById.get(e.catId);
        const key = cat ? cat.id : '';
        if (!groups.has(key)) groups.set(key, { cat, total: 0, subs: new Map() });
        const g = groups.get(key);
        g.total += amt(e);
        const sub = cat && cat.subs.find((x) => x.id === e.subId);
        const sk = sub ? sub.id : '';
        g.subs.set(sk, { name: sub ? sub.name : '소분류 없음', total: (g.subs.get(sk) ? g.subs.get(sk).total : 0) + amt(e) });
      }
      const sorted = [...groups.values()].sort((a, b) => b.total - a.total);
      const max = sorted[0].total;
      const DETAIL_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>';
      const cells = (total) =>
        `<span class="bar-track"><span class="bar" style="width:${max ? (total / max) * 100 : 0}%"></span></span>` +
        `<span class="bar-val">${won(total)}원</span>` +
        `<span class="bar-pct">${pct(total, whole)}</span>`;
      $('#catBars').innerHTML = sorted
        .map((g) => {
          const hasSubs = g.cat && [...g.subs.keys()].some((k) => k !== '');
          const open = hasSubs && openCats.has(g.cat.id);
          const catKey = g.cat ? g.cat.id : '';
          const name = g.cat ? esc(g.cat.name) : '미분류';
          // 대분류 줄: 줄(이름)을 누르면 소분류가 펼쳐지고, 오른쪽 아이콘을 누르면 그 대분류 전체 내역이 뜬다.
          // 소분류가 없으면 펼칠 것이 없으니 줄을 눌러도 내역이 뜬다.
          const head =
            `<div class="bar-row parent" data-cat="${catKey}" ${hasSubs ? `data-open="${open}"` : 'data-all="1"'}>` +
            `<button type="button" class="bar-name" ${hasSubs ? `aria-expanded="${open}"` : ''}>` +
            `<span class="chev ${hasSubs ? '' : 'none'}" aria-hidden="true">›</span>` +
            `<span class="bar-emoji" aria-hidden="true">${g.cat ? esc(g.cat.emoji) : '·'}</span>${name}</button>` +
            cells(g.total) +
            `<button type="button" class="bar-detail" data-detail aria-label="${name} 내역 보기" title="내역 보기">${DETAIL_ICON}</button>` +
            `</div>`;
          // 소분류: 누르면 해당 내역을 모달로
          const subs = open
            ? [...g.subs.entries()]
                .sort((x, y) => y[1].total - x[1].total)
                .map(
                  ([sk, x]) =>
                    `<button type="button" class="bar-row sub" data-cat="${catKey}" data-sub="${sk}" title="내역 보기">` +
                    `<span class="bar-name">${esc(x.name)}</span>${cells(x.total)}<span></span></button>`,
                )
                .join('')
            : '';
          return head + subs;
        })
        .join('');
    }

    // --- 지출 구성: 고정 · 생활 · 변동 도넛 (위 카드처럼 늘 모든 지출로 센다)
    const KINDS = [
      ['fixed', '고정지출', 'var(--fixed-solid)'],
      ['life', '생활지출', 'var(--brand-solid)'],
      ['vary', '변동지출', 'var(--vary-solid)'],
    ];
    $('#kindTotal').textContent = exp ? `${won(exp)}원` : '';
    if (!exp) {
      $('#kindPie').innerHTML = `<p class="stats-empty">이 달에는 지출 내역이 없어요.</p>`;
    } else {
      const R = 52;
      const C = 2 * Math.PI * R;
      let at = 0;
      const rings = KINDS.map(([k, , color]) => {
        const len = (kind[k] / exp) * C;
        const ring = len
          ? `<circle cx="70" cy="70" r="${R}" fill="none" stroke="${color}" stroke-width="22" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-at}"/>`
          : '';
        at += len;
        return ring;
      }).join('');
      $('#kindPie').innerHTML =
        `<svg class="kind-donut" viewBox="0 0 140 140" role="img" aria-label="${KINDS.map(([k, n]) => `${n} ${won(kind[k])}원`).join(', ')}">` +
        `<g transform="rotate(-90 70 70)">${rings}</g></svg>` +
        `<ul class="kind-legend">` +
        KINDS.map(
          ([k, n, color]) =>
            `<li><i style="background:${color}"></i><span class="kl-name">${n}</span>` +
            `<span class="kl-amt">${won(kind[k])}원</span><span class="kl-pct">${pct(kind[k], exp) || '0%'}</span></li>`,
        ).join('') +
        `</ul>`;
    }

    // --- 고정지출 변동 내역: 같은 고정지출이 지난달과 이번 달 모두 있는데 금액이 달라진 것만
    const byFixed = (list) => {
      const m = new Map();
      list.forEach((e) => {
        if (e.type === 'expense' && e.fixedId) m.set(e.fixedId, (m.get(e.fixedId) || 0) + e.amount);
      });
      return m;
    };
    const nowF = byFixed(cur);
    const prevF = byFixed(prev);
    const nameOf = (id) => {
      const t = db.fixeds.find((x) => x.id === id);
      const e = cur.find((x) => x.fixedId === id);
      return (t && t.memo) || (e && e.memo) || '고정지출';
    };
    const diffs = [...nowF]
      .filter(([id, v]) => prevF.has(id) && prevF.get(id) !== v)
      .map(([id, v]) => ({ name: nameOf(id), before: prevF.get(id), after: v }))
      .sort((x, y) => Math.abs(y.after - y.before) - Math.abs(x.after - x.before));
    $('#fixedDiff').innerHTML = diffs.length
      ? diffs
          .map(
            (d) =>
              `<div class="fd-row"><span class="fd-name">${esc(d.name)}</span>` +
              `<span class="fd-from">${won(d.before)}원</span><span class="fd-arrow">→</span><span class="fd-to">${won(d.after)}원</span>` +
              `<span class="fd-diff ${d.after > d.before ? 'up' : 'down'}">${signed(d.after - d.before)}</span></div>`,
          )
          .join('')
      : `<p class="stats-empty">지난달과 금액이 달라진 고정지출이 없어요.</p>`;

    // --- TOP 5 거래처 / 내역: 금액 순, 금액(건수)
    const top5 = (field, target) => {
      const map = new Map();
      for (const e of typed) {
        const name = e[field];
        if (!name || !counts(e)) continue;
        const x = map.get(name) || { name, total: 0, count: 0 };
        x.total += e.amount;
        x.count += 1;
        map.set(name, x);
      }
      const rows = [...map.values()].sort((a, b) => b.total - a.total || b.count - a.count).slice(0, 5);
      statsTop[field] = rows.map((x) => x.name); // 눌렀을 때 어떤 이름인지 찾으려고 기억해 둔다
      $(target).innerHTML = rows.length
        ? rows
            .map(
              (x, i) =>
                `<button type="button" class="bar-row top" data-i="${i}" title="내역 보기"><span class="bar-name"><span class="rank">${i + 1}</span>${esc(x.name)}</span>` +
                `<span class="bar-track"><span class="bar" style="width:${(x.total / rows[0].total) * 100}%"></span></span>` +
                `<span class="bar-val">${won(x.total)}원 <span class="cnt">(${x.count}건)</span></span></button>`,
            )
            .join('')
        : empty;
    };
    $('#topPayeeTitle').textContent = `TOP 5 거래처 · ${typeName}`;
    $('#topMemoTitle').textContent = `TOP 5 내역 · ${typeName}`;
    top5('payee', '#topPayee');
    top5('memo', '#topMemo');
  }

  // 월별 통계에서 고른 조건(카테고리·수단·거래처·내역)에 맞는 이 달 내역을 모달로 보여준다.
  // 보고 있는 달, 지출/수입 전환을 그대로 따른다.
  // groupOf를 주면 그 기준(예: 소분류)으로 나눠 묶음마다 건수·합계·비중을 붙인다. 금액이 큰 묶음이 위.
  let modalArgs = null; // 지금 떠 있는 모달의 조건 (합계 제외를 켜고 끈 뒤 다시 그릴 때 쓴다)
  function showEntriesModal(title, match, groupOf) {
    modalArgs = { title, match, groupOf };
    renderEntriesModal();
    $('#entryModal').showModal();
    $('#modalBody').scrollTop = 0;
  }
  // 합계 제외 내역도 목록에 그대로 나온다. 건수와 합계에는 '합계 제외 내역 포함'을 켰을 때만 들어간다.
  function renderEntriesModal() {
    const { title, match, groupOf } = modalArgs;
    const catById = new Map(db.cats.map((c) => [c.id, c]));
    const order = new Map(db.entries.map((e, i) => [e.id, i]));
    const list = monthEntries(viewY, viewM)
      .filter((e) => e.type === statsType && match(e, catById))
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : order.get(b.id) - order.get(a.id)));

    const typeName = statsType === 'expense' ? '지출' : '수입';
    $('#modalTitle').textContent = title;
    const counted = list.filter(counts);
    const amountOf = (items) => items.reduce((acc, e) => (counts(e) ? acc + e.amount : acc), 0);
    $('#modalSub').textContent =
      `${viewY}년 ${viewM + 1}월 ${typeName} · ${counted.length}건 · ${won(amountOf(list))}원` +
      (counted.length < list.length ? ` · 변동 ${list.length - counted.length}건 제외` : '');

    const sign = statsType === 'income' ? '+' : '-';
    const rowHtml = (e) => {
        const d = fromISO(e.at);
        const cat = catById.get(e.catId);
        const sub = cat && cat.subs.find((x) => x.id === e.subId);
        const pay = ((statsType === 'expense' ? db.methods : db.accounts).find((x) => x.id === (statsType === 'expense' ? e.methodId : e.accountId)) || {}).name;
        const meta =
          (e.payee ? `<span class="tag payee">${esc(e.payee)}</span>` : '') +
          (cat && !groupOf ? `<span class="tag cat">${esc(cat.name)}${sub ? ` · ${esc(sub.name)}` : ''}</span>` : '') + // 묶어 볼 때는 머리줄이 분류를 말해 준다
          (pay ? `<span class="tag pay">${esc(pay)}</span>` : '') +
          (e.fixed ? `<span class="tag fixed">고정지출</span>` : '') +
          (e.skip ? skipTag(e) : '');
        return (
          `<div class="m-row ${e.skip ? 'skipped' : ''}">` +
          `<span class="m-date">${d.getDate()}일 (${WD[d.getDay()]})<small>${e.at.slice(11)}</small></span>` +
          `<span class="row-main"><span class="row-title ${e.memo ? '' : 'none'}">${e.memo ? esc(e.memo) : '내역 없음'}</span>` +
          (meta ? `<span class="row-meta">${meta}</span>` : '') +
          `</span>` +
          `<span class="row-amt ${e.type}">${sign}${won(e.amount)}원</span>` +
          skipBtn(e) +
          `</div>`
        );
    };
    if (groupOf) {
      const whole = amountOf(list);
      const groups = new Map();
      for (const e of list) {
        const g = groupOf(e, catById);
        if (!groups.has(g.key)) groups.set(g.key, { label: g.label, total: 0, count: 0, items: [] });
        const x = groups.get(g.key);
        if (counts(e)) { x.total += e.amount; x.count += 1; }
        x.items.push(e);
      }
      $('#modalBody').innerHTML = [...groups.values()]
        .sort((a, b) => b.total - a.total)
        .map(
          (g) =>
            `<section class="m-group"><h3><span>${esc(g.label)}</span>` +
            `<span class="m-group-sum">${g.count}건 · ${won(g.total)}원 <small>${pct(g.total, whole)}</small></span></h3>` +
            g.items.map(rowHtml).join('') +
            `</section>`,
        )
        .join('');
    } else {
      $('#modalBody').innerHTML = list.map(rowHtml).join('');
    }
  }

  // 카테고리: subKey가 undefined면 대분류 전체, ''이면 소분류가 없는 내역
  function openCatModal(catKey, subKey) {
    const cat = db.cats.find((c) => c.id === catKey);
    const sub = cat && subKey ? cat.subs.find((x) => x.id === subKey) : null;
    const title = (cat ? `${cat.emoji} ${cat.name}` : '미분류') + (subKey === undefined ? '' : ` · ${sub ? sub.name : '소분류 없음'}`);
    const subOf = (e, catById) => {
      const c = catById.get(e.catId);
      return (c && c.subs.find((y) => y.id === e.subId)) || null;
    };
    showEntriesModal(
      title,
      (e, catById) => {
        const c = catById.get(e.catId);
        if ((c ? c.id : '') !== catKey) return false;
        if (subKey === undefined) return true;
        const x = subOf(e, catById);
        return (x ? x.id : '') === subKey;
      },
      // 대분류 전체를 볼 때는 소분류별로 나눠 보여준다
      cat && subKey === undefined
        ? (e, catById) => {
            const x = subOf(e, catById);
            return { key: x ? x.id : '', label: x ? x.name : '소분류 없음' };
          }
        : undefined,
    );
  }
  // TOP 5의 거래처·내역: 이름이 글자 그대로 같은 내역
  function openTopModal(field, name) {
    showEntriesModal(`${field === 'payee' ? '거래처' : '내역'} · ${name}`, (e) => e[field] === name);
  }
  [['#topPayee', 'payee'], ['#topMemo', 'memo']].forEach(([sel, field]) => {
    $(sel).addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      const name = b && statsTop[field][Number(b.dataset.i)];
      if (name !== undefined && name !== null && b) openTopModal(field, name);
    });
  });
  $('#modalClose').addEventListener('click', () => $('#entryModal').close());
  // 바깥(어두운 부분)을 누르면 닫는다
  $('#entryModal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) e.currentTarget.close();
  });

  // ---------- 대시보드 ----------
  // 이번 달까지 최근 6개월 수입/지출 막대 + 같은 값을 담은 표.
  // 합계 제외한 금액은 합계에 넣지 않고, 각 기둥 위에 점선 칸으로 따로 얹어 함께 보여준다.
  // ---------- 대시보드: 이번 달 예산 (생활지출 · 변동지출을 늘 나란히) ----------
  // 목표는 달마다 따로 두지 않고 하나만 둔다. 비교는 언제나 오늘이 속한 달로 한다.
  // 이대로 가면 = 오늘까지 쓴 돈 ÷ 지난 날(오늘 포함) × 이번 달 날수
  const BUDGET_ID = 'monthly';
  const BUDGET_KINDS = [['life', '생활지출'], ['vary', '변동지출']];
  const budgetGoal = () => db.budgets.find((b) => b.id === BUDGET_ID) || { id: BUDGET_ID, life: 0, vary: 0 };
  function setBudgetGoal(k, v) {
    const cur = budgetGoal();
    if ((cur[k] || 0) === v) return;
    const next = { ...cur, [k]: v };
    const at = db.budgets.findIndex((b) => b.id === BUDGET_ID);
    if (at >= 0) db.budgets[at] = next;
    else db.budgets.push(next);
    const name = BUDGET_KINDS.find(([kk]) => kk === k)[1];
    save(v ? `목표 ${name} ${won(v)}원` : `목표 ${name} 지움`);
    toast(v ? `목표 ${name}를 ${won(v)}원으로 정했어요` : `목표 ${name}를 지웠어요`);
  }

  function renderBudget() {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const dim = new Date(y, m + 1, 0).getDate();
    const day = now.getDate();
    const used = kindsOf(monthEntries(y, m));
    const goal = budgetGoal();
    $('#budgetSub').textContent = `${m + 1}월 · ${dim}일 중 ${day}일째`;

    // 목표 칸: 입력 중인 칸은 건드리지 않는다
    document.querySelectorAll('#budgetCard [data-budget]').forEach((inp) => {
      if (inp !== document.activeElement) inp.value = goal[inp.dataset.budget] ? won(goal[inp.dataset.budget]) : '';
    });

    const pctOf = (a, b) => Math.round((a / b) * 100);
    const pace = (day / dim) * 100;
    const cols = BUDGET_KINDS.map(([k, name]) => {
      const u = used[k];
      const g = goal[k] || 0;
      const proj = Math.round((u / day) * dim);
      const c = { used: `<strong>${won(u)}원</strong>`, status: '', proj: '' };
      if (!g) {
        c.status = `<span class="bt-none">목표를 넣으면 비교해요</span>`;
        c.proj = `<strong>${won(proj)}원</strong><small>목표 없음</small>`;
        return c;
      }
      const rest = g - u;
      const w = (v) => Math.min(100, (v / g) * 100).toFixed(1);
      const bar =
        `<div class="bt-bar ${k}${u > g ? ' over' : ''}" role="img" aria-label="${name} 목표의 ${pctOf(u, g)}% 사용, 이대로 가면 ${pctOf(proj, g)}%, 달은 ${Math.round(pace)}% 지남">` +
        `<i class="proj" style="width:${w(proj)}%"></i><i class="used" style="width:${w(u)}%"></i><i class="pace" style="left:${pace.toFixed(1)}%"></i></div>`;
      c.status =
        bar +
        (rest >= 0
          ? `<strong class="ok">${won(rest)}원 남음 <span class="bt-pct">(${pctOf(rest, g)}%)</span></strong>`
          : `<strong class="bad">${won(-rest)}원 넘음 <span class="bt-pct">(+${pctOf(-rest, g)}%)</span></strong>`);
      // 이대로 가면: 금액 밑에 한마디 (넉넉 · 아슬아슬 · 넘을 듯 · 이미 넘음)
      const diff = proj - g;
      const p = pctOf(Math.abs(diff), g);
      let msg;
      if (rest < 0) msg = `🚨 벌써 목표를 넘었어요. 이대로라면 달 말엔 목표보다 ${won(diff)}원 더 쓰게 돼요 (+${p}%). 남은 날은 조금만 아껴 봐요!`;
      else if (diff > 0) msg = `⚠️ 조심해요! 이대로라면 목표보다 ${won(diff)}원 더 쓰게 돼요 (+${p}%). 알고 있으면 충분히 조절할 수 있어요.`;
      else if (p < 10) msg = `🙂 아슬아슬하게 목표 안이에요. 이대로라면 ${won(-diff)}원 남아요 (−${p}%). 지금 속도만 지켜 봐요!`;
      else msg = `👍 잘하고 있어요! 이대로라면 목표보다 ${won(-diff)}원 아끼게 돼요 (−${p}%).`;
      c.proj = `<strong class="${diff > 0 ? 'bad' : 'ok'}">${won(proj)}원</strong><p class="bt-msg">${msg}</p>`;
      return c;
    });
    const row = (label, key, hint = '') =>
      `<tr><th scope="row">${label}${hint ? `<small>${hint}</small>` : ''}</th>${cols.map((c, i) => `<td class="${BUDGET_KINDS[i][0]}">${c[key]}</td>`).join('')}</tr>`;
    $('#budgetBody').innerHTML =
      row('이번 달 지출', 'used') +
      row('목표 대비', 'status') +
      row('이대로 가면', 'proj', `하루 평균 × ${dim}일`);
  }
  $('#budgetCard').addEventListener('input', (e) => {
    const a = e.target.closest('[data-budget]');
    if (!a) return;
    const digitsBefore = a.value.slice(0, a.selectionStart).replace(/\D/g, '').length;
    const digits = a.value.replace(/\D/g, '').slice(0, 13);
    a.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
    let pos = 0;
    for (let seen = 0; seen < digitsBefore && pos < a.value.length; pos++) {
      if (/\d/.test(a.value[pos])) seen++;
    }
    a.setSelectionRange(pos, pos);
  });
  $('#budgetCard').addEventListener('change', (e) => {
    const a = e.target.closest('[data-budget]');
    if (!a) return;
    setBudgetGoal(a.dataset.budget, parseInt(a.value.replace(/\D/g, ''), 10) || 0);
    renderBudget();
  });
  $('#budgetCard').addEventListener('keydown', (e) => {
    const a = e.target.closest('[data-budget]');
    if (!a) return;
    if (e.key === 'Enter') a.blur(); // 바뀌었으면 change 로 저장된다
    else if (e.key === 'Escape') {
      const g = budgetGoal()[a.dataset.budget];
      a.value = g ? won(g) : '';
      a.blur();
    }
  });

  function renderTrend() {
    const today = new Date();
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
      const list = monthEntries(d.getFullYear(), d.getMonth());
      const inc = sumOf(list, 'income');
      const exp = sumOf(list, 'expense');
      months.push({
        y: d.getFullYear(), m: d.getMonth(), inc, exp,
        incSkip: sumOf(list, 'income', true) - inc, expSkip: sumOf(list, 'expense', true) - exp,
      });
    }
    const label = (x) => `${x.y !== today.getFullYear() ? `${String(x.y).slice(2)}년 ` : ''}${x.m + 1}월`;

    const skipNote = (v) => (v ? `<small>변동 ${won(v)}</small>` : '');
    $('#trendTable').innerHTML =
      `<thead><tr><th scope="col">월</th><th scope="col">수입</th><th scope="col">지출</th><th scope="col">합계</th></tr></thead><tbody>` +
      months
        .map(
          (x, i) =>
            `<tr class="${i === 5 ? 'cur' : ''}"><th scope="row">${label(x)}</th><td>${won(x.inc)}${skipNote(x.incSkip)}</td><td>${won(x.exp)}${skipNote(x.expSkip)}</td><td>${signed(x.inc - x.exp).replace(/[+원]/g, '')}</td></tr>`,
        )
        .join('') +
      `</tbody>`;

    const box = $('#trendChart');
    const top = Math.max(...months.map((x) => Math.max(x.inc + x.incSkip, x.exp + x.expSkip)));
    if (!top) {
      box.innerHTML = `<p class="stats-empty">최근 6개월 내역이 없어요.</p>`;
      return;
    }
    // 눈금: 1·2·2.5·5 × 10ⁿ 단위로 깔끔하게
    const raw = top / 4;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const n = raw / pow;
    const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
    const yMax = Math.ceil(top / step) * step;

    const W = Math.max(320, box.clientWidth || 600);
    const H = 240;
    const L = 52, R = 8, T = 12, B = 30;
    const pw = W - L - R;
    const ph = H - T - B;
    const y = (v) => T + ph - (v / yMax) * ph;
    const bw = pw / months.length;
    const cw = Math.min(20, (bw - 18) / 2); // 막대 두께 상한 20px, 둘 사이 2px 간격
    // 위쪽만 둥글고(4px) 바닥은 각진 기둥
    const col = (x, v, cls) => {
      if (!v) return '';
      const yy = y(v);
      const r = Math.min(4, cw / 2, T + ph - yy);
      return `<path class="col ${cls}" d="M${x},${T + ph}V${yy + r}Q${x},${yy} ${x + r},${yy}H${x + cw - r}Q${x + cw},${yy} ${x + cw},${yy + r}V${T + ph}Z"/>`;
    };

    // 합계 제외 금액: 기둥 바로 위에 점선 테두리 칸 (너무 작아도 보이게 최소 3px)
    const skipCol = (x, base, v, cls) => {
      if (!v) return '';
      const y1 = y(base) - (base ? 2 : 0);
      const y0 = Math.min(y(base + v), y1 - 3);
      return `<rect class="col skip ${cls}" x="${x + 0.5}" y="${y0}" width="${cw - 1}" height="${y1 - y0}" rx="2"/>`;
    };

    let svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="group" aria-label="최근 6개월 수입·지출">`;
    for (let v = 0; v <= yMax + step / 2; v += step) {
      svg += `<line class="grid ${v === 0 ? 'base' : ''}" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`;
      svg += `<text class="tick" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${compactWon(v)}</text>`;
    }
    months.forEach((x, i) => {
      const x0 = L + i * bw;
      const c = x0 + bw / 2;
      // 달 전체가 hover/포커스 대상. 막대는 그 위에 그리되 포인터는 통과시킨다.
      svg += `<rect class="hit" x="${x0}" y="${T}" width="${bw}" height="${ph}" rx="6" tabindex="0" role="button" data-i="${i}" aria-label="${x.y}년 ${x.m + 1}월: 수입 ${won(x.inc)}원, 지출 ${won(x.exp)}원${x.incSkip || x.expSkip ? `, 변동수입 ${won(x.incSkip)}원, 변동지출 ${won(x.expSkip)}원` : ''}. 누르면 이 달의 월별 통계로 이동"/>`;
      svg += col(c - cw - 1, x.inc, 'income') + col(c + 1, x.exp, 'expense');
      svg += skipCol(c - cw - 1, x.inc, x.incSkip, 'income') + skipCol(c + 1, x.exp, x.expSkip, 'expense');
      svg += `<text class="xlab ${i === 5 ? 'cur' : ''}" x="${c}" y="${H - 9}" text-anchor="middle">${label(x)}</text>`;
    });
    box.innerHTML = svg + `</svg><div class="tip" hidden></div>`;

    const tip = $('.tip', box);
    const show = (hit) => {
      const x = months[Number(hit.dataset.i)];
      tip.innerHTML =
        `<div class="tip-title">${x.y}년 ${x.m + 1}월</div>` +
        `<div class="tip-row"><i class="key income"></i><span>수입</span><strong>${won(x.inc)}원</strong></div>` +
        `<div class="tip-row"><i class="key expense"></i><span>지출</span><strong>${won(x.exp)}원</strong></div>` +
        `<div class="tip-row sum"><i></i><span>합계</span><strong>${signed(x.inc - x.exp).replace('+', '')}</strong></div>` +
        (x.incSkip ? `<div class="tip-row"><i class="key skip income"></i><span>변동수입</span><strong>${won(x.incSkip)}원</strong></div>` : '') +
        (x.expSkip ? `<div class="tip-row"><i class="key skip expense"></i><span>변동지출</span><strong>${won(x.expSkip)}원</strong></div>` : '');
      tip.hidden = false;
      // 가리키는 달의 막대를 덮지 않게 옆에 띄운다 (오른쪽에 자리가 없으면 왼쪽)
      const x0 = L + Number(hit.dataset.i) * bw;
      const tw = tip.offsetWidth;
      const right = x0 + bw + 6;
      tip.style.left = `${right + tw <= W ? right : Math.max(0, x0 - tw - 6)}px`;
      tip.style.top = `${T}px`;
    };
    const hide = () => { tip.hidden = true; };
    const go = (hit) => {
      const x = months[Number(hit.dataset.i)];
      viewY = x.y;
      viewM = x.m;
      location.hash = '#stats'; // 그 달의 통계 화면으로
    };
    box.querySelectorAll('.hit').forEach((hit) => {
      hit.addEventListener('pointerenter', () => show(hit));
      hit.addEventListener('pointerleave', hide);
      hit.addEventListener('focus', () => show(hit));
      hit.addEventListener('blur', hide);
      hit.addEventListener('click', () => go(hit));
      hit.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(hit); }
      });
    });
  }

  $('#statsType').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (!b || b.dataset.type === statsType) return;
    statsType = b.dataset.type;
    renderStats();
  });
  $('#catBars').addEventListener('click', (e) => {
    const row = e.target.closest('[data-cat]');
    if (!row) return;
    const id = row.dataset.cat;
    if (row.dataset.sub !== undefined) return openCatModal(id, row.dataset.sub); // 소분류 → 그 소분류 내역
    if (e.target.closest('[data-detail]') || row.dataset.all) return openCatModal(id); // 아이콘, 또는 펼칠 것이 없는 대분류 → 전체 내역
    if (openCats.has(id)) openCats.delete(id);
    else openCats.add(id);
    renderStats();
    const again = $(`#catBars .parent[data-cat="${id}"] .bar-name`);
    if (again) again.focus();
  });
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (view === 'dash') renderTrend(); }, 120);
  });

  // ---------- 달력 ----------
  let calSel = null; // 고른 날짜 'YYYY-MM-DD'
  function renderCalView() {
    $('#calLabel').textContent = `${viewY}년 ${viewM + 1}월`;
    const ym = `${viewY}-${pad(viewM + 1)}`;
    const list = monthEntries(viewY, viewM);
    const byDay = new Map();
    for (const e of list) {
      const k = e.at.slice(0, 10);
      const o = byDay.get(k) || { inc: 0, exp: 0 };
      if (!counts(e)) { /* 합계 제외: 그날 내역 목록에는 나오지만 금액은 더하지 않는다 */ }
      else if (e.type === 'income') o.inc += e.amount;
      else o.exp += e.amount;
      byDay.set(k, o);
    }
    const inc = sumOf(list, 'income', withSkip);
    const exp = sumOf(list, 'expense', withSkip);
    $('#calSum').innerHTML = `<span class="inc">수입 ${inc ? '+' : ''}${won(inc)}원</span><span>지출 ${exp ? '-' : ''}${won(exp)}원</span>`;

    const today = toISO(new Date()).slice(0, 10);
    // 다른 달로 넘어오면 오늘(이번 달일 때) 또는 1일을 고른다
    if (!calSel || !calSel.startsWith(ym)) calSel = today.startsWith(ym) ? today : `${ym}-01`;

    const startWd = new Date(viewY, viewM, 1).getDay();
    const days = new Date(viewY, viewM + 1, 0).getDate();
    // 합계 칸: 수입(+)과 지출(-)을 두 줄로. 둘 다 없으면 가운뎃점.
    const sums = (o) =>
      (o.inc ? `<span class="amt inc">+${won(o.inc)}</span>` : '') +
      (o.exp ? `<span class="amt">-${won(o.exp)}</span>` : '') +
      (!o.inc && !o.exp ? `<span class="amt none">·</span>` : '');
    const add = (acc, o) => { if (o) { acc.inc += o.inc; acc.exp += o.exp; } return acc; };
    const byWd = Array.from({ length: 7 }, () => ({ inc: 0, exp: 0 })); // 요일별 합계

    // 한 줄 = 한 주(일~토) + 맨 오른쪽에 그 주의 합계
    const weeks = Math.ceil((startWd + days) / 7);
    let h = '';
    for (let w = 0; w < weeks; w++) {
      const week = { inc: 0, exp: 0 };
      for (let wd = 0; wd < 7; wd++) {
        const d = w * 7 + wd - startWd + 1;
        if (d < 1 || d > days) { h += '<span class="calv-blank"></span>'; continue; }
        const key = `${ym}-${pad(d)}`;
        const o = byDay.get(key);
        add(week, o);
        add(byWd[wd], o);
        const cls = ['calv-day', key === calSel ? 'on' : '', key === today ? 'today' : '', wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''].join(' ');
        const label = `${viewM + 1}월 ${d}일` + (o ? `, 수입 ${won(o.inc)}원, 지출 ${won(o.exp)}원` : ', 내역 없음');
        h +=
          `<button type="button" class="${cls}" data-date="${key}" aria-pressed="${key === calSel}" aria-label="${label}">` +
          `<span class="n">${d}</span>` +
          (o && o.inc ? `<span class="amt inc">+${won(o.inc)}</span>` : '') +
          (o && o.exp ? `<span class="amt">-${won(o.exp)}</span>` : '') +
          `</button>`;
      }
      h += `<div class="calv-sumcell week" aria-label="${w + 1}주 합계"><span class="n">${w + 1}주</span>${sums(week)}</div>`;
    }
    // 맨 아래 줄 = 요일별 합계, 오른쪽 끝은 이 달 전체
    h += byWd.map((o, wd) => `<div class="calv-sumcell wd" aria-label="${WD[wd]}요일 합계"><span class="n">${WD[wd]} 합계</span>${sums(o)}</div>`).join('');
    h += `<div class="calv-sumcell wd total" aria-label="이 달 합계"><span class="n">합계</span>${sums({ inc, exp })}</div>`;
    $('#calDays').innerHTML = h;

    // 고른 날의 내역
    const order = new Map(db.entries.map((e, i) => [e.id, i]));
    const dayList = list
      .filter((e) => e.at.startsWith(calSel))
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : order.get(b.id) - order.get(a.id)));
    const sd = fromISO(`${calSel}T00:00`);
    const so = byDay.get(calSel);
    $('#calDayTitle').textContent = `${sd.getMonth() + 1}월 ${sd.getDate()}일 (${WD[sd.getDay()]})`;
    $('#calDayTotal').textContent = so ? [so.inc ? `+${won(so.inc)}원` : '', so.exp ? `-${won(so.exp)}원` : ''].filter(Boolean).join(' · ') : '';
    const catById = new Map(db.cats.map((c) => [c.id, c]));
    $('#calDayList').innerHTML = dayList.length
      ? dayList
          .map((e) => {
            const cat = catById.get(e.catId);
            const sub = cat && cat.subs.find((x) => x.id === e.subId);
            const pay = ((e.type === 'expense' ? db.methods : db.accounts).find((x) => x.id === (e.type === 'expense' ? e.methodId : e.accountId)) || {}).name;
            const meta =
              (e.payee ? `<span class="tag payee">${esc(e.payee)}</span>` : '') +
              (cat ? `<span class="tag cat">${esc(cat.name)}${sub ? ` · ${esc(sub.name)}` : ''}</span>` : '') +
              (pay ? `<span class="tag pay">${esc(pay)}</span>` : '') +
              (e.fixed ? `<span class="tag fixed">고정지출</span>` : '') +
              (e.skip ? skipTag(e) : '');
            const sign = e.type === 'income' ? '+' : '-';
            return (
              `<div class="row-wrap ${e.skip ? 'skipped' : ''}">` +
              `<button type="button" class="row calv-row" data-id="${e.id}" title="내역 관리에서 수정">` +
              `<span class="row-time">${e.at.slice(11)}</span>` +
              `<span class="row-main"><span class="row-title ${e.memo ? '' : 'none'}">${e.memo ? esc(e.memo) : '내역 없음'}</span>` +
              (meta ? `<span class="row-meta">${meta}</span>` : '') +
              `</span><span class="row-amt ${e.type}">${sign}${won(e.amount)}원</span></button>` +
              skipBtn(e) +
              `</div>`
            );
          })
          .join('')
      : `<p class="stats-empty">이 날은 내역이 없어요.</p>`;
  }
  $('#calPrev').addEventListener('click', () => moveMonth(-1));
  $('#calNext').addEventListener('click', () => moveMonth(1));
  $('#calToday').addEventListener('click', () => { calSel = null; goThisMonth(); });
  $('#calDays').addEventListener('click', (e) => {
    const b = e.target.closest('[data-date]');
    if (!b) return;
    calSel = b.dataset.date;
    renderCalView();
    const again = $(`#calDays [data-date="${calSel}"]`);
    if (again) again.focus();
  });
  // 내역을 누르면 내역 관리로 가서 그 내역을 수정 상태로 연다
  $('#calDayList').addEventListener('click', (e) => {
    const row = e.target.closest('[data-id]');
    if (!row) return;
    location.hash = '#ledger';
    startEdit(row.dataset.id);
  });

  // ---------- 일괄 추가 ----------
  // 표의 한 줄 = 내역 하나. 값은 bulk 배열이 원본이고, 칸(input/select)은 한 번 만들면 다시 만들지 않는다(포커스 유지).
  let bulk = [];
  const bulkBody = $('#bulkBody');
  const bulkBlank = (prev) => {
    const n = toISO(new Date());
    // 새 줄은 윗줄의 구분·날짜·시간을 이어받는다
    return {
      type: prev ? prev.type : 'expense',
      date: prev ? prev.date : n.slice(0, 10),
      time: prev ? prev.time : n.slice(11),
      amount: '', memo: '', payee: '', catId: '', subId: '', payId: '', fixed: false, skip: false, err: {},
    };
  };
  // 구분·날짜·시간은 기본값이라, 나머지가 비어 있으면 빈 줄로 본다
  const bulkEmpty = (r) => !r.amount && !r.memo && !r.payee && !r.catId && !r.subId && !r.payId;

  function bulkRowHtml(r, i) {
    return (
      `<tr data-i="${i}">` +
      `<td class="b-no">${i + 1}</td>` +
      `<td><select data-k="type" aria-label="구분"><option value="expense" ${r.type === 'expense' ? 'selected' : ''}>지출</option><option value="income" ${r.type === 'income' ? 'selected' : ''}>수입</option></select></td>` +
      `<td><input type="date" data-k="date" value="${esc(r.date)}" aria-label="날짜"></td>` +
      `<td><input type="time" data-k="time" value="${esc(r.time)}" aria-label="시간"></td>` +
      `<td><input type="text" inputmode="numeric" class="num" data-k="amount" value="${esc(r.amount)}" aria-label="금액" autocomplete="off"></td>` +
      `<td><input type="text" data-k="memo" value="${esc(r.memo)}" list="bulkMemoList" maxlength="100" aria-label="내역" autocomplete="off"></td>` +
      `<td><input type="text" data-k="payee" value="${esc(r.payee)}" list="bulkPayeeList" maxlength="40" aria-label="거래처" autocomplete="off"></td>` +
      `<td><select data-k="catId" aria-label="카테고리 대" required></select></td>` +
      `<td><select data-k="subId" aria-label="카테고리 소" required></select></td>` +
      `<td><select data-k="payId" aria-label="수단 또는 계좌" required></select></td>` +
      `<td class="b-chk"><input type="checkbox" data-k="fixed" aria-label="고정지출"></td>` +
      `<td class="b-chk"><input type="checkbox" data-k="skip" aria-label="변동지출"></td>` +
      `<td class="b-del"><button type="button" data-del aria-label="${i + 1}번 줄 삭제" tabindex="-1">×</button></td>` +
      `</tr>`
    );
  }

  // 구분·대분류에 따라 달라지는 선택지(대/소/수단)와 고정지출 칸을 줄의 값에 맞춘다
  function bulkSync(tr, r) {
    const fill = (k, items, label) => {
      const sel = $(`[data-k="${k}"]`, tr);
      sel.innerHTML = `<option value="">선택</option>` + items.map((it) => `<option value="${it.id}">${esc(label(it))}</option>`).join('');
      sel.value = items.some((it) => it.id === r[k]) ? r[k] : '';
      r[k] = sel.value;
      return sel;
    };
    const cats = db.cats.filter((c) => c.type === r.type);
    fill('catId', cats, (c) => `${c.emoji} ${c.name}`);
    const cat = cats.find((c) => c.id === r.catId);
    fill('subId', cat ? cat.subs : [], (x) => x.name).disabled = !cat;
    fill('payId', r.type === 'expense' ? db.methods : db.accounts, (p) => p.name);
    const fx = $('[data-k="fixed"]', tr);
    if (r.type !== 'expense') r.fixed = false;
    fx.disabled = r.type !== 'expense';
    fx.checked = r.fixed;
    $('[data-k="skip"]', tr).checked = r.skip;
    $('[data-k="type"]', tr).value = r.type;
  }

  function bulkPaintErrors() {
    [...bulkBody.children].forEach((tr, i) => {
      tr.querySelectorAll('[data-k]').forEach((ctl) => ctl.closest('td').classList.toggle('bad', !!bulk[i].err[ctl.dataset.k]));
    });
  }

  function bulkSummary() {
    const rows = bulk.filter((r) => !bulkEmpty(r));
    const sum = (type) => rows.reduce((acc, r) => (r.type === type && !r.skip ? acc + (parseInt(r.amount.replace(/\D/g, ''), 10) || 0) : acc), 0);
    $('#bulkSum').textContent = rows.length ? `${rows.length}줄 · 지출 ${won(sum('expense'))}원 · 수입 ${won(sum('income'))}원` : '';
    bulkMarkDupes();
  }

  // 이미 등록된 내역 또는 표의 다른 줄과 구분·날짜·금액이 같은 줄에 ⚠ 표시 (저장은 막지 않는다)
  function bulkMarkDupes() {
    const keyOf = (type, date, amount) => `${type}|${date}|${amount}`;
    const saved = new Set(db.entries.map((e) => keyOf(e.type, e.at.slice(0, 10), e.amount)));
    const keys = bulk.map((r) => {
      const amount = parseInt(r.amount.replace(/\D/g, ''), 10);
      return bulkEmpty(r) || !amount ? null : keyOf(r.type, r.date, amount);
    });
    const inTable = new Map();
    keys.forEach((k) => { if (k) inTable.set(k, (inTable.get(k) || 0) + 1); });
    let count = 0;
    [...bulkBody.children].forEach((tr, i) => {
      const k = keys[i];
      const dup = !!k && (saved.has(k) || inTable.get(k) > 1);
      if (dup) count++;
      tr.classList.toggle('dup', dup);
      const no = tr.firstElementChild;
      no.textContent = dup ? '⚠' : String(i + 1);
      no.title = dup ? `${i + 1}번 줄: ${saved.has(k) ? '이미 등록된 내역' : '표의 다른 줄'}과 구분·날짜·금액이 같아요` : '';
    });
    const note = $('#bulkDupNote');
    note.hidden = !count;
    note.textContent = count ? `⚠ 표시된 ${count}줄은 이미 등록된 내역이나 표의 다른 줄과 구분·날짜·금액이 같습니다. 중복이면 그 줄을 지우세요.` : '';
  }

  function renderBulk() {
    if (!bulk.length || !bulkEmpty(bulk[bulk.length - 1])) bulk.push(bulkBlank(bulk[bulk.length - 1]));
    bulkBody.innerHTML = bulk.map(bulkRowHtml).join('');
    [...bulkBody.children].forEach((tr, i) => bulkSync(tr, bulk[i]));
    bulkPaintErrors();
    bulkSummary();
    // 써 본 내역·거래처를 최근 순으로 추천
    const recent = (field) => {
      const seen = new Set();
      [...db.entries].sort((a, b) => (a.at < b.at ? 1 : -1)).forEach((e) => { if (e[field]) seen.add(e[field]); });
      return [...seen].slice(0, 200).map((v) => `<option value="${esc(v)}"></option>`).join('');
    };
    $('#bulkMemoList').innerHTML = recent('memo');
    $('#bulkPayeeList').innerHTML = recent('payee');
  }

  // 한 줄에서 빠졌거나 잘못된 칸을 { 칸이름: true } 로 돌려준다 (내역 관리와 같은 필수 규칙)
  function bulkValidate(r) {
    const err = {};
    const cat = db.cats.find((c) => c.id === r.catId && c.type === r.type);
    const pays = r.type === 'expense' ? db.methods : db.accounts;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) err.date = true;
    if (!/^\d{2}:\d{2}/.test(r.time)) err.time = true;
    if (!(parseInt(r.amount.replace(/\D/g, ''), 10) > 0)) err.amount = true;
    if (!r.memo.trim()) err.memo = true;
    if (!r.payee.trim()) err.payee = true;
    if (!cat) err.catId = true;
    if (r.type === 'expense' && (!cat || !cat.subs.some((x) => x.id === r.subId))) err.subId = true; // 수입은 소가 선택 사항
    if (!pays.some((p) => p.id === r.payId)) err.payId = true;
    return err;
  }

  // 거래처가 같은(같은 구분) 가장 최근 내역대로 빈 칸을 채운다. 이미 고른 칸은 건드리지 않는다.
  function bulkFillFromPayee(r) {
    const name = r.payee.trim();
    if (!name) return;
    let last = null;
    for (const e of db.entries) {
      if (e.type !== r.type || e.payee !== name) continue;
      if (!last || e.at >= last.at) last = e;
    }
    if (!last) return;
    if (!r.catId) {
      const cat = db.cats.find((c) => c.id === last.catId && c.type === r.type);
      if (cat) {
        r.catId = cat.id;
        r.subId = cat.subs.some((x) => x.id === last.subId) ? last.subId : '';
      }
    }
    if (!r.payId) {
      const id = r.type === 'expense' ? last.methodId : last.accountId;
      if ((r.type === 'expense' ? db.methods : db.accounts).some((p) => p.id === id)) r.payId = id;
    }
  }
  function bulkAutofill(tr, r) {
    bulkFillFromPayee(r);
    bulkSync(tr, r);
    ['catId', 'subId', 'payId'].forEach((k) => { if (r[k]) delete r.err[k]; });
    bulkPaintErrors();
  }

  function formatAmountInput(a) {
    const digitsBefore = a.value.slice(0, a.selectionStart).replace(/\D/g, '').length;
    const digits = a.value.replace(/\D/g, '').slice(0, 13);
    a.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
    let pos = 0;
    for (let seen = 0; seen < digitsBefore && pos < a.value.length; pos++) {
      if (/\d/.test(a.value[pos])) seen++;
    }
    a.setSelectionRange(pos, pos);
  }

  function bulkEdit(e) {
    const ctl = e.target.closest('[data-k]');
    if (!ctl) return;
    const tr = ctl.closest('tr');
    const r = bulk[Number(tr.dataset.i)];
    const k = ctl.dataset.k;
    if (k === 'amount') formatAmountInput(ctl);
    r[k] = k === 'fixed' || k === 'skip' ? ctl.checked : ctl.value;
    if (r.err[k]) {
      delete r.err[k];
      ctl.closest('td').classList.remove('bad');
    }
    if (e.type === 'change') {
      if (k === 'type') { r.catId = r.subId = r.payId = ''; bulkSync(tr, r); }
      else if (k === 'catId') { r.subId = ''; bulkSync(tr, r); }
      else if (k === 'payee') bulkAutofill(tr, r);
    }
    // 마지막 줄에 뭔가 적히면 빈 줄을 하나 더 붙여, 항상 적을 자리가 있게 한다
    const lastRow = bulk[bulk.length - 1];
    if (!bulkEmpty(lastRow)) {
      bulk.push(bulkBlank(lastRow));
      bulkBody.insertAdjacentHTML('beforeend', bulkRowHtml(bulk[bulk.length - 1], bulk.length - 1));
      bulkSync(bulkBody.lastElementChild, bulk[bulk.length - 1]);
    }
    bulkSummary();
    $('#bulkMsg').hidden = true;
  }
  bulkBody.addEventListener('input', bulkEdit);
  bulkBody.addEventListener('change', bulkEdit);

  bulkBody.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    const ctl = e.target.closest('[data-k]');
    if (!ctl) return;
    e.preventDefault();
    if (e.metaKey || e.ctrlKey) {
      ctl.blur(); // 치던 칸의 값을 확정한 뒤 저장
      return saveBulk();
    }
    const tr = ctl.closest('tr');
    const next = e.shiftKey ? tr.previousElementSibling : tr.nextElementSibling;
    if (!next) return;
    const target = $(`[data-k="${ctl.dataset.k}"]`, next);
    target.focus();
    if (target.type === 'text') target.select();
  });

  bulkBody.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-del]');
    if (!btn) return;
    bulk.splice(Number(btn.closest('tr').dataset.i), 1);
    renderBulk();
  });

  function saveBulk() {
    const msg = $('#bulkMsg');
    let badRows = 0;
    let firstBad = null;
    bulk.forEach((r, i) => {
      r.err = bulkEmpty(r) ? {} : bulkValidate(r);
      if (Object.keys(r.err).length) {
        badRows++;
        if (firstBad === null) firstBad = i;
      }
    });
    bulkPaintErrors();

    const rows = bulk.filter((r) => !bulkEmpty(r));
    if (!rows.length) {
      msg.textContent = '적은 줄이 없어요.';
      msg.hidden = false;
      return;
    }
    // 하나라도 빈 칸이 있으면 아무것도 저장하지 않는다
    if (badRows) {
      msg.textContent = `${badRows}줄에 빈 칸이 있어 저장하지 않았어요. 빨간 칸을 채워 주세요.`;
      msg.hidden = false;
      const cell = $('td.bad [data-k]', bulkBody.children[firstBad]);
      if (cell) cell.focus();
      return;
    }
    const groups = new Map(); // 고정지출로 표시한 줄: 거래처·내역이 같은 줄끼리 고정지출 하나로 만든다
    for (const r of rows) {
      const entry = {
        id: uid(),
        type: r.type,
        amount: parseInt(r.amount.replace(/\D/g, ''), 10),
        memo: r.memo.trim(),
        payee: r.payee.trim(),
        at: `${r.date}T${r.time.slice(0, 5)}`,
        catId: r.catId,
        subId: r.subId,
      };
      if (r.type === 'expense') {
        entry.methodId = r.payId;
        entry.fixed = !!r.fixed;
        if (r.fixed) {
          const k = `${entry.payee}\n${entry.memo}`;
          if (!groups.has(k)) groups.set(k, []);
          groups.get(k).push(entry);
        }
      } else {
        entry.accountId = r.payId;
      }
      if (r.skip) entry.skip = true;
      db.entries.push(entry);
    }
    groups.forEach((list) => makeFixed(list));
    const made = groups.size;
    save(`일괄 추가 ${rows.length}건`);
    msg.hidden = true;
    toast(`${rows.length}건 저장했어요${made ? ` · 고정지출 ${made}개 만들었어요` : ''}`);
    bulk = [];
    renderBulk();
    $('[data-k="amount"]', bulkBody).focus();
  }
  // ----- 양식 복사: AI에게 줄 안내문. 지금 등록된 카테고리·수단·계좌 목록을 담는다 (내역 데이터는 담지 않는다)
  const BULK_HEADER = '구분,날짜,시간,금액,내역,거래처,카테고리대,카테고리소,수단,고정';
  function bulkGuideText() {
    const catLines = (type) => {
      const cats = db.cats.filter((c) => c.type === type);
      // 지출은 소분류가 필수라 소분류 없는 대분류를 못 쓴다. 수입은 소분류를 비워도 된다.
      const none = type === 'expense' ? '(소분류 없음 → 이 대분류는 쓰지 말 것)' : '(소분류 없음 → 카테고리소는 비워 둘 것)';
      return cats.length
        ? cats.map((c) => `- ${c.name}: ${c.subs.length ? c.subs.map((x) => x.name).join(' | ') : none}`).join('\n')
        : '- (등록된 항목 없음 → 카테고리 칸은 비워 둘 것)';
    };
    const names = (list) => (list.length ? list.map((x) => `- ${x.name}`).join('\n') : '- (등록된 항목 없음 → 수단 칸은 비워 둘 것)');
    // 예시는 실제 등록된 이름으로 만든다
    const csv = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const pick = (type) => {
      const cats = db.cats.filter((c) => c.type === type);
      const cat = cats.find((c) => c.subs.length) || (type === 'income' ? cats[0] : null);
      const pay = (type === 'expense' ? db.methods : db.accounts)[0];
      return [cat ? csv(cat.name) : '', cat && cat.subs.length ? csv(cat.subs[0].name) : '', pay ? csv(pay.name) : ''].join(',');
    };
    const day = toISO(new Date()).slice(0, 10);
    return [
      '# 가계부 일괄 추가 양식',
      '',
      '맨 아래 "원본 데이터"에 있는 거래를 이 양식의 CSV로 바꿔 주세요.',
      '',
      '## 출력 형식',
      '- 코드블록 하나에 CSV만 출력합니다. 설명이나 다른 글은 쓰지 않습니다.',
      '- 첫 줄은 아래 헤더를 그대로 씁니다. 그 아래 한 줄이 거래 하나입니다.',
      '',
      BULK_HEADER,
      '',
      '## 열 규칙 (순서 고정, 10개)',
      '1. 구분: `지출` 또는 `수입`',
      '2. 날짜: `YYYY-MM-DD` (예: ' + day + ')',
      '3. 시간: `HH:MM` 24시간제. 원본에 시간이 없으면 비워 둡니다.',
      '4. 금액: 쉼표·원·부호 없는 양의 정수 (예: 12000)',
      '5. 내역: 무엇을 샀는지, 무슨 돈인지 짧게 (예: 아메리카노, 11월 월세)',
      '6. 거래처: 가게나 상대방 이름 (예: 스타벅스, 쿠팡)',
      '7. 카테고리대: 아래 목록의 대분류 이름을 글자 그대로',
      '8. 카테고리소: 그 대분류에 딸린 소분류 이름을 글자 그대로. 지출은 반드시 채우고, 수입은 맞는 것이 없으면 비워도 됩니다.',
      '9. 수단: 지출이면 "수단" 목록, 수입이면 "계좌" 목록의 이름을 글자 그대로',
      '10. 고정: 월세·구독료처럼 매달 반복되는 지출이면 `Y`, 아니면 비워 둡니다. 수입은 항상 비워 둡니다.',
      '',
      '## 꼭 지킬 것',
      '- 카테고리와 수단은 아래 목록에 있는 이름만 씁니다. 새 이름을 만들지 않습니다.',
      '- 맞는 항목이 없거나 확신이 없으면 추측하지 말고 그 칸을 비워 둡니다. (지출의 카테고리는 대·소 두 칸 모두)',
      '- 원본에 있는 거래를 빠짐없이 옮기고, 원본에 없는 거래를 만들지 않습니다.',
      '- 결제가 취소된 거래는 넣지 않습니다.',
      '- 값에 쉼표(,)나 큰따옴표(")가 들어 있으면 값을 큰따옴표로 감싸고, 안의 큰따옴표는 ""로 씁니다.',
      '',
      '## 지출 카테고리 (대분류: 소분류 | 소분류 …)',
      catLines('expense'),
      '',
      '## 수입 카테고리 (대분류: 소분류 | 소분류 …)',
      catLines('income'),
      '',
      '## 수단 (지출에 사용)',
      names(db.methods),
      '',
      '## 계좌 (수입에 사용)',
      names(db.accounts),
      '',
      // 내역·거래처는 일부러 뜻 없는 말로 둔다. 실제 낱말을 쓰면 AI가 "월세 → 이 카테고리"처럼 잘못 배운다.
      '## 출력 예시 (형식만 보여 줍니다. 내역·거래처·분류는 뜻이 없으니 따라 하지 마세요)',
      BULK_HEADER,
      `지출,${day},12:30,9000,예시 내역,예시 거래처,${pick('expense')},`,
      `지출,${day},,650000,"쉼표가 든, 예시 내역",예시 거래처,${pick('expense')},Y`,
      `수입,${day},09:00,3500000,예시 내역,예시 거래처,${pick('income')},`,
      '',
      '## 원본 데이터',
      '(이 아래에 가져온 내용을 붙여 넣으세요)',
      '',
    ].join('\n');
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      // 클립보드 API를 못 쓰는 환경(파일로 직접 연 경우 등)에서는 예전 방식으로
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      return ok;
    }
  }
  $('#bulkGuide').addEventListener('click', async () => {
    const ok = await copyText(bulkGuideText());
    toast(ok ? '양식을 복사했어요. AI에게 원본과 함께 붙여 넣으세요.' : '복사하지 못했어요. 브라우저 권한을 확인하세요.');
  });

  // ----- CSV 해석: 따옴표·쉼표·줄바꿈을 처리한다. 엑셀에서 복사한 탭 구분도 받는다.
  function parseCsv(text) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => !/^\s*```/.test(l)); // 코드블록 표시는 버린다
    const src = lines.join('\n');
    const first = lines.find((l) => l.trim()) || '';
    // 첫 줄에 탭이 쉼표보다 많으면 탭 구분으로 본다 (금액 "2,400"처럼 값 안에 쉼표가 있을 수 있다)
    const count = (ch) => first.split(ch).length - 1;
    const sep = count('\t') > 0 && count('\t') >= count(',') ? '\t' : ',';
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (quoted) {
        if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"' && cell === '') quoted = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    row.push(cell);
    rows.push(row);
    return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c));
  }

  // CSV 한 줄 → 표의 한 줄. 구분을 알 수 없으면 null.
  function bulkRowFromCsv(c) {
    const type = c[0] === '지출' ? 'expense' : c[0] === '수입' ? 'income' : null;
    if (!type) return null;
    const r = bulkBlank();
    r.type = type;
    const dm = (c[1] || '').match(/^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\.?$/);
    r.date = dm ? `${dm[1]}-${pad(Number(dm[2]))}-${pad(Number(dm[3]))}` : '';
    const tm = (c[2] || '').match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    // 시간이 비어 있으면 12:00, 적혀 있는데 형식이 다르면 비워서 빨갛게 보이게 한다
    r.time = !c[2] ? '12:00' : tm && Number(tm[1]) < 24 && Number(tm[2]) < 60 ? `${pad(Number(tm[1]))}:${tm[2]}` : '';
    const digits = (c[3] || '').replace(/\D/g, '').slice(0, 13);
    r.amount = digits && Number(digits) ? Number(digits).toLocaleString('ko-KR') : '';
    r.memo = (c[4] || '').slice(0, 100);
    r.payee = (c[5] || '').slice(0, 40);
    // 이름이 등록된 것과 글자 그대로 같을 때만 고른다 (이모지를 붙여 온 경우도 받는다)
    const same = (item, v) => item.name === v || `${item.emoji || ''} ${item.name}`.trim() === v;
    const cat = c[6] ? db.cats.find((x) => x.type === type && same(x, c[6])) : null;
    const sub = cat && c[7] ? cat.subs.find((x) => same(x, c[7])) : null;
    r.catId = cat ? cat.id : '';
    r.subId = sub ? sub.id : '';
    const pay = c[8] ? (type === 'expense' ? db.methods : db.accounts).find((x) => same(x, c[8])) : null;
    r.payId = pay ? pay.id : '';
    r.fixed = type === 'expense' && /^(y|yes|true|1|o|예|고정)$/i.test(c[9] || '');
    if (!r.catId || !r.payId) bulkFillFromPayee(r); // 못 고른 칸은 거래처의 지난 내역으로 한 번 더
    r.err = bulkValidate(r); // 빠진 칸은 넣자마자 빨갛게
    return r;
  }

  $('#bulkImport').addEventListener('click', () => {
    const box = $('#bulkCsv');
    const out = $('#bulkImportMsg');
    const rows = parseCsv(box.value);
    if (rows.length && rows[0][0] === '구분') rows.shift(); // 헤더 줄
    if (!rows.length) {
      out.textContent = '넣을 내용이 없어요. AI가 만들어 준 CSV를 붙여 넣으세요.';
      out.hidden = false;
      box.focus();
      return;
    }
    const added = [];
    let skipped = 0;
    for (const c of rows) {
      const r = bulkRowFromCsv(c);
      // 구분을 모르거나, 금액·내역·거래처가 모두 비어 건질 것이 없는 줄은 넣지 않는다
      if (r && !bulkEmpty(r)) added.push(r);
      else skipped++;
    }
    if (added.length) {
      while (bulk.length && bulkEmpty(bulk[bulk.length - 1])) bulk.pop(); // 끝의 빈 줄 뒤가 아니라 적어 둔 줄 바로 뒤에 붙인다
      bulk.push(...added);
      renderBulk();
      box.value = '';
    }
    const need = added.filter((r) => Object.keys(r.err).length).length;
    out.textContent =
      (added.length ? `${added.length}줄을 표에 넣었어요.` : '표에 넣은 줄이 없어요.') +
      (need ? ` ${need}줄은 빨간 칸을 확인해 주세요.` : added.length ? ' 빈 칸은 없습니다.' : '') +
      (skipped ? ` ${skipped}줄은 구분(지출/수입)이 없거나 내용이 비어 건너뛰었어요.` : '');
    out.hidden = false;
    $('#bulkMsg').hidden = true;
  });

  $('#bulkSave').addEventListener('click', saveBulk);
  $('#bulkClear').addEventListener('click', () => {
    if (bulk.some((r) => !bulkEmpty(r)) && !confirm('적어 둔 줄을 모두 지울까요?')) return;
    bulk = [];
    $('#bulkMsg').hidden = true;
    renderBulk();
  });

  // ---------- 고정지출 ----------
  // 고정지출(db.fixeds)은 매달 나가는 지출의 템플릿이다. 스스로 내역을 만들지 않는다.
  // 켜져 있으면 시작 달부터 달마다 결제일 자리에 '예상'(추천)이 뜨고, '넣기'를 눌러야 진짜 내역이 된다.
  // 넣은 내역은 fixedId로 템플릿을 가리킨다. 템플릿을 나중에 고쳐도 이미 넣은 내역은 그대로다.
  // 달마다 상태는 셋: 사용(이 템플릿으로 넣은 내역이 있음) · 대기(아직 안 정함, 켜져 있으면 추천이 뜸) · 미사용(안 쓰기로 함).
  // 예상은 합계·통계·달력 어디에도 더하지 않는다.
  //   { id, memo, payee, amount, catId, subId, methodId, day: 1~31 (없는 날이면 그 달 말일), time: 'HH:mm',
  //     from: 'YYYY-MM' (시작 달 = 만든 달. 화면에서 고치지 않는다), skips: ['YYYY-MM'…] (미사용으로 둔 달),
  //     off: true + offAt: 'YYYY-MM' (끈 달), hidden: true (삭제: 데이터는 남기고 안 보이게) }
  //   처음 버전에서 만든 것에는 끝 년월(to)이 있을 수 있다. 지난달 이전에 끝났으면 그다음 달부터 꺼진 것으로 본다.
  const thisYm = () => {
    const t = new Date();
    return ymOf(t.getFullYear(), t.getMonth());
  };
  const liveFixeds = () => db.fixeds.filter((t) => !t.hidden);
  const fixedById = (id) => (id ? db.fixeds.find((t) => t.id === id && !t.hidden) : null);
  // 꺼진 달 (켜져 있으면 null)
  function offFrom(t) {
    if (t.off) return t.offAt || thisYm();
    if (t.off === undefined && t.to && t.to < thisYm()) return addYm(t.to, 1);
    return null;
  }
  const isOff = (t) => offFrom(t) !== null;
  const planAt = (t, ym) => {
    const [y, m] = ym.split('-').map(Number);
    return `${ym}-${pad(Math.min(t.day, new Date(y, m, 0).getDate()))}T${t.time || '09:00'}`;
  };
  const byAt = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
  // 고정지출마다 연결된 내역 (id → 내역 목록, 오래된 것부터)
  function linkedMap() {
    const m = new Map();
    db.entries.forEach((e) => {
      if (!e.fixedId) return;
      if (!m.has(e.fixedId)) m.set(e.fixedId, []);
      m.get(e.fixedId).push(e);
    });
    m.forEach((list) => list.sort(byAt));
    return m;
  }
  // 시작 달: 만든 달. 그보다 앞선 달에 넣은 내역이 있으면 그 달부터.
  function startOf(t, linked) {
    const list = linked.get(t.id) || [];
    const first = list.length ? list[0].at.slice(0, 7) : t.from;
    return first < t.from ? first : t.from;
  }
  // ym 달의 상태: use(사용) | wait(대기) | skip(미사용). 꺼진 뒤의 달은 넣은 게 없으면 미사용(offed)으로 본다.
  function monthOf(t, ym, linked) {
    const entries = (linked.get(t.id) || []).filter((e) => e.at.startsWith(ym));
    if (entries.length) return { state: 'use', entries };
    if ((t.skips || []).includes(ym)) return { state: 'skip', entries };
    const off = offFrom(t);
    if (off && ym >= off) return { state: 'skip', offed: true, entries };
    return { state: 'wait', entries };
  }
  // 내역 관리에 뜨는 추천: 켜져 있고, 시작 달부터, 그 달이 대기이고, 결제일이 오늘이거나 지난 것
  // (아직 오지 않은 결제일은 추천하지 않는다. 그날이 되면 뜬다)
  const todayKey = () => toISO(new Date()).slice(0, 10);
  function plansOf(ym) {
    const linked = linkedMap();
    const today = todayKey();
    return liveFixeds()
      .filter((t) => !isOff(t) && startOf(t, linked) <= ym && monthOf(t, ym, linked).state === 'wait')
      .map((t) => ({ t, ym, at: planAt(t, ym) }))
      .filter((p) => p.at.slice(0, 10) <= today)
      .sort(byAt);
  }

  // 템플릿대로 만든 내역 (그 사이 지운 카테고리·수단은 비워 둔다)
  function entryFromFixed(t, at) {
    const cat = db.cats.find((c) => c.id === t.catId && c.type === 'expense');
    return {
      id: uid(),
      type: 'expense',
      amount: t.amount,
      payee: t.payee,
      at,
      catId: cat ? cat.id : null,
      subId: cat && cat.subs.some((x) => x.id === t.subId) ? t.subId : null,
      memo: t.memo,
      methodId: db.methods.some((p) => p.id === t.methodId) ? t.methodId : null,
      fixed: true,
      fixedId: t.id,
    };
  }
  const fixedFromEntry = (e) => ({
    id: uid(),
    memo: e.memo,
    payee: e.payee,
    amount: e.amount,
    catId: e.catId,
    subId: e.subId,
    methodId: e.methodId,
    day: Number(e.at.slice(8, 10)),
    time: e.at.slice(11, 16),
    from: e.at.slice(0, 7),
    skips: [],
  });
  // 일괄 추가에서 고정지출로 표시한 줄로 고정지출을 새로 만들어 잇는다 (같은 이름이 있어도 새로 만든다).
  // 한 번에 넣는 같은 거래처·내역 줄들은 하나로 묶는다: 결제일·금액은 가장 최근 줄, 시작 달은 가장 이른 줄.
  function makeFixed(list) {
    const last = list.reduce((a, b) => (b.at > a.at ? b : a));
    const t = fixedFromEntry(last);
    list.forEach((e) => {
      if (e.at.slice(0, 7) < t.from) t.from = e.at.slice(0, 7);
      e.fixed = true;
      e.fixedId = t.id;
    });
    db.fixeds.push(t);
    return t;
  }
  // 연결된 내역을 저장할 때: 이번에 바꾼 값 중 고정지출과 달라진 것 (고정지출에도 반영할지 묻는다)
  function fixedDiffs(t, entry, prev) {
    const out = [];
    const changed = (get) => !prev || get(entry) !== get(prev);
    const add = (label, from, to, apply) => out.push({ label, from, to, apply });
    const catText = (catId, subId) => {
      const cat = db.cats.find((c) => c.id === catId);
      const sub = cat && cat.subs.find((s) => s.id === subId);
      return cat ? `${cat.name}${sub ? ` · ${sub.name}` : ''}` : '없음';
    };
    const payText = (id) => (db.methods.find((p) => p.id === id) || { name: '없음' }).name;
    if (entry.memo !== t.memo && changed((e) => e.memo)) add('내역', t.memo, entry.memo, () => { t.memo = entry.memo; });
    if (entry.payee !== t.payee && changed((e) => e.payee)) add('거래처', t.payee, entry.payee, () => { t.payee = entry.payee; });
    if (entry.amount !== t.amount && changed((e) => e.amount)) {
      add('금액', `${won(t.amount)}원`, `${won(entry.amount)}원`, () => { t.amount = entry.amount; });
    }
    if ((entry.catId !== t.catId || entry.subId !== t.subId) && changed((e) => `${e.catId}/${e.subId}`)) {
      add('카테고리', catText(t.catId, t.subId), catText(entry.catId, entry.subId), () => {
        t.catId = entry.catId;
        t.subId = entry.subId;
      });
    }
    if (entry.methodId !== t.methodId && changed((e) => e.methodId)) {
      add('수단', payText(t.methodId), payText(entry.methodId), () => { t.methodId = entry.methodId; });
    }
    const day = Number(entry.at.slice(8, 10));
    if (day !== Number(planAt(t, entry.at.slice(0, 7)).slice(8, 10)) && changed((e) => e.at.slice(8, 10))) {
      add('결제일', `매달 ${t.day}일`, `매달 ${day}일`, () => { t.day = day; });
    }
    const time = entry.at.slice(11, 16);
    if (time !== (t.time || '09:00') && changed((e) => e.at.slice(11, 16))) {
      add('시간', t.time || '09:00', time, () => { t.time = time; });
    }
    return out;
  }

  // ---------- 고르기 창 (확인 · 취소보다 고를 게 많을 때) ----------
  // ask({ title, desc, body(html), buttons: [{ label, value, cls }] }) → 누른 버튼의 value. 그냥 닫으면 ''
  function ask({ title, desc = '', body = '', buttons }) {
    const m = $('#askModal');
    $('#askTitle').textContent = title;
    $('#askDesc').textContent = desc;
    $('#askDesc').hidden = !desc;
    $('#askBody').innerHTML = body;
    $('#askBody').hidden = !body;
    $('#askFoot').innerHTML = buttons
      .map((b) => `<button type="button" class="btn ${b.cls || ''}" data-ask="${esc(b.value)}">${esc(b.label)}</button>`)
      .join('');
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        m.removeEventListener('click', onClick);
        m.removeEventListener('close', onClose);
        if (m.open) m.close();
        resolve(v);
      };
      const onClick = (e) => {
        if (e.target === m) return finish('');
        const b = e.target.closest('[data-ask]');
        if (b) finish(b.dataset.ask);
      };
      const onClose = () => finish('');
      m.addEventListener('click', onClick);
      m.addEventListener('close', onClose);
      m.showModal();
      // 지우는 창은 '취소'에, 그 밖에는 주 버튼에 포커스
      ($('#askFoot .btn.primary') || $('#askFoot .btn')).focus();
    });
  }

  // 예상의 넣기 · 미사용 · 되돌리기 (내역 관리와 고정지출 상세 공통). 값은 '템플릿id|YYYY-MM'
  const planKey = (p) => `${p.t.id}|${p.ym}`;
  const parsePlan = (v) => {
    const [id, ym] = v.split('|');
    const t = fixedById(id);
    return t ? { t, ym } : null;
  };
  function addPlan(v) {
    const p = parsePlan(v);
    if (!p) return;
    const entry = entryFromFixed(p.t, planAt(p.t, p.ym));
    db.entries.push(entry);
    save('고정지출 넣기');
    toast(`${Number(p.ym.slice(5))}월 내역에 넣었어요`);
    if (view === 'ledger') renderLedger(entry.id);
    else refresh();
  }
  function skipPlan(v, on) {
    const p = parsePlan(v);
    if (!p) return;
    const skips = (p.t.skips || []).filter((x) => x !== p.ym);
    if (on) skips.push(p.ym);
    p.t.skips = skips.sort();
    save(on ? '고정지출 미사용' : '고정지출 미사용 취소');
    toast(on ? `${Number(p.ym.slice(5))}월은 미사용으로 뒀어요` : `${Number(p.ym.slice(5))}월을 대기로 되돌렸어요`);
    refresh();
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-plan-add], [data-plan-skip], [data-plan-unskip]');
    if (!b) return;
    if (b.dataset.planAdd) addPlan(b.dataset.planAdd);
    else if (b.dataset.planSkip) skipPlan(b.dataset.planSkip, true);
    else skipPlan(b.dataset.planUnskip, false);
  });

  // 템플릿·예상 줄에 붙는 칩 (거래처 · 카테고리 · 수단)
  function fixedMeta(t) {
    const cat = db.cats.find((c) => c.id === t.catId);
    const sub = cat && cat.subs.find((s) => s.id === t.subId);
    const pay = db.methods.find((p) => p.id === t.methodId);
    return {
      emoji: cat ? `<span class="row-emoji" aria-hidden="true">${esc(cat.emoji)}</span>` : `<span class="row-emoji none" aria-hidden="true">-</span>`,
      tags:
        (t.payee ? `<span class="tag payee">${esc(t.payee)}</span>` : '') +
        (cat ? `<span class="tag cat">${esc(cat.name)}${sub ? ` · ${esc(sub.name)}` : ''}</span>` : '') +
        (pay ? `<span class="tag pay">${esc(pay.name)}</span>` : ''),
    };
  }
  const fixedMain = (t, extra = '') => {
    const m = fixedMeta(t);
    return (
      m.emoji +
      `<span class="row-main"><span class="row-title">${esc(t.memo || '내역 없음')}</span>` +
      `<span class="row-meta">${extra}${m.tags}</span></span>`
    );
  };

  // ----- 고정지출 탭: 카드 목록 → 카드를 누르면 상세 (달마다 사용 · 대기 · 미사용)
  let fxOpen = null; // 상세를 보고 있는 고정지출 id (목록이면 null)
  const STATE_NAME = { use: '사용', wait: '대기', skip: '미사용' };
  const stateTag = (s) => `<span class="tag st-${s}">${STATE_NAME[s]}</span>`;
  const ymLong = (ym) => `${Number(ym.slice(0, 4))}년 ${Number(ym.slice(5, 7))}월`;

  function renderFixed() {
    const t = fixedById(fxOpen);
    if (!t) fxOpen = null;
    $('#fixedListView').hidden = !!t;
    $('#fixedDetailView').hidden = !t;
    if (t) renderFixedDetail(t);
    else renderFixedCards();
  }

  // ----- 그룹: fgroups 배열 순서가 화면 순서. 고정지출의 group 이 그룹 id (없거나 지워진 그룹이면 '그룹 없음')
  const fxGroups = () => db.fgroups || [];
  const groupOf = (t) => (t.group && fxGroups().some((g) => g.id === t.group) ? t.group : '');
  const ICON_EDIT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>';
  const ICON_TRASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
  let fxEdit = false; // 그룹 편집 중 (이때만 끌어서 옮기기 · 이름 바꾸기 · 삭제 · 그룹 추가)
  const GRIP = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.3"/><circle cx="10.5" cy="3.5" r="1.3"/><circle cx="5.5" cy="8" r="1.3"/><circle cx="10.5" cy="8" r="1.3"/><circle cx="5.5" cy="12.5" r="1.3"/><circle cx="10.5" cy="12.5" r="1.3"/></svg>';

  // 보는 방식: 그룹별 보기(기본) 또는 오늘을 기준으로 지나간 · 남은 결제일. 이 브라우저에만 기억한다
  let fxGroupView = true;
  try {
    fxGroupView = localStorage.getItem('cashbook.fxGroupView') !== 'off';
  } catch (e) {}
  const fxKey = (t) => t.day * 10000 + Number((t.time || '09:00').replace(':', '')); // 결제일 → 시간 순

  // 카드 하나 (두 줄): 결제일 · 이름 · 중지 칩 / 금액 · 이번 달부터 거꾸로 최대 5개월 칸 (시작 전 달은 없음)
  // drag 면 끌어서 다른 그룹으로 옮길 수 있다
  function fxCardHtml({ t, off, start }, now, linked, drag) {
    const cur = start > now ? null : monthOf(t, now, linked).state;
    const dots = Array.from({ length: 5 }, (_, i) => addYm(now, -i))
      .filter((ym) => ym >= start)
      .map((ym) => {
        const s = monthOf(t, ym, linked).state;
        return `<i class="${s}" data-tip="${Number(ym.slice(5))}월 ${STATE_NAME[s]}"></i>`;
      })
      .join('');
    return (
      `<div class="fx-card ${off ? 'off' : ''} ${cur && !off ? `cur-${cur}` : ''}" role="button" tabindex="0"${drag ? ' draggable="true"' : ''} data-fx-key="${(off ? 1e6 : 0) + fxKey(t)}" data-fx-open="${t.id}">` +
      `<span class="fx-card-head"><span class="fx-day">${t.day}일</span><span class="fx-card-title">${esc(t.memo)}</span>` +
      (off ? `<span class="fx-badge off">중지</span>` : '') + `</span>` +
      `<span class="fx-card-amt">` +
      (dots ? `<span class="fx-dots" aria-label="최근 달">${dots}</span>` : `<small>${ymText(start)}부터</small>`) +
      `<b>${won(t.amount)}원</b></span>` +
      `</div>`
    );
  }

  // 목록: 카드는 켜진 것 먼저, 그다음 결제일(1일 → 31일) · 시간 순.
  // 그룹별 보기면 그룹마다 묶고 맨 아래에 '그룹 없음' (만든 그룹이 없으면 카드만).
  // 끄면 이번 달 결제일이 지나간 것 · 남은 것(오늘 포함) 두 묶음. 비어 있어도 둘 다 늘 보여준다.
  function renderFixedCards() {
    const now = thisYm();
    const linked = linkedMap();
    const list = liveFixeds()
      .map((t) => ({ t, off: isOff(t), start: startOf(t, linked) }))
      .sort((a, b) => !!a.off - !!b.off || fxKey(a.t) - fxKey(b.t) || a.t.memo.localeCompare(b.t.memo, 'ko'));
    // 이번 달: 확정(넣은 내역의 금액) + 예정(대기인 것의 금액) = 예상 합계. 미사용 · 중지는 빼고
    let done = 0;
    let todo = 0;
    list.forEach(({ t, start }) => {
      if (start > now) return;
      const m = monthOf(t, now, linked);
      if (m.state === 'use') done += m.entries.reduce((s, e) => s + e.amount, 0);
      else if (m.state === 'wait') todo += t.amount;
    });
    $('#fixedSub').textContent = list.length
      ? `예상합계 ${won(done + todo)}원 · 지출확정 ${won(done)}원 · 지출예정 ${won(todo)}원`
      : '';
    const groups = fxGroups();
    if (!fxGroupView) fxEdit = false;
    const grouped = fxGroupView && (groups.length > 0 || fxEdit);
    const cards = (xs) => xs.map((x) => fxCardHtml(x, now, linked, fxEdit)).join('');
    $('#fxGroupView').checked = fxGroupView;
    $('#fxEditBtn').hidden = !fxGroupView;
    $('#fxEditBtn').textContent = fxEdit ? '편집 종료' : '그룹 편집';
    const box = $('#fixedCards');
    box.classList.toggle('grouped', grouped);
    box.classList.toggle('editing', fxEdit);
    if (!fxGroupView && list.length) {
      const d = new Date().getDate();
      const mon = Number(now.slice(5));
      const last = new Date(Number(now.slice(0, 4)), mon, 0).getDate();
      const passed = ({ t }) => Number(planAt(t, now).slice(8, 10)) < d; // 31일처럼 없는 날은 말일로 친다
      const span = (a, b) => (a === b ? `${mon}월 ${a}일` : `${mon}월 ${a}일 ~ ${b}일`);
      const part = (cls, name, hint, xs, none) =>
        `<section class="fx-group ${cls}"><header class="fx-group-head"><h2>${name}${hint ? ` <small>${hint}</small>` : ''}</h2></header>` +
        `<div class="fx-grid">${cards(xs)}<p class="fx-drop-empty">${none}</p></div></section>`;
      box.innerHTML =
        part('past', '지나간 결제일', d > 1 ? span(1, d - 1) : '', list.filter(passed), '이번 달에 지나간 결제일이 아직 없어요') +
        part('next', '남은 결제일', `${span(d, last)} · 오늘 포함`, list.filter((x) => !passed(x)), '이번 달 결제일이 모두 지나갔어요');
      return;
    }
    if (!grouped) {
      box.innerHTML = list.length
        ? `<div class="fx-grid" data-fx-drop="">${cards(list)}</div>`
        : `<p class="fx-empty">아직 고정지출이 없어요. '새 고정지출'로 만들어 보세요.</p>`;
      return;
    }
    const section = (g, xs) => {
      return (
        `<section class="fx-group ${g ? '' : 'rest'} ${xs.length ? '' : 'no-cards'}" data-fx-group="${g ? g.id : ''}">` +
        `<header class="fx-group-head"${g && fxEdit ? ' draggable="true" title="끌어서 그룹 순서 바꾸기"' : ''}>` +
        (g && fxEdit ? `<span class="fx-grip">${GRIP}</span>` : '') +
        `<h2>${g ? esc(g.name) : '그룹 없음'}</h2>` +
        (g && fxEdit
          ? `<span class="fx-group-acts">` +
            `<button type="button" class="icon-btn sm" data-fxg-rename title="이름 바꾸기" aria-label="이름 바꾸기">${ICON_EDIT}</button>` +
            `<button type="button" class="icon-btn sm danger" data-fxg-del title="그룹 삭제" aria-label="그룹 삭제">${ICON_TRASH}</button></span>`
          : '') +
        `</header>` +
        `<div class="fx-grid" data-fx-drop="${g ? g.id : ''}">${cards(xs)}` +
        `<p class="fx-drop-empty">${fxEdit ? (g ? '고정지출 카드를 여기로 끌어 놓으세요' : '그룹에서 빼려면 여기로 끌어 놓으세요') : '비어 있는 그룹이에요'}</p></div>` +
        `</section>`
      );
    };
    box.innerHTML =
      (fxEdit ? `<button type="button" class="fx-group-add" data-fxg-add>+ 그룹 추가</button>` : '') +
      groups.map((g) => section(g, list.filter((x) => groupOf(x.t) === g.id))).join('') +
      section(null, list.filter((x) => !groupOf(x.t)));
  }

  // 상세: 정보 · 월별 칸(연도마다 1~12월) · 그 아래 모든 달의 내역 (최신 달이 위)
  function renderFixedDetail(t) {
    const now = thisYm();
    const linked = linkedMap();
    const start = startOf(t, linked);
    const off = offFrom(t);
    const list = linked.get(t.id) || [];
    const lastAt = list.length ? list[list.length - 1].at.slice(0, 7) : now;
    const endYm = lastAt > now ? lastAt : now;
    const m = fixedMeta(t);
    $('#fxdHead').innerHTML =
      m.emoji +
      `<span class="row-main"><span class="fxd-title">${esc(t.memo)}</span><span class="row-meta">${m.tags}</span></span>` +
      (off ? `<span class="fx-badge off">중지</span>` : '');
    $('#fxdToggle').textContent = off ? '켜기' : '끄기';
    $('#fxdInfo').innerHTML =
      `<span>매달 <b>${t.day}일 ${esc(t.time || '09:00')}</b>${t.day >= 29 ? ' <small>(없는 달은 말일)</small>' : ''}</span>` +
      `<span>금액 <b>${won(t.amount)}원</b></span>` +
      `<span>${ymText(start)}부터${off ? ` · ${ymText(off)}부터 중지` : ''}</span>` +
      (groupOf(t) ? `<span>그룹 <b>${esc(fxGroups().find((g) => g.id === t.group).name)}</b></span>` : '');

    // 시작 달부터 이번 달까지 센다 (다가올 달은 빼고)
    const count = { use: 0, wait: 0, skip: 0 };
    for (let ym = start; ym <= now; ym = addYm(ym, 1)) count[monthOf(t, ym, linked).state]++;
    const used = list.reduce((s, e) => s + e.amount, 0);
    $('#fxdSum').textContent = `사용 ${count.use}달 ${won(used)}원 · 대기 ${count.wait}달 · 미사용 ${count.skip}달`;

    let h = '';
    for (let y = Number(endYm.slice(0, 4)); y >= Number(start.slice(0, 4)); y--) {
      h += `<div class="fxg-year"><span class="fxg-y">${y}</span>`;
      for (let mo = 1; mo <= 12; mo++) {
        const ym = `${y}-${pad(mo)}`;
        const s = monthOf(t, ym, linked);
        let cls = s.state;
        let label = STATE_NAME[s.state];
        if (s.state === 'use') label = won(s.entries.reduce((a, e) => a + e.amount, 0));
        else if (ym < start) { cls = 'none'; label = ''; }
        else if (s.state === 'wait' && ym > now) { cls = 'later'; label = ''; }
        const say = cls === 'none' ? '시작 전' : cls === 'later' ? '다가올 달' : STATE_NAME[s.state];
        h +=
          `<button type="button" class="fxg-cell ${cls}${ym === now ? ' now' : ''}" ` +
          `data-fx-ym="${ym}" data-fx-cls="${cls}" aria-label="${ymLong(ym)} ${say}">` +
          `<b>${mo}월</b><small>${label}</small></button>`;
      }
      h += `</div>`;
    }
    $('#fxdGrid').innerHTML = h;

    // 모든 달: 넣은 내역이 있는 마지막 달(또는 이번 달)부터 시작 달까지, 최신 달이 위
    const today = todayKey();
    const when = (at) => `${Number(at.slice(5, 7))}.${Number(at.slice(8, 10))} ${at.slice(11, 16)}`;
    const line = (cls, at, title, amt, acts) =>
      `<div class="fxm-line ${cls}"><span class="fxm-when">${at ? when(at) : ''}</span>` +
      `<span class="fxm-title">${title}</span><span class="fxm-amt">${amt}</span><span class="fxm-acts">${acts}</span></div>`;
    let rows = '';
    for (let ym = endYm; ym >= start; ym = addYm(ym, -1)) {
      const s = monthOf(t, ym, linked);
      const key = `${t.id}|${ym}`;
      const addBtn = `<button type="button" class="btn small primary" data-plan-add="${key}">넣기</button>`;
      let lines = '';
      if (s.state === 'use') {
        lines = s.entries
          .map((e) =>
            line('', e.at, esc(e.memo || '내역 없음'), `${won(e.amount)}원`,
              `<button type="button" class="btn small" data-fx-goto="${e.id}">내역 보기</button>`),
          )
          .join('');
      } else if (s.state === 'skip') {
        lines = s.offed
          ? line('dim', '', '꺼져 있던 달이라 쓰지 않은 것으로 봐요', '', addBtn)
          : line('dim', '', '이 달은 쓰지 않기로 했어요', '',
            `<button type="button" class="btn small" data-plan-unskip="${key}">대기로 되돌리기</button>`);
      } else {
        const at = planAt(t, ym);
        const hint = ym > now
          ? '다가올 달'
          : off
            ? '꺼져 있어서 추천하지 않아요'
            : at.slice(0, 10) > today
              ? '결제일이 되면 내역 관리에 추천으로 떠요'
              : '내역 관리에 추천으로 떠 있어요';
        lines = line('dim', at, `예상 ${won(t.amount)}원 <small>${hint}</small>`, '',
          `<button type="button" class="btn small" data-plan-skip="${key}">미사용</button>` + addBtn);
      }
      rows +=
        `<div class="fxm-row" data-fx-month="${ym}">` +
        `<span class="fxm-ym">${ymLong(ym)}${ym === now ? ' <small>이번 달</small>' : ''}</span>` +
        `<span class="fxm-tag">${stateTag(s.state)}</span>` +
        `<div class="fxm-lines">${lines}</div></div>`;
    }
    $('#fxdMonths').innerHTML = rows;
  }

  // 끄기: 이제 내역 관리에 추천하지 않는다. 끈 달부터 넣은 게 없는 달은 미사용으로 보인다.
  // 켜기: 다시 추천한다. 꺼져 있던 지난달들(넣은 게 없는 달)은 미사용으로 남기고, 이번 달부터 대기.
  function toggleFixed(t) {
    const now = thisYm();
    const from = offFrom(t);
    if (!from) {
      t.off = true;
      t.offAt = now;
      delete t.to;
      save('고정지출 끄기');
      toast('껐어요. 이제 내역 관리에 추천하지 않아요');
    } else {
      const linked = linkedMap();
      const skips = new Set(t.skips || []);
      let n = 0;
      for (let ym = from; ym < now; ym = addYm(ym, 1)) {
        if (!skips.has(ym) && monthOf(t, ym, linked).offed) {
          skips.add(ym);
          n++;
        }
      }
      t.skips = [...skips].sort();
      t.off = false;
      delete t.offAt;
      delete t.to;
      save('고정지출 켜기');
      toast(n ? `켰어요. 꺼져 있던 ${n}달은 미사용으로 남겨요` : '켰어요. 다시 내역 관리에 추천해요');
    }
    renderFixed();
  }

  // 삭제: 이 고정지출로 넣은 내역을 보여 주고, 고정지출만 지울지 내역까지 지울지 고른다.
  // 고정지출은 데이터에 남기고 안 보이게만 한다. 내역을 함께 지우면 그 내역은 실제로 지운다.
  async function deleteFixed(t) {
    const list = (linkedMap().get(t.id) || []).slice().reverse();
    const buttons = [{ label: '취소', value: '' }];
    let body = '';
    if (list.length) {
      body =
        `<p class="ask-note">이 고정지출로 넣은 내역 ${list.length}건</p><div class="ask-list">` +
        list
          .map((e) =>
            `<div class="ask-row"><span class="ask-k">${e.at.slice(0, 10).replace(/-/g, '.')}</span>` +
            `<span class="row-title">${esc(e.memo || '내역 없음')}</span><span class="ask-amt">${won(e.amount)}원</span></div>`,
          )
          .join('') +
        `</div>`;
      buttons.push({ label: '고정지출만 삭제', value: 'tpl' }, { label: `내역 ${list.length}건도 삭제`, value: 'all', cls: 'danger' });
    } else {
      buttons.push({ label: '삭제', value: 'tpl', cls: 'danger' });
    }
    const v = await ask({
      title: `'${t.memo}' 고정지출을 삭제할까요?`,
      desc: list.length ? '고정지출만 삭제하면 넣은 내역은 그대로 남아요.' : '이 고정지출로 넣은 내역은 없어요.',
      body,
      buttons,
    });
    if (!v) return;
    t.hidden = true;
    if (v === 'all') {
      const ids = new Set(list.map((e) => e.id));
      db.entries = db.entries.filter((e) => !ids.has(e.id));
      if (f.id && ids.has(f.id)) resetForm();
    }
    save(v === 'all' ? `고정지출 삭제 (내역 ${list.length}건 포함)` : '고정지출 삭제');
    toast(v === 'all' ? `고정지출과 내역 ${list.length}건을 삭제했어요` : '고정지출을 삭제했어요');
    fxOpen = null;
    renderFixed();
  }

  $('#fixedNew').addEventListener('click', () => openFixedEditor(null));
  $('#fxGroupView').addEventListener('change', (e) => {
    fxGroupView = e.target.checked;
    try {
      localStorage.setItem('cashbook.fxGroupView', fxGroupView ? 'on' : 'off');
    } catch (err) {}
    renderFixedCards();
  });
  const fxBox = $('#fixedCards');
  fxBox.addEventListener('click', (e) => {
    const sec = e.target.closest('.fx-group');
    const g = sec && fxGroups().find((x) => x.id === sec.dataset.fxGroup);
    if (g && e.target.closest('[data-fxg-rename]')) return renameGroup(g);
    if (g && e.target.closest('[data-fxg-del]')) return deleteGroup(g);
    if (e.target.closest('[data-fxg-add]')) return addGroup();
    const b = e.target.closest('[data-fx-open]');
    if (!b || fxEdit) return; // 편집 중에는 카드를 눌러도 상세로 가지 않는다
    fxOpen = b.dataset.fxOpen;
    renderFixed();
    window.scrollTo(0, 0);
  });
  fxBox.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.fx-card')) {
      e.preventDefault();
      e.target.click();
    }
  });

  // ----- 그룹 만들기 · 이름 바꾸기 · 삭제
  async function askGroupName(title, value, okLabel) {
    const p = ask({
      title,
      body: `<input class="ask-input" id="askName" type="text" maxlength="30" placeholder="예: 구독, 통신, 보험" value="${esc(value)}">`,
      buttons: [{ label: '취소', value: '' }, { label: okLabel, value: 'ok', cls: 'primary' }],
    });
    const input = $('#askName');
    input.focus();
    input.select();
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        $('#askFoot .btn.primary').click();
      }
    });
    const v = await p;
    const name = input.value.trim();
    if (v !== 'ok' || !name || name === value) return null;
    if (fxGroups().some((g) => g.name === name)) {
      toast('같은 이름의 그룹이 이미 있어요');
      return null;
    }
    return name;
  }
  $('#fxEditBtn').addEventListener('click', () => {
    fxEdit = !fxEdit;
    renderFixedCards();
  });
  async function addGroup() {
    const name = await askGroupName('새 그룹', '', '만들기');
    if (!name) return;
    db.fgroups.push({ id: uid(), name });
    save('고정지출 그룹 추가');
    toast(`'${name}' 그룹을 만들었어요. 카드를 끌어다 넣어 보세요`);
    renderFixed();
  }
  async function renameGroup(g) {
    const name = await askGroupName('그룹 이름 바꾸기', g.name, '바꾸기');
    if (!name) return;
    g.name = name;
    save('고정지출 그룹 이름 바꾸기');
    renderFixed();
  }
  async function deleteGroup(g) {
    const n = liveFixeds().filter((t) => groupOf(t) === g.id).length;
    const v = await ask({
      title: `'${g.name}' 그룹을 지울까요?`,
      desc: n ? `안에 있는 고정지출 ${n}개는 지워지지 않고 '그룹 없음'으로 옮겨져요.` : '빈 그룹이에요.',
      buttons: [{ label: '취소', value: '' }, { label: '삭제', value: 'del', cls: 'danger' }],
    });
    if (v !== 'del') return;
    db.fixeds.forEach((t) => {
      if (t.group === g.id) delete t.group;
    });
    db.fgroups = db.fgroups.filter((x) => x !== g);
    save('고정지출 그룹 삭제');
    toast('그룹을 지웠어요');
    renderFixed();
  }

  // ----- 끌어서 옮기기 (그룹별 보기에서만): 카드는 다른 그룹으로, 그룹은 순서를
  // 끄는 동안 화면의 요소를 바로 옮겨 보여 주고, 놓으면 화면에 보이는 순서대로 저장한다. 바깥에 놓거나 Esc면 원래대로.
  let fxDrag = null; // { kind: 'card' | 'group', el, dropped, until }
  fxBox.addEventListener('dragstart', (e) => {
    const card = e.target.closest('.fx-card[draggable]');
    const head = !card && e.target.closest('.fx-group-head[draggable]');
    if (!card && !head) return;
    const el = card || head.parentElement;
    fxDrag = { kind: card ? 'card' : 'group', el, dropped: false, until: 0 };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', '');
    // 끌리는 그림이 만들어진 뒤에 흐리게 한다
    requestAnimationFrame(() => {
      if (!fxDrag) return;
      el.classList.add('dragging');
      fxBox.classList.add(card ? 'drag-card' : 'drag-group');
    });
  });
  // el 을 parent 안의 before 앞으로 옮기고, 자리가 바뀐 다른 요소들은 미끄러지듯 따라오게 한다
  function fxMove(parent, el, before) {
    if (before === el || (el.parentElement === parent && el.nextElementSibling === before)) return;
    const items = [...fxBox.querySelectorAll(fxDrag.kind === 'card' ? '.fx-card' : '.fx-group')];
    const first = new Map(items.map((x) => [x, x.getBoundingClientRect()]));
    parent.insertBefore(el, before);
    items.forEach((x) => {
      if (x === el) return;
      const a = first.get(x);
      const b = x.getBoundingClientRect();
      const dx = a.left - b.left;
      const dy = a.top - b.top;
      if (dx || dy) x.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
    });
    fxDrag.until = performance.now() + 170; // 움직이는 동안은 위치를 다시 재지 않는다 (왔다 갔다 하지 않게)
  }
  fxBox.addEventListener('dragover', (e) => {
    if (!fxDrag) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (performance.now() < fxDrag.until) return;
    if (fxDrag.kind === 'card') {
      const grid = e.target.closest('.fx-grid');
      if (!grid || grid === fxDrag.el.parentElement) return;
      // 그룹 안은 (켜진 것 먼저) 결제일 순이므로 그 순서에 맞는 자리에 넣는다
      const key = Number(fxDrag.el.dataset.fxKey);
      const before =
        [...grid.querySelectorAll('.fx-card')].find((c) => c !== fxDrag.el && Number(c.dataset.fxKey) > key) ||
        grid.querySelector('.fx-drop-empty');
      fxMove(grid, fxDrag.el, before);
    } else {
      const sec = e.target.closest('.fx-group');
      if (!sec || sec === fxDrag.el) return;
      const rest = sec.classList.contains('rest'); // '그룹 없음'은 늘 맨 아래
      const r = sec.getBoundingClientRect();
      fxMove(fxBox, fxDrag.el, !rest && e.clientY > r.top + r.height / 2 ? sec.nextElementSibling : sec);
    }
  });
  fxBox.addEventListener('drop', (e) => {
    if (!fxDrag) return;
    e.preventDefault();
    fxDrag.dropped = true;
  });
  fxBox.addEventListener('dragend', () => {
    if (!fxDrag) return;
    const { kind, dropped } = fxDrag;
    fxDrag = null;
    fxBox.classList.remove('drag-card', 'drag-group');
    if (dropped) {
      if (kind === 'card') saveCardGroup();
      else saveGroupOrder();
    }
    renderFixed(); // 저장한 대로 (취소했으면 원래대로) 다시 그린다
  });
  function saveCardGroup() {
    let movedTo = null;
    fxBox.querySelectorAll('.fx-card[data-fx-open]').forEach((c) => {
      const t = fixedById(c.dataset.fxOpen);
      const g = c.closest('.fx-grid').dataset.fxDrop;
      if (!t || groupOf(t) === g) return;
      if (g) t.group = g;
      else delete t.group;
      movedTo = g;
    });
    if (movedTo === null) return;
    save('고정지출 그룹 옮기기');
    const g = fxGroups().find((x) => x.id === movedTo);
    toast(g ? `'${g.name}' 그룹으로 옮겼어요` : "'그룹 없음'으로 옮겼어요");
  }
  function saveGroupOrder() {
    const pos = new Map([...fxBox.querySelectorAll('.fx-group')].map((s, i) => [s.dataset.fxGroup, i]));
    db.fgroups = [...db.fgroups].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
    save('고정지출 그룹 순서 바꾸기');
  }
  $('#fxdBack').addEventListener('click', () => {
    fxOpen = null;
    renderFixed();
  });
  $('#fxdEdit').addEventListener('click', () => {
    const t = fixedById(fxOpen);
    if (t) openFixedEditor(t);
  });
  $('#fxdToggle').addEventListener('click', () => {
    const t = fixedById(fxOpen);
    if (t) toggleFixed(t);
  });
  $('#fxdDel').addEventListener('click', () => {
    const t = fixedById(fxOpen);
    if (t) deleteFixed(t);
  });
  $('#fxdGrid').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-fx-ym]');
    if (!b) return;
    const ym = b.dataset.fxYm;
    const row = $(`#fxdMonths [data-fx-month="${ym}"]`);
    if (row) {
      row.scrollIntoView({ block: 'center', behavior: 'smooth' });
      row.classList.remove('flash');
      void row.offsetWidth; // 같은 줄을 다시 눌러도 다시 반짝이게
      row.classList.add('flash');
      return;
    }
    const t = fixedById(fxOpen);
    if (!t) return;
    const before = b.dataset.fxCls === 'none';
    const v = await ask({
      title: `${ymLong(ym)}에 넣을까요?`,
      desc: before
        ? '고정지출을 만들기 전 달이에요. 넣으면 이 달부터 시작한 것으로 봐요.'
        : '다가올 달이에요. 미리 넣거나 미사용으로 둘 수 있어요.',
      buttons: [
        { label: '취소', value: '' },
        ...(before ? [] : [{ label: '미사용', value: 'skip' }]),
        { label: '넣기', value: 'add', cls: 'primary' },
      ],
    });
    if (v === 'add') addPlan(`${t.id}|${ym}`);
    else if (v === 'skip') skipPlan(`${t.id}|${ym}`, true);
  });
  // 사용한 달의 '내역 보기': 내역 관리로 가서 그 내역을 수정 상태로 연다
  $('#fxdMonths').addEventListener('click', (e) => {
    const b = e.target.closest('[data-fx-goto]');
    const entry = b && db.entries.find((x) => x.id === b.dataset.fxGoto);
    if (!entry) return;
    viewY = Number(entry.at.slice(0, 4));
    viewM = Number(entry.at.slice(5, 7)) - 1;
    location.hash = '#ledger';
    startEdit(entry.id);
  });

  // ----- 만들기 · 고치기 창
  const fx = {
    modal: $('#fixedModal'),
    form: $('#fixedForm'),
    memo: $('#fxMemo'),
    payee: $('#fxPayee'),
    amount: $('#fxAmount'),
    day: $('#fxDay'),
    time: $('#fxTime'),
    cat: $('#fxCat'),
    sub: $('#fxSub'),
    method: $('#fxMethod'),
    group: $('#fxGroup'),
    err: $('#fxErr'),
  };
  let fxEditing = null; // 고치는 중인 템플릿 (새로 만들 때는 null)
  fx.day.innerHTML = Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}">${i + 1}일${i >= 28 ? ' (없는 달은 말일)' : ''}</option>`).join('');
  const fxOptions = (items, label, value) => {
    const ok = items.some((x) => x.id === value);
    return `<option value="">선택</option>` + items.map((x) => `<option value="${x.id}" ${ok && x.id === value ? 'selected' : ''}>${esc(label(x))}</option>`).join('');
  };
  function fxFillSubs(subId) {
    const cat = db.cats.find((c) => c.id === fx.cat.value && c.type === 'expense');
    fx.sub.innerHTML = fxOptions(cat ? cat.subs : [], (x) => x.name, subId);
    fx.sub.disabled = !cat;
  }
  function openFixedEditor(t) {
    fxEditing = t;
    $('#fixedModalTitle').textContent = t ? '고정지출 수정' : '새 고정지출';
    fx.memo.value = t ? t.memo : '';
    fx.payee.value = t ? t.payee : '';
    fx.amount.value = t ? won(t.amount) : '';
    fx.day.value = String(t ? t.day : new Date().getDate());
    fx.time.value = t ? t.time || '09:00' : '09:00';
    fx.cat.innerHTML = fxOptions(db.cats.filter((c) => c.type === 'expense'), (c) => `${c.emoji} ${c.name}`, t && t.catId);
    fxFillSubs(t && t.subId);
    fx.method.innerHTML = fxOptions(db.methods, (p) => p.name, t && t.methodId);
    fx.group.innerHTML = fxOptions(fxGroups(), (g) => g.name, t && groupOf(t)).replace('>선택<', '>그룹 없음<');
    fx.err.hidden = true;
    fx.form.querySelectorAll('.bad').forEach((x) => x.classList.remove('bad'));
    fx.modal.showModal();
    fx.memo.focus();
  }
  fx.cat.addEventListener('change', () => fxFillSubs(null));
  fx.amount.addEventListener('input', () => formatAmountInput(fx.amount));
  fx.form.addEventListener('input', (e) => e.target.classList.remove('bad'));
  fx.form.addEventListener('change', (e) => e.target.classList.remove('bad'));
  fx.modal.addEventListener('click', (e) => {
    if (e.target === fx.modal || e.target.closest('[data-fx-close]')) fx.modal.close();
  });
  fx.form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const amount = parseInt(fx.amount.value.replace(/\D/g, ''), 10);
    const cat = db.cats.find((c) => c.id === fx.cat.value && c.type === 'expense');
    const bad = [
      [fx.memo, !fx.memo.value.trim()],
      [fx.payee, !fx.payee.value.trim()],
      [fx.amount, !(amount > 0)],
      [fx.time, !/^\d{2}:\d{2}$/.test(fx.time.value)],
      [fx.cat, !cat],
      [fx.sub, !cat || !cat.subs.some((x) => x.id === fx.sub.value)],
      [fx.method, !db.methods.some((p) => p.id === fx.method.value)],
    ].filter(([, b]) => b);
    fx.form.querySelectorAll('.bad').forEach((x) => x.classList.remove('bad'));
    if (bad.length) {
      bad.forEach(([ctl]) => ctl.classList.add('bad'));
      fx.err.textContent = '빨간 칸을 채워 주세요.';
      fx.err.hidden = false;
      bad[0][0].focus();
      return;
    }
    const isNew = !fxEditing;
    const t = fxEditing || { id: uid(), from: thisYm(), skips: [] }; // 새로 만들면 이번 달부터
    Object.assign(t, {
      memo: fx.memo.value.trim(),
      payee: fx.payee.value.trim(),
      amount,
      catId: cat.id,
      subId: fx.sub.value,
      methodId: fx.method.value,
      day: Number(fx.day.value),
      time: fx.time.value,
    });
    if (fxGroups().some((g) => g.id === fx.group.value)) t.group = fx.group.value;
    else delete t.group;
    if (isNew) db.fixeds.push(t);
    save(isNew ? '고정지출 추가' : '고정지출 수정');
    toast(isNew ? '고정지출을 만들었어요' : '고정지출을 고쳤어요');
    fx.modal.close();
    if (isNew && view === 'fixed') fxOpen = t.id; // 새로 만들면 바로 그 상세로
    refresh();
  });

  // ---------- 화면 전환 (글로벌 메뉴) ----------
  let view = 'dash';
  const VIEW_NAMES = { ledger: '내역 관리', stats: '월별 통계', dash: '대시보드', bulk: '일괄 추가', cal: '달력', fixed: '고정지출' };
  function refresh() {
    if (view === 'stats') renderStats();
    else if (view === 'dash') {
      renderBudget();
      renderTrend();
    } else if (view === 'bulk') renderBulk();
    else if (view === 'cal') renderCalView();
    else if (view === 'fixed') renderFixed();
    else renderLedger();
  }
  function setView(v) {
    if (v === 'fixed' && view !== 'fixed') {
      fxOpen = null; // 다른 화면에서 오면 목록부터, 편집은 끝낸 상태로
      fxEdit = false;
    }
    view = VIEW_NAMES[v] ? v : 'dash'; // 주소에 화면이 없으면 대시보드부터
    $('#viewLedger').hidden = view !== 'ledger';
    $('#viewStats').hidden = view !== 'stats';
    $('#viewDash').hidden = view !== 'dash';
    $('#viewBulk').hidden = view !== 'bulk';
    $('#viewCal').hidden = view !== 'cal';
    $('#viewFixed').hidden = view !== 'fixed';
    document.querySelectorAll('.gnb a').forEach((a) => {
      const on = a.dataset.view === view;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    document.title = `${VIEW_NAMES[view]} · 가계부`;
    refresh();
  }
  window.addEventListener('hashchange', () => setView(location.hash.slice(1)));

  // ---------- 변동지출 켜고 끄기 (데이터에서는 skip) ----------
  // 내역이 보이는 모든 곳(내역 관리 · 달력 · 월별 통계와 그 내역 창)의 줄 끝 버튼이 여기로 온다.
  // 켜도 내역은 어디서도 사라지지 않고, 줄 바탕이 아주 옅게 달라지며 합계에서만 빠진다.
  function toggleSkip(id) {
    const e = db.entries.find((x) => x.id === id);
    if (!e) return;
    if (e.skip) delete e.skip;
    else e.skip = true;
    save(e.skip ? `${skipTo(e)} 표시` : `${skipName(e)} 해제`);
    toast(e.skip ? `${skipTo(e)} 표시했어요` : `${skipName(e)}에서 뺐어요`);
    const modal = $('#entryModal');
    const body = $('#modalBody');
    const top = body.scrollTop;
    refresh();
    if (modal.open) {
      renderEntriesModal();
      body.scrollTop = top;
    }
    // 다시 그린 뒤에도 방금 누른 버튼에 포커스를 둔다
    // (같은 내역의 버튼이 가려진 다른 화면에도 남아 있을 수 있어, 지금 보이는 것을 고른다)
    const again = [...(modal.open ? modal : document).querySelectorAll(`[data-skip="${id}"]`)].find((b) => b.offsetParent);
    if (again) again.focus({ preventScroll: true });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-skip]');
    if (b) toggleSkip(b.dataset.skip);
  });
  // 달력 위 · 월별 통계 카드 아래의 '변동지출 포함' 스위치. 두 화면이 같은 값을 쓴다.
  const withSkipEls = [...document.querySelectorAll('.with-skip')];
  withSkipEls.forEach((c) =>
    c.addEventListener('change', () => {
      withSkip = c.checked;
      withSkipEls.forEach((x) => { x.checked = withSkip; });
      refresh();
    }),
  );

  // ---------- 토스트 ----------
  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  }

  // ---------- 시작 ----------
  renderForm();
  setView(location.hash.slice(1));
  if (view === 'ledger') el.amount.focus();
})();
