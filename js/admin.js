/* 칸소리 민원 창구 — admin.js (v: 20261212c)
   관리사무소/칸소리 임원 모드. 비밀번호는 Supabase RPC(admin_login)에서만 검증하고,
   발급된 세션 토큰은 sessionStorage 에만 둔다(탭을 닫으면 사라짐). */
(function () {
  var K = (window.KM = window.KM || {});
  var C = K.config, U = K.util, A = K.api;

  var ST = {
    token: '',
    role: '',
    tab: 'q',
    status: 'all',
    sort: 'new',
    offset: 0,
    rows: [],
    total: 0,
    loading: false,
    done: false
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
    if (!K.state.rows.length) K.ui.loadList(true);
  }

  function showLogin() {
    el('adm-login').hidden = false;
    el('adm-panel').hidden = true;
    el('adm-title').textContent = '관리 모드';
    el('adm-sub').textContent = '관리사무소 · 칸소리 임원 전용';
    el('btn-adm-pw').hidden = true;
    var pw = el('adm-pw');
    if (pw) pw.value = '';
    setTimeout(function () { try { pw.focus(); } catch (e) {} }, 200);
  }

  function showPanel() {
    el('adm-login').hidden = true;
    el('adm-panel').hidden = false;
    el('btn-adm-pw').hidden = false;
    el('adm-title').textContent = ST.role === 'staff' ? '칸소리 임원 모드' : '관리사무소 모드';
    el('adm-sub').textContent = ST.role === 'staff' ? '민원 처리 · 통계 · 일괄등록(준비 중)' : '민원 상태 변경과 회신 작성';
    el('adm-role-pill').textContent = C.ROLES[ST.role] || '관리자';
    el('adm-tab-b-btn').hidden = ST.role !== 'staff';
    if (ST.role === 'office' && ST.tab === 'b') ST.tab = 'q';
    renderTabs();
    loadList(true);
  }

  function renderTabs() {
    U.$$('#adm-tabs [data-tab]').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === ST.tab);
    });
    el('adm-tab-q').hidden = ST.tab !== 'q';
    el('adm-tab-s').hidden = ST.tab !== 's';
    el('adm-tab-b').hidden = ST.tab !== 'b';
    if (ST.tab === 's') loadStats();
  }

  function statusTogs() {
    var items = [['all', '전체'], ['received', '접수'], ['reviewing', '검토중'], ['working', '처리중'],
      ['completed', '완료'], ['rejected', '불가']];
    return items.map(function (it) {
      return '<button type="button" class="tog' + (ST.status === it[0] ? ' on' : '') + '" data-ast="' + it[0] + '">' +
        it[1] + '</button>';
    }).join('');
  }

  function renderAdmFilters() {
    var wrap = el('adm-togs');
    if (!wrap) return;
    wrap.innerHTML = statusTogs();
    U.$$('[data-ast]', wrap).forEach(function (b) {
      b.addEventListener('click', function () {
        ST.status = b.getAttribute('data-ast');
        renderAdmFilters();
        loadList(true);
      });
    });
    var sort = el('adm-sort');
    if (sort) sort.childNodes[0].nodeValue = ST.sort === 'votes' ? '공감순' : '최신순';
  }

  var SEG = [['reviewing', '검토중'], ['working', '처리중'], ['completed', '처리완료'], ['rejected', '처리불가']];

  function adminCard(r) {
    var st = C.STATUS[r.status] || { label: r.status, cls: 'b-new' };
    var photos = Array.isArray(r.photo_urls) ? r.photo_urls : [];
    var loc = '';
    for (var i = 0; i < C.LOCATIONS.length; i++) if (C.LOCATIONS[i].k === r.location_type) loc = C.LOCATIONS[i].v;
    var h = '<article class="ocard" data-card="' + U.esc(r.id) + '">';
    h += '<div class="otop"><span class="badge ' + st.cls + '" data-badge>' + U.esc(st.label) + '</span>' +
      '<span class="cat">' + U.esc(r.category || '') + '</span>' +
      '<span class="num">' + U.esc(r.ticket_no || '') + '</span></div>';
    h += '<h3>' + U.esc(r.title) + '</h3>';
    if (r.content) h += '<p class="body">' + U.esc(r.content) + '</p>';
    h += '<div class="ometa">' +
      (r.dong_ho_private ? '<b>' + U.esc(r.dong_ho_private) + '</b> · ' : '') +
      U.esc(loc) + ' · 공감 ' + (r.votes_count || 0) + ' · ' + U.esc(U.mmdd(r.submitted_at)) + ' 접수' +
      (r.source && r.source !== 'web' ? ' · ' + U.esc(r.source) : '') +
      '</div>';
    if (photos.length) {
      h += '<div class="ophotos">';
      photos.slice(0, 3).forEach(function (u) {
        h += '<img src="' + U.esc(u) + '" alt="첨부 사진" loading="lazy" decoding="async" data-img="' + U.esc(u) + '">';
      });
      h += '</div>';
    }
    h += '<div class="seg4" data-seg>' + SEG.map(function (s) {
      return '<button type="button" class="s' + (r.status === s[0] ? ' on ' + s[0] : '') + '" data-set="' + s[0] + '">' +
        s[1] + '</button>';
    }).join('') + '</div>';
    h += '<div class="memolabel">관리소 회신 <span class="auto">입주민에게 그대로 공개</span></div>' +
      '<textarea class="memo" data-reply maxlength="500" placeholder="예) 센서 부품 발주 완료, 12/14 교체 예정">' +
      U.esc(r.public_reply || '') + '</textarea>';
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
    if (append) list.insertAdjacentHTML('beforeend', html);
    else list.innerHTML = html;
    U.$$('img[data-img]', list).forEach(function (img) {
      img.addEventListener('click', function () { K.ui.lightbox(img.getAttribute('data-img')); });
    });
    U.$$('[data-save]', list).forEach(function (b) {
      b.addEventListener('click', function () {
        var card = b.closest('[data-card]');
        if (card) save(card, b);
      });
    });
    U.$$('[data-seg]', list).forEach(function (seg) {
      U.$$('[data-set]', seg).forEach(function (s) {
        s.addEventListener('click', function () {
          U.$$('[data-set]', seg).forEach(function (x) {
            x.classList.remove('on', 'reviewing', 'working', 'completed', 'rejected');
          });
          s.classList.add('on', s.getAttribute('data-set'));
        });
      });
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
      status: ST.status, sort: ST.sort, limit: 30, offset: ST.offset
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
      var noReply = ST.rows.filter(function (x) { return !x.public_reply && x.status !== 'completed' && x.status !== 'rejected'; }).length;
      el('adm-count').textContent = '전체 ' + ST.total + '건 · 불러온 ' + ST.rows.length + '건';
      el('adm-count2').textContent = '회신 대기 ' + noReply + '건 · 저장하면 입주민 화면에 바로 반영됩니다';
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
      var d = r.data;
      var byCat = d.month_by_category || {};
      var keys = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; });
      var sum = keys.reduce(function (s, k) { return s + byCat[k]; }, 0) || 1;
      var bars = keys.length ? keys.map(function (k) {
        var pct = Math.round(byCat[k] / sum * 100);
        return '<div class="bar"><span class="bl">' + U.esc(k) + '</span><div class="track">' +
          '<div class="fill" style="width:' + pct + '%"></div></div><span class="p">' + pct + '%</span></div>';
      }).join('') : '<p class="sub">이번 달 접수된 민원이 없어요.</p>';
      var st = d.by_status || {};
      wrap.innerHTML = '<div class="adm-stats">' +
        '<div class="acard"><h3>이번 달 현황</h3><div class="sub">' + U.esc(d.ym) + ' · 전체 ' + d.total + '건</div>' +
        '<div class="stats-row">' +
        '<div class="stat"><div class="v">' + d.month + '<i>건</i></div><div class="l">이번 달 접수</div></div>' +
        '<div class="stat"><div class="v">' + (d.no_reply || 0) + '<i>건</i></div><div class="l">회신 대기</div></div>' +
        '<div class="stat"><div class="v">' + (d.avg_days == null ? '–' : d.avg_days) + '<i>일</i></div><div class="l">평균 처리</div></div>' +
        '</div>' +
        '<div class="bars">' + bars + '</div></div>' +
        '<div class="acard" style="margin-top:9px"><h3>상태별</h3><div class="sub">전체 누적</div>' +
        '<div class="stats-row">' +
        '<div class="stat"><div class="v">' + (st.received || 0) + '</div><div class="l">접수</div></div>' +
        '<div class="stat"><div class="v">' + ((st.reviewing || 0) + (st.working || 0)) + '</div><div class="l">진행 중</div></div>' +
        '<div class="stat"><div class="v">' + (st.completed || 0) + '</div><div class="l">완료</div></div>' +
        '<div class="stat"><div class="v">' + (st.rejected || 0) + '</div><div class="l">처리불가</div></div>' +
        '</div></div>' +
        '<div class="soon"><b>카톡 일괄등록 · 표본 통계 — 준비 중</b><p>과거 카톡 민원 표본을 쌓으면 분야별 추이와 반복 민원 통계가 여기에 표시됩니다.</p></div>' +
        '</div>';
    }).catch(function () {
      wrap.innerHTML = '<div class="adm-stats"><div class="acard"><h3>통계를 불러오지 못했어요</h3></div></div>';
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
    var pwBtn = el('btn-adm-pw');
    if (pwBtn) pwBtn.addEventListener('click', openPwSheet);
    var more = el('adm-more-btn');
    if (more) more.addEventListener('click', function () { loadList(false); });
    var sort = el('adm-sort');
    if (sort) sort.addEventListener('click', function () {
      ST.sort = ST.sort === 'votes' ? 'new' : 'votes';
      renderAdmFilters();
      loadList(true);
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
