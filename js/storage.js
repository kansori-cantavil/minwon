/* 칸소리 민원 창구 — storage.js (v: 20261212f)
   사파리 개인정보 보호 모드·카톡 인앱브라우저에서도 죽지 않도록
   모든 접근을 try/catch 로 감싸고, 실패하면 메모리 저장소로 대체한다. */
(function () {
  var K = (window.KM = window.KM || {});

  function memStore() {
    var m = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); },
      removeItem: function (k) { delete m[k]; }
    };
  }

  function pick(store) {
    try {
      var probe = '__km_probe__';
      store.setItem(probe, '1');
      store.removeItem(probe);
      return store;
    } catch (e) {
      return memStore();
    }
  }

  // localStorage 접근 자체가 예외를 던지는 브라우저(구 Safari 개인정보 보호 모드 등) 대응
  function safeStore(kind) {
    try {
      var s = window[kind];
      if (s) return s;
    } catch (e) {}
    return null;
  }

  var local = pick(safeStore('localStorage') || memStore());
  var session = pick(safeStore('sessionStorage') || memStore());

  function wrap(store) {
    return {
      get: function (k) {
        try { return store.getItem(k); } catch (e) { return null; }
      },
      set: function (k, v) {
        try { store.setItem(k, v); return true; } catch (e) { return false; }
      },
      del: function (k) {
        try { store.removeItem(k); return true; } catch (e) { return false; }
      },
      getJSON: function (k, dflt) {
        try {
          var raw = store.getItem(k);
          if (!raw) return dflt;
          var v = JSON.parse(raw);
          return v == null ? dflt : v;
        } catch (e) { return dflt; }
      },
      setJSON: function (k, v) {
        try { store.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
      }
    };
  }

  K.store = wrap(local);
  K.session = wrap(session);

  // 기기별 공감 중복 방지용 fingerprint
  K.fingerprint = function () {
    var fp = K.store.get('km_fp');
    if (!fp || fp.length < 16) {
      fp = K.util.uuid();
      K.store.set('km_fp', fp);
    }
    return fp;
  };

  // 이 기기에서 접수한 민원 id (내 민원)
  K.myIds = function () {
    var ids = K.store.getJSON('km_my_ids', []);
    return Array.isArray(ids) ? ids : [];
  };
  K.addMyId = function (id) {
    var ids = K.myIds().filter(function (x) { return x !== id; });
    ids.unshift(id);
    K.store.setJSON('km_my_ids', ids.slice(0, 30));
  };
  // 공감한 민원 id
  K.voted = function () {
    var ids = K.store.getJSON('km_voted', []);
    return Array.isArray(ids) ? ids : [];
  };
  K.markVoted = function (id) {
    var ids = K.voted();
    if (ids.indexOf(id) === -1) ids.push(id);
    K.store.setJSON('km_voted', ids.slice(-200));
  };

  // 동·호수 자동 채움
  K.getIdHo = function () {
    var v = K.store.getJSON('km_dongho', null);
    return v && typeof v === 'object' ? v : { dong: '', ho: '' };
  };
  K.saveIdHo = function (dong, ho) {
    K.store.setJSON('km_dongho', { dong: dong || '', ho: ho || '' });
  };
})();
