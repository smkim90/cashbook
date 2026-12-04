// 가계부 변경 히스토리 (계산 부분)
//
// 데이터(카테고리·수단·계좌·내역)가 바뀔 때마다 "무엇이 어떻게 바뀌었는지"를 한 묶음(tx)으로 남긴다.
// 지우거나 고쳐 쓰지 않고 뒤에 덧붙이기만 하므로, 이 기록만으로
//   - 처음부터 다시 재생해 어느 시점의 상태든 복원(replay)하고
//   - 한 묶음을 거꾸로 적용해 되돌리고(undo), 다시 적용(redo)할 수 있다.
//
// 기록은 서버의 data/history.jsonl 에 쌓인다 (server.py). 여기에는 저장 없이 계산만 있다:
// 무엇이 바뀌었는지 비교(diff)해서 서버로 보내고, 받아 온 기록으로 재생·되돌리기를 계산한다.
// apply는 server.py의 apply_changes와 똑같이 동작해야 한다 (같은 기록을 양쪽이 같은 결과로 재생).
//
// 묶음(tx) 모양
//   { seq, at: ISO 시각, label: 무슨 일인지, changes: [변경…],
//     base?: true (최초 기록), undo?: 번호 (그 묶음을 되돌린 기록), redo?: 번호 (그 묶음을 다시 실행한 기록) }
//
// 변경(change) 모양 — c는 컬렉션 이름(cats | methods | accounts | entries | fixeds | fgroups | budgets)
//   { c, op: 'create', id, index, after }          index 위치에 after를 넣음
//   { c, op: 'update', id, before, after }         같은 id의 항목이 before → after
//   { c, op: 'delete', id, index, before }         index 위치의 before를 뺌
//   { c, op: 'order',  before: [id…], after: [id…] } 남아 있는 항목들의 순서만 바뀜
window.CashbookHistory = (() => {
  'use strict';

  const COLS = ['cats', 'methods', 'accounts', 'entries', 'fixeds', 'fgroups', 'budgets'];

  const clone = (x) => JSON.parse(JSON.stringify(x));
  // 키 순서와 상관없이 같은 값이면 같은 문자열이 되게 한다 (비교용)
  const canon = (x) => {
    if (Array.isArray(x)) return `[${x.map(canon).join(',')}]`;
    if (x && typeof x === 'object') {
      return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canon(x[k])}`).join(',')}}`;
    }
    return JSON.stringify(x === undefined ? null : x);
  };
  const emptyState = () => ({ cats: [], methods: [], accounts: [], entries: [], fixeds: [], fgroups: [], budgets: [] });
  const pickState = (db) => {
    const s = {};
    COLS.forEach((c) => { s[c] = db[c] || []; });
    return s;
  };

  // ---------- 비교: prev → next 로 가는 변경 목록 ----------
  function diffCol(c, a, b) {
    const out = [];
    const inA = new Map(a.map((x) => [x.id, x]));
    const inB = new Set(b.map((x) => x.id));
    // 1) 삭제: 뒤에서부터 (앞의 위치가 흐트러지지 않게)
    for (let i = a.length - 1; i >= 0; i--) {
      if (!inB.has(a[i].id)) out.push({ c, op: 'delete', id: a[i].id, index: i, before: clone(a[i]) });
    }
    // 2) 수정
    for (const x of b) {
      const p = inA.get(x.id);
      if (p && canon(p) !== canon(x)) out.push({ c, op: 'update', id: x.id, before: clone(p), after: clone(x) });
    }
    // 3) 남은 항목들의 순서
    const before = a.filter((x) => inB.has(x.id)).map((x) => x.id);
    const after = b.filter((x) => inA.has(x.id)).map((x) => x.id);
    if (before.join('\n') !== after.join('\n')) out.push({ c, op: 'order', before, after });
    // 4) 생성: 앞에서부터 (최종 위치 그대로)
    b.forEach((x, i) => {
      if (!inA.has(x.id)) out.push({ c, op: 'create', id: x.id, index: i, after: clone(x) });
    });
    return out;
  }
  function diff(prev, next) {
    return COLS.flatMap((c) => diffCol(c, prev[c] || [], next[c] || []));
  }

  // ---------- 적용: state를 changes대로 바꾼다 (state의 배열을 직접 고친다) ----------
  function apply(state, changes) {
    for (const ch of changes) {
      const arr = state[ch.c] || (state[ch.c] = []);
      const at = arr.findIndex((x) => x.id === ch.id);
      if (ch.op === 'create') {
        if (at >= 0) arr.splice(at, 1); // 혹시 이미 있으면 바꿔 넣는다
        arr.splice(Math.min(ch.index, arr.length), 0, clone(ch.after));
      } else if (ch.op === 'update') {
        if (at >= 0) arr[at] = clone(ch.after);
      } else if (ch.op === 'delete') {
        if (at >= 0) arr.splice(at, 1);
      } else if (ch.op === 'order') {
        const byId = new Map(arr.map((x) => [x.id, x]));
        const listed = new Set(ch.after);
        const sorted = ch.after.filter((id) => byId.has(id)).map((id) => byId.get(id));
        state[ch.c] = sorted.concat(arr.filter((x) => !listed.has(x.id))); // 목록에 없는 항목은 뒤에 그대로
      }
    }
    return state;
  }

  // ---------- 뒤집기: 이 변경들을 없던 일로 만드는 변경 목록 ----------
  function invert(changes) {
    return changes
      .slice()
      .reverse()
      .map((ch) => {
        if (ch.op === 'create') return { c: ch.c, op: 'delete', id: ch.id, index: ch.index, before: ch.after };
        if (ch.op === 'delete') return { c: ch.c, op: 'create', id: ch.id, index: ch.index, after: ch.before };
        if (ch.op === 'update') return { c: ch.c, op: 'update', id: ch.id, before: ch.after, after: ch.before };
        return { c: ch.c, op: 'order', before: ch.after, after: ch.before };
      });
  }

  // ---------- 재생: 기록(txs)을 처음부터 upTo번 묶음까지 적용한 상태 ----------
  function replay(txs, upTo = Infinity) {
    const state = emptyState();
    for (const tx of txs) {
      if (tx.seq <= upTo) apply(state, tx.changes);
    }
    return state;
  }

  // ---------- 되돌릴 수 있는 묶음 / 다시 실행할 수 있는 묶음 (맨 끝이 다음 차례) ----------
  // 일반 변경은 되돌리기 목록에 쌓이고 다시 실행 목록을 비운다. 되돌리기·다시 실행 기록은 둘 사이를 옮긴다.
  function stacks(txs) {
    const undo = [];
    const redo = [];
    for (const tx of txs) {
      if (tx.base) continue; // 최초 기록은 되돌리지 않는다
      if (tx.undo) {
        const i = undo.lastIndexOf(tx.undo);
        if (i >= 0) undo.splice(i, 1);
        redo.push(tx.undo);
      } else if (tx.redo) {
        const i = redo.lastIndexOf(tx.redo);
        if (i >= 0) redo.splice(i, 1);
        undo.push(tx.redo);
      } else {
        undo.push(tx.seq);
        redo.length = 0;
      }
    }
    return { undo, redo };
  }

  return { COLS, clone, canon, emptyState, pickState, diff, apply, invert, replay, stacks };
})();
