/* 칸소리 민원 창구 — pdf.js (v20261213h)
   11월에 정리한 「지원자 현황」 양식(남색 머리글·격줄 음영·바닥글)에 맞춘 민원 현황 PDF.
   브라우저 인쇄(window.print)로 PDF 저장 — iOS Safari·Android Chrome·홈 화면 앱에서 함께 쓴다.
   A4 한 장씩 직접 나눠(페이지 나눔·쪽번호) 미리보기와 인쇄 결과가 같게 만든다. */
(function () {
  var K = (window.KM = window.KM || {});
  var C = K.config, U = K.util;

  var COLS = [
    { k: 'no', h: '순번', w: 5 },
    { k: 'ticket', h: '민원번호', w: 11 },
    { k: 'cat', h: '분야', w: 9 },
    { k: 'status', h: '상태', w: 8 },
    { k: 'title', h: '제목/위치', w: 24 },
    { k: 'body', h: '내용/회신', w: 35 },
    { k: 'date', h: '접수일', w: 8 }
  ];

  function esc(s) { return U.esc(s); }

  function ymd(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '. ' + U.pad(d.getMonth() + 1) + '. ' + U.pad(d.getDate()) + '.';
  }

  function ymdShort(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '.' + U.pad(d.getMonth() + 1) + '.' + U.pad(d.getDate());
  }

  function today() {
    var d = new Date();
    return d.getFullYear() + '.' + U.pad(d.getMonth() + 1) + '.' + U.pad(d.getDate());
  }

  function locText(r) {
    if (r.location_type === 'parking') return r.location_detail || '지하주차장';
    if (r.location_type === 'dong') return r.location_detail || '동·라인';
    return r.location_detail && r.location_detail !== '단지 공통' ? r.location_detail : '단지 공통';
  }

  function clip(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  function stLabel(s) { return (C.STATUS[s] && C.STATUS[s].label) || s || ''; }

  function headHtml(total) {
    return '<div class="pdf-head">' +
      '<div class="pt">죽동칸타빌 입주민 소통모임 「칸소리」 민원 현황</div>' +
      '<div class="ps">민원 접수·처리 현황 (분야 · 상태 · 회신)</div>' +
      '<div class="pm">기준일자: ' + esc(ymd(new Date().toISOString())) + ' | 대상: 총 ' + total + '건</div>' +
      '</div>';
  }

  function tableHtml() {
    return '<table class="pdf-tbl"><colgroup>' +
      COLS.map(function (c) { return '<col style="width:' + c.w + '%">'; }).join('') +
      '</colgroup><thead><tr>' +
      COLS.map(function (c) { return '<th>' + esc(c.h) + '</th>'; }).join('') +
      '</tr></thead><tbody></tbody></table>';
  }

  function rowHtml(r, i) {
    var reply = r.public_reply
      ? '<div class="treply"><b>' + (r.status === C.ANALYSIS_STATUS ? '논의' : '회신') + '</b>' + esc(clip(r.public_reply, 75)) + '</div>'
      : '';
    return '<tr>' +
      '<td class="c">' + (i + 1) + '</td>' +
      '<td class="c num">' + esc(r.ticket_no || '') + '</td>' +
      '<td class="c">' + esc(r.category || '') + '</td>' +
      '<td class="c">' + esc(stLabel(r.status)) + '</td>' +
      '<td class="tt"><b>' + esc(clip(r.title, 45)) + '</b>' +
        '<span class="tloc">' + esc(locText(r)) + (r.author_label ? ' · ' + esc(r.author_label) : '') + '</span></td>' +
      '<td class="tb">' + esc(clip(r.content, 140)) + reply + '</td>' +
      '<td class="c">' + esc(ymdShort(r.shown_at || r.submitted_at)) + '</td>' +
      '</tr>';
  }

  function pageShell(first) {
    var p = document.createElement('section');
    p.className = 'pdf-page' + (first ? ' first' : '');
    p.innerHTML = (first ? headHtml(PAGE.total) : '') + tableHtml() +
      '<div class="pdf-foot"><span class="fl">죽동 칸타빌 「칸소리」</span>' +
      '<span class="fc"></span><span class="fr">' + esc(today()) + ' 기준</span></div>';
    return p;
  }

  var PAGE = { total: 0 };

  /* A4 한 장씩 나누어 담는다 — 줄 높이를 실제로 재서 넘치면 다음 장으로 넘긴다 */
  function paginate(rows) {
    var box = document.createElement('div');
    box.className = 'pdf-build';
    document.body.appendChild(box);

    var pages = [], page, tbody, foot;
    function start(first) {
      page = pageShell(first);
      box.appendChild(page);
      tbody = page.querySelector('tbody');
      foot = page.querySelector('.pdf-foot');
      pages.push(page);
    }
    start(true);

    rows.forEach(function (r, i) {
      var tr = document.createElement('tbody');
      tr.innerHTML = rowHtml(r, i);
      var row = tr.firstElementChild;
      tbody.appendChild(row);
      var over = row.getBoundingClientRect().bottom > foot.getBoundingClientRect().top - 2;
      if (over && tbody.children.length > 1) {
        tbody.removeChild(row);
        start(false);
        tbody.appendChild(row);
      }
    });

    // 쪽번호
    pages.forEach(function (p, i) {
      var fc = p.querySelector('.fc');
      if (fc) fc.textContent = '- ' + (i + 1) + ' / ' + pages.length + ' -';
    });
    box.remove();
    return pages;
  }

  var CACHE = { rows: null, scope: '', open: false, zoom: false };

  function fit() {
    var root = U.$('#print-root');
    var scroll = U.$('#pv-scroll');
    var doc = U.$('#pv-doc');
    if (!root || !scroll || !doc) return;
    var page = doc.querySelector('.pdf-page');
    if (!page) return;
    var pw = page.offsetWidth || 794;
    var ph = page.offsetHeight || 1123;
    var avail = scroll.clientWidth - 20;
    var s = CACHE.zoom ? 1 : Math.min(1, avail / pw);
    doc.style.setProperty('--s', s);
    doc.classList.toggle('zoomed', CACHE.zoom);
    U.$$('.pv-wrap', doc).forEach(function (w) {
      w.style.width = (pw * s) + 'px';
      w.style.height = (ph * s) + 'px';
    });
  }

  function close() {
    var root = U.$('#print-root');
    if (!root) return;
    root.classList.remove('on');
    document.body.classList.remove('lock');
    var doc = U.$('#pv-doc');
    if (doc) doc.innerHTML = '';
    CACHE.open = false;
  }

  function print() {
    try {
      window.print();
    } catch (e) {
      U.toast('인쇄 창을 열지 못했어요');
    }
  }

  function open(opts) {
    var rows = opts.rows || [];
    var root = U.$('#print-root');
    var doc = U.$('#pv-doc');
    if (!root || !doc) return;
    PAGE.total = rows.length;
    CACHE.rows = rows;
    CACHE.scope = opts.scope || '';

    doc.innerHTML = '';
    var pages = paginate(rows);
    pages.forEach(function (p) {
      var wrap = document.createElement('div');
      wrap.className = 'pv-wrap';
      wrap.appendChild(p);
      doc.appendChild(wrap);
    });
    var scopeEl = U.$('#pv-scope');
    if (scopeEl) scopeEl.textContent = CACHE.scope ? '대상: ' + CACHE.scope : '';
    var note = U.$('#pv-note');
    if (note) {
      var standalone = (window.navigator.standalone === true) ||
        (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
      note.hidden = !standalone;
    }
    root.classList.add('on');
    document.body.classList.add('lock');
    CACHE.open = true;
    CACHE.zoom = false;
    var hint = U.$('#pv-hint');
    if (hint) hint.textContent = '화면을 누르면 확대';
    U.$('#pv-scroll').scrollTop = 0;
    // 레이아웃이 잡힌 뒤 화면 폭에 맞춰 줄인다
    setTimeout(fit, 30);
    window.addEventListener('resize', fit);
  }

  function bind() {
    var root = U.$('#print-root');
    if (!root || root.getAttribute('data-bound')) return;
    root.setAttribute('data-bound', '1');
    var closeBtn = U.$('#pv-close');
    if (closeBtn) closeBtn.addEventListener('click', close);
    var printBtn = U.$('#pv-print');
    if (printBtn) printBtn.addEventListener('click', print);
    // 미리보기를 한 번 누르면 실물 크기(100%)로 — 다시 누르면 화면에 맞춤
    var scroll = U.$('#pv-scroll');
    if (scroll) scroll.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('button')) return;
      CACHE.zoom = !CACHE.zoom;
      var hint = U.$('#pv-hint');
      if (hint) hint.textContent = CACHE.zoom ? '다시 누르면 화면에 맞춤' : '화면을 누르면 확대';
      fit();
    });
    window.addEventListener('afterprint', function () {});
  }

  K.pdf = { open: open, close: close, print: print, bind: bind, fit: fit };
})();
