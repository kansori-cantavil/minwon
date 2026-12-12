/* 칸소리 민원 창구 — pwa.js (v: 20261212b)
   · 안드로이드 Chrome: beforeinstallprompt 를 잡아 두었다가 앱 설치 버튼/배너로 실제 설치 팝업 호출
   · iOS Safari: 공유 → 홈 화면에 추가 단계 안내
   · 카톡·네이버 밴드 등 인앱브라우저: 브라우저로 열기 안내 → 그다음 설치/즐겨찾기 단계
   · 서비스워커: 정적 자산만 캐시(HTML 은 네트워크 우선)해서 캐시 버스팅과 충돌하지 않게 함 */
(function () {
  var K = (window.KM = window.KM || {});
  var U = K.util;

  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/i.test(ua);
  var isSamsung = /SamsungBrowser/i.test(ua);
  var isFirefox = /FxiOS|Firefox/i.test(ua);
  var inApp = /KAKAOTALK|NAVER|BAND|Instagram|FBAN|FBAV|FB_IAB|Line\/|Daum|everytime|Twitter/i.test(ua);
  // 카톡은 안드로이드에서도 'KAKAOTALK' 을 포함한다
  var inAppName = /KAKAOTALK/i.test(ua) ? '카카오톡' :
    /BAND/i.test(ua) ? '네이버 밴드' :
      /Instagram/i.test(ua) ? '인스타그램' :
        /NAVER/i.test(ua) ? '네이버' :
          inApp ? '앱 안의 브라우저' : '';

  var HIDE_KEY = 'km_pwa_hide_v1';
  var HIDE_DAYS = 60;
  var deferred = null;
  var installed = false;

  function standalone() {
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
      if (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches) return true;
      if (window.matchMedia && window.matchMedia('(display-mode: minimal-ui)').matches) return true;
      if (navigator.standalone === true) return true;
    } catch (e) {}
    return false;
  }

  function dismissed() {
    var t = parseInt(K.store.get(HIDE_KEY) || '0', 10);
    if (!t) return false;
    return (Date.now() - t) < HIDE_DAYS * 86400000;
  }

  function hideForNow() {
    K.store.set(HIDE_KEY, String(Date.now()));
    var b = U.$('#pwa-banner');
    if (b) b.innerHTML = '';
  }

  function ic(kind) {
    if (kind === 'share') {
      return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4"/><path d="M8 8l4-4 4 4"/><path d="M5 13v6.5h14V13"/></svg>';
    }
    if (kind === 'more') {
      return '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg>';
    }
    if (kind === 'add') {
      return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
    }
    return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10.5 19h3"/></svg>';
  }

  function steps() {
    if (inApp) {
      return [
        { t: inAppName + '에서 나와 Safari/Chrome으로 열기', d: '오른쪽 위 <b>⋯</b> 또는 <b>공유</b> → <b>다른 브라우저로 열기</b>(Safari로 열기)를 눌러 주세요.' },
        { t: '브라우저에서 다시 이 화면 열기', d: '아래 <b>링크 복사</b>로 주소를 복사해 Safari/Chrome 주소창에 붙여 넣어도 됩니다.' },
        { t: '홈 화면에 추가', d: isIOS ? 'Safari <b>공유</b>(□↑) → <b>홈 화면에 추가</b> → <b>추가</b>' : 'Chrome <b>⋮</b> → <b>앱 설치</b> 또는 <b>홈 화면에 추가</b>' }
      ];
    }
    if (isIOS) {
      return [
        { t: 'Safari 공유 버튼 누르기', d: '화면 아래(또는 위)의 <b>공유</b> 버튼 □↑ 을 눌러 주세요.' },
        { t: '‘홈 화면에 추가’ 선택', d: '목록을 조금 내리면 <b>홈 화면에 추가</b>가 있어요. (즐겨찾기는 <b>책갈피에 추가</b>)' },
        { t: '오른쪽 위 ‘추가’ 누르기', d: '홈 화면에 아이콘이 생기고, 앱처럼 전체 화면으로 열립니다.' }
      ];
    }
    if (isAndroid) {
      return [
        { t: (isSamsung ? 'Samsung 인터넷' : isFirefox ? 'Firefox' : 'Chrome') + ' 메뉴 열기', d: '오른쪽 위 <b>⋮</b>(또는 ≡) 를 눌러 주세요.' },
        { t: '‘앱 설치’ 또는 ‘홈 화면에 추가’', d: '메뉴에서 <b>앱 설치</b>(홈 화면에 추가)를 선택하세요.' },
        { t: '‘설치’ 누르기', d: '홈 화면에 아이콘이 생기고 알림 없이 앱처럼 열립니다.' }
      ];
    }
    return [
      { t: '브라우저 메뉴 열기', d: '주소창 오른쪽의 메뉴를 열어 주세요.' },
      { t: '‘홈 화면에 추가’ 선택', d: '설치 또는 바로가기 추가를 선택하세요.' }
    ];
  }

  function copyLink() {
    var url = location.origin + location.pathname;
    var done = function () { U.toast('주소를 복사했어요. 브라우저 주소창에 붙여 넣어 주세요', 3000); };
    var fallback = function () {
      try {
        var ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, url.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) done(); else U.toast('주소: ' + url, 5000);
      } catch (e) { U.toast('주소: ' + url, 5000); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(fallback);
    } else fallback();
  }

  function openSheet() {
    var list = steps().map(function (s, i) {
      return '<div class="step-item"><span class="n">' + (i + 1) + '</span><div class="tx">' +
        '<div class="t1">' + s.t + '</div><div class="t2">' + s.d + '</div></div></div>';
    }).join('');
    var acts = '';
    if (inApp) acts += '<button type="button" class="btn-line" data-act="copy">링크 복사</button>';
    if (deferred) acts += '<button type="button" class="btn-solid" data-act="install">' + ic('add') + '앱 설치</button>';
    if (!acts) acts = '<button type="button" class="btn-line" data-close="1">닫기</button>';
    var html = '<button class="x" data-close="1" aria-label="닫기">✕</button>' +
      '<h3>홈 화면에 추가하면 앱처럼 써요</h3>' +
      '<p class="sub">' + (inApp ? inAppName + ' 안에서는 설치가 안 돼요. 브라우저로 열고 3단계만 하면 됩니다.'
        : isIOS ? 'Safari에서 3단계면 홈 화면에 아이콘이 생깁니다.' : '1분이면 끝나요.') + '</p>' +
      list +
      '<div class="sheet-acts">' + acts + '</div>' +
      '<p style="text-align:center;margin:12px 0 0"><button type="button" class="linkbtn" data-act="never">다시 보지 않기</button></p>';
    var el = K.ui.sheet(html);
    U.$$('[data-act]', el).forEach(function (b) {
      var act = b.getAttribute('data-act');
      b.addEventListener('click', function () {
        if (act === 'install') { K.ui.closeSheet(); doPrompt(); }
        else if (act === 'copy') copyLink();
        else if (act === 'never') { hideForNow(); K.ui.closeSheet(); U.toast('이 안내를 다시 보지 않아요'); }
      });
    });
  }

  function doPrompt() {
    if (!deferred) { openSheet(); return; }
    var d = deferred;
    deferred = null;
    try {
      d.prompt();
      var choice = d.userChoice;
      if (choice && choice.then) {
        choice.then(function (res) {
          if (res && res.outcome === 'accepted') U.toast('앱을 설치하는 중이에요');
          else U.toast('나중에 상단의 「앱 설치」 버튼으로 다시 할 수 있어요');
          var btn = U.$('#btn-install');
          if (btn && res && res.outcome === 'accepted') btn.hidden = true;
        });
      }
    } catch (e) { openSheet(); }
  }

  function bannerText() {
    if (inApp) {
      return {
        t1: inAppName + '에서는 설치가 안 돼요',
        t2: '브라우저로 열면 홈 화면에 추가할 수 있어요',
        go: '여는 방법'
      };
    }
    if (isIOS) {
      return { t1: '홈 화면에 추가하고 앱처럼 쓰기', t2: 'Safari 공유 → 홈 화면에 추가 (3단계)', go: '방법 보기' };
    }
    if (isAndroid) {
      return { t1: deferred ? '앱으로 설치해서 더 빠르게' : '홈 화면에 추가하고 앱처럼 쓰기',
        t2: deferred ? '한 번 누르면 홈 화면에 추가됩니다' : 'Chrome ⋮ → 앱 설치 (2단계)', go: deferred ? '설치' : '방법 보기' };
    }
    return null;
  }

  function renderBanner() {
    var host = U.$('#pwa-banner');
    if (!host) return;
    if (installed || standalone() || dismissed()) { host.innerHTML = ''; return; }
    var txt = bannerText();
    if (!txt) { host.innerHTML = ''; return; }
    host.innerHTML = '<div class="pwab">' +
      '<span class="pic">' + ic('app') + '</span>' +
      '<span class="ptx"><span class="t1">' + txt.t1 + '</span><span class="t2">' + txt.t2 + '</span></span>' +
      '<button type="button" class="go" data-pwa="go">' + txt.go + '</button>' +
      '<button type="button" class="x" data-pwa="x" aria-label="닫기">✕</button>' +
      '</div>';
    var go = host.querySelector('[data-pwa="go"]');
    if (go) go.addEventListener('click', function () {
      if (deferred) doPrompt(); else openSheet();
    });
    var x = host.querySelector('[data-pwa="x"]');
    if (x) x.addEventListener('click', hideForNow);
  }

  function showHeaderButton() {
    var btn = U.$('#btn-install');
    if (!btn) return;
    if (standalone() || installed) { btn.hidden = true; return; }
    // iOS·인앱은 브라우저 프롬프트가 없으므로 안내 시트로 연결
    btn.hidden = !(deferred || isIOS || inApp || isAndroid);
    btn.onclick = function () { if (deferred) doPrompt(); else openSheet(); };
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    var isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    if (location.protocol !== 'https:' && !isLocal) return;
    var go = function () {
      try {
        navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function () {});
      } catch (e) {}
    };
    if (document.readyState === 'complete') go();
    else window.addEventListener('load', go);
  }

  function init() {
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) installed = true;
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferred = e;
      showHeaderButton();
      renderBanner();
    });
    window.addEventListener('appinstalled', function () {
      installed = true;
      K.store.set('km_pwa_installed', '1');
      var b = U.$('#pwa-banner');
      if (b) b.innerHTML = '';
      var btn = U.$('#btn-install');
      if (btn) btn.hidden = true;
    });
    if (K.store.get('km_pwa_installed') === '1' && standalone()) installed = true;
    showHeaderButton();
    registerSW();
  }

  // 첫 화면 렌더를 방해하지 않도록 목록 로딩 뒤에 배너를 그린다
  function afterPaint() {
    var run = function () { try { renderBanner(); } catch (e) {} };
    if (window.requestIdleCallback) {
      setTimeout(function () { window.requestIdleCallback(run, { timeout: 2500 }); }, 600);
    } else {
      setTimeout(run, 1200);
    }
    setTimeout(function () { renderBanner(); }, 4000);
  }

  K.pwa = {
    init: init,
    afterPaint: afterPaint,
    openSheet: openSheet,
    isStandalone: standalone,
    isIOS: isIOS,
    isAndroid: isAndroid,
    inApp: inApp
  };
})();
