/* 칸소리 민원 창구 — ui.js (v: 20261215d)
   v20261213a: '대화 분석' 상태(카톡 단체방 대화 분석 건) — 상태 칩을 완료 오른쪽에 두고,
               카톡 건은 의견 라벨 '논의 상세', 날짜 표기 '대화'로 보여 준다. 탭하면 상세 시트.
   v20261213c: 상단 KPI 네 칸(전체 접수·처리중·완료·대화 분석)을 상태 필터 버튼으로 만든다.
               칸을 누르면 아래 상태 칸이 함께 선택되고, 아래 칸을 눌러도 칸의 활성 표시가 따라온다.
   v20261213d: 버튼으로 바꾸며 늘어난 카드 높이를 보정해 390 폭 레이아웃을 그대로 둔다.
   v20261213e: 상단 '처리중' 칸(data-kst="open")은 접수·검토중·처리중을 함께 걸러 준다 →
               칸의 숫자(open)와 목록 건수가 같아진다. 그 셋은 상태 칸에 옅은 '포함' 표시(part)로,
               아래 '처리중' 칸(working)을 직접 누르면 그 칸만 켜지고 상단 칸은 꺼진다.
   v20261213h: 입주민 '전체' 목록이 0건이고 '대화 분석' 건이 있으면, 그 목록으로 바로 가는 안내·버튼을 보여 준다.
   v20261214a: KPI와 목록이 서로 다른 시점에 멈춰 있던 문제 수정 —
               · updateKpi·loadList 를 함께 도는 refresh() 를 두고, 접수·상태 변경·관리자 나가기·
                 앱 복귀(visibilitychange/pageshow)·현황 탭 재탭에서 모두 부른다.
               · 접수 직후 새 카드를 목록 맨 위에 바로 그린다(낙관적 반영) — 민원번호 발급을 기다리지 않는다.
               · 불러오는 중에 들어온 새로고침 요청을 버리지 않고, 끝난 뒤 다시 조회한다.
   v20261215a: 1단계 AI 접수 도우미 — '✨ AI로 제목·문장 다듬기' 버튼으로 분야·제목·다듬은 본문을 제안받아
               카드로 보여 주고 '적용하기'로 반영한다(원문 유지·되돌리기 가능). 비슷한 기존 민원은
               카드 아래에 안내만 하고 공감을 권한다(접수는 막지 않는다). 동·호수·연락처는 보내기 전에 가린다.
   v20261215b: 캐시 갱신용 버전 상향 — AI 버튼 처리에서 입력칸 확인 순서만 보정.
   v20261215d: 접수 완료 모달의 하단 '닫기'(상단 ✕·배경 탭 포함)를 누르면 빈 작성 화면에 남지 않고
               현황 첫 화면으로 넘어간다 — '현황 보기'와 같게 목록·KPI를 갱신하고 맨 위에서 보여 준다. */
