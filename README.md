# 칸소리 민원 창구 — 죽동 칸타빌

죽동 칸타빌 입주민이 민원을 접수하고 처리 현황을 확인하는 모바일 웹서비스입니다.
입주민 소통모임 **「칸소리」** 와 **관리사무소**가 함께 운영합니다.

- 주소: <https://kansori-cantavil.github.io/minwon/>
- 문의: 칸소리 총무 (단지 밴드 공지 참고)

## 무엇을 하나요

| 화면 | 내용 |
| --- | --- |
| 현황 | 이번 달 접수·처리중·완료 수, 분야·상태 필터, 공감순 정렬, 관리사무소 회신 표시 |
| 접수 | 동·호수(비공개) + 분야·위치·제목·내용 + 사진 3장 + 동의 → 서버가 민원번호(`K-YYYYMM-####`) 자동 채번 |
| 내 민원 | 이 기기에서 접수한 민원의 처리 상태 확인 |
| 관리 모드 | `?admin` — 관리사무소 / 칸소리 임원 비밀번호 인증 후 상태 변경·회신·내부 메모 |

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
js/admin.js           관리사무소·임원 모드 (통계 탭: 월별 누적 막대·카테고리별 가로 막대)
js/app.js             진입점
```

확장 지점: `js/admin.js`의 탭(`민원 처리`·`통계`·`일괄등록`), `js/config.js`의 분류·상태 정의,
`js/ui.js`의 화면 전환. 입주민 인증과 카톡 일괄등록은 같은 자리에 붙일 수 있게 비워 두었습니다.

## 보안 원칙

- 저장소에는 **anon 공개 키만** 둡니다. `service_role` 키·Supabase 액세스 토큰·관리자 비밀번호는 코드에 없습니다.
- 관리자 인증은 Supabase RPC(`admin_login`)가 **서버에서 bcrypt로 검증**하고, 12시간 세션 토큰을 발급합니다.
  토큰은 `sessionStorage`에만 두므로 탭을 닫으면 사라집니다. 10분에 5회 실패하면 10분 잠깁니다.
- 입주민 화면은 `public_complaints` 뷰만 읽습니다(동·호수·내부 메모 미노출). 원본 테이블은 anon 권한이 없습니다.
- 사진은 canvas 재인코딩으로 EXIF(촬영 위치 포함)를 제거한 뒤 업로드합니다.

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

## 통계 탭 데이터 (RPC `admin_stats`)

관리자 통계는 Supabase RPC `admin_stats(p_token)` 한 번으로 내려옵니다(2026-12-12 `by_month` 추가).

- `total`·`month`·`duplicates`·`uniques`·`open_unique`·`completed_unique`·`by_status`·`by_status_unique`·
  `by_category`·`unique_by_category`·`month_by_category`·`no_reply`·`avg_days` — 누적 요약.
- `by_month` — 접수일(`submitted_at`, Asia/Seoul) 기준 `YYYY-MM` 오름차순 배열. 첫 민원이 있는 달부터
  이번 달까지 **빠진 달도 0건으로** 채웁니다. 각 항목은
  `{ym, label, year, month_no, total, unique, duplicates, by_category, unique_by_category}` 이고
  `by_category`/`unique_by_category` 는 카테고리 5종을 0으로 채워 내려줍니다.
- SQL 원본은 작업자 로컬 `scripts/stats_month_migration.sql`(다른 마이그레이션처럼 `scripts/`는 gitignore).
