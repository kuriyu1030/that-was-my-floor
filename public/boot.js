// 読み込みでつまずいたときの立て直し。画面の本体より先に動く。
(() => {
  const KEY = 'yuka.boot';
  let n = 9;
  try { n = Number(sessionStorage.getItem(KEY) || 0); } catch { /* 数えられないなら、くり返さない */ }
  const again = () => {
    if (n > 2) return;
    try { sessionStorage.setItem(KEY, String(n + 1)); } catch { return; }
    location.reload();
  };
  // 公開の切り替わりの途中などで、部品が届かなかった。取り直してから、開き直す
  addEventListener('error', (e) => {
    const t = e.target;
    const url = t instanceof HTMLScriptElement ? t.src : t instanceof HTMLLinkElement && t.rel === 'stylesheet' ? t.href : '';
    if (!url) return;
    fetch(url, { cache: 'reload' }).catch(() => null).then(() => setTimeout(again, 900 * (n + 1)));
  }, true);
  // 控えてある版が、いつまでも始まらない。新しい版が来ていれば、入れ替える
  setTimeout(async () => {
    if (!document.getElementById('wait')) {
      try { sessionStorage.removeItem(KEY); } catch { /* なくても困らない */ }
      return;
    }
    const r = await navigator.serviceWorker?.getRegistration();
    if (!r) return;
    await r.update().catch(() => null);
    const w = r.waiting ?? r.installing;
    if (!w) return;
    navigator.serviceWorker.addEventListener('controllerchange', again, { once: true });
    if (w.state === 'installing') await new Promise((ok) => { w.addEventListener('statechange', ok, { once: true }); });
    w.postMessage('skip');
  }, 12000);
})();
