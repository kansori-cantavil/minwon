# 칸소리 민원 창구 — 죽동 칸타빌

죽동 칸타빌 입주민이 민원을 접수하고 처리 현황을 확인하는 모바일 웹서비스입니다.
입주민 소통모임 **「칸소리」** 와 **관리사무소**가 함께 운영합니다.

- 주소: <https://kansori-cantavil.github.io/minwon/>
- 문의: 칸소리 총무 (단지 밴드 공지 참고)

## 무엇을 하나요

| 화면 | 내용 |
| --- | --- |
| 현황 | 이번 달 접수·처리중·완료 수, 분야·상태 필터, 공감순 정렬, 관리사무소 회신 표시. 상단 요약 칸을 눌러도 같은 필터가 걸린다 |
| 접수 | 동·호수(비공개) + 분야·위치·제목·내용 + 사진 3장 + 동의 → 서버가 민원번호(`K-YYYYMM-####`) 자동 채번 |
| 내 민원 | 이 기기에서 접수한 민원의 처리 상태 확인 |
| 관리 모드 | `?admin` — 관리사무소 / 칸소리 임원 비밀번호 인증 후 상태 변경·회신·내부 메모 · 헤더 우측 `로그아웃`(하단 링크와 같은 동작) |
| 일괄등록 (임원) | 카카오톡 대화 내보내기(.txt)를 이 기기에서 파싱 → 민원 후보 미리보기·수정 → 선택 항목 일괄 저장('대화 분석') |
| ✨ AI 도우미 | 접수 화면 'AI로 제목·문장 다듬기'(분야·제목·다듬은 본문 제안 + 비슷한 민원), 관리 시트 'AI 회신 초안'(고른 상태에 맞춘 공개 답변 초안) |
| 현황 다운로드 | 통계 탭에서 현재 조회 기준으로 엑셀(.xlsx)·11월 양식 PDF(미리보기·인쇄) 내려받기 — 동·호수 제외 |

긴급(누수·정전·보안)은 이 창구가 아니라 관리사무소 직통 전화(042-824-2082)를 사용합니다.

## 구조

```
index.html            화면 골격(현황·접수·관리)
manifest.webmanifest  홈 화면 추가(PWA) 설정
sw.js                 서비스워커 — 정적 자산만 캐시, HTML은 네트워크 우선
css/app.css           스타일(외부 프레임워크 없음)
js/config.js          Supabase 주소·anon 공개 키·분류 정의·버전
js/util.js            공통 유틸(escape, uuid, 날짜, toast)
js/storage.js         localStorage/sessionStorage 안전 래퍼(사파리 개인정보 보호·인앱브라우저 대응)
js/api.js             Supabase REST/RPC 호출, 10초 AbortController 타임아웃
js/image.js           사진 순차 리사이즈(1280px·200KB·EXIF 제거·5초 타임아웃)
js/ui.js              현황·접수 화면 로직
js/pwa.js             앱 설치/홈 화면 추가 안내(iOS·Android·인앱브라우저 분기)
js/admin.js           관리사무소·임원 모드 (통계·일괄등록·현황 다운로드)
js/kakao.js           카톡 대화 내보내기(.txt) 로컬 파서 — 주제 묶기·개인정보 제거·기존 민원 대조
js/xlsx.js            라이브러리 없이 .xlsx 생성(무압축 ZIP + 인라인 문자열)
js/pdf.js             11월 양식 PDF 미리보기·인쇄(A4 한 장씩 나눠 쪽번호)
js/app.js             진입점
supabase/functions/ai-assist/index.ts   AI 도우미 Edge Function(1단계·2단계)
```

확장 지점: `js/admin.js`의 탭(`민원 처리`·`통계`·`일괄등록`), `js/config.js`의 분류·상태 정의,
`js/ui.js`의 화면 전환.
카톡 등록(일괄등록)은 **칸소리 임원(staff) 모드 전용**입니다 — 관리사무소(office) 화면에는 탭도 통계 안내도 나오지 않습니다(v20261213h).
서버 RPC는 `admin_bulk_import_kakao`(staff 전용, `status='대화 분석'`·`source='kakao'`·`is_public=true`)와
`admin_export_complaints`(동·호수 제외, office는 `대화 분석` 제외)이며 `scripts/bulk_export_migration.sql`에 있습니다.
민원 삭제는 **칸소리 임원(staff) 모드 전용**입니다 — 관리 시트 아래 `민원 삭제`(빨간색) → 번호·제목을 보여 주는
확인 시트를 거쳐야 실행되고, 서버 RPC `admin_delete_complaint`가 `staff` 세션만 받습니다(office·anon 거부).
삭제 시 공감·처리 기록·다른 민원의 중복 참조(대표 연결만 해제, 민원은 남김)·첨부 사진까지 함께 정리합니다
(`scripts/admin_delete_migration.sql`, v20261214b — 삭제한 대표를 가리키던 민원의 '중복' 표시를 목록에서도 바로 푸는 보정은 v20261214c).

