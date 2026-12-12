/* 칸소리 민원 창구 — app.js (v: 20261212b) */
(function () {
  var K = window.KM;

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
