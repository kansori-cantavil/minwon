/* 칸소리 민원 창구 — config.js (v: 20261213h) */
(function () {
  var C = {
    VERSION: '20261213h',
    SUPABASE_URL: 'https://oyejvhjhnvtsqdyzgduw.supabase.co',
    SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im95ZWp2aGpobnZ0c3FkeXpnZHV3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5ODg4NzEsImV4cCI6MjExMjU2NDg3MX0.CiehEx8umctPuK3J-pl4DoLeszrbwLLNWmwn0Vo28N4',
    BUCKET: 'complaint-photos',
    OFFICE_PHONE: '0428242082',
    OFFICE_PHONE_LABEL: '042-824-2082',
    PHOTO_MAX: 3,
    PAGE_SIZE: 20,
    CATEGORIES: ['주차·차량', '시설·승강기', '청소·조경', '보안·출입', '기타'],
    CATEGORY_SHORT: { '주차·차량': '주차', '시설·승강기': '시설', '청소·조경': '조경·청소', '보안·출입': '보안' },
    LOCATIONS: [
      { k: 'common', v: '단지 공통' },
      { k: 'dong', v: '동·라인' },
      { k: 'parking', v: '지하주차장' }
    ],
    // 카톡 단체방 대화 분석으로 등록된 민원은 '대화 분석' 상태로만 들어온다(입주민 접수 폼에서는 고를 수 없다)
    ANALYSIS_STATUS: '대화 분석',
    STATUS: {
      received: { label: '접수', cls: 'b-new' },
      reviewing: { label: '검토중', cls: 'b-prog' },
      working: { label: '처리중', cls: 'b-prog' },
      completed: { label: '완료', cls: 'b-done' },
      rejected: { label: '처리불가', cls: 'b-hold' },
      '대화 분석': { label: '대화 분석', cls: 'b-talk' }
    },
    ROLES: { office: '관리사무소', staff: '칸소리 임원' }
  };
  window.KM = window.KM || {};
  window.KM.config = C;
})();