## 보안 원칙

- 저장소에는 **anon 공개 키만** 둡니다. `service_role` 키·Supabase 액세스 토큰·관리자 비밀번호는 코드에 없습니다.
- 관리자 인증은 Supabase RPC(`admin_login`)가 **서버에서 bcrypt로 검증**하고, 12시간 세션 토큰을 발급합니다.
  토큰은 `sessionStorage`에만 두므로 탭을 닫으면 사라집니다. 10분에 5회 실패하면 10분 잠깁니다.
- 입주민 화면은 `public_complaints` 뷰만 읽습니다(동·호수·내부 메모 미노출). 원본 테이블은 anon 권한이 없습니다.
- 사진은 canvas 재인코딩으로 EXIF(촬영 위치 포함)를 제거한 뒤 업로드합니다.

## 상태 모델 — '대화 분석'과 안건접수 (v20261213b)

- `status` 값: `received`(접수)·`reviewing`(검토중)·`working`(처리중)·`completed`(완료)·`rejected`(처리불가)·`대화 분석`.
  파생 묶음 `open` = `received`+`reviewing`+`working`(미완료 전체). 공개 목록은 REST(`status=in.(...)`)로,
  관리 목록은 RPC `admin_list_complaints(p_status='open')`로 같은 셋을 건다.
  DB에 CHECK 제약(`complaints_status_chk`)이 있고, `대화 분석`은 `source = 'kakao'` 건에만 허용됩니다(`complaints_analysis_source_chk`).
- 카톡 단체방 대화 분석으로 등록된 49건 가운데 2026-12-21 관리사무소 답변 반영으로 24건이 일반 민원(접수·검토중·처리중·완료)으로 전환되어, 현재 `대화 분석` 상태는 25건입니다. 입주민 접수 폼(anon)은 RLS가 `status = 'received'`·`source = 'web'`만 허용하므로 이 상태를 만들 수 없습니다.
- 입주민 화면: `전체`에서는 `대화 분석`을 빼고, 상태 칩 `완료` 오른쪽의 `대화 분석`을 고를 때만 보입니다. 카톡 건은 배지 `대화 분석`·의견 라벨 `논의 상세`·날짜 `대화`로 표기합니다.
- 임원(`staff`) 관리 모드: 카톡 건을 눌러 `안건접수`(RPC `admin_promote_agenda`)하면 `status = 'received'`,
  `agenda_at = now()`, `author_label`·`dong_ho_private = '칸타빌 단체카톡방'`(v20261221a; 이전 '칸소리'), `public_reply`는 빈칸,
  기존 카톡 논의는 `office_memo`와 `complaint_logs`에 보존됩니다. 목록 정렬은 `coalesce(agenda_at, submitted_at)` 기준입니다.
- 관리사무소(`office`) 관리 모드: `대화 분석` 건을 목록·통계에서 모두 제외합니다(RPC가 역할별로 처리).
- 진행 중(완료·대화 분석 제외) 건이 마지막 변경에서 3일을 넘기면 목록 제목 앞에 빨간 `!`가 붙습니다(`admin_list_complaints`의 `late`).

## 상단 요약 칸 = 필터 바로가기 (v20261213c, 처리중 칸 v20261213e)

- 입주민 현황 위쪽 네 칸(`전체 접수`·`처리중`·`완료`·`대화 분석`)은 상태 필터 버튼입니다. 누르면 아래 상태 칸이 함께 선택되고,
  아래 상태 칸을 눌러도 지금 고른 상태의 칸만 은은하게(연한 파랑 배경 + 테두리) 켜집니다. `접수`·`검토중`처럼 네 칸에 없는 상태는 네 칸 모두 꺼집니다.
- 관리 모드 요약 칸(임원은 `전체 접수`·`중복`·`고유 민원`·`처리중`·`완료`·`대화 분석` 6칸, 관리사무소는 대화 분석을 뺀 5칸)도 같은 방식입니다.
  칸을 누르면 상태·중복 두 축을 그 칸 기준으로 맞춥니다 — 전체 접수 `전체/전체`, 중복 `중복만`, 고유 민원 `고유만`,
  처리중 `미완료(open)+고유만`, 완료 `완료+고유만`, 대화 분석 `대화 분석+고유만`(칸이 세는 수가 중복 제외 기준이라 목록 총건수와 같아집니다).
