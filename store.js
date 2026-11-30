// 가계부 저장소: 데이터는 서버(server.py)의 파일에 있다.
//
// 시작할 때 전체를 한 번 받아 오고(init), 그 뒤로는 바뀔 때마다 "달라진 점 한 묶음(tx)"만 서버로 보낸다(commit).
// 서버는 그 묶음을 변경 기록에 덧붙이고 데이터에 적용한다. 그래서 변경 기록은 따로 신경 쓰지 않아도 빠짐없이 남는다.
//
//   GET  /api/state            { rev, data }          rev = 마지막 변경 묶음 번호
//   POST /api/tx  { rev, tx }  { rev, counts }        rev가 서버와 다르면(다른 곳에서 먼저 바뀜) 409 + 최신 상태
//   GET  /api/history          { txs: [...] }         모든 변경 기록
//   POST /api/import { txs }                          서버가 비어 있을 때만: 브라우저에 있던 기록을 통째로 옮김
window.CashbookStore = (() => {
  'use strict';

  const H = window.CashbookHistory;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  let rev = 0;
  const data = H.emptyState(); // 화면(app.js)이 직접 읽고 고치는 바로 그 객체
  const queue = [];            // 아직 서버에 보내지 못한 변경 묶음
  let sending = false;
  let offline = false;

  const api = {
    get data() { return data; },
    get rev() { return rev; },
    get pending() { return queue.length; },
    onReplace: null, // 서버의 데이터로 통째로 바뀌었을 때 (화면을 다시 그려야 함)
    onNotice: null,  // 사용자에게 알릴 말이 있을 때
    startNotice: '', // 시작하면서 알릴 말 (데이터를 옮겼을 때)
    init, commit, refresh, flush, history,
  };
  const notice = (msg) => { if (api.onNotice) api.onNotice(msg); };

  async function request(path, body) {
    const res = await fetch(path, body === undefined
      ? { cache: 'no-store' }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (res.status === 401) {
      // 로그인이 풀렸다 → 로그인 화면으로
      location.reload();
      return new Promise(() => {});
    }
    return { status: res.status, body: await res.json() };
  }

  function adopt(state) {
    rev = state.rev;
    H.COLS.forEach((c) => { data[c] = (state.data && state.data[c]) || []; });
  }
  function replaceWith(state, msg) {
    adopt(state);
    if (api.onReplace) api.onReplace();
    if (msg) notice(msg);
  }

  async function init() {
    // 페이지가 뜨자마자 보내 둔 요청(index.html)이 성공했으면 그 답을 쓴다. 한 번만 쓴다
    // (로그인 화면을 거쳐 들어온 경우에는 그 요청이 401이었으므로 새로 받는다).
    const boot = window.CashbookBoot;
    const early = boot && boot.state ? await boot.state : null;
    if (boot) boot.state = null;
    const res = early && early.status === 200 ? early : await request('/api/state');
    if (res.status !== 200) throw new Error('데이터를 불러오지 못했습니다');
    adopt(res.body);
    if (rev === 0) await offerMigration();
    window.addEventListener('beforeunload', (e) => {
      if (queue.length) { e.preventDefault(); e.returnValue = ''; } // 아직 저장 중이면 나가기 전에 묻는다
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    window.addEventListener('focus', refresh);
  }

  // 변경 묶음 하나를 서버로 보낸다. 화면은 기다리지 않고, 보내는 일은 뒤에서 순서대로 한다.
  function commit(tx) {
    queue.push(tx);
    pump();
  }
  async function pump() {
    if (sending) return;
    sending = true;
    while (queue.length) {
      let res;
      try {
        res = await request('/api/tx', { rev, tx: queue[0] });
      } catch (err) {
        if (!offline) notice('서버에 연결하지 못했어요. 연결되면 이어서 저장합니다.');
        offline = true;
        await sleep(3000);
        continue;
      }
      if (offline) { offline = false; notice('다시 연결되어 저장했어요.'); }
      if (res.status === 200) {
        rev = res.body.rev;
        queue.shift();
        // 서버가 적용한 결과와 화면의 개수가 다르면 서버 것을 믿는다
        if (!queue.length && H.COLS.some((c) => res.body.counts[c] !== data[c].length)) {
          await reload('서버의 데이터와 달라 다시 불러왔어요.');
        }
      } else if (res.status === 409) {
        queue.length = 0;
        replaceWith(res.body, '다른 곳에서 먼저 바뀐 내용이 있어 다시 불러왔어요. 방금 한 변경은 저장되지 않았습니다.');
      } else {
        queue.length = 0;
        console.error('서버가 변경을 받지 않았습니다', res.body);
        await reload('저장하지 못해 서버의 데이터로 다시 불러왔어요.');
      }
    }
    sending = false;
  }
  async function reload(msg) {
    try {
      const res = await request('/api/state');
      if (res.status === 200) replaceWith(res.body, msg);
    } catch (err) {
      console.error(err);
    }
  }

  // 다른 탭·다른 기기에서 바뀐 것이 있으면 받아 온다 (이 화면으로 돌아올 때마다)
  async function refresh() {
    if (sending || queue.length) return;
    try {
      const res = await request(`/api/state?rev=${rev}`);
      if (res.status === 200 && res.body.data && res.body.rev !== rev && !sending && !queue.length) replaceWith(res.body, '');
    } catch (err) { /* 연결이 안 되면 다음 기회에 */ }
  }

  // 보낼 것이 다 나갈 때까지 기다린다
  async function flush() {
    while (sending || queue.length) await sleep(50);
  }
  async function history() {
    await flush();
    const res = await request('/api/history');
    return res.body.txs || [];
  }

  // ---------- 예전에 브라우저 안에 저장하던 데이터를 서버로 옮기기 ----------
  // 서버가 비어 있고(rev 0) 이 브라우저에 예전 데이터가 있으면 한 번 물어본다. 옮긴 뒤에도 브라우저 것은 지우지 않는다.
  const OLD_DATA = 'cashbook:v1';
  const OLD_HIST_META = 'cashbook:hist:meta';
  const oldTxKey = (seq) => `cashbook:hist:${seq}`;
  const MIGRATED = 'cashbook:migrated';
  const readOld = (key) => {
    try { return JSON.parse(localStorage.getItem(key)); } catch (err) { return null; }
  };

  function legacy() {
    const old = readOld(OLD_DATA);
    if (!old || typeof old !== 'object') return null;
    const state = H.pickState(old);
    if (!H.COLS.some((c) => state[c].length)) return null;
    const txs = [];
    const meta = readOld(OLD_HIST_META);
    for (let seq = 1, end = (meta && meta.seq) || 0; seq <= end; seq++) {
      const tx = readOld(oldTxKey(seq));
      if (tx && Array.isArray(tx.changes) && tx.changes.length) txs.push(tx);
    }
    // 기록을 재생한 결과가 실제 데이터와 다르면 그 차이를 마지막 묶음으로 메워, 재생 결과가 실제 데이터와 꼭 같게 한다
    const gap = H.diff(H.replay(txs), state);
    if (gap.length) {
      const first = !txs.length;
      txs.push({
        seq: first ? 1 : txs[txs.length - 1].seq + 1,
        at: new Date().toISOString(),
        label: first ? '최초 기록' : '기록 밖 변경',
        ...(first ? { base: true } : {}),
        changes: gap,
      });
    }
    return { state, txs };
  }

  function offerMigration() {
    const old = legacy();
    if (!old) return Promise.resolve();
    return new Promise((resolve) => {
      const n = (c) => old.state[c].length.toLocaleString('ko-KR');
      const box = document.createElement('div');
      box.className = 'auth';
      box.innerHTML = `
        <div class="auth-box">
          <strong class="auth-brand">가계부</strong>
          <h1 class="auth-title">이 브라우저의 가계부를 서버로 옮기기</h1>
          <p class="auth-desc">지금까지는 이 브라우저 안에만 저장되어 있었습니다. 서버로 옮기면 어느 브라우저에서 열어도 같은 내역이 보입니다. 옮긴 뒤에도 이 브라우저의 것은 지우지 않습니다.</p>
          <p class="auth-sum">내역 ${n('entries')}건 · 카테고리 ${n('cats')}개<br>수단 ${n('methods')}개 · 계좌 ${n('accounts')}개 · 변경 기록 ${old.txs.length.toLocaleString('ko-KR')}건</p>
          <p class="auth-err" role="alert"></p>
          <button type="button" class="btn primary block" data-act="move">서버로 옮기기</button>
          <button type="button" class="btn block" data-act="skip">옮기지 않고 빈 상태로 시작</button>
          <p class="auth-desc">서버에 내역을 하나라도 넣은 뒤에는 옮길 수 없습니다.</p>
        </div>`;
      document.body.appendChild(box);
      const done = () => { box.remove(); resolve(); };
      box.addEventListener('click', async (e) => {
        const btn = e.target.closest('button[data-act]');
        if (!btn || btn.disabled) return;
        if (btn.dataset.act === 'skip') return done();
        const err = box.querySelector('.auth-err');
        box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        err.textContent = '';
        try {
          const res = await request('/api/import', { txs: old.txs });
          if (res.status !== 200 && res.status !== 409) throw new Error('서버가 받지 않았습니다');
          const now = await request('/api/state');
          adopt(now.body);
          // 서버에 들어간 것이 이 브라우저의 것과 꼭 같은지 확인한다
          if (res.status === 200 && H.canon(H.pickState(data)) !== H.canon(old.state)) {
            throw new Error('옮긴 결과가 원본과 다릅니다. 이 브라우저의 데이터는 그대로 있으니 알려 주세요.');
          }
          if (res.status === 200) {
            localStorage.setItem(MIGRATED, new Date().toISOString());
            api.startNotice = `브라우저에 있던 내역 ${n('entries')}건을 서버로 옮겼어요.`;
          }
          done(); // 409: 그 사이 서버에 이미 데이터가 생겼다 → 서버 것을 쓴다
        } catch (ex) {
          err.textContent = `옮기지 못했습니다. ${ex.message || ''}`;
          box.querySelectorAll('button').forEach((b) => { b.disabled = false; });
        }
      });
    });
  }

  return api;
})();
