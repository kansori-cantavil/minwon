/* 칸소리 민원 창구 — api.js (v: 20261215a)
   Supabase REST(anon 키 전용) + 관리자 RPC. 모든 요청에 10초 AbortController 타임아웃.
   v20261213a: 공개 목록에 source 를 함께 받아 카톡 '대화 분석' 건의 표기를 구분한다.
   v20261213b: '전체' 목록·KPI에서는 '대화 분석' 건을 빼고, 칩을 고를 때만 따로 본다.
   v20261214a: 상단 KPI 를 count 요청 5개 → 상태 목록 1개로 바꿔 한 번에 센다(목록과 같은 시점·같은 필터).
               응답 헤더를 못 읽거나 1,000건 상한에 걸리면 예전 count 방식으로 되돌아간다.
   v20261214b: 임원(staff) 전용 민원 삭제 RPC admin_delete_complaint 연결.
   v20261215a: AI 도우미 — Edge Function 'ai-assist' 호출(aiAssist)과 개인정보 가리기(maskPII).
               동·호수·전화번호·메일·주민번호·계좌는 서버로 보내기 전에 이 기기에서 먼저 가린다
               (Edge Function 이 한 번 더 가린다). */
(function () {
  var K = (window.KM = window.KM || {});
  var C = K.config, U = K.util;
  var VIEW = '/rest/v1/public_complaints';
  var PUBLIC_FIELDS = 'id,ticket_no,source,category,location_type,location_detail,title,content,photo_urls,status,' +
    'public_reply,votes_count,submitted_at,agenda_at,author_label,forwarded_at,completed_at';

  function baseHeaders(extra) {
    var h = {
      apikey: C.SUPABASE_ANON_KEY,
      Authorization: 'Bearer ' + C.SUPABASE_ANON_KEY,
      Accept: 'application/json'
    };
    if (extra) for (var k in extra) h[k] = extra[k];
    return h;
  }

  function req(path, opts) {
    opts = opts || {};
    var ctrl = null;
    try { ctrl = new AbortController(); } catch (e) {}
    var timer = setTimeout(function () { if (ctrl) try { ctrl.abort(); } catch (e) {} }, opts.timeout || 10000);
    var init = { method: opts.method || 'GET', headers: baseHeaders(opts.headers), cache: 'no-store' };
    if (ctrl) init.signal = ctrl.signal;
    if (opts.body != null) init.body = opts.body;
    return fetch(C.SUPABASE_URL + path, init).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        if (text) { try { data = JSON.parse(text); } catch (e) { data = text; } }
        return { ok: res.ok, status: res.status, data: data, headers: res.headers };
      });
    }).catch(function (err) {
      return {
        ok: false, status: 0, data: null, headers: null,
        error: (err && err.name === 'AbortError') ? 'timeout' : 'network'
      };
    }).then(function (r) { clearTimeout(timer); return r; });
  }

  function qs(params) {
    var p = [];
    for (var k in params) {
      if (params[k] === undefined || params[k] === null || params[k] === '') continue;
      p.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
    }
    return p.join('&');
  }

  function filterParams(f) {
    f = f || {};
    var p = {};
    p.select = f.select || PUBLIC_FIELDS;
    if (f.category && f.category !== 'all') p.category = 'eq.' + f.category;
    if (f.status && f.status !== 'all') {
      p.status = f.status === 'open' ? 'in.(received,reviewing,working)' : 'eq.' + f.status;
    } else {
      // 기본(전체) 목록과 KPI에서는 카톡 '대화 분석' 건을 숨긴다 — '대화 분석' 칩을 고를 때만 보인다
      p.status = 'not.eq.' + C.ANALYSIS_STATUS;
    }
    if (f.since) p.sort_at = 'gte.' + f.since;  // 안건접수 시각 우선(승격된 건은 이번 달 접수로 센다)
    if (f.ids && f.ids.length) p.id = 'in.(' + f.ids.join(',') + ')';
    if (f.q) p.or = '(title.ilike.*' + f.q + '*,content.ilike.*' + f.q + '*)';
    return p;
  }

  function listPublic(f) {
    f = f || {};
    var p = filterParams(f);
    p.limit = String(f.limit || C.PAGE_SIZE);
    p.offset = String(f.offset || 0);
    p.order = f.sort === 'votes' ? 'votes_count.desc,sort_at.desc' : 'sort_at.desc';
    return req(VIEW + '?' + qs(p)).then(function (r) {
      if (r.ok && Array.isArray(r.data)) return r.data;
      if (!r.ok) throw r;
      return [];
    });
  }

  // 이번 달 상태만 한 번에 받아 KPI 3개를 로컬에서 계산 (왕복 1회)
  function monthStatuses(since) {
    return req(VIEW + '?select=status&submitted_at=gte.' + encodeURIComponent(since) + '&limit=1000')
      .then(function (r) { return (r.ok && Array.isArray(r.data)) ? r.data : []; })
      .catch(function () { return []; });
  }

  function countPublic(f) {
    var p = filterParams(f);
    p.select = 'id';
    p.limit = '1';
    return req(VIEW + '?' + qs(p), { headers: { Prefer: 'count=exact' } }).then(function (r) {
      if (!r.headers) return null;
      var cr = r.headers.get('content-range') || r.headers.get('Content-Range') || '';
      var n = parseInt(String(cr).split('/')[1], 10);
      return isNaN(n) ? null : n;
    }).catch(function () { return null; });
  }

  // 상단 KPI: 전체 접수 / 처리중 / 완료 / 대화 분석 (+ 이번 달 접수) — 작은 요청 5개를 동시에
  // (1,000건 상한·헤더 차단 같은 예외 상황의 대비책으로 남겨 둔다)
  function kpiCounts(since) {
    return Promise.all([
      countPublic({}),
      countPublic({ status: 'open' }),
      countPublic({ status: 'completed' }),
      countPublic({ status: C.ANALYSIS_STATUS }),
      since ? countPublic({ since: since }) : Promise.resolve(null)
    ]).then(function (a) {
      return { total: a[0], open: a[1], done: a[2], talk: a[3], month: a[4] };
    }).catch(function () { return { total: null, open: null, done: null, talk: null, month: null }; });
  }

  // KPI 기본 경로 — 공개 상태 목록을 한 번에 받아 로컬에서 센다.
  // 목록과 같은 뷰·같은 필터라 상단 숫자와 아래 목록이 어긋나지 않고, 왕복 1회라 즉시 뜬다.
  function stats(since) {
    return req(VIEW + '?select=status,sort_at&limit=1000', { headers: { Prefer: 'count=exact' } })
      .then(function (r) {
        if (!r.ok || !Array.isArray(r.data)) throw r;
        var rows = r.data, exact = null;
        if (r.headers && r.headers.get) {
          var cr = r.headers.get('content-range') || r.headers.get('Content-Range') || '';
          var n = parseInt(String(cr).split('/')[1], 10);
          if (!isNaN(n)) exact = n;
        }
        // 서버 총건수가 받아온 행보다 많으면(1,000건 상한) 건별 count 로 다시 센다
        if (exact !== null && exact > rows.length) return kpiCounts(since);
        var sinceMs = since ? Date.parse(since) : 0;
        var o = { total: 0, open: 0, done: 0, talk: 0, rejected: 0, month: since ? 0 : null };
        for (var i = 0; i < rows.length; i++) {
          var s = rows[i].status;
          if (s === C.ANALYSIS_STATUS) { o.talk++; continue; }
          o.total++;
          if (s === 'completed') o.done++;
          else if (s === 'rejected') o.rejected++;
          else o.open++;
          if (since && Date.parse(rows[i].sort_at) >= sinceMs) o.month++;
        }
        return o;
      })
      .catch(function () { return kpiCounts(since); });
  }

  function getTicket(id) {
    return req(VIEW + '?select=' + encodeURIComponent('ticket_no,status,submitted_at') +
      '&id=eq.' + encodeURIComponent(id)).then(function (r) {
      return (r.ok && Array.isArray(r.data) && r.data[0]) ? r.data[0] : null;
    });
  }

  function ticketWithRetry(id, tries) {
    tries = tries || 5;
    return getTicket(id).then(function (row) {
      if (row && row.ticket_no) return row;
      if (tries <= 1) return row;
      return U.sleep(280).then(function () { return ticketWithRetry(id, tries - 1); });
    });
  }

  function submit(payload) {
    return req('/rest/v1/complaints', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(payload),
      timeout: 12000
    });
  }

  // 공감: anon 은 complaint_votes SELECT 권한이 없어(지문 비노출) on_conflict 옵션을 쓸 수 없다.
  // 일반 INSERT 후 중복(409/23505)은 '이미 공감'으로 처리한다.
  function vote(complaintId, fp) {
    return req('/rest/v1/complaint_votes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Prefer: 'return=minimal'
      },
      body: JSON.stringify({ complaint_id: complaintId, voter_fingerprint: fp })
    });
  }

  function uploadPhoto(blob) {
    var name = U.uuid() + '.jpg';
    return req('/storage/v1/object/' + C.BUCKET + '/' + name, {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg' },
      body: blob,
      timeout: 20000
    }).then(function (r) {
      if (!r.ok) {
        var msg = (r.data && (r.data.message || r.data.error)) || ('upload_' + r.status);
        throw new Error(msg);
      }
      return C.SUPABASE_URL + '/storage/v1/object/public/' + C.BUCKET + '/' + name;
    });
  }

  function rpc(name, args) {
    return req('/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args || {}),
      timeout: 15000
    });
  }

  /* ───── AI 도우미 (Edge Function ai-assist) ─────────────────────
     화면에 보이는 글만 보낸다. 동·호수·연락처는 서버에서 한 번 더 가리지만, 여기서 먼저 가려
     어떤 경로로도 원문이 AI 로 가지 않게 한다. */
  function maskPII(s) {
    if (!s) return '';
    return String(s)
      .replace(/\d{6}\s*[-–]\s*\d{7}/g, '주민등록번호')
      .replace(/\d{2,6}\s*[-–]\s*\d{2,6}\s*[-–]\s*\d{2,7}/g, '계좌번호')
      .replace(/(?:\+?82[-\s]?)?0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/g, '연락처')
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '메일주소')
      .replace(/\d{1,3}\s*동(?:\s*\d{1,4}\s*호)?/g, '해당 동')
      .replace(/\d{1,4}\s*호(?!\s*(?:기|선|차|점|점포|실))/g, '해당 호')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }

  function aiAssist(payload) {
    return req('/functions/v1/ai-assist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
      timeout: 45000
    }).then(function (r) {
      var d = r.data || {};
      if (r.ok && d && d.ok && d.data) return { ok: true, data: d.data };
      return {
        ok: false,
        error: (d && d.error) || (r.error === 'timeout' ? 'timeout' : 'network'),
        message: (d && d.message) || 'AI 에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
      };
    }).catch(function () {
      return { ok: false, error: 'network', message: 'AI 에 연결하지 못했어요. 네트워크를 확인해 주세요.' };
    });
  }

  K.api = {
    req: req,
    rpc: rpc,
    aiAssist: aiAssist,
    maskPII: maskPII,
    listPublic: listPublic,
    countPublic: countPublic,
    monthStatuses: monthStatuses,
    kpiCounts: kpiCounts,
    stats: stats,
    submit: submit,
    getTicket: getTicket,
    ticketWithRetry: ticketWithRetry,
    vote: vote,
    uploadPhoto: uploadPhoto,
    admin: {
      login: function (role, pw) { return rpc('admin_login', { p_role: role, p_password: pw }); },
      verify: function (token) { return rpc('admin_verify', { p_token: token }); },
      list: function (token, o) {
        o = o || {};
        return rpc('admin_list_complaints', {
          p_token: token, p_status: o.status || null, p_category: o.category || null,
          p_q: o.q || null, p_sort: o.sort || 'new',
          p_limit: o.limit || 30, p_offset: o.offset || 0,
          p_dup: o.dup || null
        });
      },
      setDuplicate: function (token, id, parentId) {
        return rpc('admin_set_duplicate', {
          p_token: token, p_id: id, p_parent_id: parentId || null
        });
      },
      promote: function (token, id) {
        return rpc('admin_promote_agenda', { p_token: token, p_id: id });
      },
      update: function (token, id, status, reply, memo) {
        return rpc('admin_update_complaint', {
          p_token: token, p_id: id, p_status: status || null,
          p_public_reply: reply, p_office_memo: memo
        });
      },
      stats: function (token) { return rpc('admin_stats', { p_token: token }); },
      // 카톡 일괄등록 — staff 전용 RPC ('대화 분석'·source='kakao'·is_public=true 강제)
      bulkImport: function (token, items) {
        return rpc('admin_bulk_import_kakao', { p_token: token, p_items: items || [] });
      },
      // 현황 다운로드 — 동·호수 제외, office 는 '대화 분석' 제외
      exportList: function (token, o) {
        o = o || {};
        return rpc('admin_export_complaints', {
          p_token: token, p_status: o.status || null, p_category: o.category || null,
          p_dup: o.dup || null, p_limit: o.limit || 2000
        });
      },
      changePw: function (token, cur, next) {
        return rpc('admin_change_password', { p_token: token, p_current: cur, p_new: next });
      },
      // 민원 삭제 — staff 전용 RPC (공감·로그·중복 참조·첨부 사진까지 서버에서 정리)
      remove: function (token, id) {
        return rpc('admin_delete_complaint', { p_token: token, p_id: id });
      }
    }
  };
})();
