/* 칸소리 민원 창구 — util.js (v: 20261212b) */
(function () {
  var K = (window.KM = window.KM || {});
  var U = {};

  U.esc = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  U.uuid = function () {
    try {
      if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    } catch (e) {}
    var b = new Uint8Array(16);
    try {
      (window.crypto || window.msCrypto).getRandomValues(b);
    } catch (e) {
      for (var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    }
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = [];
    for (var j = 0; j < 16; j++) h.push((b[j] + 0x100).toString(16).slice(1));
    return h.slice(0, 4).join('') + '-' + h.slice(4, 6).join('') + '-' + h.slice(6, 8).join('') +
      '-' + h.slice(8, 10).join('') + '-' + h.slice(10, 16).join('');
  };

  U.sleep = function (ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  };

  U.debounce = function (fn, ms) {
    var t = 0;
    return function () {
      var a = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, a); }, ms);
    };
  };

  U.pad = function (n) { return n < 10 ? '0' + n : '' + n; };

  // "2026-12-08T…" → "12/08"
  U.mmdd = function (iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return U.pad(d.getMonth() + 1) + '/' + U.pad(d.getDate());
  };

  // 완료까지 걸린 일수 (접수~완료)
  U.days = function (fromIso, toIso) {
    if (!fromIso || !toIso) return 0;
    var ms = new Date(toIso) - new Date(fromIso);
    return ms > 0 ? Math.round(ms / 86400000) : 0;
  };

  U.monthStartIso = function () {
    var now = new Date();
    // Asia/Seoul 기준 이번 달 1일 00:00
    var off = 9 * 60 * 60000;
    var kst = new Date(now.getTime() + off);
    var y = kst.getUTCFullYear(), m = kst.getUTCMonth() + 1;
    var startUtc = Date.UTC(y, m - 1, 1) - off;
    return new Date(startUtc).toISOString().replace('.000', '');
  };

  U.clip = function (s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n) + '…' : s;
  };

  U.$ = function (sel, root) { return (root || document).querySelector(sel); };
  U.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  U.toast = function (msg, ms) {
    var t = U.$('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t._t);
    t._t = setTimeout(function () { t.classList.remove('on'); }, ms || 2200);
  };

  K.util = U;
})();
