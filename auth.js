// 가계부 로그인 화면
//
// 비밀번호 + 인증번호(인증 앱 Google Authenticator 등의 6자리, TOTP, 30초마다 바뀜) 둘 다 맞아야 들어간다.
// 한 번 로그인하면 12시간 동안 유지되고, 그 시각이 지나면 쓰는 중이어도 다시 로그인해야 한다.
//
// 맞는지 확인하는 것은 서버(server.py 또는 functions/)다. 비밀번호 해시와 인증 앱과 나눠 가진 키는 서버에만 있고,
// 화면으로는 어떤 경우에도 내려오지 않는다. 둘 다 서버 컴퓨터의 터미널에서만 정한다 (python3 server.py --set-password,
// --show-key). 화면에서 정하는 길은 일부러 두지 않았다 (새로 띄운 서버를 먼저 연 아무나 정해 버릴 수 있으므로).
// 로그인하면 서버가 12시간짜리 쿠키를 준다. 여기에는 화면만 있다.
//
//   GET  /api/auth/status                  { loggedIn, until }
//   POST /api/auth/login  { pw, code }     503 { error: 'no_password' } = 서버에 비밀번호가 아직 없음
//   POST /api/auth/logout
window.CashbookAuth = (() => {
  'use strict';

  const NOTICE = 'cashbook:auth-notice'; // 다시 불러온 뒤 로그인 화면에 보여 줄 안내 (sessionStorage)
  const PING = 'cashbook:auth-ping';     // 로그인·로그아웃을 다른 탭에 알리는 신호 (localStorage)
  // 서버 없이 브라우저 안에서만 확인하던 때 브라우저에 남겨 둔 키와 로그인 상태. 이제 쓰지 않으므로 보이면 지운다.
  const OLD_KEYS = ['cashbook:auth', 'cashbook:session'];

  // ---------- 서버 ----------
  async function call(path, body) {
    const res = await fetch(path, body === undefined
      ? { cache: 'no-store' }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  }
  const ping = () => {
    try { localStorage.setItem(PING, String(Date.now())); } catch (err) { /* 무시 */ }
  };

  // ---------- 화면 ----------
  let gate = null;
  let onOk = null;

  function box(html) {
    if (!gate) {
      gate = document.createElement('div');
      gate.className = 'auth';
      gate.addEventListener('submit', onSubmit);
      gate.addEventListener('input', (e) => {
        if (e.target.matches('#authCode')) e.target.value = e.target.value.replace(/\D/g, '');
        const err = gate.querySelector('.auth-err');
        if (err) err.textContent = '';
      });
      gate.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-act]');
        if (btn && btn.dataset.act === 'retry') location.reload();
      });
      document.body.appendChild(gate);
    }
    gate.innerHTML = `<form class="auth-box" autocomplete="off" novalidate><strong class="auth-brand">가계부</strong>${html}</form>`;
  }
  // 로그인도 가계부도 띄울 수 없을 때
  function message(text) {
    box(`<p class="auth-desc">${text}</p><button type="button" class="btn block" data-act="retry">다시 시도</button>`);
  }
  function renderLogin() {
    let notice = '';
    try {
      notice = sessionStorage.getItem(NOTICE) || '';
      sessionStorage.removeItem(NOTICE);
    } catch (err) { /* 무시 */ }
    box(`
      ${notice ? `<p class="auth-notice">${notice}</p>` : ''}
      <input type="text" name="username" value="가계부" autocomplete="username" hidden>
      <label class="auth-field"><span>비밀번호</span>
        <input id="authPw" type="password" maxlength="256" autocomplete="current-password">
      </label>
      <label class="auth-field"><span>인증번호</span>
        <input id="authCode" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="인증 앱 6자리">
      </label>
      <p class="auth-err" role="alert"></p>
      <button type="submit" class="btn primary block">로그인</button>`);
    gate.querySelector('#authPw').focus();
  }

  let busy = false;
  async function onSubmit(e) {
    e.preventDefault();
    const codeEl = gate.querySelector('#authCode');
    const pwEl = gate.querySelector('#authPw');
    const errEl = gate.querySelector('.auth-err');
    if (busy || !codeEl) return;
    busy = true;
    let res;
    try {
      res = await call('/api/auth/login', { pw: pwEl.value, code: codeEl.value.trim() });
    } catch (err) {
      res = { status: 0, body: {} };
    }
    busy = false;
    if (res.status === 200) {
      ping();
      return enter(res.body.until);
    }
    if (res.status === 429 || (res.status === 401 && res.body.retry)) {
      errEl.textContent = `여러 번 틀려 잠시 막혔습니다. ${res.body.retry}초 뒤에 다시 시도해 주세요.`;
    } else if (res.status === 401) {
      // 번호는 한 번만 쓸 수 있다 (방금 다른 브라우저에서 로그인한 번호를 또 넣은 경우)
      errEl.textContent = res.body.error === 'used'
        ? '이미 사용한 번호입니다. 인증 앱에 다음 번호가 뜨면 넣어 주세요.'
        : '비밀번호 또는 인증번호가 올바르지 않습니다.';
    } else if (res.status === 503 && res.body.error === 'no_password') {
      errEl.textContent = '서버에 비밀번호가 아직 정해지지 않았습니다. 서버 컴퓨터에서 먼저 정해 주세요 (README 참고).';
    } else {
      errEl.textContent = '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    }
    codeEl.value = '';
    (pwEl.value ? codeEl : pwEl).focus();
  }

  // ---------- 로그인 유지 / 만료 ----------
  let entered = false;
  let until = 0;
  let expireTimer = 0;
  function enter(untilMs) {
    until = untilMs;
    if (gate) { gate.remove(); gate = null; }
    clearTimeout(expireTimer);
    expireTimer = setTimeout(checkExpiry, Math.max(0, until - Date.now()) + 50);
    if (!entered) {
      entered = true;
      onOk();
    }
  }
  function reloadWith(notice) {
    try {
      if (notice) sessionStorage.setItem(NOTICE, notice);
    } catch (err) { /* 무시 */ }
    location.reload();
  }
  function checkExpiry() {
    if (entered && Date.now() >= until) reloadWith('로그인한 지 12시간이 지났습니다. 다시 로그인해 주세요.');
  }
  async function logout() {
    try {
      await call('/api/auth/logout', {});
    } catch (err) { /* 서버에 닿지 않아도 화면은 잠근다 */ }
    ping();
    location.reload();
  }

  async function start(callback) {
    onOk = callback;
    try {
      OLD_KEYS.forEach((k) => localStorage.removeItem(k));
    } catch (err) { /* 무시 */ }
    const btn = document.getElementById('logoutBtn');
    if (btn) btn.addEventListener('click', logout);
    // 컴퓨터가 잠들었다 깨어나면 타이머가 밀리므로 화면에 돌아올 때와 주기적으로도 확인한다
    setInterval(checkExpiry, 15000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkExpiry(); });
    window.addEventListener('focus', checkExpiry);
    // 다른 탭에서 로그인·로그아웃하면 이 탭도 따라간다
    window.addEventListener('storage', async (e) => {
      if (e.key !== PING) return;
      try {
        const now = await call('/api/auth/status');
        if (now.body.loggedIn !== entered) location.reload();
      } catch (err) { /* 무시 */ }
    });

    let st;
    try {
      // 페이지가 뜨자마자 보내 둔 요청(index.html)이 있으면 그 답을 쓴다
      const boot = window.CashbookBoot;
      st = (boot && await boot.status) || await call('/api/auth/status');
      if (st.status !== 200) throw new Error('status');
    } catch (err) {
      return message('서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.');
    }
    if (st.body.loggedIn) return enter(st.body.until);
    renderLogin();
  }

  return { start, logout, message };
})();
