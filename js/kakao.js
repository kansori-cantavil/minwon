/* 칸소리 민원 창구 — kakao.js (v20261213h)
   카카오톡 대화 내보내기(.txt)를 브라우저 안에서만 읽어 민원 후보를 뽑는다.
   · iOS(iPhone) 형식  : 2026. 7. 22. 20:04, 닉네임 : 메시지
   · Android 형식      : 2026년 7월 22일 오후 8:04, 닉네임 : 메시지
   · 시스템 줄(입장·퇴장·부방장·공지 등)은 버리고, 여러 줄 메시지는 한 건으로 이어 붙인다.
   · 개인 닉네임·동·호수·전화번호는 읽는 즉시 지운다(등록 데이터에 남기지 않는다).
   · 분야·주제 키워드로 민원·제보만 남기고, 같은 주제의 언급을 한 건으로 묶는다.
   · 기존 DB 민원과 제목·본문 유사도를 대조해 '기존' 표시(기본 체크 해제)를 단다.
   서버로 보내는 것은 임원이 체크한 항목의 제목·내용·분야·위치·최초 언급일 뿐이다. */
(function () {
  var K = (window.KM = window.KM || {});

  /* ── 주제 사전 — 위에서부터 먼저 맞는 주제로 묶는다(구체적인 주제를 위에) ──
     cat: 분야, title: 미리보기 기본 제목, loc: 기본 위치, kw: 이 주제로 볼 낱말 */
  var TOPICS = [
    /* 주차·차량 */
    { cat: '주차·차량', title: '화물차 전용 주차', loc: 'parking',
      kw: ['화물차'] },
    { cat: '주차·차량', title: '주차공간 부족·이중주차', loc: 'parking',
      kw: ['주차공간', '만차', '이중주차', '통로주차', '통로 주차', '주차선', '주차 자리', '주차자리',
           '출차', '입차', '기둥에', '주차할', '주차가', '주차', '주차장', '차량'] },
    { cat: '주차·차량', title: '차단기 인식·개방 불편', loc: 'common',
      kw: ['차단기', '번호인식', '차량인식', '리모컨'] },
    { cat: '주차·차량', title: '미등록·외부 차량 단속', loc: 'parking',
      kw: ['미등록', '외부차', '외부 차', '주차스티커', '스티커', '불법주차', '견인', '단속'] },
    { cat: '주차·차량', title: '초과차량·장기주차 관리', loc: 'parking',
      kw: ['장기주차', '장기 주차', '초과차량', '3대', '세대당', '방치'] },
    { cat: '주차·차량', title: '전기차 충전시설', loc: 'parking',
      kw: ['전기차', '충전기', '충전 자리', '급속'] },
    { cat: '주차·차량', title: '방문차량 사전등록', loc: 'common',
      kw: ['방문차량', '방문 차', '사전등록', '방문객'] },
    { cat: '주차·차량', title: '주차장 보행·자전거 안전', loc: 'parking',
      kw: ['보행자', '자전거', '통행', '보행'] },
    { cat: '주차·차량', title: '지하주차장 바닥 파손·보수', loc: 'parking',
      kw: ['바닥 파손', '바닥이', '바닥 보수', '주차장 바닥', '도색', '주차선 도색'] },

    /* 시설·승강기 */
    { cat: '시설·승강기', title: '승강기 운행 불편', loc: 'dong',
      kw: ['엘리베이터', '승강기', '리프트'] },
    { cat: '시설·승강기', title: '키즈룸 노후·위생', loc: 'common',
      kw: ['키즈룸', '키즈룸', '놀이방'] },
    { cat: '시설·승강기', title: '월패드 오작동·교체', loc: 'dong',
      kw: ['월패드', '홈패드', '세대 패드'] },
    { cat: '시설·승강기', title: '보일러·온수·난방', loc: 'dong',
      kw: ['보일러', '온수', '난방', '에러코드'] },
    { cat: '시설·승강기', title: '하수구 악취·환풍기', loc: 'dong',
      kw: ['하수구', '트랩', '환풍기', '댐퍼', '나방파리'] },
    { cat: '시설·승강기', title: '욕실 타일 균열·하자', loc: 'dong',
      kw: ['타일', '균열', '탈락'] },
    { cat: '시설·승강기', title: '단열·외풍(샷시)', loc: 'dong',
      kw: ['샷시', '외풍', '단열', '결로'] },
    { cat: '시설·승강기', title: '단지 시설물 노후·보수', loc: 'common',
      kw: ['쪽문', '낙서', '표지판', '분수대', '시설물', '노후', '도색'] },
    { cat: '시설·승강기', title: '조명 고장', loc: 'common',
      kw: ['조명', '전등', '가로등', '소등', '불이 안'] },
    { cat: '시설·승강기', title: '누수·배관', loc: 'dong',
      kw: ['누수', '물이 새', '물이새', '물 샘', '배관'] },
    { cat: '시설·승강기', title: '헬스장·체육관·사우나', loc: 'common',
      kw: ['헬스', '체육관', '사우나', '운동기구'] },
    { cat: '시설·승강기', title: '북카페 운영·도서', loc: 'common',
      kw: ['북카페', '도서', '독서'] },
    { cat: '시설·승강기', title: '피트실 용도·운영', loc: 'common',
      kw: ['피트실', '탁구'] },
    { cat: '시설·승강기', title: '게스트하우스 운영', loc: 'common',
      kw: ['게스트하우스'] },
    { cat: '시설·승강기', title: '어린이 축구장·놀이시설', loc: 'common',
      kw: ['축구장', '풋살', '놀이터', '놀이시설'] },
    { cat: '시설·승강기', title: '정전·단수', loc: 'common',
      kw: ['정전', '단수', '전기가 나', '물이 끊'] },
    { cat: '시설·승강기', title: '하자보수·AS', loc: 'dong',
      kw: ['하자보수', '하자 보수', 'AS', '전수조사', '10년차'] },
    { cat: '시설·승강기', title: '시설 고장·수리', loc: 'common',
      kw: ['고장', '수리', '교체', '점검', '작동', '파손', '하자'] },

    /* 청소·조경 */
    { cat: '청소·조경', title: '공용부 청소 미흡', loc: 'common',
      kw: ['청소', '미화'] },
    { cat: '청소·조경', title: '지하주차장 배설물·오물', loc: 'parking',
      kw: ['배설물', '오물', '소변', '배변'] },
    { cat: '청소·조경', title: '음식물·일반쓰레기 분리배출', loc: 'common',
      kw: ['분리수거', '분리배출', '음식물', '재활용', '쓰레기'] },
    { cat: '청소·조경', title: '해충·방역', loc: 'common',
      kw: ['해충', '방역', '벌레', '모기', '바퀴', '개미'] },
    { cat: '청소·조경', title: '담배꽁초·무단투기', loc: 'common',
      kw: ['담배꽁초', '꽁초', '무단투기', '투기'] },
    { cat: '청소·조경', title: '조경수 전지·텃밭', loc: 'common',
      kw: ['전지', '가지치기', '텃밭', '예초', '조경'] },
    { cat: '청소·조경', title: '비둘기·야생조류', loc: 'common',
      kw: ['비둘기', '조류'] },
    { cat: '청소·조경', title: '잔디·화단 관리', loc: 'common',
      kw: ['잔디', '화단', '꽃', '나무'] },

    /* 보안·출입 */
    { cat: '보안·출입', title: '지하주차장 CCTV·사각지대', loc: 'parking',
      kw: ['CCTV', '씨씨티비', '사각지대', '접촉사고'] },
    { cat: '보안·출입', title: '커뮤니티 시설 외부인 이용', loc: 'common',
      kw: ['외부인', '외부 사람'] },
    { cat: '보안·출입', title: '출입 인식·지문인식', loc: 'common',
      kw: ['지문', '출입인식', '출입 인식'] },
    { cat: '보안·출입', title: '경비실 출입 통제·심야 대응', loc: 'common',
      kw: ['경비실', '경비원', '심야'] },
    { cat: '보안·출입', title: '우편함·고지서 관리', loc: 'dong',
      kw: ['우편함', '고지서'] },
    { cat: '보안·출입', title: '출입·보안 일반', loc: 'common',
      kw: ['출입', '보안', '도난', '잠금', '잠겨', '출입문'] },

    /* 기타 */
    { cat: '기타', title: '공용부 흡연·담배 냄새', loc: 'common',
      kw: ['흡연', '담배 냄새', '흡연구역', '연기'] },
    { cat: '기타', title: '죽동중학교 설립', loc: 'common',
      kw: ['중학교', '학교 설립', '교육청', '학교'] },
    { cat: '기타', title: '온라인 소통 창구·밴드·칸소리', loc: 'common',
      kw: ['밴드', '칸소리', '소통 창구', '소통창구', '카페'] },
    { cat: '기타', title: '대표회의 운영·회의록', loc: 'common',
      kw: ['대표회의', '회의록', '방청', '발언권', '임원'] },
    { cat: '기타', title: '층간소음', loc: 'dong',
      kw: ['층간', '발망치', '뛰는 소리', '안마의자', '윗집', '아랫집'] },
    { cat: '기타', title: '관리규약·규정 개정', loc: 'common',
      kw: ['관리규약', '규약', '안건'] },
    { cat: '기타', title: '장기수선충당금·관리비', loc: 'common',
      kw: ['관리비', '장기수선', '충당금', '회계'] },
    { cat: '기타', title: '동대표 자격·선거', loc: 'common',
      kw: ['동대표', '보궐', '선거'] },
    { cat: '기타', title: '안내방송 시간·빈도', loc: 'common',
      kw: ['안내방송', '방송'] },
    { cat: '기타', title: '통신 음영·중계기', loc: 'common',
      kw: ['음영', '중계기', '통신', 'LTE', '5G'] },
    { cat: '기타', title: '도로변 폭주·오토바이 소음', loc: 'common',
      kw: ['오토바이', '폭주', '도로변'] },
    { cat: '기타', title: '공동주택 지원사업', loc: 'common',
      kw: ['지원사업', '공모', '유성구'] },
    { cat: '기타', title: '소음·생활 불편', loc: 'common',
      kw: ['소음', '시끄러', '층간'] },
    { cat: '기타', title: '건의·요청', loc: 'common',
      kw: ['건의', '요청', '개선', '불편', '민원'] }
  ];

  var BOT = /^(카카오|카카오톡|카카오페이|카카오뱅크|카카오T|네이버|알림봇|봇|bot|챗봇|chatgpt|gpt|openai|토스|쿠팡|배달의민족|배민|당근|정부|공공|알리미|오픈채팅봇|투표)/i;

  var SYS = /(님이 들어왔습니다|님이 나갔습니다|님을 초대했습니다|님이 부방장이 되었습니다|부방장에서 나왔습니다|채팅방 이름을|채팅방 관리자가|메시지를 가렸습니다|메시지를 삭제했습니다|게시물을|톡게시판|투표를|오픈채팅봇|저장한 날짜|대화를 시작했습니다|님이 퇴장|입장했습니다|채팅방 공지|고정된 메시지|삭제된 메시지입니다)/;
  var MEDIA = /^(사진|동영상|이모티콘|파일|음성메시지|삭제된 메시지입니다)(\s*\d+\s*(장|개))?$/;

  var STAMP = [
    // iOS: 2026. 7. 22. 20:04, 닉네임 : 메시지  (오전/오후가 붙는 내보내기도 있다)
    { re: /^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(오전|오후)?\s*(\d{1,2}):(\d{2}),\s*(.+?)\s*:\s?([\s\S]*)$/, sys: false },
    // Android: 2026년 7월 22일 오후 8:04, 닉네임 : 메시지
    { re: /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(오전|오후)?\s*(\d{1,2}):(\d{2}),\s*(.+?)\s*:\s?([\s\S]*)$/, sys: false },
    // 시스템 줄: 2026. 7. 22. 20:02: 203동-랄랄라님이 들어왔습니다.
    { re: /^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(오전|오후)?\s*(\d{1,2}):(\d{2}):\s*([\s\S]*)$/, sys: true },
    { re: /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(오전|오후)?\s*(\d{1,2}):(\d{2}):\s*([\s\S]*)$/, sys: true }
  ];

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  // 오전/오후 + 시각 → UTC ISO (Asia/Seoul 고정)
  function stamp(m, sys) {
    var y = +m[1], mo = +m[2], d = +m[3], ap = m[4] || '', hh = +m[5], mi = +m[6];
    if (ap === '오전' && hh === 12) hh = 0;
    else if (ap === '오후' && hh < 12) hh += 12;
    var t = Date.UTC(y, mo - 1, d, hh, mi) - 9 * 3600 * 1000;
    return {
      t: t,
      iso: new Date(t).toISOString(),
      sender: sys ? '' : String(m[7] || '').trim(),
      text: String(sys ? m[7] : m[8] || '').trim()
    };
  }

  /* ── 읽기: 줄 단위 파싱 ─────────────────────────────────────── */
  function read(text) {
    var lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\uFEFF/g, '').split('\n');
    var out = [], cur = null, sysCount = 0;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var hit = null;
      for (var j = 0; j < STAMP.length && !hit; j++) {
        var m = STAMP[j].re.exec(line);
        if (m) hit = { m: m, sys: STAMP[j].sys };
      }
      if (hit) {
        cur = null;
        var s = stamp(hit.m, hit.sys);
        if (hit.sys || !s.sender || !s.text) { sysCount++; continue; }
        cur = { t: s.t, iso: s.iso, sender: s.sender, text: s.text };
        out.push(cur);
      } else if (cur && line.trim()) {
        // 여러 줄 메시지 — 직전 메시지에 이어 붙인다
        cur.text += '\n' + line.trim();
      } else {
        cur = null;
      }
    }
    return { msgs: out, sys: sysCount };
  }

  /* ── 개인정보 지우기 ─────────────────────────────────────────── */
  function cleanSender(s) {
    return String(s || '')
      .replace(/\s*님$/, '')
      .replace(/^\s*\d{1,3}\s*동\s*[-·]?\s*/, '')
      .replace(/^\s*\d{1,3}\s*-\s*/, '')
      .trim();
  }

  function cleanText(t, names, keepDong) {
    var s = String(t || '')
      .replace(/\u200b/g, ' ')
      .replace(/01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/g, ' ')        // 휴대폰 번호
      .replace(/(\d{1,3})\s*동\s*(\d{1,4})\s*호/g, '$1동')          // 203동 403호 → 203동
      .replace(/(^|[^\d])(\d{3})\s*-\s*(\d{3,4})(?!\d)/g, '$1$2동')  // 203-403 → 203동
      .replace(/(\d{1,4})\s*호(?!\s*실)/g, ' ')                      // 남은 호수
      .replace(/@[가-힣A-Za-z0-9_]{2,}/g, ' ');                      // @멘션
    (names || []).forEach(function (n) {
      if (!n || n.length < 2) return;
      var esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // '206동영희' 처럼 동 이름이 붙은 닉네임도 통째로 지운다
      s = s.replace(new RegExp('[0-9]{1,3}\\s*동\\s*[-·]?\\s*' + esc + '(?![가-힣A-Za-z0-9])', 'g'), '이웃');
      s = s.replace(new RegExp('(^|[^가-힣A-Za-z0-9])' + esc + '(님|씨)?(?=[^가-힣A-Za-z0-9]|$)', 'g'), '$1이웃');
    });
    // 동 번호도 지운다 — 위치는 따로 뽑아 '동·라인'으로만 표기한다
    if (!keepDong) s = s.replace(/(\d{1,3})\s*동(?![가-힣])/g, '○동');
    return s.replace(/[ \t]{2,}/g, ' ').replace(/ *\n */g, '\n').trim();
  }

  /* ── 주제 판정 ──────────────────────────────────────────────── */
  function topicOf(text) {
    for (var i = 0; i < TOPICS.length; i++) {
      var t = TOPICS[i];
      for (var j = 0; j < t.kw.length; j++) {
        if (text.indexOf(t.kw[j]) !== -1) return t;
      }
    }
    return null;
  }

  function isComplaint(text, topic) {
    if (!topic) return false;
    var s = text.replace(/[\s~!.,?ㅋㅎㅠㅜ><+=*]/g, '');
    if (s.length < 8) return false;
    // 인사·감사·축하만 있는 줄은 민원이 아니다
    if (/^(안녕하세요|감사합니다|고맙습니다|수고하셨습니다|축하합니다|반갑습니다)/.test(s) && s.length < 25) return false;
    return true;
  }

  /* ── 유사도 (글자 2-gram Dice) ───────────────────────────────── */
  function norm(s) {
    return String(s || '').toLowerCase().replace(/[^가-힣a-z0-9]/g, '');
  }

  function grams(s) {
    s = norm(s);
    var a = {};
    for (var i = 0; i < s.length - 1; i++) {
      var g = s.substr(i, 2);
      a[g] = (a[g] || 0) + 1;
    }
    return a;
  }

  function dice(a, b) {
    var n = 0, ka = 0, kb = 0, k;
    for (k in a) ka += a[k];
    for (k in b) kb += b[k];
    if (!ka || !kb) return 0;
    for (k in a) if (b[k]) n += Math.min(a[k], b[k]);
    return (2 * n) / (ka + kb);
  }

  function tidy(s) {
    return String(s || '')
      .replace(/\n{2,}/g, '\n')
      .replace(/^[\s\-·•]+/, '')
      .replace(/\s+$/, '');
  }

  function clip(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  /* ── 위치 ──────────────────────────────────────────────────── */
  function locate(topic, texts) {
    var joined = texts.join(' ');
    if (topic.loc === 'parking') return { type: 'parking', detail: '지하주차장' };
    // 장소 이름은 여러 번 나올 때만 위치로 쓴다(한 번 스친 '관리사무소'를 위치로 쓰지 않게)
    var pc = {}, place = '';
    texts.forEach(function (t) {
      (t.match(/정문|후문|놀이터|경로당|관리사무소|커뮤니티센터|체육관|공원|광장|분리수거장|택배함/g) || []).forEach(function (x) {
        pc[x] = (pc[x] || 0) + 1;
      });
    });
    Object.keys(pc).sort(function (a, b) { return pc[b] - pc[a]; }).forEach(function (k) {
      if (!place && pc[k] >= 3 && pc[k] >= texts.length * 0.25) place = k;
    });
    var counts = {}, dong = '';
    texts.forEach(function (t) {
      var re = /(\d{1,3})\s*동(?!\s*\d{1,4}\s*호)/g, m;
      while ((m = re.exec(t))) counts[m[1]] = (counts[m[1]] || 0) + 1;
    });
    Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).forEach(function (k) {
      if (!dong) dong = k;
    });
    if (topic.loc === 'dong') {
      if (dong) return { type: 'dong', detail: dong + '동' };
      return { type: 'dong', detail: '동·라인' };
    }
    if (place) return { type: 'common', detail: place };
    return { type: 'common', detail: '단지 공통' };
  }

  /* ── 기존 DB 민원과 대조 ────────────────────────────────────── */
  function segs(title) {
    return String(title || '').split(/[·,\s()/~\-\[\]]+/)
      .map(norm)
      .filter(function (x) { return x.length >= 3; });
  }

  function markExisting(items, existing) {
    var pool = (existing || []).map(function (r) {
      return { tg: grams(r.title || ''), seg: segs(r.title), nt: norm(r.title), row: r };
    });
    if (!pool.length) return items;

    items.forEach(function (c) {
      var ct = norm(c.title), csegs = segs(c.title), cg = grams(c.title);
      var pick = null, bestT = 0;
      pool.forEach(function (p) {
        var ts = dice(cg, p.tg);
        // 제목 낱말(3자 이상)이 겹치면 그만큼 가점 — '보일러·온수·난방' ↔ '보일러 노후·에러코드'
        var shared = false;
        csegs.forEach(function (x) { if (p.nt.indexOf(x) !== -1) shared = true; });
        p.seg.forEach(function (x) { if (ct.indexOf(x) !== -1) shared = true; });
        var score = ts + (shared ? 0.12 : 0);
        if (score > bestT) { bestT = score; pick = p; }
      });
      if (!pick) return;
      var same = pick.nt === ct;
      if (same || bestT >= 0.42 || (bestT >= 0.30 && bestT - 0.12 >= 0.18)) {
        c.existing = {
          title: pick.row.title, ticket_no: pick.row.ticket_no || '',
          status: pick.row.status || '', score: +bestT.toFixed(2)
        };
        c.checked = false;
      }
    });
    return items;
  }

  /* ── 메인: 텍스트 → 후보 ────────────────────────────────────── */
  function parse(text, existing) {
    var rd = read(text);
    var names = {};
    rd.msgs.forEach(function (m) {
      var n = cleanSender(m.sender);
      if (n && n.length >= 2 && n.length <= 12) names[n] = 1;
    });
    var nameList = Object.keys(names).filter(function (n) { return /[가-힣A-Za-z]/.test(n); });

    var groups = [], byTopic = {}, dropped = 0, candidates = 0;
    rd.msgs.forEach(function (m) {
      var sender = cleanSender(m.sender);
      var raw = m.text;
      if (!raw) return;
      if (BOT.test(sender) || SYS.test(raw) || MEDIA.test(raw.trim())) { dropped++; return; }
      var txt = cleanText(raw, nameList);
      if (!txt) { dropped++; return; }
      var topic = topicOf(txt);
      if (!isComplaint(txt, topic)) { dropped++; return; }
      candidates++;
      var key = topic.cat + '|' + topic.title;
      var g = byTopic[key];
      if (!g) {
        g = byTopic[key] = { topic: topic, msgs: [] };
        groups.push(g);
      }
      g.msgs.push({ t: m.t, iso: m.iso, text: txt, loc: cleanText(raw, nameList, true) });
    });

    var items = groups.map(function (g, idx) {
      var texts = g.msgs.map(function (x) { return tidy(x.text); }).filter(Boolean);
      var loc = locate(g.topic, g.msgs.map(function (x) { return x.loc; }));
      // 본문: 주제 낱말이 들어 있고 길이가 적당한(20~160자) 문장을 앞쪽으로 — 장문의 딴 얘기·감정글을 피한다
      var kw = g.topic.kw;
      var scored = texts.map(function (t, idx) {
        var hasKw = false;
        for (var k = 0; k < kw.length; k++) if (t.indexOf(kw[k]) !== -1) { hasKw = true; break; }
        var len = t.replace(/\s+/g, ' ').length;
        var score = (hasKw ? 3 : 0) + (len >= 20 && len <= 160 ? 2 : len < 20 ? 0 : 1);
        return { t: t, idx: idx, score: score, len: len };
      });
      scored.sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        return a.idx - b.idx;
      });
      var picked = scored.slice(0, 3).sort(function (a, b) { return a.idx - b.idx; }).map(function (x) { return x.t; });
      var body = '';
      picked.forEach(function (t) {
        var piece = clip(t, 240);
        var next = body ? body + ' / ' + piece : piece;
        if (next.length <= 700) body = next;
      });
      return {
        key: 'c' + idx,
        category: g.topic.cat,
        location_type: loc.type,
        location_detail: loc.detail,
        title: g.topic.title,
        content: body,
        submitted_at: g.msgs[0].iso,
        last_at: g.msgs[g.msgs.length - 1].iso,
        mentions: g.msgs.length,
        checked: true,
        existing: null
      };
    });

    markExisting(items, existing);

    items.sort(function (a, b) {
      if (b.mentions !== a.mentions) return b.mentions - a.mentions;
      return a.submitted_at < b.submitted_at ? 1 : -1;
    });

    return {
      stats: {
        messages: rd.msgs.length,
        system: rd.sys,
        dropped: dropped,
        candidates: candidates,
        items: items.length,
        existing: items.filter(function (i) { return !!i.existing; }).length
      },
      items: items
    };
  }

  K.kakao = { parse: parse, read: read, cleanText: cleanText, grams: grams, dice: dice };
})();
