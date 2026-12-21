/* 칸소리 민원 창구 — admin.js (v: 20261221a)
   관리사무소/칸소리 임원 모드. 비밀번호는 Supabase RPC(admin_login)에서만 검증하고,
   발급된 세션 토큰은 sessionStorage 에만 둔다(탭을 닫으면 사라짐).
   v20261212e: 중복 민원 표시(대표 선택 시트)·중복/고유 통계·중복 필터.
   v20261212f: 통계 탭에 월별 누적 막대 그래프와 카테고리별 가로 막대 추가.
   v20261213a: '대화 분석' 상태 — 카톡 건은 상태 칸·의견 라벨·날짜 표기를 '대화'로 구분하고
               통계에서 처리중·완료와 섞지 않고 따로 센다.
   v20261213c: 상단 요약 칸(전체 접수·중복·고유 민원·처리중·완료·대화 분석)을 필터 버튼으로 만든다.
               칸을 누르면 그 칸의 상태·중복 기준으로 목록이 바뀌고, 아래 칸을 눌러도 요약 칸이 따라 켜진다.
   v20261213e: 요약 '처리중' 칸 = 미완료 전체(open·중복 제외) — 칸의 숫자(open_unique)와
               목록 총건수가 같아진다. 아래 '처리중' 칸(working)을 직접 누르면 그 칸만 켜진다.
   v20261213g: 카톡 등록(일괄등록) 기능·안내는 임원(staff) 전용 — 관리사무소(office) 화면에서는
               통계 하단 안내 카드도, '일괄등록' 탭·그 내용도 렌더링하지 않는다.
   v20261213h: (임원) 일괄등록 탭 — 카톡 .txt를 이 기기에서 파싱해 미리보기·수정 후 일괄 저장.
               (통계) 현황 다운로드 — 현재 조회 기준으로 엑셀(.xlsx)·11월 양식 PDF(미리보기·인쇄).
   v20261214a: 상태 변경·안건접수·일괄등록 뒤에 입주민 화면(목록·상단 KPI)을 미리 새로 고치고,
               '나가기'로 돌아올 때 항상 최신으로 맞춘다 — 예전에는 나갈 때 목록을 다시 읽지 않아
               상단 숫자와 목록이 서로 다른 시점에 멈춰 있었다.
   v20261214b: 관리 시트에 임원(staff) 전용 '민원 삭제' — 확인 시트(민원번호·제목)를 거쳐 삭제하고
               목록·요약·입주민 화면을 바로 맞춘다. 관리사무소(office) 화면에는 만들지 않는다.
   v20261214c: 삭제한 민원을 대표로 가리키던 다른 민원은 '중복' 표시를 즉시 푼다(서버에서 대표 연결 해제).
   v20261215a: 2단계 AI 회신 초안 — '관리소 회신' 칸 위 '✨ AI 회신 초안' 버튼. 지금 고른 상태
               (검토중/처리중/처리완료/처리불가) 기준으로 초안을 회신 칸에 채우기만 하고 자동 저장은 하지 않는다.
   v20261215c: 헤더 우측 '로그아웃' — 하단 로그아웃이 눈에 잘 띄지 않아 상단에도 둔다(로그인한 뒤에만 보임).
               동작은 하단과 같은 logout() 하나를 함께 쓴다.
   v20261221a: 안건접수 안내 문구의 명의를 「칸타빌 단체카톡방」으로 바꾼다(서버 RPC admin_promote_agenda 와 동일). */
