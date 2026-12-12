/* 칸소리 민원 창구 — util.js (v: 20261212e) */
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

  // 화면 전환·뒤로가기·시트 닫기 뒤 스크롤을 항상 '맨 위·왼쪽 0'으로 되돌린다.
  // iOS Safari 는 window.scrollTo 만으로는 이전 위치가 남을 때가 있어 문서·컨테이너까지 함께 맞춘다.
  U.resetScroll = function () {
    try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }
    catch (e) { try { window.scrollTo(0, 0); } catch (e2) {} }
    try {
      if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    } catch (e) {}
    var mains = ['#list-main', '#adm-main'];
    for (var i = 0; i < mains.length; i++) {
      var m = U.$(mains[i]);
      if (m) { try { m.scrollTop = 0; } catch (e) {} }
    }
  };

  // 세로 위치까지 지정해 되돌린다(시트를 닫고 원래 보던 자리로 복귀).
  U.scrollToY = function (y) {
    var top = Math.max(0, Math.round(y || 0));
    try { window.scrollTo({ top: top, left: 0, behavior: 'instant' }); }
    catch (e) { try { window.scrollTo(0, top); } catch (e2) {} }
    if (window.scrollX !== 0) { try { window.scrollTo({ top: top, left: 0, behavior: 'instant' }); } catch (e) {} }
  };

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