(function () {
  var K = (window.KM = window.KM || {});
  var C = K.config, U = K.util, A = K.api;

  var S = {
    mode: 'all',
    category: 'all',
    status: 'all',
    sort: 'new',
    offset: 0,
    rows: [],
    loading: false,
    done: false,
    resetQueued: false,  // 불러오는 중에 들어온 '새로 조회' 요청 — 끝난 뒤 다시 돈다
    kpiSeq: 0,           // 늦게 도착한 옛 KPI 응답을 버리기 위한 순번
    talk: null,          // '대화 분석' 건수 — 전체 목록이 비었을 때 안내에 쓴다
    form: { cat: '', loc: 'common', photos: [], consent: false, busy: false },
    views: { list: U.$('#view-list'), form: U.$('#view-form'), admin: U.$('#view-admin') }
  };
  K.state = S;

  // 상단 '처리중' 칸(open)이 함께 거르는 상태 — 접수·검토중·처리중
  var OPEN_SET = ['received', 'reviewing', 'working'];

  var VOTE_SVG = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round"><path d="M7 21H4.5A1.5 1.5 0 0 1 3 19.5V11a1.5 1.5 0 0 1 1.5-1.5H7"/>' +
    '<path d="M7 9.5 11 3a2 2 0 0 1 2 2v3.5h4.6a2 2 0 0 1 2 2.4l-1 6A2 2 0 0 1 16.6 21H7z" fill="currentColor" fill-opacity=".12"/></svg>';

  /* ───────────── 시트(모달) ───────────── */
  var sheetScrollY = 0;

  function closeSheet() {
    var root = U.$('#modal-root');
    root.classList.remove('on');
    root.innerHTML = '';
    document.body.classList.remove('lock');
    // 잠금을 풀면 이전 스크롤 위치가 남거나 밀리는 경우가 있어 보던 자리로 정확히 되돌린다
    U.scrollToY(sheetScrollY);
  }

  function sheet(html, opts) {
    opts = opts || {};
    if (!document.body.classList.contains('lock')) sheetScrollY = window.scrollY || window.pageYOffset || 0;
    var root = U.$('#modal-root');
    root.innerHTML = '<div class="sheet-bg" data-close="1"></div><div class="sheet" role="dialog" aria-modal="true">' +
      html + '</div>';
    root.classList.add('on');
    document.body.classList.add('lock');
    root.onclick = function (e) {
      var t = e.target;
      while (t && t !== root) {
        if (t.getAttribute && (t.getAttribute('data-close') || t.getAttribute('data-act') === 'close')) {
          closeSheet();
          if (opts.onClose) opts.onClose();
          return;
        }
        t = t.parentNode;
      }
    };
    return root.querySelector('.sheet');
  }

  function lightbox(url) {
    var div = document.createElement('div');
    div.className = 'light';
    div.innerHTML = '<img src="' + U.esc(url) + '" alt="첨부 사진">';
    div.onclick = function () { div.remove(); };
    document.body.appendChild(div);
  }

  /* ───────────── 목록 ───────────── */
  function catChipHtml() {
    var out = '<button type="button" class="chip' + (S.category === 'all' ? ' on' : '') + '" data-cat="all">전체</button>';
    C.CATEGORIES.forEach(function (c) {
      var label = (C.CATEGORY_SHORT && C.CATEGORY_SHORT[c]) || c;
      out += '<button type="button" class="chip' + (S.category === c ? ' on' : '') + '" data-cat="' +
        U.esc(c) + '">' + U.esc(label) + '</button>';
    });
    return out;
  }

  function statusTogHtml() {
    var items = [['all', '전체'], ['received', '접수'], ['reviewing', '검토중'], ['working', '처리중'],
      ['completed', '완료'], [C.ANALYSIS_STATUS, '대화 분석']];
    // 상단 '처리중' 칸(open) = 접수·검토중·처리중 셋을 함께 건 상태.
    // 그 셋은 옅은 '포함' 표시(part)로 두고, 칸 하나를 직접 고르면 그 칸만 진하게 켠다.
    return items.map(function (it) {
      var on = S.status === it[0];
      var part = !on && S.status === 'open' && OPEN_SET.indexOf(it[0]) !== -1;
      return '<button type="button" class="tog' + (on ? ' on' : '') + (part ? ' part' : '') +
        '" data-st="' + it[0] + '">' + it[1] + '</button>';
    }).join('');
  }

  // 상단 KPI 칸의 활성 표시 — 칸이 나타내는 상태와 지금 고른 상태가 같을 때만 켠다.
  // ('접수'·'검토중'은 위 네 칸 중 같은 칸이 없으므로 네 칸 모두 꺼진다)
  function renderKpiActive() {
    U.$$('#kpi [data-kst]').forEach(function (b) {
      var on = b.getAttribute('data-kst') === S.status;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function renderFilters() {
    var chips = U.$('#chips-cat');
    if (chips) {
      chips.innerHTML = catChipHtml();
      U.$$('[data-cat]', chips).forEach(function (b) {
        b.addEventListener('click', function () {
          S.category = b.getAttribute('data-cat');
          renderFilters();
          loadList(true);
        });
      });
    }
    var togs = U.$('#togs-status');
    if (togs) {
      togs.innerHTML = statusTogHtml();
      U.$$('[data-st]', togs).forEach(function (b) {
        b.addEventListener('click', function () {
          S.status = b.getAttribute('data-st');
          renderFilters();
          loadList(true);
        });
      });
    }
    var sort = U.$('#btn-sort');
    if (sort) sort.childNodes[0].nodeValue = S.sort === 'votes' ? '공감순' : '최신순';
    renderKpiActive();
  }

  function locLabel(k) {
    for (var i = 0; i < C.LOCATIONS.length; i++) if (C.LOCATIONS[i].k === k) return C.LOCATIONS[i].v;
    return '';
  }

  // 카톡 단체방 '대화 분석' 건 — 관리사무소가 쓴 글이 아니라 '논의 상세'·'대화'로 표기한다
  // (임원이 '안건접수'를 누르면 상태가 '접수'로 바뀌면서 일반 안건 표기로 돌아간다)
  function isTalk(r) {
    return !!r && r.status === C.ANALYSIS_STATUS;
  }

  function shownAt(r) {
    return (r && (r.agenda_at || r.submitted_at)) || '';
  }

  function cardHtml(r) {
    var st = C.STATUS[r.status] || { label: r.status || '접수', cls: 'b-new' };
    var voted = K.voted().indexOf(r.id) !== -1;
    var photos = Array.isArray(r.photo_urls) ? r.photo_urls : [];
    var talk = isTalk(r);
    var h = '<article class="card" data-id="' + U.esc(r.id) + '">';
    h += '<div class="c-top"><span class="badge ' + st.cls + '">' + U.esc(st.label) + '</span>';
    if (r.author_label) h += '<span class="who">' + U.esc(r.author_label) + '</span>';
    h += '<span class="cat">' + U.esc(r.category || '기타');
    if (r.location_type && r.location_type !== 'common') h += ' · ' + U.esc(locLabel(r.location_type));
    h += '</span></div>';
    h += '<h3 class="c-title">' + U.esc(r.title) + '</h3>';
    if (r.content) h += '<p class="c-body">' + U.esc(r.content) + '</p>';
    if (photos.length) {
      h += '<div class="c-photos">';
      photos.slice(0, 3).forEach(function (u) {
        h += '<img src="' + U.esc(u) + '" alt="첨부 사진" loading="lazy" decoding="async" data-img="' + U.esc(u) + '">';
      });
      h += '</div>';
    }
    if (r.public_reply) {
      h += '<div class="c-reply' + (talk ? ' talk' : '') + '"><span class="k">' + (talk ? '논의 상세' : '관리소') +
        '</span><span class="t">' + U.esc(r.public_reply) + '</span></div>';
    }
    h += '<div class="c-meta">';
    h += '<button type="button" class="vote' + (voted ? ' voted' : '') + '" data-vote="' + U.esc(r.id) + '">' +
      VOTE_SVG + '공감 <b>' + (r.votes_count || 0) + '</b></button>';
    h += '<span class="dot"></span><span class="mt">' + U.esc(U.mmdd(shownAt(r))) +
      (talk ? ' 대화' : ' 접수') + '</span>';
    if (r.status === 'completed' && r.completed_at) {
      var d = U.days(r.submitted_at, r.completed_at);
      if (d > 0) h += '<span class="dot"></span><span class="mt">' + d + '일 소요</span>';
    }
    if (r.ticket_no) h += '<span class="num">' + U.esc(r.ticket_no) + '</span>';
    h += '</div></article>';
    return h;
  }

  /* 상세 시트 — 카드를 누르면 펼쳐지는 읽기 화면(의견 라벨은 카톡 건이면 '논의 상세') */
  function detailSheet(r) {
    if (!r) return;
    var st = C.STATUS[r.status] || { label: r.status || '접수', cls: 'b-new' };
    var talk = isTalk(r);
    var photos = Array.isArray(r.photo_urls) ? r.photo_urls : [];
    var h = '<button class="x" data-close="1" aria-label="닫기">✕</button>' +
      '<div class="dtop"><span class="badge ' + st.cls + '">' + U.esc(st.label) + '</span>' +
      (r.author_label ? '<span class="who">' + U.esc(r.author_label) + '</span>' : '') +
      '<span class="dcat">' + U.esc(r.category || '기타') +
      (r.location_type && r.location_type !== 'common' ? ' · ' + U.esc(locLabel(r.location_type)) : '') +
      '</span></div>' +
      '<h3 class="dtitle">' + U.esc(r.title) + '</h3>' +
      '<div class="dmeta"><span>' + U.esc(U.mmdd(shownAt(r))) + (talk ? ' 대화' : ' 접수') + '</span>' +
      (r.agenda_at && r.submitted_at && U.mmdd(r.agenda_at) !== U.mmdd(r.submitted_at)
        ? '<span class="sub2">카톡 최초 제기 ' + U.esc(U.mmdd(r.submitted_at)) + '</span>' : '') +
      (r.ticket_no ? '<span class="num">' + U.esc(r.ticket_no) + '</span>' : '') + '</div>';
    if (r.content) h += '<p class="dbody">' + U.esc(r.content) + '</p>';
    if (photos.length) {
      h += '<div class="dphotos">';
      photos.slice(0, 3).forEach(function (u) {
        h += '<img src="' + U.esc(u) + '" alt="첨부 사진" loading="lazy" decoding="async" data-dimg="' + U.esc(u) + '">';
      });
      h += '</div>';
    }
    if (r.public_reply) {
      h += '<div class="dsect' + (talk ? ' talk' : '') + '"><div class="dh">' +
        (talk ? '논의 상세' : '관리사무소 의견') + '</div>' +
        '<p>' + U.esc(r.public_reply) + '</p></div>';
    }
    h += '<div class="sheet-acts"><button type="button" class="btn-line" data-close="1">닫기</button></div>';
    var el = sheet(h);
    U.$$('[data-dimg]', el).forEach(function (img) {
      img.addEventListener('click', function () { lightbox(img.getAttribute('data-dimg')); });
    });
  }

  function skeletons(n) {
    var out = '';
    for (var i = 0; i < n; i++) out += '<div class="skel-card"></div>';
    return out;
  }

  function renderRows(append, rows) {
    var list = U.$('#list');
    if (!list) return;
    var data = rows || S.rows;
    var html = data.map(cardHtml).join('');
    if (append) list.insertAdjacentHTML('beforeend', html);
    else list.innerHTML = html;
    var empty = U.$('#list-empty');
    if (empty) {
      if (!S.rows.length && !S.loading) {
        empty.hidden = false;
        if (S.mode === 'mine') {
          empty.innerHTML = '<b>아직 이 기기에서 접수한 민원이 없어요</b>아래 버튼으로 민원을 접수하면 여기에서 처리 상황을 볼 수 있어요.';
        } else if (S.status === 'all' && S.category === 'all' && S.talk > 0) {
          // 아직 공식 접수는 없지만 카톡방에서 분석된 민원이 있을 때 — 바로 그 목록으로 안내한다
          empty.innerHTML = '<div class="etalk"><b>아직 공식 접수된 민원이 없어요</b>' +
            '상단 「대화 분석」을 누르면 카톡방 민원 ' + S.talk + '건을 볼 수 있어요</div>' +
            '<button type="button" class="btn-talk" id="btn-empty-talk">대화 분석 ' + S.talk + '건 보기' +
            '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" ' +
            'stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>';
          var tb = U.$('#btn-empty-talk');
          if (tb) tb.addEventListener('click', function () {
            S.status = C.ANALYSIS_STATUS;
            renderFilters();
            loadList(true);
            U.resetScroll();
          });
        } else {
          empty.innerHTML = '<b>표시할 민원이 없어요</b>필터를 바꾸거나 새 민원을 접수해 주세요.';
        }
      } else {
        empty.hidden = true;
      }
    }
    // lightbox
    U.$$('img[data-img]', list).forEach(function (img) {
      img.addEventListener('click', function () { lightbox(img.getAttribute('data-img')); });
    });
  }

  // 마지막으로 본 기본 목록(전체·최신순)을 즉시 그려 체감 지연을 없앤다 (공개 데이터만 저장)
  function renderCached() {
    if (S.mode !== 'all' || S.category !== 'all' || S.status !== 'all' || S.sort !== 'new') return false;
    var c = K.store.getJSON('km_last_list', null);
    if (!c || !c.rows || !c.rows.length) return false;
    if (Date.now() - (c.t || 0) > 86400000) return false;
    S.rows = c.rows;
    S.offset = c.rows.length;
    S.done = false;
    S.cached = true;
    renderRows(false);
    return true;
  }

  function saveCache() {
    if (S.mode !== 'all' || S.category !== 'all' || S.status !== 'all' || S.sort !== 'new') return;
    K.store.setJSON('km_last_list', { t: Date.now(), rows: S.rows.slice(0, C.PAGE_SIZE) });
  }

  function loadList(reset, quiet) {
    if (reset) S.resetQueued = true;
    // 이미 불러오는 중이면 요청을 버리지 않고, 끝난 뒤 새로 조회하도록 표시만 해 둔다
    if (S.loading) return;
    var doReset = S.resetQueued;
    S.resetQueued = false;
    if (!doReset && S.done) return;
    if (doReset) {
      S.offset = 0; S.rows = []; S.done = false;
    }
    S.loading = true;
    var list = U.$('#list');
    var more = U.$('#list-more');
    var btn = U.$('#btn-more');
    if (!doReset) {
      if (btn) { btn.disabled = true; btn.textContent = '불러오는 중…'; }
    } else if (list) {
      // quiet: 방금 화면에 그린 행(낙관적 반영·캐시)을 스켈레톤으로 덮지 않는다
      if (!S.cached && !quiet) list.innerHTML = skeletons(3);
      S.cached = false;
      if (more) more.hidden = true;
      var empty = U.$('#list-empty');
      if (empty) empty.hidden = true;
    }

    function finish() {
      S.loading = false;
      if (S.resetQueued) loadList(true, quiet);   // 그사이 들어온 새로고침 요청을 이어서 처리
    }

    var params = { limit: C.PAGE_SIZE, offset: S.offset, sort: S.sort };
    if (S.category !== 'all') params.category = S.category;
    if (S.status !== 'all') params.status = S.status;
    if (S.mode === 'mine') {
      var ids = K.myIds();
      if (!ids.length) {
        S.rows = []; S.done = true;
        renderRows(false);
        if (more) more.hidden = true;
        finish();
        return;
      }
      params.ids = ids;
      params.limit = 100;
    }

    A.listPublic(params).then(function (rows) {
      var got = rows || [];
      S.rows = doReset ? got : S.rows.concat(got);
      S.offset = (doReset ? 0 : S.offset) + got.length;
      S.done = got.length < (params.limit || C.PAGE_SIZE);
      renderRows(!doReset, got);
      if (more) {
        more.hidden = S.done || S.rows.length === 0;
      }
      if (btn) { btn.disabled = false; btn.textContent = '더 보기'; }
      if (doReset) saveCache();
      finish();
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = '다시 시도'; }
      if (doReset && list) list.innerHTML = '';
      var empty = U.$('#list-empty');
      if (empty && !S.rows.length) {
        empty.hidden = false;
        empty.innerHTML = '<b>목록을 불러오지 못했어요</b>' +
          (e && e.error === 'timeout' ? '네트워크가 느려요. 잠시 후 다시 시도해 주세요.' : '연결을 확인하고 다시 시도해 주세요.');
      }
      if (more) more.hidden = false;
      finish();
    });
  }

  // 상단 KPI와 목록을 같은 시점에 함께 새로 고친다 — 둘이 어긋나지 않게 항상 같이 돈다
  function refresh(quiet) {
    S.done = false;
    updateKpi();
    loadList(true, quiet);
  }

  function updateKpi() {
    var t = U.$('#kpi-total'), o = U.$('#kpi-open'), d = U.$('#kpi-done'), k = U.$('#kpi-talk'), sub = U.$('#kpi-sub');
    function put(el, n) {
      if (!el) return;
      el.innerHTML = (n == null ? '–' : n) + '<i>건</i>';
    }
    // 과거 카톡 민원까지 쌓였으므로 KPI는 전체 누적 기준 + 이번 달 접수는 아래에 작게 표시
    // ('대화 분석'은 처리중·완료와 섞지 않고 별도 칸으로 센다)
    var seq = ++S.kpiSeq;
    function apply(c) {
      if (!c || seq !== S.kpiSeq) return;   // 그사이 더 새 요청이 떴으면 늦게 온 값은 버린다
      put(t, c.total);
      put(o, c.open);
      put(d, c.done);
      put(k, c.talk);
      if (sub) sub.textContent = '이번 달 ' + (c.month == null ? '–' : c.month) + '건';
      var was = S.talk;
      S.talk = (typeof c.talk === 'number') ? c.talk : null;
      // 빈 목록 안내가 '대화 분석 N건' 숫자를 쓰므로, 건수를 받은 뒤 한 번 다시 그린다
      if (was !== S.talk && !S.rows.length && !S.loading && S.mode === 'all' &&
          S.status === 'all' && S.category === 'all') {
        renderRows(false);
      }
    }
    return A.stats(U.monthStartIso()).then(function (c) {
      if (c && c.total != null) { apply(c); return null; }
      // 한 번 실패하면 0.6초 뒤 한 번만 더 — 예전 숫자를 그대로 남기지 않는다
      return U.sleep(600).then(function () { return A.stats(U.monthStartIso()); }).then(apply);
    });
  }

  /* 공감 */
  function onVote(id, btn) {
    if (!btn || btn.disabled) return;
    if (K.voted().indexOf(id) !== -1) {
      U.toast('이미 공감했어요');
      return;
    }
    btn.disabled = true;
    var b = btn.querySelector('b');
    var n = b ? parseInt(b.textContent, 10) || 0 : 0;
    if (b) b.textContent = String(n + 1);
    btn.classList.add('voted');
    A.vote(id, K.fingerprint()).then(function (r) {
      if (r.ok || r.status === 409) {
        K.markVoted(id);
        updateRow(id, n + 1);
      } else {
        if (b) b.textContent = String(n);
        btn.classList.remove('voted');
        btn.disabled = false;
        U.toast('공감을 저장하지 못했어요');
      }
    });
  }

  function updateRow(id, votes) {
    S.rows.forEach(function (r) { if (r.id === id) r.votes_count = votes; });
  }

  function bindListEvents() {
    var list = U.$('#list');
    if (!list) return;
    list.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-vote]') : null;
      if (btn) {
        onVote(btn.getAttribute('data-vote'), btn);
        return;
      }
      if (e.target.closest && e.target.closest('img[data-img]')) return;  // 사진은 확대 보기
      var card = e.target.closest ? e.target.closest('.card') : null;
      if (!card) return;
      var id = card.getAttribute('data-id');
      var row = null;
      S.rows.forEach(function (r) { if (r.id === id) row = r; });
      detailSheet(row);
    });
  }

  /* ───────────── 접수 폼 ───────────── */
  function showForm() {
    S.views.list.hidden = true;
    S.views.form.hidden = false;
    S.views.admin.hidden = true;
    U.$('#bottombar').hidden = true;
    U.resetScroll();
    fillIdHo();
    if (!history.state || history.state.v !== 'form') {
      try { history.pushState({ v: 'form' }, ''); } catch (e) {}
    }
  }

  function showList(push) {
    S.views.form.hidden = true;
    S.views.list.hidden = false;
    S.views.admin.hidden = true;
    U.$('#bottombar').hidden = false;
    U.resetScroll();
    if (push !== false) {
      try { history.replaceState({ v: 'list' }, '', location.pathname); } catch (e) {}
    }
  }

  function fillIdHo() {
    var v = K.getIdHo();
    var d = U.$('#f-dong'), h = U.$('#f-ho');
    if (d && v.dong) d.value = v.dong;
    if (h && v.ho) h.value = v.ho;
    var t = U.$('#id-title');
    if (t) {
      if (d && h && d.value && h.value) t.textContent = d.value + '동 ' + h.value + '호 · 비공개';
      else t.textContent = '동·호수를 입력해 주세요';
    }
  }

  function updateIdTitle() {
    var d = U.$('#f-dong'), h = U.$('#f-ho'), t = U.$('#id-title');
    if (!t) return;
    if (d && h && d.value && h.value) t.textContent = d.value + '동 ' + h.value + '호 · 비공개';
    else t.textContent = '동·호수를 입력해 주세요';
  }

  function renderCats() {
    var wrap = U.$('#f-cat');
    if (!wrap) return;
    wrap.innerHTML = C.CATEGORIES.map(function (c) {
      return '<button type="button" class="c' + (S.form.cat === c ? ' on' : '') + '" data-fcat="' + U.esc(c) + '">' +
        U.esc(c) + '</button>';
    }).join('');
    U.$$('[data-fcat]', wrap).forEach(function (b) {
      b.addEventListener('click', function () {
        S.form.cat = b.getAttribute('data-fcat');
        renderCats();
        checkDup();
      });
    });
  }

  function renderLoc() {
    var wrap = U.$('#f-loc');
    if (!wrap) return;
    U.$$('[data-loc]', wrap).forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-loc') === S.form.loc);
    });
  }

  function counter(id, out, max) {
    var el = U.$(id), o = U.$(out);
    if (!el || !o) return;
    function upd() { o.textContent = el.value.length + ' / ' + max + '자'; }
    el.addEventListener('input', upd);
    upd();
  }

  function renderPhotos() {
    var wrap = U.$('#f-thumbs');
    if (!wrap) return;
    wrap.innerHTML = S.form.photos.map(function (p, i) {
      var label = p.status === 'uploading' ? '저장 중…' : p.status === 'fail' ? '실패 · 탭하여 다시' :
        p.status === 'done' ? '완료' : '대기';
      var cls = p.status === 'fail' ? 'fail' : p.status === 'done' ? 'ok' : '';
      return '<div class="thumb-item" data-ph="' + i + '">' +
        (p.preview ? '<img src="' + U.esc(p.preview) + '" alt="첨부한 사진 ' + (i + 1) + '">' : '') +
        '<button type="button" class="rm" data-rm="' + i + '" aria-label="삭제">×</button>' +
        '<span class="st ' + cls + '">' + label + '</span></div>';
    }).join('');
    U.$$('[data-rm]', wrap).forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var i = parseInt(b.getAttribute('data-rm'), 10);
        var p = S.form.photos[i];
        if (p && p.preview) { try { URL.revokeObjectURL(p.preview); } catch (x) {} }
        S.form.photos.splice(i, 1);
        renderPhotos();
      });
    });
    U.$$('[data-ph]', wrap).forEach(function (d) {
      d.addEventListener('click', function () {
        var i = parseInt(d.getAttribute('data-ph'), 10);
        var p = S.form.photos[i];
        if (p && p.status === 'fail') retryPhoto(i);
      });
    });
    var hint = U.$('#photo-hint');
    if (hint) {
      var n = S.form.photos.length;
      hint.textContent = n ? (n + '장 선택됨 · 최대 3장') : '자동으로 200KB 이하로 줄여 저장해요 (위치정보 삭제)';
    }
  }

  function addFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    var room = C.PHOTO_MAX - S.form.photos.length;
    if (room <= 0) { U.toast('사진은 최대 3장까지 첨부할 수 있어요'); return; }
    if (list.length > room) {
      list = list.slice(0, room);
      U.toast('사진은 최대 3장까지 첨부할 수 있어요');
    }
    list.forEach(function (f) {
      S.form.photos.push({ file: f, status: 'pending', blob: null, preview: '', url: '', error: '' });
    });
    renderPhotos();
    processQueue();
  }

  var processing = false;
  function processQueue() {
    if (processing) return;
    var idx = -1;
    for (var i = 0; i < S.form.photos.length; i++) {
      if (S.form.photos[i].status === 'pending') { idx = i; break; }
    }
    if (idx === -1) return;
    processing = true;
    var p = S.form.photos[idx];
    p.status = 'uploading';
    renderPhotos();
    var step = U.$('#form-step');
    if (step) step.textContent = '사진 ' + (idx + 1) + '/' + S.form.photos.length + ' 저장 중';
    K.image.prepare(p.file).then(function (res) {
      p.blob = res.blob;
      p.preview = res.preview;
      renderPhotos();
      return A.uploadPhoto(res.blob).then(function (url) {
        p.url = url;
        p.status = 'done';
      });
    }).then(function () {
      processing = false;
      renderPhotos();
      if (step) step.textContent = '1분이면 끝나요';
      processQueue();
    }).catch(function (err) {
      processing = false;
      p.status = 'fail';
      p.error = (err && err.code) || 'fail';
      renderPhotos();
      if (step) step.textContent = '1분이면 끝나요';
      U.toast(err && err.code === 'timeout' ? '사진 처리 시간이 초과됐어요. 탭하여 다시 시도하세요'
        : '사진을 올리지 못했어요. 탭하여 다시 시도하세요', 3000);
      processQueue();
    });
  }

  function retryPhoto(i) {
    var p = S.form.photos[i];
    if (!p) return;
    p.status = 'pending';
    p.error = '';
    renderPhotos();
    processQueue();
  }

  /* 비슷한 민원 — 분야를 고르거나 제목을 쓰면 진행 중인 민원 1~3건을 작게 안내한다(접수는 막지 않는다) */
  var dupTimer = null;
  function clearDup() {
    var box = U.$('#dup-box');
    if (box) box.innerHTML = '';
  }

  function checkDup() {
    var el = U.$('#f-title');
    var box = U.$('#dup-box');
    if (!el || !box) return;
    var q = el.value.replace(/[,()*%]/g, ' ').trim();
    var cat = S.form.cat;
    if (q.length < 2 && !cat) { clearDup(); return; }
    clearTimeout(dupTimer);
    dupTimer = setTimeout(function () {
      var params = { status: 'open', limit: 6, offset: 0 };
      if (q.length >= 2) params.q = q;
      else params.category = cat;
      A.listPublic(params).then(function (rows) {
        if ((!rows || !rows.length) && q.length >= 2 && cat) {
          // 제목 검색 결과가 없으면 같은 분야의 진행 중 민원으로 다시 안내한다
          return A.listPublic({ status: 'open', limit: 6, offset: 0, category: cat });
        }
        return rows;
      }).then(function (rows) {
        if (!rows || !rows.length) { clearDup(); return; }
        var seen = {};
        var picked = [];
        rows.forEach(function (r) {
          var key = (r.title || '').trim();
          if (!key || seen[key]) return;
          seen[key] = 1;
          picked.push(r);
        });
        picked = picked.slice(0, 3);
        if (!picked.length) { clearDup(); return; }
        var html = '<div class="dup"><div class="dh">' +
          '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/></svg>' +
          '<b>이미 비슷한 민원이 진행 중이에요</b></div>' +
          '<p class="ds">공감 +1로 함께 힘을 보탤 수 있어요 · 새로 접수해도 괜찮아요</p>';
        picked.forEach(function (r) {
          html += '<div class="dupitem"><div class="dt"><div class="n">' + U.esc(r.title) + '</div>' +
            '<div class="m">공감 ' + (r.votes_count || 0) + ' · ' + U.esc(r.category) + ' · ' +
            U.esc((C.STATUS[r.status] || {}).label || '') + '</div></div>' +
            '<button type="button" class="plus" data-vote="' + U.esc(r.id) + '">' +
            '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 6v12M6 12h12"/></svg>나도 +1</button></div>';
        });
        html += '</div>';
        box.innerHTML = html;
        U.$$('[data-vote]', box).forEach(function (b) {
          b.addEventListener('click', function () { onVote(b.getAttribute('data-vote'), b); });
        });
      }).catch(function () {});
    }, 520);
  }

  /* ───────────── 1단계 AI 접수 도우미 ─────────────
     본문을 적고 버튼을 누르면 분야·제목·다듬은 본문을 카드로 제안한다.
     적용은 입주민이 누를 때만 하고(원문 유지·되돌리기 가능), 비슷한 민원은 안내만 한다. */
  var AI = { busy: false, data: null, applied: false, origin: null, byNo: {}, err: '' };

  function aiBusy(on) {
    AI.busy = on;
    var b = U.$('#btn-ai');
    if (!b) return;
    b.disabled = on;
    b.classList.toggle('busy', on);
    var t = b.querySelector('.t b'), s = b.querySelector('.t .s');
    if (t) t.textContent = on ? 'AI가 다듬는 중…' : 'AI로 제목·문장 다듬기';
    if (s) s.textContent = on ? '3~5초만 기다려 주세요' : '쓴 내용을 정중한 문장으로 · 분야와 제목도 제안';
  }

  function aiReset() {
    AI.data = null; AI.applied = false; AI.origin = null; AI.err = '';
    var box = U.$('#ai-box');
    if (box) box.innerHTML = '';
  }

  function aiFixCounters() {
    var t = U.$('#f-title'), b = U.$('#f-body');
    if (t) U.$('#f-title-cnt').textContent = t.value.length + ' / 40자';
    if (b) U.$('#f-body-cnt').textContent = b.value.length + ' / 500자';
  }

  function aiCardLoad() {
    var box = U.$('#ai-box');
    if (!box) return;
    box.innerHTML = '<div class="aicard load"><div class="aih"><span class="spk">✨</span>' +
      '<b>AI가 문장을 다듬고 있어요</b></div>' +
      '<div class="ailine"></div><div class="ailine short"></div>' +
      '<p class="ainote">보통 3~5초 걸려요 · 동·호수·연락처는 AI 에 보내지 않고 가려서 보냅니다</p></div>';
  }

  function aiRender() {
    var box = U.$('#ai-box');
    if (!box) return;
    if (AI.err) {
      box.innerHTML = '<div class="aicard err"><div class="aih"><span class="spk">✨</span>' +
        '<b>지금은 다듬지 못했어요</b></div><p class="ainote">' + U.esc(AI.err) + '</p>' +
        '<button type="button" class="btn-line small" data-ai-retry>다시 시도</button></div>';
      return;
    }
    var d = AI.data;
    if (!d) { box.innerHTML = ''; return; }
    var h = '<div class="aicard' + (AI.applied ? ' applied' : '') + '">' +
      '<div class="aih"><span class="spk">✨</span><b>AI 제안</b>' +
      '<span class="aihint">' + (AI.applied ? '적용했어요' : '적용은 직접 눌러 주세요') + '</span></div>';
    if (d.category) {
      h += '<div class="airow"><span class="k">분야</span><span class="v"><b class="aichip">' +
        U.esc(d.category) + '</b></span></div>';
    }
    h += '<div class="airow"><span class="k">제목</span><span class="v">' + U.esc(d.title || '') + '</span></div>' +
      '<div class="aibody">' + U.esc(d.polished_body || '') + '</div>';
    h += '<div class="aiacts">' +
      (AI.applied
        ? '<button type="button" class="btn-line" data-ai-undo>원문으로 되돌리기</button>' +
          '<button type="button" class="btn-line" data-ai-close>닫기</button>'
        : '<button type="button" class="btn-line" data-ai-close>원문 유지</button>' +
          '<button type="button" class="btn-solid" data-ai-apply>적용하기</button>') +
      '</div></div>';

    var sim = Array.isArray(d.similar_tickets) ? d.similar_tickets : [];
    if (sim.length) {
      h += '<div class="aidup"><div class="dh">' +
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ' +
        'stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/></svg>' +
        '<b>비슷한 민원이 이미 있어요</b></div>' +
        '<p class="ds">공감 +1 로 함께 힘을 보탤 수 있어요 · 새로 접수해도 괜찮아요</p>';
      sim.forEach(function (s) {
        var row = AI.byNo[s.ticket_no];
        h += '<div class="dupitem"><div class="dt"><div class="n">' + U.esc(s.title || s.ticket_no) + '</div>' +
          '<div class="m">' + (row ? '공감 ' + (row.votes_count || 0) + ' · ' : '') + U.esc(s.ticket_no) +
          (s.reason ? ' · ' + U.esc(s.reason) : '') + '</div></div>' +
          (row ? '<button type="button" class="plus" data-vote="' + U.esc(row.id) + '">' +
            '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" ' +
            'stroke-linecap="round"><path d="M12 6v12M6 12h12"/></svg>나도 +1</button>' : '') +
          '</div>';
      });
      h += '</div>';
    }
    box.innerHTML = h;
    U.$$('[data-vote]', box).forEach(function (b) {
      b.addEventListener('click', function () { onVote(b.getAttribute('data-vote'), b); });
    });
  }

  function runAI() {
    var bodyEl = U.$('#f-body'), titleEl = U.$('#f-title');
    if (!bodyEl || !titleEl) return;
    var body = (bodyEl.value || '').trim();
    if (body.length < 5) {
      U.toast('먼저 민원 내용을 5자 이상 적어 주세요', 2600);
      try { bodyEl.focus(); } catch (e) {}
      return;
    }
    if (AI.busy) return;
    aiBusy(true);
    aiReset();
    aiCardLoad();

    // 진행 중인 기존 민원의 번호·분야·제목만 보낸다(동·호수·작성자 정보 없음)
    A.listPublic({ status: 'open', limit: 40, offset: 0 }).catch(function () { return []; }).then(function (rows) {
      AI.byNo = {};
      var ex = [];
      (rows || []).forEach(function (r) {
        if (!r || !r.ticket_no || !r.title) return;
        AI.byNo[r.ticket_no] = r;
        ex.push({ ticket_no: r.ticket_no, title: r.title, category: r.category || '기타' });
      });
      return A.aiAssist({
        mode: 'resident_assist',
        body: A.maskPII(body),
        title: A.maskPII((titleEl.value || '').trim()),
        category: S.form.cat || '',
        existing_complaints: ex.slice(0, 40)
      });
    }).then(function (res) {
      aiBusy(false);
      if (!res || !res.ok) {
        AI.err = (res && res.message) || 'AI 에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
        aiRender();
        return;
      }
      AI.data = res.data;
      AI.origin = { cat: S.form.cat, title: titleEl.value, body: bodyEl.value };
      AI.applied = false;
      aiRender();
    }).catch(function () {
      aiBusy(false);
      AI.err = 'AI 에 연결하지 못했어요. 네트워크를 확인해 주세요.';
      aiRender();
    });
  }

  function aiApply() {
    var d = AI.data;
    if (!d) return;
    var t = U.$('#f-title'), b = U.$('#f-body');
    if (!AI.origin) AI.origin = { cat: S.form.cat, title: t.value, body: b.value };
    if (d.category && C.CATEGORIES.indexOf(d.category) !== -1) S.form.cat = d.category;
    if (d.title) { t.value = d.title.slice(0, 40); t.classList.remove('err'); }
    if (d.polished_body) { b.value = d.polished_body.slice(0, 500); b.classList.remove('err'); }
    renderCats();
    aiFixCounters();
    AI.applied = true;
    aiRender();
    checkDup();
    U.toast('AI 제안을 적용했어요 · 언제든 되돌릴 수 있어요', 2600);
  }

  function aiUndo() {
    var o = AI.origin;
    if (!o) return;
    S.form.cat = o.cat || '';
    U.$('#f-title').value = o.title || '';
    U.$('#f-body').value = o.body || '';
    renderCats();
    aiFixCounters();
    AI.applied = false;
    aiRender();
    checkDup();
    U.toast('원문으로 되돌렸어요', 2200);
  }

  function bindAI() {
    var btn = U.$('#btn-ai');
    if (btn) btn.addEventListener('click', runAI);
    var box = U.$('#ai-box');
    if (!box) return;
    box.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('[data-ai-apply]')) { aiApply(); return; }
      if (t.closest('[data-ai-undo]')) { aiUndo(); return; }
      if (t.closest('[data-ai-close]')) { aiReset(); return; }
      if (t.closest('[data-ai-retry]')) { runAI(); return; }
    });
  }

  function successSheet(row, withoutPhotos) {
    var ticket = row && row.ticket_no ? row.ticket_no : '';
    var html = '<button class="x" data-close="1" aria-label="닫기">✕</button><div class="done-card">' +
      '<div class="ic"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg></div>' +
      '<h3>접수됐습니다</h3>' +
      (ticket ? '<div class="ticket">' + U.esc(ticket) + '</div>' : '') +
      '<p>' + (ticket ? '민원번호를 저장해 두시면 문의할 때 편해요.<br>' : '') +
      '칸소리 확인 후 관리사무소에 전달되고,<br>처리 상태와 회신은 「현황」에서 바로 볼 수 있어요.' +
      (withoutPhotos ? '<br><span style="color:#A37B6B">사진은 첨부되지 않았습니다.</span>' : '') + '</p>' +
      '</div><div class="sheet-acts">' +
      '<button type="button" class="btn-line" data-close="1">닫기</button>' +
      '<button type="button" class="btn-solid" data-act="goto-list">현황 보기</button></div>';
    // 이 모달을 어떻게 닫든(닫기·상단 ✕·배경 탭) 빈 작성 화면에 남지 않고 현황 첫 화면으로 넘어간다
    var el = sheet(html, { onClose: function () { showList(); loadList(true); } });
    var go = el.querySelector('[data-act="goto-list"]');
    if (go) go.addEventListener('click', function () { closeSheet(); showList(); loadList(true); });
  }

  // 민원번호가 늦게 발급되면, 방금 그린 성공 화면과 카드에 이어서 채운다
  function patchTicket(row) {
    if (!row || !row.ticket_no) return;
    var num = U.$('#list .card[data-id="' + row.id + '"] .num');
    if (num) num.textContent = row.ticket_no;
    var card = U.$('#modal-root .done-card');
    if (card && !card.querySelector('.ticket')) {
      var h3 = card.querySelector('h3');
      if (h3) h3.insertAdjacentHTML('afterend', '<div class="ticket">' + U.esc(row.ticket_no) + '</div>');
    }
  }

  function validate() {
    var errs = [];
    var dong = (U.$('#f-dong').value || '').trim();
    var ho = (U.$('#f-ho').value || '').trim();
    var title = (U.$('#f-title').value || '').trim();
    var body = (U.$('#f-body').value || '').trim();

    U.$('#f-dong').classList.toggle('err', !/^\d{1,3}$/.test(dong));
    U.$('#f-ho').classList.toggle('err', !/^\d{1,4}$/.test(ho));
    if (!/^\d{1,3}$/.test(dong)) errs.push('동을 숫자로 입력해 주세요');
    if (!/^\d{1,4}$/.test(ho)) errs.push('호를 숫자로 입력해 주세요');
    if (!S.form.cat) errs.push('분야를 선택해 주세요');
    if (title.length < 2) { U.$('#f-title').classList.add('err'); errs.push('제목을 입력해 주세요'); }
    else U.$('#f-title').classList.remove('err');
    if (body.length < 5) { U.$('#f-body').classList.add('err'); errs.push('내용을 5자 이상 적어 주세요'); }
    else U.$('#f-body').classList.remove('err');
    if (!S.form.consent) {
      U.$('#f-consent').classList.add('err');
      errs.push('개인정보 처리 안내에 동의해 주세요');
    }
    return { ok: errs.length === 0, errs: errs, dong: dong, ho: ho, title: title, body: body };
  }

  function doSubmit(skipPhotos) {
    var v = validate();
    if (!v.ok) { U.toast(v.errs[0], 2600); return; }
    if (S.form.busy) return;

    var photos = S.form.photos.filter(function (p) { return p.status === 'done' && p.url; });
    var failed = S.form.photos.filter(function (p) { return p.status === 'fail'; });
    if (!skipPhotos && failed.length) {
      var el = sheet('<h3>사진을 올리지 못했어요</h3><p class="sub">실패한 사진 ' + failed.length +
        '장이 있습니다. 사진을 뺀 상태로 접수하거나, 사진을 탭해 다시 시도해 주세요.</p>' +
        '<div class="sheet-acts"><button type="button" class="btn-line" data-close="1">사진 다시 시도</button>' +
        '<button type="button" class="btn-solid" data-act="skip">사진 빼고 접수</button></div>');
      var sk = el.querySelector('[data-act="skip"]');
      if (sk) sk.addEventListener('click', function () { closeSheet(); doSubmit(true); });
      return;
    }
    if (!skipPhotos && S.form.photos.some(function (p) { return p.status === 'uploading' || p.status === 'pending'; })) {
      U.toast('사진을 아직 저장하는 중이에요. 잠시만 기다려 주세요', 2600);
      return;
    }

    S.form.busy = true;
    var btn = U.$('#btn-submit');
    var label = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = '접수 중…';

    var id = U.uuid();
    var payload = {
      id: id,
      category: S.form.cat,
      location_type: S.form.loc,
      location_detail: null,
      title: v.title,
      content: v.body,
      photo_urls: photos.map(function (p) { return p.url; }),
      dong_ho_private: v.dong + '동 ' + v.ho + '호',
      status: 'received',
      source: 'web'
    };

    A.submit(payload).then(function (r) {
      if (r.ok || r.status === 201) return { ok: true };
      // 실패 응답이어도 실제로 저장됐을 수 있으니 확인한다
      return A.getTicket(id).then(function (row) {
        if (row) return { ok: true };
        return { ok: false, r: r };
      });
    }).then(function (res) {
      if (!res.ok) {
        var msg = '접수하지 못했어요';
        if (res.r && res.r.error === 'timeout') msg = '응답이 느려 접수하지 못했어요. 다시 시도해 주세요';
        else if (res.r && res.r.status === 401) msg = '접수 권한 오류가 발생했어요';
        throw new Error(msg);
      }
      K.addMyId(id);
      K.saveIdHo(v.dong, v.ho);
      // 민원번호 발급을 기다리지 않고, 접수된 카드를 목록 맨 위에 바로 그린다
      var optimistic = {
        id: id, ticket_no: null, source: 'web', category: payload.category,
        location_type: payload.location_type, location_detail: null,
        title: v.title, content: v.body, photo_urls: payload.photo_urls,
        status: 'received', public_reply: null, votes_count: 0,
        submitted_at: new Date().toISOString(), agenda_at: null, author_label: null,
        forwarded_at: null, completed_at: null
      };
      var shown = S.mode === 'all' && S.status === 'all' && S.sort === 'new' &&
        (S.category === 'all' || S.category === optimistic.category);
      if (shown) {
        S.rows.unshift(optimistic);
        S.offset = (S.offset || 0) + 1;
        renderRows(false);
      }
      var skipped = skipPhotos && S.form.photos.length > 0;
      resetForm(true);
      successSheet(optimistic, skipped);
      if (S.mode === 'mine') S.done = false;
      refresh(true);                                   // 목록·상단 KPI를 한 번에(스켈레톤 없이) 갱신
      A.ticketWithRetry(id).then(function (row) { patchTicket(row); });
    }).catch(function (err) {
      U.toast((err && err.message) || '접수하지 못했어요', 3000);
    }).then(function () {
      S.form.busy = false;
      btn.disabled = false;
      btn.innerHTML = label;
    });
  }

  function resetForm(keepId) {
    S.form.cat = '';
    S.form.loc = 'common';
    S.form.photos.forEach(function (p) { if (p.preview) { try { URL.revokeObjectURL(p.preview); } catch (e) {} } });
    S.form.photos = [];
    S.form.consent = false;
    U.$('#f-title').value = '';
    U.$('#f-body').value = '';
    U.$('#f-body').classList.remove('err');
    U.$('#f-title').classList.remove('err');
    U.$('#f-consent').classList.remove('err');
    U.$('#f-consent-box').classList.remove('on');
    U.$('#dup-box').innerHTML = '';
    aiReset();
    U.$('#f-title-cnt').textContent = '0 / 40자';
    U.$('#f-body-cnt').textContent = '0 / 500자';
    U.$('#form-step').textContent = '1분이면 끝나요';
    renderCats();
    renderLoc();
    renderPhotos();
    if (!keepId) { U.$('#f-dong').value = ''; U.$('#f-ho').value = ''; }
    updateIdTitle();
  }

  function bindForm() {
    var back = U.$('#btn-form-back');
    if (back) back.addEventListener('click', function () { showList(); });

    U.$('#f-dong').addEventListener('input', function () { updateIdTitle(); this.classList.remove('err'); });
    U.$('#f-ho').addEventListener('input', function () { updateIdTitle(); this.classList.remove('err'); });

    U.$$('#f-loc [data-loc]').forEach(function ( b) {
      b.addEventListener('click', function () {
        S.form.loc = b.getAttribute('data-loc');
        renderLoc();
      });
    });

    U.$('#f-title').addEventListener('input', function () { this.classList.remove('err'); checkDup(); });
    U.$('#f-body').addEventListener('input', function () { this.classList.remove('err'); });
    counter('#f-title', '#f-title-cnt', 40);
    counter('#f-body', '#f-body-cnt', 500);

    U.$('#btn-photo').addEventListener('click', function () { U.$('#f-file').click(); });
    U.$('#f-file').addEventListener('change', function () {
      addFiles(this.files);
      this.value = '';
    });

    U.$('#f-consent-box').addEventListener('click', function () {
      S.form.consent = !S.form.consent;
      this.classList.toggle('on', S.form.consent);
      U.$('#f-consent').classList.remove('err');
    });

    U.$('#btn-submit').addEventListener('click', function () { doSubmit(false); });
    bindAI();
  }

  /* ───────────── 탭/시작 ───────────── */
  function setTab(tab) {
    S.mode = tab === 'mine' ? 'mine' : 'all';
    U.$$('.tabbar .tab').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === (S.mode === 'mine' ? 'mine' : 'all'));
    });
    var foot = U.$('#list-foot');
    if (foot) foot.hidden = S.mode === 'mine';
    U.resetScroll();
    loadList(true);
    if (S.mode === 'all') updateKpi();
  }

  function init(opts) {
    opts = opts || {};
    renderFilters();
    renderCats();
    renderLoc();
    renderPhotos();
    bindListEvents();
    bindForm();
    counter('#f-title', '#f-title-cnt', 40);
    counter('#f-body', '#f-body-cnt', 500);

    // 상단 KPI 칸 = 상태 필터 바로가기
    var kpi = U.$('#kpi');
    if (kpi) kpi.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-kst]') : null;
      if (!b) return;
      var st = b.getAttribute('data-kst');
      if (S.status === st) return;
      S.status = st;
      renderFilters();
      loadList(true);
    });

    var more = U.$('#btn-more');
    if (more) more.addEventListener('click', function () { loadList(false); });

    var sort = U.$('#btn-sort');
    if (sort) sort.addEventListener('click', function () {
      S.sort = S.sort === 'votes' ? 'new' : 'votes';
      renderFilters();
      loadList(true);
    });

    U.$('#btn-new').addEventListener('click', function () { showForm(); });
    U.$$('.tabbar .tab').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.getAttribute('data-tab');
        if (t === 'form') { showForm(); return; }
        if (!S.views.list.hidden && ((t === 'mine' && S.mode === 'mine') || (t === 'all' && S.mode === 'all'))) {
          U.resetScroll();
          refresh(true);   // 같은 탭을 다시 눌러도 최신으로 맞춘다(앱을 오래 열어 둔 경우 대비)
          return;
        }
        showList();
        setTab(t);
      });
    });

    window.addEventListener('popstate', function () {
      if (S.views.form.hidden === false) {
        showList(false);
        return;
      }
      U.resetScroll();
    });

    // 홈 화면 앱으로 돌아온 순간 — 화면에 보이면 최신 목록·KPI로 맞춘다(15초 스로틀)
    var lastRefresh = Date.now();
    function resumeRefresh() {
      if (S.views.list.hidden || !S.views.admin.hidden) return;
      if (Date.now() - lastRefresh < 15000) return;
      lastRefresh = Date.now();
      refresh(true);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') resumeRefresh();
    });
    window.addEventListener('pageshow', function (e) { if (e.persisted) resumeRefresh(); });

    // iOS Safari: 입력 후 화면이 가로로 밀리거나 확대가 남는 현상을 되돌린다
    var guard = function () {
      if (window.scrollX !== 0) {
        try { window.scrollTo({ top: window.scrollY, left: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, window.scrollY); }
      }
    };
    window.addEventListener('focusout', function () { setTimeout(guard, 90); });
    window.addEventListener('orientationchange', function () { setTimeout(function () { U.resetScroll(); }, 250); });
    window.addEventListener('pageshow', function (e) { if (e.persisted) U.resetScroll(); });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function () {
        if (!window.visualViewport.scale || window.visualViewport.scale === 1) guard();
      });
    }

    updateKpi();
    if (!opts.skipLoad) {
      renderCached();
      loadList(true);
    }
  }

  K.ui = {
    init: init, showForm: showForm, showList: showList, loadList: loadList,
    updateKpi: updateKpi, refresh: refresh,
    sheet: sheet, closeSheet: closeSheet, toast: U.toast, lightbox: lightbox,
    cardHtml: cardHtml, detailSheet: detailSheet, state: S
  };
})();