- **`처리중` 칸 = 미완료 전체(접수+검토중+처리중)**. 누르면 그 셋을 함께 걸러 칸의 숫자와 목록 건수가 정확히 같아집니다
  (입주민은 `open`, 관리자는 `open`+`고유만` = `admin_stats.open_unique`). 그 셋은 아래 상태 칸에서 옅은 '포함' 표시(`.tog.part`)로 보입니다.
  아래 `처리중` 칸(`working`)을 직접 누르면 처리중 상태만 걸리고 위 `처리중` 칸은 꺼집니다(접수·검토중은 빠짐).

## 배포·버전 올리기

GitHub Pages(`main` 브랜치 루트)로 배포됩니다. 파일을 고친 뒤 아래 세 곳의 버전 문자열을 함께 올리면
브라우저·서비스워커 캐시가 자동으로 갱신됩니다.

```bash
# 예: 20261212a → 20261212b
grep -rl '20261212a' index.html sw.js js/*.js | xargs sed -i 's/20261212a/20261212b/g'
```

- `index.html`의 `?v=` 쿼리
- `sw.js`의 `VERSION`(캐시 이름)
- `js/config.js`의 `VERSION`

현재 버전: **v20261221a** — 카톡 안건접수 명의 표시를 「칸타빌 단체카톡방」으로 바꿨다(관리 시트 안내 문구와 서버 RPC `admin_promote_agenda`).

## 통계 탭 데이터 (RPC `admin_stats`)

관리자 통계는 Supabase RPC `admin_stats(p_token)` 한 번으로 내려옵니다(2026-12-12 `by_month` 추가).

- `total`·`month`·`duplicates`·`uniques`·`open_unique`·`completed_unique`·`analysis`·`analysis_unique`·`late`·`by_status`·`by_status_unique`·
  `by_category`·`unique_by_category`·`month_by_category`·`no_reply`·`avg_days` — 누적 요약(`office` 역할이면 `analysis`를 뺐고 셈).
- `by_month` — 접수일(`submitted_at`, Asia/Seoul) 기준 `YYYY-MM` 오름차순 배열. 첫 민원이 있는 달부터
  이번 달까지 **빠진 달도 0건으로** 채웁니다. 각 항목은
  `{ym, label, year, month_no, total, unique, duplicates, by_category, unique_by_category}` 이고
  `by_category`/`unique_by_category` 는 카테고리 5종을 0으로 채워 내려줍니다.
- SQL 원본은 작업자 로컬 `scripts/stats_month_migration.sql`(다른 마이그레이션처럼 `scripts/`는 gitignore).

## ✨ AI 도우미 (v20261215a)

| 단계 | 자리 | 무엇을 하나요 |
| --- | --- | --- |
| 1단계 | 접수 화면 `내용` 아래 **AI로 제목·문장 다듬기** | 쓴 본문을 읽고 분야·제목·다듬은 본문을 카드로 제안. **적용하기**를 눌러야 반영되고(원문 유지·되돌리기 가능), 비슷한 기존 민원은 아래에 안내만 한다(공감 유도, 접수 차단 없음) |
| 2단계 | 관리 시트 `관리소 회신` 위 **AI 회신 초안** | 지금 고른 상태(검토중·처리중·처리완료·처리불가)에 맞는 공개 답변 초안을 회신 칸에 채운다. **자동 저장은 하지 않는다** — 담당자가 확인·수정한 뒤 `저장`을 눌러야 입주민에게 공개된다 |

- 서버: Supabase Edge Function `ai-assist` (`supabase/functions/ai-assist/index.ts`), 모델 `gemini-3.5-flash-lite`
  (무료 티어. 2026-12-15 확인 시 `gemini-2.5-flash` 는 신규 사용자에게 404라 구글 안내대로 flash-lite 로 바꿨고,
  수요 급증에 대비해 한 번 더 재시도한 뒤 `gemini-3.5-flash` 로 넘어간다.)
- 키는 Supabase Secret `GEMINI_API_KEY` 로만 두고 저장소·브라우저에는 없다. 호출이 실패하거나 한도에 걸리면
  500 대신 `{ ok:false, message }` 로 돌려주어 화면이 한국어 안내를 띄운다.
- **개인정보**: 동·호수·전화번호·메일·주민번호·계좌는 ①브라우저에서 한 번, ②Edge Function 에서 한 번 더 가린 뒤에야 AI 로 간다.
  작성자·동·호수·내부 메모는 아예 보내지 않는다. AI 가 지어낸 민원번호는 서버가 버리고, 보내 준 목록에 있는 번호만 남긴다.
- 본문 2,000자·제목 200자·기존 민원 40건으로 입력을 자르고, 인스턴스당 분당 20회로 호출을 제한한다(무료 한도 보호).