(function () {
  var K = (window.KM = window.KM || {});
  var C = K.config, U = K.util, A = K.api;

  var ST = {
    token: '',
    role: '',
    tab: 'q',
    status: 'all',
    dup: 'all',
    sort: 'new',
    offset: 0,
    rows: [],
    total: 0,
    stats: null,
    loading: false,
    done: false
  };

  var DUP_ERR = {
    self_link: '같은 민원끼리는 묶을 수 없어요',
    cycle: '서로를 대표로 묶을 수 없어요',
    parent_not_found: '대표 민원을 찾지 못했어요',
    not_found: '민원을 찾지 못했어요',
    unauthorized: '로그인이 만료됐어요. 다시 인증해 주세요'
  };

  function el(id) { return U.$('#' + id); }

  function errMsg(code, extra) {
    if (code === 'bad_password') return '비밀번호가 맞지 않아요' + (extra != null ? ' (남은 시도 ' + extra + '회)' : '');
    if (code === 'locked') return '시도 횟수가 많아 10분간 잠겼어요. 잠시 후 다시 시도해 주세요';
    if (code === 'not_configured') return '아직 비밀번호가 설정되지 않았어요. 총무에게 문의해 주세요';
    if (code === 'bad_role') return '모드를 선택해 주세요';
    if (code === 'unauthorized') return '로그인이 만료됐어요. 다시 인증해 주세요';
    if (code === 'weak_password') return '새 비밀번호는 8자 이상으로 정해 주세요';
    return '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요';
  }

  function setView(name) {
    var v = K.state.views;
    v.list.hidden = name !== 'list';
    v.form.hidden = name !== 'form';
    v.admin.hidden = name !== 'admin';
    el('bottombar').hidden = name !== 'list';
    U.resetScroll();
  }

  function open() {
    setView('admin');
    el('btn-adm-exit').hidden = false;
    if (history.state && history.state.v === 'admin') {
      // already
    } else {
      try { history.pushState({ v: 'admin' }, '', location.pathname + '?admin'); } catch (e) {}
    }
    var token = K.session.get('km_adm_token') || '';
    var role = K.session.get('km_adm_role') || '';
    if (!token) { showLogin(); return; }
    A.admin.verify(token).then(function (r) {
      if (r.ok && r.data && r.data.ok) {
        ST.token = token; ST.role = r.data.role || role;
        showPanel();
      } else {
        K.session.del('km_adm_token'); K.session.del('km_adm_role');
        showLogin();
      }
    }).catch(function () { showLogin(); });
  }

  function close() {
    setView('list');
    try { history.pushState({ v: 'list' }, '', location.pathname); } catch (e) {}
    // 상태를 바꿔 놓고 나오면 입주민 화면이 그대로였다 — 돌아올 때 목록·상단 KPI를 함께 새로 고친다
    // (quiet: 보이던 목록을 스켈레톤으로 덮지 않고, 새 데이터가 오면 그때 바꾼다)
    if (K.ui && K.ui.refresh) K.ui.refresh(true);
    else if (!K.state.rows.length) K.ui.loadList(true);
  }

  // 입주민 화면(목록·상단 KPI)을 관리자 화면 뒤에서 미리 맞춰 둔다(연속 저장은 묶어서 한 번)
  var pubTimer = null;
  function refreshPublic() {
    if (!K.ui || !K.ui.refresh) return;
    clearTimeout(pubTimer);
    pubTimer = setTimeout(function () { K.ui.refresh(true); }, 300);
  }

  function showLogin() {
    el('adm-login').hidden = false;
    el('adm-panel').hidden = true;
    el('adm-title').textContent = '관리 모드';
    el('adm-sub').textContent = '관리사무소 · 칸소리 임원 전용';
    el('btn-adm-pw').hidden = true;
    el('btn-adm-logout').hidden = true;   // 로그인 전에는 상단 로그아웃이 의미가 없다
    var pw = el('adm-pw');
    if (pw) pw.value = '';
    setTimeout(function () { try { pw.focus(); } catch (e) {} }, 200);
  }

  function showPanel() {
    el('adm-login').hidden = true;
    el('adm-panel').hidden = false;
    el('btn-adm-pw').hidden = false;
    el('btn-adm-logout').hidden = false;
    el('adm-title').textContent = ST.role === 'staff' ? '칸소리 임원 모드' : '관리사무소 모드';
    el('adm-sub').textContent = ST.role === 'staff' ? '민원 처리 · 통계 · 카톡 일괄등록' : '민원 상태 변경과 회신 작성';
    el('adm-role-pill').textContent = C.ROLES[ST.role] || '관리자';
    el('adm-tab-b-btn').hidden = ST.role !== 'staff';
    // 카톡 등록(일괄등록)은 임원 전용 — 관리사무소는 탭 내용도 화면에 두지 않는다
    el('adm-tab-b').hidden = true;
    if (ST.role === 'office' && (ST.tab === 'b' || ST.status === C.ANALYSIS_STATUS)) {
      if (ST.tab === 'b') ST.tab = 'q';
      ST.status = 'all';
    }
    renderAdmFilters();   // 역할이 정해진 뒤 다시 그린다(임원만 '대화 분석' 칸이 붙는다)
    renderTabs();
    loadSummary();
    loadList(true);
  }

  function renderTabs() {
    U.$$('#adm-tabs [data-tab]').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === ST.tab);
    });
    el('adm-tab-q').hidden = ST.tab !== 'q';
    el('adm-tab-s').hidden = ST.tab !== 's';
    el('adm-tab-b').hidden = ST.role !== 'staff' || ST.tab !== 'b';
    if (ST.tab === 's') loadStats();
  }

  function statusTogs() {
    var items = [['all', '전체'], ['received', '접수'], ['reviewing', '검토중'], ['working', '처리중'],
      ['completed', '완료'], ['rejected', '불가']];
    // '대화 분석'은 임원 화면에서만 — 관리사무소는 실제 접수된 민원만 본다
    if (ST.role === 'staff') items.push([C.ANALYSIS_STATUS, '대화 분석']);
    // 상단 요약 '처리중' 칸(open) = 접수·검토중·처리중 셋을 함께 건 상태 → 옅은 '포함' 표시
    return items.map(function (it) {
      var on = ST.status === it[0];
      var part = !on && ST.status === 'open' && OPEN_SET.indexOf(it[0]) !== -1;
      return '<button type="button" class="tog' + (on ? ' on' : '') + (part ? ' part' : '') +
        '" data-ast="' + it[0] + '">' + it[1] + '</button>';
    }).join('');
  }

  function dupTogs() {
    var items = [['all', '전체'], ['dup', '중복만'], ['unique', '고유만']];
    return items.map(function (it) {
      return '<button type="button" class="tog dpf' + (ST.dup === it[0] ? ' on' : '') + '" data-adup="' + it[0] + '">' +
        it[1] + '</button>';
    }).join('');
  }

  function renderAdmFilters() {
    var wrap = el('adm-togs');
    if (wrap) {
      wrap.innerHTML = statusTogs();
      U.$$('[data-ast]', wrap).forEach(function (b) {
        b.addEventListener('click', function () {
          ST.status = b.getAttribute('data-ast');
          renderAdmFilters();
          loadList(true);
        });
      });
    }
    var dwrap = el('adm-dups');
    if (dwrap) {
      dwrap.innerHTML = dupTogs();
      U.$$('[data-adup]', dwrap).forEach(function (b) {
        b.addEventListener('click', function () {
          ST.dup = b.getAttribute('data-adup');
          renderAdmFilters();
          loadList(true);
        });
      });
    }
    var sort = el('adm-sort');
    if (sort) sort.childNodes[0].nodeValue = ST.sort === 'votes' ? '공감순' : '최신순';
    renderSummary();   // 아래 필터를 직접 눌러도 위 요약 칸의 활성 표시가 따라오게
  }

  /* ───── 중복 통계 요약 (민원 처리 탭 상단) ───── */
  function fmt(n) { return (n == null ? '–' : n); }

  // 요약 칸 하나 = 필터 상태 하나. 칸을 누르면 상태·중복 두 축을 이 값으로 맞춘다
  // (칸이 세는 수와 목록 총건수가 같아지도록: 상태별 칸은 중복 제외 기준).
  // '처리중' 칸의 상태 'open' 은 접수·검토중·처리중을 합한 미완료 전체다(admin_list_complaints 가 처리).
  var OPEN_SET = ['received', 'reviewing', 'working'];
  var SUM_CELLS = [
    { k: 'total', cls: '', label: '전체 접수', field: 'total', status: 'all', dup: 'all' },
    { k: 'dup', cls: 'dp', label: '중복', field: 'duplicates', status: 'all', dup: 'dup' },
    { k: 'uniq', cls: 'un', label: '고유 민원', field: 'uniques', status: 'all', dup: 'unique' },
    { k: 'open', cls: 'op', label: '처리중', field: 'open_unique', status: 'open', dup: 'unique' },
    { k: 'done', cls: 'dn', label: '완료', field: 'completed_unique', status: 'completed', dup: 'unique' },
    { k: 'talk', cls: 'tk', label: '대화 분석', field: 'analysis_unique', status: C.ANALYSIS_STATUS, dup: 'unique', staffOnly: true }
  ];

  function sumCell(k) {
    for (var i = 0; i < SUM_CELLS.length; i++) if (SUM_CELLS[i].k === k) return SUM_CELLS[i];
    return null;
  }

  // 칸의 활성 표시 — 아래 칸으로 하나씩 걸러도 그 축의 칸이 따라 켜진다.
  // ('처리중'·'완료'·'대화 분석'은 상태 축만 보고, '중복'·'고유 민원'은 상태가 전체일 때만)
  function sumOn(c) {
    if (c.k === 'dup' || c.k === 'uniq') return ST.status === 'all' && ST.dup === c.dup;
    if (c.k === 'total') return ST.status === 'all' && ST.dup === 'all';
    return ST.status === c.status;
  }

  function applySum(k) {
    var c = sumCell(k);
    if (!c) return;
    if (ST.status === c.status && ST.dup === c.dup) return;
    ST.status = c.status;
    ST.dup = c.dup;
    renderAdmFilters();
    loadList(true);
  }

  function loadSummary() {
    var box = el('adm-sum');
    if (!box || !ST.token) return;
    A.admin.stats(ST.token).then(function (r) {
      if (!r.ok || !r.data || r.data.ok === false) return;
      ST.stats = r.data;
      renderSummary();
    }).catch(function () {});
  }

  function renderSummary() {
    var box = el('adm-sum');
    var d = ST.stats;
    if (!box || !d) return;
    var isStaff = ST.role === 'staff';
    var cells = SUM_CELLS.filter(function (c) { return !c.staffOnly || isStaff; });
    // '대화 분석' 칸은 임원만 보므로, 관리사무소가 그 상태로 남아 있으면 요약에 켜질 칸이 없다
    box.innerHTML =
      '<div class="asum">' +
      cells.map(function (c) {
        var on = sumOn(c);
        return '<button type="button" class="as ' + c.cls + (on ? ' on' : '') + '" data-asum="' + c.k + '"' +
          ' aria-pressed="' + (on ? 'true' : 'false') + '">' +
          '<b>' + fmt(d[c.field]) + '</b><span>' + c.label + '</span></button>';
      }).join('') +
      '</div>' +
      '<p class="asum-n">칸을 누르면 그 기준으로 목록이 바뀝니다 · 상태별 칸은 <b>중복 제외(고유)</b> 기준' +
      (d.late ? ' · 확인 지연 <b>' + d.late + '건</b>' : '') + '</p>';
    box.hidden = false;
  }

  function dupRowHtml(r) {
    if (r.duplicate_of) {
      var label = r.dup_ticket_no ? r.dup_ticket_no : '대표 민원';
      var title = r.dup_title ? ' · ' + U.clip(r.dup_title, 18) : '';
      return '<div class="duprow on" data-duprow>' +
        '<span class="dupk">중복</span>' +
        '<span class="dupt" data-duptext>대표 ' + U.esc(label + title) + '</span>' +
        '<button type="button" class="dupbtn" data-dup-open>변경</button>' +
        '<button type="button" class="dupbtn x" data-dup-clear>해제</button></div>';
    }
    return '<div class="duprow" data-duprow>' +
      '<button type="button" class="dupbtn add" data-dup-open>중복 표시</button></div>';
  }

  function dupBadgeHtml(r) {
    return r.duplicate_of ? '<span class="badge b-dup" data-dupb>중복</span>' : '';
  }

  var SEG = [['reviewing', '검토중'], ['working', '처리중'], ['completed', '처리완료'], ['rejected', '처리불가']];
  var SEG_TALK = ['대화 분석', '대화 분석'];

  function adminCard(r) {
    var st = C.STATUS[r.status] || { label: r.status, cls: 'b-new' };
    var photos = Array.isArray(r.photo_urls) ? r.photo_urls : [];
    var talk = r.status === C.ANALYSIS_STATUS;
    var segs = talk ? SEG.concat([SEG_TALK]) : SEG;
    var loc = '';
    for (var i = 0; i < C.LOCATIONS.length; i++) if (C.LOCATIONS[i].k === r.location_type) loc = C.LOCATIONS[i].v;
    var h = '<article class="ocard' + (r.duplicate_of ? ' isdup' : '') + '" data-card="' + U.esc(r.id) + '">';
    h += '<div class="otop"><span class="badge ' + st.cls + '" data-badge>' + U.esc(st.label) + '</span>' +
      dupBadgeHtml(r) +
      '<span class="cat">' + U.esc(r.category || '') + '</span>' +
      '<span class="num">' + U.esc(r.ticket_no || '') + '</span></div>';
    h += '<h3>' + (r.late ? '<span class="late" aria-label="3일 이상 확인 지연" title="3일 넘게 확인·답변이 없어요">!</span>' : '') +
      U.esc(r.title) + '</h3>';
    if (r.content) h += '<p class="body">' + U.esc(r.content) + '</p>';
    h += '<div class="ometa">' +
      (r.dong_ho_private ? '<b>' + U.esc(r.dong_ho_private) + '</b> · ' : '') +
      U.esc(loc) + ' · 공감 ' + (r.votes_count || 0) + ' · ' + U.esc(U.mmdd(r.agenda_at || r.submitted_at)) +
      (talk ? ' 대화' : ' 접수') +
      (r.source && r.source !== 'web' && !talk ? ' · ' + U.esc(r.source) : '') +
      '</div>';
    if (photos.length) {
      h += '<div class="ophotos">';
      photos.slice(0, 3).forEach(function (u) {
        h += '<img src="' + U.esc(u) + '" alt="첨부 사진" loading="lazy" decoding="async" data-img="' + U.esc(u) + '">';
      });
      h += '</div>';
    }
    h += '<div class="dupwrap">' + dupRowHtml(r) + '</div>';
    h += '<div class="seg4' + (segs.length > 4 ? ' five' : '') + '" data-seg>' + segs.map(function (s) {
      var on = r.status === s[0];
      var cls = s[0] === C.ANALYSIS_STATUS ? 'analysis' : s[0];
      return '<button type="button" class="s' + (on ? ' on ' + cls : '') + '" data-set="' + s[0] + '">' +
        s[1] + '</button>';
    }).join('') + '</div>';
    // v20261215a: 2단계 AI 회신 초안 — 고른 상태 기준으로 회신 칸을 채워 주기만 한다(저장은 담당자 몫).
    // 카톡 '대화 분석' 건의 글칸은 회신이 아니라 논의 상세라 버튼을 두지 않는다.
    if (!talk) {
      h += '<div class="aireply"><button type="button" class="ai-btn sm" data-ai-reply>' +
        '<span class="spk" aria-hidden="true">✨</span>' +
        '<span class="t"><b>AI 회신 초안</b><span class="s">위에서 고른 상태에 맞춰 씁니다</span></span></button></div>';
    }
    h += '<div class="memolabel">' + (talk ? '논의 상세' : '관리소 회신') +
      ' <span class="auto">입주민에게 그대로 공개</span></div>' +
      '<textarea class="memo" data-reply maxlength="500" placeholder="예) 센서 부품 발주 완료, 12/14 교체 예정">' +
      U.esc(r.public_reply || '') + '</textarea>' +
      (talk ? '' : '<div class="ainote" data-ai-note hidden></div>');
    h += '<div class="memolabel">내부 메모 <span class="auto">입주민에게 보이지 않음</span></div>' +
      '<textarea class="memo private" data-memo maxlength="1000" placeholder="담당자·일정 등 내부 공유용">' +
      U.esc(r.office_memo || '') + '</textarea>';
    h += '<button type="button" class="osave" data-save>저장 <span>(입주민 화면 즉시 반영)</span></button>';
    h += '</article>';
    return h;
  }

  function renderRows(append, rows) {
    var list = el('adm-list');
    var data = rows || ST.rows;
    var html = data.map(adminCard).join('');
    var fresh = list;   // 새로 그린 카드만 이벤트를 붙인다(더 보기 때 기존 카드에 중복 바인딩 방지)
    if (append) {
      var from = list.children.length;
      list.insertAdjacentHTML('beforeend', html);
      fresh = Array.prototype.slice.call(list.children, from);
    } else {
      list.innerHTML = html;
    }
    var roots = Array.isArray(fresh) ? fresh : [fresh];
    roots.forEach(function (root) {
      U.$$('img[data-img]', root).forEach(function (img) {
        img.addEventListener('click', function () { K.ui.lightbox(img.getAttribute('data-img')); });
      });
      U.$$('[data-save]', root).forEach(function (b) {
        b.addEventListener('click', function () {
          var card = b.closest('[data-card]');
          if (card) save(card, b);
        });
      });
      U.$$('[data-seg]', root).forEach(function (seg) {
        U.$$('[data-set]', seg).forEach(function (s) {
          s.addEventListener('click', function () {
            U.$$('[data-set]', seg).forEach(function (x) {
              x.classList.remove('on', 'reviewing', 'working', 'completed', 'rejected', 'analysis');
            });
            s.classList.add('on', s.getAttribute('data-set'));
          });
        });
      });
      U.$$('[data-ai-reply]', root).forEach(function (b) {
        b.addEventListener('click', function () {
          var card = b.closest('[data-card]');
          if (card) aiReply(card, b);
        });
      });
      bindDup(root);
    });
    var empty = el('adm-empty');
    if (empty) {
      empty.hidden = ST.rows.length > 0 || ST.loading;
      if (!ST.rows.length && !ST.loading) {
        empty.innerHTML = '<b>민원이 없어요</b>접수된 민원이 이 화면에 표시됩니다.';
      }
    }
  }

  function loadList(reset) {
    if (!ST.token) return;
    if (ST.loading) return;
    if (reset) { ST.offset = 0; ST.rows = []; ST.done = false; }
    if (ST.done && !reset) return;
    ST.loading = true;
    var more = el('adm-more');
    var btn = el('adm-more-btn');
    var list = el('adm-list');
    if (reset) {
      if (list) list.innerHTML = '<div class="skel-card"></div><div class="skel-card"></div>';
      if (more) more.hidden = true;
      el('adm-count').textContent = '불러오는 중…';
    } else if (btn) { btn.disabled = true; btn.textContent = '불러오는 중…'; }

    A.admin.list(ST.token, {
      status: ST.status, sort: ST.sort, dup: ST.dup, limit: 30, offset: ST.offset
    }).then(function (r) {
      ST.loading = false;
      if (!r.ok || !r.data) throw r;
      if (r.data.ok === false) {
        if (r.data.error === 'unauthorized') { K.session.del('km_adm_token'); showLogin(); U.toast(errMsg('unauthorized')); return; }
        throw r;
      }
      var rows = r.data.rows || [];
      ST.total = r.data.total || 0;
      ST.rows = reset ? rows : ST.rows.concat(rows);
      ST.offset += rows.length;
      ST.done = rows.length < 30;
      renderRows(!reset, rows);
      updateCounts();
      if (more) more.hidden = ST.done || !ST.rows.length;
      if (btn) { btn.disabled = false; btn.textContent = '더 보기'; }
    }).catch(function () {
      ST.loading = false;
      if (reset && list) list.innerHTML = '';
      el('adm-count').textContent = '목록을 불러오지 못했어요';
      el('adm-count2').textContent = '네트워크를 확인하고 다시 시도해 주세요';
      U.toast('목록을 불러오지 못했어요');
      if (btn) { btn.disabled = false; btn.textContent = '다시 시도'; }
    });
  }

  // 목록 건수 줄 — 목록을 새로 읽을 때와 카드를 지웠을 때 같이 쓴다
  function updateCounts() {
    var noReply = ST.rows.filter(function (x) {
      return !x.public_reply && x.status !== 'completed' && x.status !== 'rejected' &&
        x.status !== C.ANALYSIS_STATUS;
    }).length;
    var dupNote = ST.dup === 'dup' ? '중복만 ' : ST.dup === 'unique' ? '고유만 ' : '';
    el('adm-count').textContent = dupNote + '전체 ' + ST.total + '건 · 불러온 ' + ST.rows.length + '건';
    el('adm-count2').textContent = '회신 대기 ' + noReply + '건 · 저장하면 입주민 화면에 바로 반영됩니다';
  }

  function save(card, btn) {
    var id = card.getAttribute('data-card');
    var seg = card.querySelector('[data-seg] .on');
    var status = seg ? seg.getAttribute('data-set') : null;
    var reply = card.querySelector('[data-reply]').value;
    var memo = card.querySelector('[data-memo]').value;
    btn.disabled = true;
    var label = btn.innerHTML;
    btn.textContent = '저장 중…';
    A.admin.update(ST.token, id, status, reply, memo).then(function (r) {
      btn.disabled = false;
      if (r.ok && r.data && r.data.ok) {
        var row = r.data.row || {};
        var st = C.STATUS[row.status] || { label: row.status, cls: 'b-new' };
        var badge = card.querySelector('[data-badge]');
        if (badge) { badge.className = 'badge ' + st.cls; badge.textContent = st.label; }
        ST.rows.forEach(function (x) {
          if (x.id === id) {
            x.status = row.status; x.public_reply = row.public_reply; x.office_memo = row.office_memo;
            x.forwarded_at = row.forwarded_at; x.completed_at = row.completed_at;
          }
        });
        btn.classList.add('saved');
        btn.innerHTML = '저장됨 <span>(입주민 화면 반영 완료)</span>';
        refreshPublic();   // 뒤에 있는 입주민 목록·상단 KPI도 같이 맞춰 둔다
        setTimeout(function () {
          btn.classList.remove('saved');
          btn.innerHTML = label;
        }, 2200);
        U.toast('저장했어요. 입주민 화면에 반영됩니다');
      } else {
        btn.innerHTML = label;
        var code = (r.data && r.data.error) || 'error';
        if (code === 'unauthorized') { K.session.del('km_adm_token'); showLogin(); }
        U.toast(errMsg(code), 2600);
      }
    }).catch(function () {
      btn.disabled = false;
      btn.innerHTML = label;
      U.toast('저장하지 못했어요. 다시 시도해 주세요');
    });
  }

  /* ───── 2단계 AI 회신 초안 ─────────────────────────────────
     카드에서 지금 고른 상태(세그 버튼)를 기준으로 초안을 만들어 '관리소 회신' 칸에 채운다.
     저장은 절대 대신하지 않는다 — 담당자가 읽고 고친 뒤 「저장」을 눌러야 입주민에게 공개된다.
     AI 로 가는 값은 제목·본문·분야·상태뿐이고 동·호수·내부 메모는 보내지 않는다. */
  function aiReply(card, btn) {
    if (!ST.token) { showLogin(); return; }
    var id = card.getAttribute('data-card');
    var row = rowById(id);
    if (!row) return;
    var ta = card.querySelector('[data-reply]');
    if (!ta) return;
    var seg = card.querySelector('[data-seg] .on');
    var status = seg ? seg.getAttribute('data-set') : 'reviewing';
    var label = btn.innerHTML;
    var titleEl = btn.querySelector('.t b');
    btn.disabled = true;
    btn.classList.add('busy');
    if (titleEl) titleEl.textContent = 'AI가 쓰는 중…';

    A.aiAssist({
      mode: 'office_reply',
      title: row.title || '',
      body: row.content || '',
      category: row.category || '기타',
      status: status
    }).then(function (res) {
      btn.disabled = false;
      btn.classList.remove('busy');
      btn.innerHTML = label;
      if (!res || !res.ok) {
        U.toast((res && res.message) || 'AI 회신 초안을 만들지 못했어요', 3000);
        return;
      }
      var draft = ((res.data && res.data.reply_draft) || '').trim();
      if (!draft) { U.toast('초안이 비어 있어요. 다시 시도해 주세요', 2600); return; }

      function put() {
        ta.value = draft.slice(0, 500);
        ta.classList.add('ai-filled');
        setTimeout(function () { ta.classList.remove('ai-filled'); }, 1600);
        var note = card.querySelector('[data-ai-note]');
        if (note) {
          note.hidden = false;
          note.innerHTML = '<b>' + U.esc((C.STATUS[status] && C.STATUS[status].label) || status) +
            ' 상태로 쓴 초안</b> · 읽고 고친 뒤 <b>저장</b>을 눌러야 입주민에게 공개됩니다';
        }
        U.toast('AI 초안을 채웠어요 · 확인 후 저장해 주세요', 2800);
        try { ta.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
      }

      // 이미 써 둔 회신이 있으면 담당자 확인 없이 덮어쓰지 않는다
      if (ta.value.trim()) {
        var el = K.ui.sheet('<button class="x" data-close="1" aria-label="닫기">✕</button>' +
          '<h3>AI 초안으로 바꿀까요?</h3>' +
          '<p class="sub">지금 적어 둔 회신(' + ta.value.trim().length + '자)은 사라집니다. 저장 전이지만 되돌릴 수 없어요.</p>' +
          '<div class="sheet-acts"><button type="button" class="btn-line" data-close="1">그대로 두기</button>' +
          '<button type="button" class="btn-solid" data-ok>AI 초안으로</button></div>');
        var ok = U.$('[data-ok]', el);
        if (ok) ok.addEventListener('click', function () { K.ui.closeSheet(); put(); });
      } else {
        put();
      }
    }).catch(function () {
      btn.disabled = false;
      btn.classList.remove('busy');
      btn.innerHTML = label;
      U.toast('AI 회신 초안을 만들지 못했어요. 네트워크를 확인해 주세요', 2800);
    });
  }

  /* ───── 중복 지정 시트 (대표 민원 검색·선택) ───── */
  function openDupSheet(id) {
    if (!ST.token) { showLogin(); return; }
    var row = null;
    ST.rows.forEach(function (x) { if (x.id === id) row = x; });
    var html = '<button class="x" data-close="1" aria-label="닫기">✕</button>' +
      '<h3>대표 민원 선택</h3>' +
      '<p class="sub">' + (row && row.ticket_no ? '<b>' + U.esc(row.ticket_no) + '</b> ' : '') +
      '민원을 다른 민원의 <b>중복</b>으로 묶으면 임원·관리사무소 화면에 표시되고, 통계에서 고유 민원으로 세지 않습니다.</p>' +
      '<input class="inp" id="dup-q" placeholder="제목·민원번호로 찾기" autocomplete="off">' +
      '<div class="duplist" id="dup-list"><p class="empty" style="padding:16px 0">불러오는 중…</p></div>' +
      '<div class="sheet-acts"><button type="button" class="btn-line" data-close="1">닫기</button></div>';
    var sheet = K.ui.sheet(html);
    var q = U.$('#dup-q', sheet);
    var listEl = U.$('#dup-list', sheet);
    var timer = null;

    function render(cands) {
      var items = (cands || []).filter(function (c) { return c.id !== id; });
      if (!items.length) {
        listEl.innerHTML = '<p class="empty" style="padding:16px 0">' +
          (row && row.duplicate_of ? '다른 민원이 없어요' : '검색 결과가 없어요') + '</p>';
        return;
      }
      listEl.innerHTML = items.map(function (c) {
        var st = C.STATUS[c.status] || { label: c.status, cls: 'b-new' };
        return '<button type="button" class="ducand" data-pick="' + U.esc(c.id) + '">' +
          '<span class="dt"><span class="n">' + U.esc(c.title) + '</span>' +
          '<span class="m">' + U.esc(c.ticket_no || '') + ' · ' + U.esc(c.category || '') + ' · ' +
          U.esc(U.mmdd(c.submitted_at)) + ' · ' + U.esc(st.label) +
          (c.duplicate_of ? ' · 이미 중복' : '') + '</span></span>' +
          '<span class="pk">선택</span></button>';
      }).join('');
      U.$$('[data-pick]', listEl).forEach(function (b) {
        b.addEventListener('click', function () {
          var parentId = b.getAttribute('data-pick');
          U.$$('[data-pick]', listEl).forEach(function (x) { x.disabled = true; });
          b.querySelector('.pk').textContent = '저장 중…';
          var card = U.$('[data-card="' + id + '"]', el('adm-list'));
          setDup(card, parentId, b, function (ok) {
            if (ok) K.ui.closeSheet();
            else {
              U.$$('[data-pick]', listEl).forEach(function (x) { x.disabled = false; });
              b.querySelector('.pk').textContent = '선택';
            }
          });
        });
      });
    }

    function search() {
      var text = (q.value || '').replace(/[,()*%]/g, ' ').trim();
      A.admin.list(ST.token, { q: text || null, sort: 'new', limit: 20, offset: 0 }).then(function (r) {
        if (!r.ok || !r.data || r.data.ok === false) {
          if (r.data && r.data.error === 'unauthorized') { K.session.del('km_adm_token'); K.ui.closeSheet(); showLogin(); }
          listEl.innerHTML = '<p class="empty" style="padding:16px 0">목록을 불러오지 못했어요</p>';
          return;
        }
        render(r.data.rows || []);
      }).catch(function () {
        listEl.innerHTML = '<p class="empty" style="padding:16px 0">목록을 불러오지 못했어요</p>';
      });
    }

    if (q) {
      q.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(search, 420);
      });
    }
    search();
  }

  /* 중복 표시/해제 — 성공하면 카드만 다시 그려 편집 중인 회신·내부메모는 건드리지 않는다 */
  function setDup(card, parentId, btn, done) {
    if (!card) return;
    var id = card.getAttribute('data-card');
    var label = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '저장 중…'; }
    A.admin.setDuplicate(ST.token, id, parentId).then(function (r) {
      if (btn) { btn.disabled = false; btn.textContent = label; }
      var d = r.data || {};
      if (r.ok && d.ok) {
        var row = d.row || {};
        ST.rows.forEach(function (x) {
          if (x.id === id) {
            x.duplicate_of = row.duplicate_of || null;
            x.dup_ticket_no = row.dup_ticket_no || null;
            x.dup_title = row.dup_title || null;
          }
        });
        patchDup(card, row);
        U.toast(parentId ? '중복으로 표시했어요' : '중복 표시를 해제했어요');
        loadSummary();
        if (done) done(true);
        return;
      }
      if (d.error === 'unauthorized') { K.session.del('km_adm_token'); showLogin(); }
      U.toast(DUP_ERR[d.error] || '중복 표시를 저장하지 못했어요', 2600);
      if (done) done(false);
    }).catch(function () {
      if (btn) { btn.disabled = false; btn.textContent = label; }
      U.toast('중복 표시를 저장하지 못했어요. 다시 시도해 주세요', 2600);
      if (done) done(false);
    });
  }

  function patchDup(card, row) {
    var old = card.querySelector('[data-duprow]');
    if (old) {
      var wrap = document.createElement('div');
      wrap.innerHTML = dupRowHtml(row);
      var fresh = wrap.firstChild;
      old.parentNode.replaceChild(fresh, old);
    }
    var b = card.querySelector('[data-dupb]');
    if (row.duplicate_of) {
      if (!b) {
        var head = card.querySelector('.otop');
        var badge = card.querySelector('[data-badge]');
        if (head && badge) {
          badge.insertAdjacentHTML('afterend', '<span class="badge b-dup" data-dupb>중복</span>');
        }
      }
      card.classList.add('isdup');
    } else {
      if (b) b.remove();
      card.classList.remove('isdup');
    }
    bindDup(card);
  }

  function bindDup(root) {
    var roots = Array.isArray(root) ? root : [root];
    roots.forEach(function (scope) {
      U.$$('[data-dup-open]', scope).forEach(function (b) {
        b.addEventListener('click', function () {
          var card = b.closest('[data-card]');
          if (card) openDupSheet(card.getAttribute('data-card'));
        });
      });
      U.$$('[data-dup-clear]', scope).forEach(function (b) {
        b.addEventListener('click', function () {
          var card = b.closest('[data-card]');
          if (card) setDup(card, null, b);
        });
      });
    });
  }

  /* ───── 관리 시트 — 카드를 누르면 열리는 상세(임원은 여기서 '안건접수') ───── */
  function rowById(id) {
    var row = null;
    ST.rows.forEach(function (x) { if (x.id === id) row = x; });
    return row;
  }

  function openManageSheet(id) {
    var r = rowById(id);
    if (!r) return;
    var st = C.STATUS[r.status] || { label: r.status, cls: 'b-new' };
    var talk = r.status === C.ANALYSIS_STATUS;
    var canPromote = talk && ST.role === 'staff';
    // 민원 삭제는 칸소리 임원(staff) 전용 — 관리사무소(office)·입주민 화면에는 만들지 않는다
    var canDelete = ST.role === 'staff';
    var photos = Array.isArray(r.photo_urls) ? r.photo_urls : [];
    var h = '<button class="x" data-close="1" aria-label="닫기">✕</button>' +
      '<div class="dtop"><span class="badge ' + st.cls + '">' + U.esc(st.label) + '</span>' +
      (r.author_label ? '<span class="who">' + U.esc(r.author_label) + '</span>' : '') +
      '<span class="dcat">' + U.esc(r.category || '') +
      (r.location_type && r.location_type !== 'common' ?
        ' · ' + U.esc((C.LOCATIONS.filter(function (x) { return x.k === r.location_type; })[0] || {}).v || '') : '') +
      '</span>' + (r.ticket_no ? '<span class="dnum">' + U.esc(r.ticket_no) + '</span>' : '') + '</div>' +
      '<h3 class="dtitle">' + U.esc(r.title) + '</h3>' +
      '<div class="dmeta"><span>' + U.esc(U.mmdd(r.agenda_at || r.submitted_at)) + (talk ? ' 대화' : ' 접수') + '</span>' +
      (r.agenda_at && U.mmdd(r.agenda_at) !== U.mmdd(r.submitted_at)
        ? '<span class="sub2">카톡 최초 제기 ' + U.esc(U.mmdd(r.submitted_at)) + '</span>' : '') +
      (r.dong_ho_private ? '<span class="sub2">' + U.esc(r.dong_ho_private) + '</span>' : '') + '</div>' +
      (r.late ? '<div class="dlate"><b>3일 지연</b> 마지막 확인·답변 후 3일이 넘었어요</div>' : '');
    if (r.content) h += '<p class="dbody">' + U.esc(r.content) + '</p>';
    if (photos.length) {
      h += '<div class="dphotos">';
      photos.slice(0, 3).forEach(function (u) {
        h += '<img src="' + U.esc(u) + '" alt="첨부 사진" loading="lazy" decoding="async" data-dimg="' + U.esc(u) + '">';
      });
      h += '</div>';
    }
    if (r.public_reply) {
      h += '<div class="dsect' + (talk ? ' talk' : '') + '"><div class="dh">' + (talk ? '논의 상세' : '관리사무소 의견') +
        '</div><p>' + U.esc(r.public_reply) + '</p></div>';
    }
    if (r.office_memo) {
      h += '<div class="dsect memo"><div class="dh">내부 메모</div><p>' + U.esc(r.office_memo) + '</p></div>';
    }
    h += '<div class="sheet-acts"><button type="button" class="btn-line" data-close="1">닫기</button>' +
      (canPromote ? '<button type="button" class="btn-solid" data-promote="' + U.esc(r.id) + '">안건접수</button>' : '') +
      '</div>';
    if (canDelete) {
      h += '<button type="button" class="btn-danger delbtn" data-del="' + U.esc(r.id) + '">' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
        'stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/>' +
        '<path d="M6 7l1 12.2c.06.9.8 1.8 1.7 1.8h6.6c.9 0 1.64-.9 1.7-1.8L18 7"/>' +
        '<path d="M9 7V4.8c0-.5.4-.8.9-.8h4.2c.5 0 .9.3.9.8V7"/></svg>' +
        '민원 삭제</button>' +
        '<p class="dnote delnote">삭제는 되돌릴 수 없어요. 공감·처리 기록·첨부 사진도 함께 지워집니다.</p>';
    }
    if (canPromote) {
      h += '<p class="dnote">안건접수하면 <b>접수</b> 상태로 바꿔 입주민 현황 맨 위에 「칸타빌 단체카톡방」 명의로 올립니다. ' +
        '공개 의견은 빈칸으로 시작하고, 지금까지의 카톡 논의는 내부 메모로 옮겨 둡니다.</p>';
    }
    var el = K.ui.sheet(h);
    U.$$('[data-dimg]', el).forEach(function (img) {
      img.addEventListener('click', function () { K.ui.lightbox(img.getAttribute('data-dimg')); });
    });
    var pbtn = U.$('[data-promote]', el);
    if (pbtn) pbtn.addEventListener('click', function () { confirmPromote(pbtn.getAttribute('data-promote')); });
    var dbtn = U.$('[data-del]', el);
    if (dbtn) dbtn.addEventListener('click', function () { confirmDelete(dbtn.getAttribute('data-del')); });
  }

  /* ───── 민원 삭제 (임원 전용) — 확인 후 삭제 ───────────── */
  function confirmDelete(id) {
    var r = rowById(id);
    if (!r) return;
    if (ST.role !== 'staff') { U.toast('칸소리 임원 모드에서만 삭제할 수 있어요', 2600); return; }
    var el = K.ui.sheet('<button class="x" data-close="1" aria-label="닫기">✕</button>' +
      '<h3>민원을 삭제할까요?</h3>' +
      '<p class="sub">' + (r.ticket_no ? '<b>' + U.esc(r.ticket_no) + '</b> ' : '') +
      U.esc(r.title) + '<br>입주민 현황에서도 사라지며, <b>되돌릴 수 없습니다</b>.</p>' +
      '<div class="delinfo">공감 ' + (r.votes_count || 0) + '표 · 첨부 사진 ' +
      (Array.isArray(r.photo_urls) ? r.photo_urls.length : 0) + '장 · 처리 기록도 함께 지워집니다</div>' +
      '<div class="sheet-acts"><button type="button" class="btn-line" data-back="' + U.esc(r.id) + '">취소</button>' +
      '<button type="button" class="btn-danger" data-ok>삭제</button></div>');
    var back = U.$('[data-back]', el);
    if (back) back.addEventListener('click', function () { openManageSheet(back.getAttribute('data-back')); });
    var ok = U.$('[data-ok]', el);
    if (ok) ok.addEventListener('click', function () { removeComplaint(id, ok); });
  }

  function removeComplaint(id, btn) {
    if (!ST.token) { showLogin(); return; }
    var label = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = '삭제 중…';
    A.admin.remove(ST.token, id).then(function (r) {
      var d = r.data || {};
      if (r.ok && d.ok) {
        var del = d.deleted || {};
        K.ui.closeSheet();
        // 목록에서 즉시 빼고, 요약 칸·입주민 현황판도 바로 맞춘다
        ST.rows = ST.rows.filter(function (x) { return x.id !== id; });
        ST.total = Math.max(0, (ST.total || 0) - 1);
        ST.offset = Math.max(0, ST.offset - 1);
        // 지운 민원을 대표로 가리키던 행은 '중복' 표시를 풀어 둔다(서버에서 대표 연결을 해제하므로)
        // → 아래에서 목록을 다시 그리면 그 카드의 중복 줄·배지가 함께 사라진다
        if (del.unlinked_duplicates) {
          ST.rows.forEach(function (x) {
            if (x.duplicate_of === id) {
              x.duplicate_of = null; x.dup_ticket_no = null; x.dup_title = null;
            }
          });
        }
        renderRows(false, ST.rows);
        updateCounts();
        loadSummary();
        refreshPublic();
        U.toast((del.ticket_no ? del.ticket_no + ' ' : '') + '민원을 삭제했어요', 2800);
        if (!ST.rows.length && !ST.done) loadList(false);   // 지운 카드가 마지막이면 다음 장을 이어서
        return;
      }
      btn.disabled = false;
      btn.innerHTML = label;
      var code = d.error || 'error';
      if (code === 'unauthorized') { K.session.del('km_adm_token'); K.ui.closeSheet(); showLogin(); return; }
      if (code === 'forbidden') U.toast('칸소리 임원 모드에서만 삭제할 수 있어요', 2800);
      else if (code === 'not_found') { K.ui.closeSheet(); U.toast('이미 삭제됐거나 찾을 수 없는 민원이에요', 2800); loadList(true); loadSummary(); refreshPublic(); }
      else U.toast('삭제하지 못했어요. 다시 시도해 주세요', 2800);
    }).catch(function () {
      btn.disabled = false;
      btn.innerHTML = label;
      U.toast('삭제하지 못했어요. 네트워크를 확인해 주세요', 2800);
    });
  }

  function confirmPromote(id) {
    var r = rowById(id);
    if (!r) return;
    var el = K.ui.sheet('<button class="x" data-close="1" aria-label="닫기">✕</button>' +
      '<h3>안건으로 접수할까요?</h3>' +
      '<p class="sub">' + (r.ticket_no ? '<b>' + U.esc(r.ticket_no) + '</b> ' : '') +
      U.esc(r.title) + '<br>입주민 현황에 <b>「칸타빌 단체카톡방」 명의의 접수 안건</b>으로 올라갑니다. 공개 의견은 빈칸입니다.</p>' +
      '<div class="sheet-acts"><button type="button" class="btn-line" data-close="1">취소</button>' +
      '<button type="button" class="btn-solid" data-ok>안건접수</button></div>');
    var ok = U.$('[data-ok]', el);
    if (ok) ok.addEventListener('click', function () { promote(id, ok); });
  }

  function promote(id, btn) {
    if (!ST.token) { showLogin(); return; }
    var label = btn.textContent;
    btn.disabled = true;
    btn.textContent = '등록 중…';
    A.admin.promote(ST.token, id).then(function (r) {
      var d = r.data || {};
      if (r.ok && d.ok) {
        var row = d.row || {};
        ST.rows.forEach(function (x) {
          if (x.id === id) {
            x.status = row.status; x.public_reply = row.public_reply; x.office_memo = row.office_memo;
            x.agenda_at = row.agenda_at; x.author_label = row.author_label;
            x.dong_ho_private = row.dong_ho_private; x.completed_at = row.completed_at;
          }
        });
        K.ui.closeSheet();
        U.toast('안건으로 접수했어요 · 입주민 현황 맨 위에 올렸습니다', 2600);
        loadSummary();
        loadList(true);
        refreshPublic();
        return;
      }
      btn.disabled = false;
      btn.textContent = label;
      var code = d.error || 'error';
      if (code === 'unauthorized') { K.session.del('km_adm_token'); K.ui.closeSheet(); showLogin(); return; }
      if (code === 'forbidden') U.toast('칸소리 임원 모드에서만 안건접수할 수 있어요', 2600);
      else if (code === 'not_analysis') U.toast('이미 안건으로 접수됐거나 대화 분석 건이 아니에요', 2600);
      else U.toast('안건접수에 실패했어요. 다시 시도해 주세요', 2600);
    }).catch(function () {
      btn.disabled = false;
      btn.textContent = label;
      U.toast('안건접수에 실패했어요. 다시 시도해 주세요', 2600);
    });
  }

  /* ───── 통계 탭: 월별 누적 막대 + 카테고리별 가로 막대 (순수 CSS) ───── */
  var CHART = { mode: 'all', sel: '' };

  // 카테고리 5종 색 — [진한 톤(고유·막대), 옅은 톤(중복·트랙)] 남색 파스텔 팔레트
  var CAT_TONE = {
    '주차·차량': ['#55617A', '#D9DDE6'],
    '시설·승강기': ['#8E99AF', '#E2E6EC'],
    '청소·조경': ['#82978B', '#E1E7E3'],
    '보안·출입': ['#BB9F92', '#EDE3DE'],
    '기타': ['#B5B0A7', '#E8E4DE']
  };
  function tone(c) { return CAT_TONE[c] || ['#7C88A0', '#E5E8EE']; }

  function catVal(m, mode, cat) {
    var src = mode === 'unique' ? m.unique_by_category : m.by_category;
    var v = src && src[cat];
    return typeof v === 'number' ? v : (+v || 0);
  }

  // by_month 정규화 — by_month 가 없는 예전 응답이면 이번 달 한 칸으로 대체
  function monthsOf(d) {
    var arr = Array.isArray(d.by_month) ? d.by_month.slice() : [];
    if (!arr.length) {
      var ym = String(d.ym || '');
      if (!ym) return [];
      arr = [{
        ym: ym, year: +ym.slice(0, 4), month_no: +ym.slice(5), label: (+ym.slice(5)) + '월',
        total: d.month || 0, unique: d.month || 0, duplicates: 0,
        by_category: d.month_by_category || {}, unique_by_category: d.month_by_category || {}
      }];
    }
    return arr.map(function (m) {
      m.year = m.year || +String(m.ym).slice(0, 4);
      m.month_no = m.month_no || +String(m.ym).slice(5);
      return m;
    });
  }

  function monthSum(m, mode) {
    var t = 0;
    C.CATEGORIES.forEach(function (c) { t += catVal(m, mode, c); });
    return t;
  }

  function legendHtml() {
    return '<div class="mleg">' + C.CATEGORIES.map(function (c) {
      return '<span class="lg"><i style="background:' + tone(c)[0] + '"></i>' + U.esc(c) + '</span>';
    }).join('') + '</div>';
  }

  /* 월별 누적 막대 그래프 */
  function monthCard(d) {
    var months = monthsOf(d);
    if (!months.length) return '';
    var cats = C.CATEGORIES;
    var mode = CHART.mode;
    var peak = 0;
    months.forEach(function (m) { m._t = monthSum(m, mode); if (m._t > peak) peak = m._t; });
    if (peak < 1) peak = 1;

    var has = months.some(function (m) { return m.ym === CHART.sel; });
    if (!has) CHART.sel = months[months.length - 1].ym;
    var curYear = months[months.length - 1].year;

    var cols = months.map(function (m) {
      var segs = cats.map(function (c) {
        var v = catVal(m, mode, c);
        if (!v) return '';
        return '<i class="sg" style="height:' + (v / peak * 100).toFixed(2) + '%;background:' + tone(c)[0] + '"></i>';
      }).join('');
      var lab = (m.year !== curYear ? String(m.year).slice(2) + '.' : '') + m.month_no + '월';
      var on = CHART.sel === m.ym;
      return '<button type="button" class="mb' + (on ? ' on' : '') + '" data-mb="' + U.esc(m.ym) + '"' +
        ' aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + U.esc(lab + ' ' + m._t + '건') + '">' +
        '<span class="bn' + (m._t ? '' : ' off') + '">' + (m._t || '–') + '</span>' +
        '<span class="stack">' + segs + '</span>' +
        '<span class="bx">' + U.esc(lab) + '</span></button>';
    }).join('');

    var sel = null;
    months.forEach(function (m) { if (m.ym === CHART.sel) sel = m; });
    var det = '';
    if (sel) {
      var tAll = monthSum(sel, 'all'), tUn = monthSum(sel, 'unique');
      det = '<div class="mdt"><b>' + U.esc(sel.year + '년 ' + sel.month_no + '월') + '</b>' +
        '<span>전체 ' + tAll + '건</span><span>고유 ' + tUn + '건</span>' +
        '<span>중복 ' + Math.max(0, tAll - tUn) + '건</span></div>' +
        '<div class="mdc">' + cats.map(function (c) {
          return '<span class="mc"><i style="background:' + tone(c)[0] + '"></i>' + U.esc(c) +
            '<b>' + catVal(sel, mode, c) + '</b></span>';
        }).join('') + '</div>';
    }

    var first = months[0], last = months[months.length - 1];
    var range = first.year + '년 ' + first.month_no + '월 ~ ' +
      (first.year !== last.year ? last.year + '년 ' : '') + last.month_no + '월';

    return '<div class="acard" style="margin-top:9px"><div class="ahead"><div>' +
      '<h3>월별 민원 추이</h3><div class="sub">' + U.esc(range) + ' · 막대를 누르면 월별 상세</div></div>' +
      '<div class="mtog"><button type="button" class="' + (mode === 'all' ? 'on' : '') + '" data-mmode="all">전체</button>' +
      '<button type="button" class="' + (mode === 'unique' ? 'on' : '') + '" data-mmode="unique">고유</button></div></div>' +
      '<div class="mchart">' + cols + '</div>' +
      legendHtml() +
      '<div class="mdet">' + (det || '<p class="sub" style="margin:0">막대를 눌러 월별 상세를 확인하세요</p>') + '</div>' +
      '</div>';
  }

  /* 카테고리별 가로 막대 그래프 */
  function catCard(d) {
    var all = d.by_category || {}, uq = d.unique_by_category || {};
    var max = 1, tot = 0, dupN = 0;
    C.CATEGORIES.forEach(function (c) {
      var n = all[c] || 0, u = uq[c] || 0;
      tot += n; dupN += Math.max(0, n - u);
      if (n > max) max = n;
    });
    var rows = C.CATEGORIES.map(function (c) {
      var n = all[c] || 0, u = uq[c] || 0;
      var dp = Math.max(0, n - u);
      var pct = tot ? Math.round(n / tot * 100) : 0;
      var upct = n ? Math.round(u / n * 100) : 0;
      return '<div class="crow"><div class="crt"><span class="cd" style="background:' + tone(c)[0] + '"></span>' +
        '<span class="cn">' + U.esc(c) + '</span>' +
        '<span class="cv"><b>' + n + '</b>건<i>' + pct + '%</i></span></div>' +
        '<div class="ctrack"><span class="cfill" style="width:' + (n / max * 100).toFixed(1) + '%;background:' + tone(c)[1] + '">' +
        '<i style="width:' + upct + '%;background:' + tone(c)[0] + '"></i></span></div>' +
        (dp ? '<div class="cdup">중복 ' + dp + '건 · 고유 ' + u + '건</div>' : '') + '</div>';
    }).join('');
    return '<div class="acard" style="margin-top:9px"><h3>카테고리별</h3>' +
      '<div class="sub">전체 누적 ' + tot + '건 기준 · 비율은 전체 대비</div>' +
      '<div class="crows">' + rows + '</div>' +
      (dupN ? '<p class="cnote">옅은 부분이 중복입니다(굵은 부분 = 고유)</p>' : '') + '</div>';
  }

  function statsHtml(d) {
    var st = d.by_status || {};
    var stu = d.by_status_unique || {};
    var dupN = d.duplicates || 0, uniN = d.uniques == null ? 0 : d.uniques;
    function u(k) { return stu[k] || 0; }
    function all(k) { return st[k] || 0; }
    return '<div class="adm-stats">' +
      downloadCard() +
      '<div class="acard" style="margin-top:9px"><h3>전체 · 중복 · 고유</h3><div class="sub">전체 누적 · 중복 제외 기준</div>' +
      '<div class="stats-row">' +
      '<div class="stat"><div class="v">' + fmt(d.total) + '</div><div class="l">전체 접수</div></div>' +
      '<div class="stat dp"><div class="v">' + fmt(dupN) + '</div><div class="l">중복</div></div>' +
      '<div class="stat un"><div class="v">' + fmt(uniN) + '</div><div class="l">고유 민원</div></div>' +
      '</div>' +
      '<div class="stats-row">' +
      '<div class="stat"><div class="v">' + fmt(d.open_unique) + '<i>건</i></div><div class="l">처리중(고유)</div></div>' +
      '<div class="stat"><div class="v">' + fmt(d.completed_unique) + '<i>건</i></div><div class="l">완료(고유)</div></div>' +
      '</div></div>' +
      monthCard(d) +
      catCard(d) +
      '<div class="acard" style="margin-top:9px"><h3>이번 달 현황</h3><div class="sub">' + U.esc(d.ym) + ' · 누적 ' + d.total + '건</div>' +
      '<div class="stats-row">' +
      '<div class="stat"><div class="v">' + d.month + '<i>건</i></div><div class="l">이번 달 접수</div></div>' +
      '<div class="stat"><div class="v">' + (d.no_reply || 0) + '<i>건</i></div><div class="l">회신 대기</div></div>' +
      '<div class="stat"><div class="v">' + (d.avg_days == null ? '–' : d.avg_days + '<i>일</i>') + '</div><div class="l">평균 처리</div></div>' +
      '</div></div>' +
      '<div class="acard" style="margin-top:9px"><h3>상태별</h3><div class="sub">전체 / 고유(중복 제외)</div>' +
      '<div class="statlist">' +
      '<div class="drow"><span class="dl">접수</span><span class="dv">' + all('received') + '</span><span class="du">고유 ' + u('received') + '</span></div>' +
      '<div class="drow"><span class="dl">검토중</span><span class="dv">' + all('reviewing') + '</span><span class="du">고유 ' + u('reviewing') + '</span></div>' +
      '<div class="drow"><span class="dl">처리중</span><span class="dv">' + all('working') + '</span><span class="du">고유 ' + u('working') + '</span></div>' +
      '<div class="drow"><span class="dl">완료</span><span class="dv">' + all('completed') + '</span><span class="du">고유 ' + u('completed') + '</span></div>' +
      '<div class="drow"><span class="dl">처리불가</span><span class="dv">' + all('rejected') + '</span><span class="du">고유 ' + u('rejected') + '</span></div>' +
      (ST.role === 'staff' ? '<div class="drow talk"><span class="dl">대화 분석</span><span class="dv">' + all(C.ANALYSIS_STATUS) + '</span><span class="du">고유 ' + u(C.ANALYSIS_STATUS) + '</span></div>' : '') +
      '</div>' +
      (ST.role === 'staff'
        ? '<p class="cnote">대화 분석은 카톡 단체방 취합 건이라 처리중·완료에 넣지 않았습니다</p>' : '') + '</div>' +
      // 카톡 일괄등록 안내는 임원 화면에만 — 관리사무소 통계에는 넣지 않는다
      (ST.role === 'staff'
        ? '<div class="soon bulk-cta"><b>카톡 대화 일괄등록</b>' +
          '<p>카카오톡 대화 내보내기(.txt)를 올리면 민원 후보를 뽑아 검토한 뒤 한 번에 등록합니다.<br>개인 닉네임·동·호수는 읽는 즉시 지웁니다.</p>' +
          '<button type="button" class="linkbtn" data-gobulk>일괄등록 열기</button></div>' : '') +
      '</div>';
  }

  function renderStats(wrap, d) {
    wrap.innerHTML = statsHtml(d);
    U.$$('[data-mmode]', wrap).forEach(function (b) {
      b.addEventListener('click', function () {
        var m = b.getAttribute('data-mmode');
        if (m === CHART.mode) return;
        CHART.mode = m;
        renderStats(wrap, d);
      });
    });
    U.$$('[data-mb]', wrap).forEach(function (b) {
      b.addEventListener('click', function () {
        CHART.sel = b.getAttribute('data-mb');
        renderStats(wrap, d);
      });
    });
    U.$$('[data-dl]', wrap).forEach(function (b) {
      b.addEventListener('click', function () { download(b, b.getAttribute('data-dl')); });
    });
    U.$$('[data-gobulk]', wrap).forEach(function (b) {
      b.addEventListener('click', function () {
        ST.tab = 'b';
        renderTabs();
      });
    });
    syncDlScope();
  }

  function loadStats() {
    var wrap = el('adm-tab-s');
    if (!wrap) return;
    wrap.innerHTML = '<div class="adm-stats"><div class="acard"><h3>불러오는 중…</h3></div></div>';
    A.admin.stats(ST.token).then(function (r) {
      if (!r.ok || !r.data || r.data.ok === false) {
        if (r.data && r.data.error === 'unauthorized') { K.session.del('km_adm_token'); showLogin(); return; }
        wrap.innerHTML = '<div class="adm-stats"><div class="acard"><h3>통계를 불러오지 못했어요</h3></div></div>';
        return;
      }
      ST.stats = r.data;
      renderStats(wrap, r.data);
    }).catch(function () {
      wrap.innerHTML = '<div class="adm-stats"><div class="acard"><h3>통계를 불러오지 못했어요</h3></div></div>';
    });
  }

  /* ───── 현황 다운로드 (엑셀 · 11월 양식 PDF) ───────────────── */
  function scopeText() {
    var parts = [];
    parts.push(ST.status === 'all' ? '전체'
      : ST.status === 'open' ? '처리중(미완료)'
      : (C.STATUS[ST.status] && C.STATUS[ST.status].label) || ST.status);
    if (ST.dup === 'dup') parts.push('중복만');
    else if (ST.dup === 'unique') parts.push('중복 제외');
    if (ST.role === 'office') parts.push('대화 분석 제외');
    return parts.join(' · ');
  }

  function downloadCard() {
    return '<div class="acard dcard"><div class="dhead"><h3>현황 다운로드</h3>' +
      '<span class="dscope" id="dl-scope">' + U.esc(scopeText()) + '</span></div>' +
      '<div class="sub">현재 조회 기준으로 내려받습니다 · 동·호수는 파일에 넣지 않습니다</div>' +
      '<div class="dbtns">' +
      '<button type="button" data-dl="xlsx">' +
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5"/><path d="M9 12h6M9 16h6"/></svg>' +
      '엑셀 (.xlsx)</button>' +
      '<button type="button" data-dl="pdf">' +
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V3h12v6"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M8 17h8v4H8z"/></svg>' +
      'PDF (11월 양식)</button>' +
      '</div>' +
      '<p class="dnote">PDF는 미리보기를 확인한 뒤 인쇄·PDF 저장을 누르면 됩니다. 홈 화면 앱에서 인쇄가 막히면 사파리로 열어 주세요.</p>' +
      '</div>';
  }

  function syncDlScope() {
    var e = el('dl-scope');
    if (e) e.textContent = scopeText();
  }

  function saveBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    try { a.click(); } catch (e) { U.toast('파일을 저장하지 못했어요'); }
    setTimeout(function () {
      try { URL.revokeObjectURL(url); } catch (e) {}
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 6000);
  }

  function locText(r) {
    if (r.location_type === 'parking') return r.location_detail || '지하주차장';
    if (r.location_type === 'dong') return r.location_detail || '동·라인';
    return (r.location_detail && r.location_detail !== '단지 공통') ? r.location_detail : '단지 공통';
  }

  function saveXlsx(rows) {
    var d = new Date();
    var stamp = '' + d.getFullYear() + U.pad(d.getMonth() + 1) + U.pad(d.getDate());
    var columns = [
      { h: '순번', w: 6, n: true }, { h: '민원번호', w: 15 }, { h: '분야', w: 12 }, { h: '상태', w: 10 },
      { h: '제목', w: 28 }, { h: '위치', w: 12 }, { h: '내용', w: 46 }, { h: '회신', w: 36 }, { h: '접수일', w: 12 }
    ];
    var data = rows.map(function (r, i) {
      return [
        i + 1,
        r.ticket_no || '',
        r.category || '',
        (C.STATUS[r.status] && C.STATUS[r.status].label) || r.status || '',
        r.title || '',
        locText(r),
        r.content || '',
        r.public_reply || '',
        String(r.shown_at || r.submitted_at || '').slice(0, 10)
      ];
    });
    var blob = K.xlsx.build({ sheet: '민원 현황', columns: columns, rows: data });
    saveBlob(blob, '칸소리_민원현황_' + stamp + '.xlsx');
  }

  function download(btn, kind) {
    if (btn && btn.disabled) return;
    var label = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.textContent = '만드는 중…'; }
    A.admin.exportList(ST.token, { status: ST.status, dup: ST.dup }).then(function (r) {
      if (btn) { btn.disabled = false; btn.innerHTML = label; }
      var d = r.data || {};
      if (!r.ok || d.ok === false) {
        if (d.error === 'unauthorized') { K.session.del('km_adm_token'); showLogin(); return; }
        U.toast('현황을 불러오지 못했어요. 다시 시도해 주세요', 2600);
        return;
      }
      var rows = d.rows || [];
      if (!rows.length) { U.toast('내려받을 민원이 없어요', 2400); return; }
      if (d.total && d.total > rows.length) {
        U.toast('전체 ' + d.total + '건 중 최근 ' + rows.length + '건만 담았어요', 2600);
      }
      if (kind === 'xlsx') {
        saveXlsx(rows);
        U.toast(rows.length + '건을 엑셀로 만들었어요', 2400);
        return;
      }
      K.pdf.open({ rows: rows, scope: scopeText() + ' · ' + rows.length + '건' });
    }).catch(function () {
      if (btn) { btn.disabled = false; btn.innerHTML = label; }
      U.toast('현황을 불러오지 못했어요. 다시 시도해 주세요', 2600);
    });
  }

  /* ───── 카톡 일괄등록 (임원 전용) ───────────────────────────── */
  var BULK = { items: [], busy: false, hideDup: false, name: '', stats: null };

  function decodeText(buf) {
    var u8 = new Uint8Array(buf);
    var utf8 = new TextDecoder('utf-8').decode(u8);
    var bad = (utf8.match(/\uFFFD/g) || []).length;
    if (bad > Math.max(3, Math.floor(utf8.length * 0.002))) {
      try { return new TextDecoder('euc-kr').decode(u8); } catch (e) {}
    }
    return utf8;
  }

  function bulkMeta(html) {
    var box = el('bulk-meta');
    if (!box) return;
    box.hidden = !html;
    box.innerHTML = html || '';
  }

  function catOptions(cur) {
    return C.CATEGORIES.map(function (c) {
      return '<option value="' + U.esc(c) + '"' + (c === cur ? ' selected' : '') + '>' + U.esc(c) + '</option>';
    }).join('');
  }

  function locOptions(cur) {
    return C.LOCATIONS.map(function (l) {
      return '<option value="' + U.esc(l.k) + '"' + (l.k === cur ? ' selected' : '') + '>' + U.esc(l.v) + '</option>';
    }).join('');
  }

  function bulkItemHtml(it, i) {
    var d = new Date(it.submitted_at);
    var date = isNaN(d.getTime()) ? '' : U.pad(d.getMonth() + 1) + '/' + U.pad(d.getDate());
    return '<article class="bkitem' + (it.checked ? '' : ' off') + (it.existing ? ' isdup' : '') +
      (it.registered ? ' done' : '') + '" data-bi="' + i + '">' +
      '<div class="bkrow1">' +
      '<button type="button" class="bkchk' + (it.checked ? ' on' : '') + '" data-bchk="' + i + '" ' +
      'role="checkbox" aria-checked="' + (it.checked ? 'true' : 'false') + '" aria-label="이 항목 선택">✓</button>' +
      '<span class="bkcat">' + U.esc(it.category) + '</span>' +
      (it.existing ? '<span class="bkdup" title="기존에 등록된 민원: ' + U.esc(it.existing.title) + '">기존: ' +
        U.esc(U.clip(it.existing.title, 12)) + '</span>' : '') +
      (it.registered ? '<span class="bkdup ok">등록됨</span>' : '') +
      '<span class="bkdate">' + date + ' · ' + (it.mentions || 1) + '회</span>' +
      '</div>' +
      '<input class="bkin-title" data-bt="' + i + '" maxlength="60" value="' + U.esc(it.title) + '" aria-label="제목">' +
      '<textarea class="bkin-body" data-bb="' + i + '" maxlength="1000" rows="2" aria-label="내용">' + U.esc(it.content) + '</textarea>' +
      '<div class="bksel">' +
      '<select data-bc="' + i + '" aria-label="분야">' + catOptions(it.category) + '</select>' +
      '<select data-bl="' + i + '" aria-label="위치">' + locOptions(it.location_type) + '</select>' +
      '<input class="wide" data-bd="' + i + '" maxlength="30" value="' + U.esc(it.location_detail || '') + '" ' +
      'placeholder="상세 위치 (예: 203동, 정문)" aria-label="상세 위치">' +
      '</div></article>';
  }

  function bulkCount() {
    var box = el('bulk-count');
    if (!box) return;
    var n = BULK.items.length;
    var dup = BULK.items.filter(function (i) { return !!i.existing; }).length;
    var sel = BULK.items.filter(function (i) { return i.checked && !i.registered; }).length;
    box.innerHTML = '후보 <b>' + n + '건</b> · 기존 ' + dup + '건(체크 해제) · 선택 <b>' + sel + '건</b>';
    var toggle = el('bulk-dup-toggle');
    if (toggle) {
      toggle.hidden = !dup;
      toggle.textContent = BULK.hideDup ? '기존 등록 보기' : '기존 등록 숨기기';
      toggle.classList.toggle('on', BULK.hideDup);
    }
    var all = el('bulk-all');
    if (all) {
      all.checked = sel > 0 && sel === BULK.items.filter(function (i) { return !i.registered; }).length;
    }
  }

  function renderBulk() {
    var list = el('bulk-list');
    if (!list) return;
    list.innerHTML = BULK.items.map(bulkItemHtml).join('');
    list.classList.toggle('hide-dup', !!BULK.hideDup);
    var res = el('bulk-res');
    if (res) res.hidden = !BULK.items.length;
    var bar = el('bulk-bar');
    if (bar) bar.hidden = !BULK.items.length;
    bulkCount();
  }

  function onBulkFile(file) {
    if (!file) return;
    if (!/\.txt$/i.test(file.name) && !/text\/plain/.test(file.type)) {
      U.toast('.txt 파일을 골라 주세요', 2400);
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      U.toast('파일이 너무 커요 (20MB 이하)', 2400);
      return;
    }
    var pick = el('bulk-file-btn');
    if (pick) { pick.disabled = true; pick.textContent = '읽는 중…'; }
    bulkMeta('<b>' + U.esc(file.name) + '</b><br>이 기기에서 읽는 중입니다…');

    var fr = new FileReader();
    fr.onerror = function () {
      if (pick) { pick.disabled = false; pick.innerHTML = FILE_BTN; }
      bulkMeta('');
      U.toast('파일을 읽지 못했어요', 2400);
    };
    fr.onload = function () {
      var text = decodeText(fr.result);
      // 기존 민원(대화 분석 포함)과 제목을 대조하기 위해 공개 목록 전체를 받아 둔다
      A.req('/rest/v1/public_complaints?select=id,title,content,status,ticket_no&limit=1000').then(function (r) {
        return (r.ok && Array.isArray(r.data)) ? r.data : [];
      }).catch(function () { return []; }).then(function (rows) {
        var out;
        try {
          out = K.kakao.parse(text, rows);
        } catch (e) {
          if (pick) { pick.disabled = false; pick.innerHTML = FILE_BTN; }
          bulkMeta('');
          U.toast('대화 파일을 알아보지 못했어요. 카카오톡에서 내보낸 .txt인지 확인해 주세요', 3200);
          return;
        }
        BULK.name = file.name;
        BULK.items = out.items || [];
        BULK.stats = out.stats || null;
        if (pick) { pick.disabled = false; pick.innerHTML = FILE_BTN; }
        var st = BULK.stats || {};
        if (!st.messages) {
          bulkMeta('<b>' + U.esc(file.name) + '</b><br>카카오톡 대화 내보내기(.txt) 형식을 알아보지 못했어요. ' +
            '카카오톡 방 → 설정 → 대화 내보내기로 다시 저장한 파일을 골라 주세요.');
        } else {
          bulkMeta('<b>' + U.esc(file.name) + '</b><br>메시지 ' + (st.messages || 0) + '개 · 민원 언급 ' +
            (st.candidates || 0) + '건 → 후보 <b>' + (st.items || 0) + '건</b>' +
            (st.existing ? ' · 기존과 겹쳐 체크 해제 ' + st.existing + '건' : ''));
        }
        renderBulk();
        if (!BULK.items.length) {
          U.toast('민원으로 볼 만한 대화를 찾지 못했어요', 3000);
        }
      });
    };
    fr.readAsArrayBuffer(file);
  }

  var FILE_BTN = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/>' +
    '<path d="M4 16v3.2c0 .5.4.8.9.8h14.2c.5 0 .9-.3.9-.8V16"/></svg> .txt 파일 선택';

  function bulkSetAll(on) {
    BULK.items.forEach(function (it) { if (!it.registered) it.checked = !!on; });
    renderBulk();
  }

  function bulkRegister() {
    if (BULK.busy) return;
    var picked = BULK.items.filter(function (it) { return it.checked && !it.registered; });
    if (!picked.length) { U.toast('등록할 항목을 선택해 주세요', 2400); return; }
    for (var i = 0; i < picked.length; i++) {
      if (!String(picked[i].title || '').trim()) {
        U.toast('제목이 빈 항목이 있어요 (' + (i + 1) + '번째) — 제목을 채우거나 선택을 풀어 주세요', 3000);
        return;
      }
    }
    var btn = el('bulk-go');
    var label = btn ? btn.textContent : '';
    BULK.busy = true;
    if (btn) { btn.disabled = true; btn.textContent = '등록 중…'; }
    var payload = picked.map(function (it) {
      return {
        title: String(it.title).trim(),
        content: String(it.content || '').trim(),
        category: it.category,
        location_type: it.location_type,
        location_detail: it.location_detail || '',
        submitted_at: it.submitted_at
      };
    });

    A.admin.bulkImport(ST.token, payload).then(function (r) {
      BULK.busy = false;
      if (btn) { btn.disabled = false; btn.textContent = label; }
      var d = r.data || {};
      if (r.ok && d.ok) {
        var n = d.inserted || 0;
        var skip = d.skipped || 0;
        // 저장된 제목을 다시 받아, 실제로 들어간 건은 '등록됨', 건너뛴 건은 '기존'으로 표시한다
        A.req('/rest/v1/public_complaints?select=title&status=eq.' + encodeURIComponent(C.ANALYSIS_STATUS) + '&limit=1000')
          .then(function (rr) {
            var have = {};
            ((rr.ok && Array.isArray(rr.data)) ? rr.data : []).forEach(function (x) {
              have[String(x.title || '').trim().toLowerCase()] = 1;
            });
            picked.forEach(function (it) {
              it.checked = false;
              if (have[String(it.title).trim().toLowerCase()]) it.registered = true;
              else it.existing = it.existing || { title: '이미 등록된 민원', status: C.ANALYSIS_STATUS };
            });
            renderBulk();
          }).catch(function () {
            picked.forEach(function (it) { it.checked = false; it.registered = n > 0; });
            renderBulk();
          });
        U.toast(n + '건을 등록했어요' + (skip ? ' · 이미 있어 건너뛴 ' + skip + '건' : ''), 3000);
        if (n) {
          loadSummary();
          loadList(true);
          refreshPublic();
        }
        return;
      }
      var code = d.error || 'error';
      if (code === 'unauthorized') { K.session.del('km_adm_token'); showLogin(); return; }
      U.toast(code === 'forbidden' ? '칸소리 임원 모드에서만 일괄등록할 수 있어요'
        : code === 'too_many' ? '한 번에 200건까지만 등록할 수 있어요 · 나눠서 등록해 주세요'
        : '일괄등록에 실패했어요. 다시 시도해 주세요', 2800);
    }).catch(function () {
      BULK.busy = false;
      if (btn) { btn.disabled = false; btn.textContent = label; }
      U.toast('일괄등록에 실패했어요. 네트워크를 확인해 주세요', 2800);
    });
  }

  function bindBulk() {
    var file = el('bulk-file');
    var pick = el('bulk-file-btn');
    if (pick && file) {
      pick.addEventListener('click', function () { file.click(); });
      file.addEventListener('change', function () {
        var f = this.files && this.files[0];
        this.value = '';
        onBulkFile(f);
      });
    }
    var list = el('bulk-list');
    if (list) {
      list.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-bchk]') : null;
        if (!b) return;
        var i = parseInt(b.getAttribute('data-bchk'), 10);
        var it = BULK.items[i];
        if (!it || it.registered) return;
        it.checked = !it.checked;
        b.classList.toggle('on', it.checked);
        b.setAttribute('aria-checked', it.checked ? 'true' : 'false');
        var card = b.closest('.bkitem');
        if (card) card.classList.toggle('off', !it.checked);
        bulkCount();
      });
      var onEdit = function (e) {
        var t = e.target;
        if (!t || !t.getAttribute) return;
        var i, it;
        if (t.hasAttribute('data-bt')) {
          i = parseInt(t.getAttribute('data-bt'), 10); it = BULK.items[i];
          if (it) it.title = t.value;
        } else if (t.hasAttribute('data-bb')) {
          i = parseInt(t.getAttribute('data-bb'), 10); it = BULK.items[i];
          if (it) it.content = t.value;
        } else if (t.hasAttribute('data-bd')) {
          i = parseInt(t.getAttribute('data-bd'), 10); it = BULK.items[i];
          if (it) it.location_detail = t.value;
        } else if (t.hasAttribute('data-bc')) {
          i = parseInt(t.getAttribute('data-bc'), 10); it = BULK.items[i];
          if (it) it.category = t.value;
        } else if (t.hasAttribute('data-bl')) {
          i = parseInt(t.getAttribute('data-bl'), 10); it = BULK.items[i];
          if (it) it.location_type = t.value;
        }
      };
      list.addEventListener('input', onEdit);
      list.addEventListener('change', onEdit);
    }
    var all = el('bulk-all');
    if (all) all.addEventListener('change', function () { bulkSetAll(this.checked); });
    var go = el('bulk-go');
    if (go) go.addEventListener('click', bulkRegister);
    var dt = el('bulk-dup-toggle');
    if (dt) dt.addEventListener('click', function () {
      BULK.hideDup = !BULK.hideDup;
      if (list) list.classList.toggle('hide-dup', BULK.hideDup);
      bulkCount();
    });
  }

  function login(e) {
    if (e) e.preventDefault();
    var roleBtn = U.$('#adm-role .on');
    var role = roleBtn ? roleBtn.getAttribute('data-role') : 'office';
    var pw = el('adm-pw').value;
    var errEl = el('adm-err');
    var btn = el('adm-login-btn');
    if (!pw) { errEl.hidden = false; errEl.textContent = '비밀번호를 입력해 주세요'; return; }
    btn.disabled = true;
    var label = btn.textContent;
    btn.textContent = '확인 중…';
    errEl.hidden = true;
    A.admin.login(role, pw).then(function (r) {
      btn.disabled = false;
      btn.textContent = label;
      var d = r.data || {};
      if (r.ok && d.ok) {
        K.session.set('km_adm_token', d.token);
        K.session.set('km_adm_role', d.role);
        ST.token = d.token;
        ST.role = d.role;
        el('adm-pw').value = '';
        showPanel();
      } else {
        errEl.hidden = false;
        errEl.textContent = errMsg(d.error, d.fails_left);
        el('adm-pw').value = '';
      }
    }).catch(function () {
      btn.disabled = false;
      btn.textContent = label;
      errEl.hidden = false;
      errEl.textContent = '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요';
    });
  }

  /* 비밀번호 변경 — 평소에는 숨기고 헤더의 「비밀번호 변경」 버튼을 눌렀을 때만 시트로 열린다 */
  function openPwSheet() {
    if (!ST.token) { showLogin(); return; }
    var html = '<button class="x" data-close="1" aria-label="닫기">✕</button>' +
      '<h3>비밀번호 변경</h3>' +
      '<p class="sub">' + U.esc(C.ROLES[ST.role] || '관리자') + ' 비밀번호를 바꿉니다. 새 비밀번호는 8자 이상으로 정해 주세요.</p>' +
      '<label class="fl" for="pw-cur">현재 비밀번호</label>' +
      '<input class="inp" type="password" id="pw-cur" autocomplete="current-password" placeholder="현재 비밀번호">' +
      '<label class="fl" for="pw-new">새 비밀번호 <span class="hint">8자 이상</span></label>' +
      '<input class="inp" type="password" id="pw-new" autocomplete="new-password" placeholder="새 비밀번호">' +
      '<p class="err" id="pw-err" hidden></p>' +
      '<div class="sheet-acts">' +
      '<button type="button" class="btn-line" data-close="1">닫기</button>' +
      '<button type="button" class="btn-solid" id="pw-save">변경하기</button></div>';
    var sheet = K.ui.sheet(html);
    var save = U.$('#pw-save', sheet);
    if (save) save.addEventListener('click', changePw);
    U.$$('#pw-cur, #pw-new', sheet).forEach(function (inp) {
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (inp.id === 'pw-cur') { try { U.$('#pw-new', sheet).focus(); } catch (x) {} }
          else changePw();
        }
      });
    });
    setTimeout(function () { try { U.$('#pw-cur', sheet).focus(); } catch (e) {} }, 220);
  }

  function changePw() {
    var cur = el('pw-cur') ? el('pw-cur').value : '';
    var nw = el('pw-new') ? el('pw-new').value : '';
    var errEl = el('pw-err');
    function show(msg) {
      if (!errEl) { U.toast(msg); return; }
      errEl.hidden = false;
      errEl.textContent = msg;
    }
    if (!cur) { show('현재 비밀번호를 입력해 주세요'); return; }
    if (nw.length < 8) { show('새 비밀번호는 8자 이상으로 정해 주세요'); return; }
    if (cur === nw) { show('지금과 다른 비밀번호로 정해 주세요'); return; }
    if (errEl) errEl.hidden = true;
    var btn = el('pw-save');
    if (!btn) return;
    var label = btn.textContent;
    btn.disabled = true;
    btn.textContent = '바꾸는 중…';
    A.admin.changePw(ST.token, cur, nw).then(function (r) {
      btn.disabled = false;
      btn.textContent = label;
      var d = r.data || {};
      if (r.ok && d.ok) {
        K.ui.closeSheet();
        U.toast('비밀번호를 바꿨어요');
        return;
      }
      if (d.error === 'unauthorized') {
        K.session.del('km_adm_token');
        K.session.del('km_adm_role');
        ST.token = '';
        K.ui.closeSheet();
        showLogin();
        U.toast(errMsg('unauthorized'));
        return;
      }
      show(errMsg(d.error));
    }).catch(function () {
      btn.disabled = false;
      btn.textContent = label;
      show('서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요');
    });
  }

  function logout() {
    K.session.del('km_adm_token');
    K.session.del('km_adm_role');
    ST.token = ''; ST.role = ''; ST.rows = [];
    showLogin();
    U.toast('로그아웃했어요');
  }

  function init() {
    var loginForm = el('adm-login');
    if (loginForm) loginForm.addEventListener('submit', login);
    U.$$('#adm-role button').forEach(function (b) {
      b.addEventListener('click', function () {
        U.$$('#adm-role button').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        el('adm-err').hidden = true;
      });
    });
    U.$$('#adm-tabs [data-tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        ST.tab = b.getAttribute('data-tab');
        renderTabs();
      });
    });
    var exit = el('btn-adm-exit');
    if (exit) exit.addEventListener('click', close);
    var btnAdmin = el('btn-admin');
    if (btnAdmin) {
      btnAdmin.addEventListener('click', function (e) {
        e.preventDefault();
        open();
      });
    }
    el('adm-logout').addEventListener('click', logout);
    // v20261215c: 헤더 우측 로그아웃도 같은 동작(세션 삭제 → 인증 화면 + 안내 토스트)
    var topLogout = el('btn-adm-logout');
    if (topLogout) topLogout.addEventListener('click', logout);
    bindBulk();
    if (K.pdf && K.pdf.bind) K.pdf.bind();
    var dlq = el('adm-dl-quick');
    if (dlq) dlq.addEventListener('click', function () {
      ST.tab = 's';
      renderTabs();
    });
    var pwBtn = el('btn-adm-pw');
    if (pwBtn) pwBtn.addEventListener('click', openPwSheet);
    var more = el('adm-more-btn');
    if (more) more.addEventListener('click', function () { loadList(false); });
    // 카드를 누르면 관리 시트 — 카드 안의 입력·버튼·사진·중복 줄은 각자 동작을 그대로 둔다
    var admList = el('adm-list');
    if (admList) admList.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('button, textarea, input, img[data-img], [data-duprow]')) return;
      var card = t.closest('[data-card]');
      if (card) openManageSheet(card.getAttribute('data-card'));
    });
    var sort = el('adm-sort');
    if (sort) sort.addEventListener('click', function () {
      ST.sort = ST.sort === 'votes' ? 'new' : 'votes';
      renderAdmFilters();
      loadList(true);
    });
    // 상단 요약 칸 = 필터 바로가기 (칸은 통계를 불러올 때마다 다시 그리므로 위임으로 받는다)
    var sum = el('adm-sum');
    if (sum) sum.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-asum]') : null;
      if (b) applySum(b.getAttribute('data-asum'));
    });
    renderAdmFilters();
    window.addEventListener('popstate', function () {
      if (!el('view-admin').hidden) {
        setView('list');
        try { history.replaceState({ v: 'list' }, '', location.pathname); } catch (e) {}
      }
    });
  }

  K.admin = { init: init, open: open, close: close, openPwSheet: openPwSheet };
})();
