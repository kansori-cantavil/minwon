/* 칸소리 민원 창구 — app.js (v: 20261212c) */
(function () {
  var K = window.KM;

  // 브라우저가 뒤로가기·새로고침 때 예전 스크롤 위치를 되살리는 것을 끈다(모바일 화면이 어긋나는 원인)
  try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) {}

  function isAdminPath() {
    return /[?&]admin(=|&|$)/.test(location.search) || /[?&]admin\b/.test(location.search);
  }

  function boot() {
    if (isAdminPath()) {
      K.ui.init({ skipLoad: true });
      K.admin.init();
      K.pwa.init();
      K.admin.open();
    } else {
      K.admin.init();
      K.ui.init();
      K.pwa.init();
      K.pwa.afterPaint();
      if (/[?&]shortcut=form/.test(location.search)) {
        setTimeout(function () { K.ui.showForm(); }, 60);
      }
      try { history.replaceState({ v: 'list' }, '', location.pathname); } catch (e) {}
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
