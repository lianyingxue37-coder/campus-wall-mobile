/* 官网和 App 共用。只在本机暂存随机码，不用昵称、学号、用户 ID 拼链接。 */
(function () {
  'use strict';

  const key = 'campus_invite_intent_v1';
  const url = new URL(location.href);
  const landing = document.getElementById('inviteLanding');
  if (self !== top || url.searchParams.get('showcase') === '1') return;
  const explicit = url.searchParams.has('invite');
  const signedIn = Boolean(window.CampusCloud?.getSession()?.user?.id);

  function valid(code) {
    return typeof code === 'string' && /^[A-HJ-NP-Z2-9]{16}$/.test(code);
  }

  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved && (valid(saved.code) || saved.code === '') && Date.now() < saved.until) return saved;
      localStorage.removeItem(key);
    } catch {}
    return null;
  }

  // 从邀请页和普通下载页打开的 App 都能继续注册。明确指定的链接优先，坏码不沿用旧码。
  let intent = signedIn ? null : read();
  if (explicit && !signedIn) {
    const code = url.searchParams.get('invite').trim().toUpperCase();
    intent = { code: valid(code) ? code : '', until: Date.now() + 86400000 };
    try { localStorage.setItem(key, JSON.stringify(intent)); } catch {}
  }

  if (landing) {
    if (!explicit) return;
    const join = document.getElementById('inviteJoin');
    const terms = document.getElementById('inviteTerms');
    const code = url.searchParams.get('invite').trim().toUpperCase();
    landing.hidden = false;
    document.body.classList.add('has-invitation');
    document.title = '一封校园邀请函 · 纸飞机';
    if (signedIn) {
      join.firstChild.textContent = '打开纸飞机';
      terms.textContent = '你已经登录了。只有新注册的同学可以接受邀请。';
    } else {
      // URL 也带上码，禁止存储或另开标签页时不丢邀请。
      join.href = `app.html?invite=${intent.code}`;
    }
    if (valid(code)) {
      window.CampusCloud?.previewInvitation(code).then((info) => {
        if (info?.nickname) {
          document.getElementById('inviteNickname').textContent = String(info.nickname).slice(0,64);
        }
      }).catch(() => {}); // 查不到昵称也能照常注册
    }
    return;
  }

  if (explicit) {
    url.searchParams.delete('invite');
    try { history.replaceState(history.state, '', url); } catch {}
  }

  window.CampusInviteLink = {
    valid,
    current() {
      return intent && intent.until > Date.now() ? intent : null;
    },
    clear() {
      const saved = read();
      // 另一标签页可能已收到新邀请，不清掉它。
      if (intent && saved?.code === intent.code && saved.until === intent.until) {
        try { localStorage.removeItem(key); } catch {}
      }
      intent = null;
    },
  };
})();
