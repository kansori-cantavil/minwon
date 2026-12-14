/* 칸소리 민원 창구 — ai-assist (Supabase Edge Function)
   모델: gemini-3.5-flash-lite (무료 티어) → 안 되면 gemini-3.5-flash 로 한 번 더
         (2026-12-15 확인: 이 프로젝트 키로 gemini-2.5-flash 는 404 'no longer available to new users',
          구글 안내대로 3.5-flash-lite 로 바꿨다. flash-lite 는 thinkingConfig 를 받지 않아 넣지 않는다.)
   모드
     · resident_assist — 입주민 접수 도우미: 분야·제목·다듬은 본문 + 비슷한 기존 민원
     · office_reply    — 관리사무소 회신 초안: 고른 상태(검토중/처리중/처리완료/처리불가)에 맞춘 공개 답변
   원칙
     · 개인정보(동·호수·전화번호·메일·주민번호·계좌)는 AI 로 보내기 전에 서버에서 한 번 더 가린다.
       클라이언트도 보내기 전에 같은 규칙으로 가리지만, 여기서 또 가려 어떤 경로로도 원문이 새지 않게 한다.
     · 실패·한도 초과는 500 이 아니라 200 + { ok:false, message } 로 돌려주어 화면이 친절한 한국어 안내를 띄운다.
     · 본문 2,000자 등 입력 길이를 자른다. 응답은 JSON 스키마로 고정한다. */

const GEMINI = (model: string) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

const LIMIT = {
  body: 2000,
  title: 200,
  existing: 40,
  existingTitle: 120,
  payloadBytes: 32 * 1024,
  attemptTotalMs: 42000
};

const CATEGORIES = ['주차·차량', '시설·승강기', '청소·조경', '보안·출입', '기타'];

const STATUS_LABEL: Record<string, string> = {
  received: '접수',
  reviewing: '검토중',
  working: '처리중',
  completed: '처리완료',
  rejected: '처리불가',
  '접수': '접수',
  '검토중': '검토중',
  '처리중': '처리중',
  '처리완료': '처리완료',
  '완료': '처리완료',
  '처리불가': '처리불가'
};

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400',
  'Vary': 'Origin'
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

function fail(error: string, message: string, status = 200): Response {
  return json({ ok: false, error, message }, status);
}

/* ── 개인정보 가리기 ─────────────────────────────────────────── */
export function maskPII(input: string): string {
  if (!input) return '';
  return input
    .replace(/\d{6}\s*[-–]\s*\d{7}/g, '주민등록번호')                    // 주민등록번호
    .replace(/\d{2,6}\s*[-–]\s*\d{2,6}\s*[-–]\s*\d{2,7}/g, '계좌번호')   // 계좌·카드 번호
    .replace(/(?:\+?82[-\s]?)?0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/g, '연락처') // 전화번호
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '메일주소')
    .replace(/\d{1,3}\s*동(?:\s*\d{1,4}\s*호)?/g, '해당 동')            // 203동 403호 / 203동
    .replace(/\d{1,4}\s*호(?!\s*(?:기|선|차|점|점포|실))/g, '해당 호')   // 403호 (호기·호선은 제외)
    .replace(/\[?\s*차량\s*번호\s*[:：]?\s*[0-9가-힣]{2,4}\s*[0-9가-힣]{4}\s*\]?/g, '차량번호')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function clip(s: string, n: number): string {
  const t = (s || '').toString();
  return t.length > n ? t.slice(0, n) : t;
}

/* ── 가벼운 호출 제한(인스턴스 메모리) — 무료 한도 보호 ───────────── */
const hits = new Map<string, number[]>();
const PER_MIN = 20;
function rateLimited(key: string): boolean {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < 60000);
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 2000) hits.clear();
  return arr.length > PER_MIN;
}

/* ── Gemini 호출 ─────────────────────────────────────────────── */
type GeminiErr = { kind: 'quota' | 'no_key' | 'timeout' | 'upstream' | 'bad_output'; detail?: string };

/* 시도 순서 — 2026-12-15 실측: 3.5-flash 계열은 수요 급증으로 503 이 잦고(같은 순간에도 flash-lite 는 통과),
   flash-lite 가 잠깐 503 을 돌려줄 때가 있어 짧게 쉬었다 다시 부르고, 다른 세대(3.1-flash-lite-preview)도 한 번 섮는다.
   전체 시도는 deadline(42초) 안에서만 — 화면은 그보다 짧게 기다린다. */
const ATTEMPTS: { model: string; wait: number }[] = [
  { model: 'gemini-3.5-flash-lite', wait: 0 },
  { model: 'gemini-3.5-flash-lite', wait: 600 },
  { model: 'gemini-3.1-flash-lite-preview', wait: 0 },
  { model: 'gemini-3.5-flash-lite', wait: 1200 }
];

async function callGemini(key: string, system: string, prompt: string, schema: unknown, maxTokens: number) {
  const notes: string[] = [];
  let kind: GeminiErr['kind'] = 'upstream';
  let lastModel = ATTEMPTS[0].model;
  const deadline = Date.now() + LIMIT.attemptTotalMs;

  for (const at of ATTEMPTS) {
    lastModel = at.model;
    if (at.wait) await new Promise((r) => setTimeout(r, at.wait));
    const left = deadline - Date.now();
    if (left < 3000) { notes.push('deadline'); break; }
    const ms = Math.min(13000, left);
    let res: Response;
    try {
      res = await fetch(GEMINI(at.model), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: maxTokens,
            responseMimeType: 'application/json',
            responseSchema: schema
          }
        }),
        signal: AbortSignal.timeout(ms)
      });
    } catch (e) {
      const name = (e as Error)?.name || '';
      kind = name === 'TimeoutError' ? 'timeout' : 'upstream';
      notes.push(`${at.model}:${name || 'err'}`);
      continue;
    }

    const text = await res.text();
    if (!res.ok) {
      const k: GeminiErr['kind'] = res.status === 429 ? 'quota'
        : (res.status === 403 || res.status === 400) && /API[_ ]?key|permission|denied/i.test(text) ? 'no_key'
        : 'upstream';
      kind = k;
      notes.push(`${at.model}:${res.status}`);
      // 키 문제·한도는 다른 모델을 불러도 같은 결과라 바로 돌려준다
      if (k === 'no_key' || k === 'quota') return { err: { kind: k, detail: notes.join(', ') }, model: lastModel };
      continue;
    }

    let data: any = null;
    try { data = JSON.parse(text); } catch { /* 아래에서 처리 */ }
    const parts = data?.candidates?.[0]?.content?.parts;
    const out = Array.isArray(parts) ? parts.map((p: any) => p?.text || '').join('') : '';
    const reason = data?.candidates?.[0]?.finishReason;
    if (!out.trim()) {
      kind = reason === 'SAFETY' ? 'bad_output' : 'upstream';
      notes.push(`${at.model}:empty(${reason || ''})`);
      continue;
    }
    return { text: out, model: at.model };
  }

  return { err: { kind, detail: notes.join(', ') }, model: lastModel };
}

function parseJsonLoose(text: string): any {
  const direct = (() => { try { return JSON.parse(text); } catch { return null; } })();
  if (direct) return direct;
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try { return JSON.parse(text.slice(a, b + 1)); } catch { /* noop */ }
  }
  return null;
}

function friendly(err: GeminiErr): { error: string; message: string } {
  switch (err.kind) {
    case 'quota':
      return { error: 'quota', message: '지금 AI 사용량이 많아 잠시 쉬고 있어요. 1~2분 뒤 다시 눌러 주세요.' };
    case 'no_key':
      return { error: 'no_key', message: 'AI 연결 설정(키)에 문제가 있어요. 칸소리 총무에게 알려 주세요.' };
    case 'timeout':
      return { error: 'timeout', message: 'AI 답변이 늦어지고 있어요. 잠시 뒤 다시 눌러 주세요.' };
    case 'bad_output':
      return { error: 'bad_output', message: 'AI가 답을 정리하지 못했어요. 다시 한 번 눌러 주세요.' };
    default:
      return { error: 'upstream', message: 'AI에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.' };
  }
}

/* ── 1단계: 입주민 접수 도우미 ────────────────────────────────── */
const RESIDENT_SYSTEM = `너는 대한민국 아파트 단지(대전 죽동 칸타빌)의 입주민 소통모임 '칸소리'와 관리사무소가 함께 쓰는 민원 접수 창구의 도우미다.
입주민이 적은 민원을 읽고 ①분야 ②제목 ③다듬은 내용을 만들고 ④기존 민원 중 비슷한 것을 골라 알려 준다.

지켜야 할 것
- 사실만 다듬는다. 입주민이 쓰지 않은 내용·날짜·장소·원인·해결 약속을 새로 만들지 않는다.
- 개인정보(이름, 동·호수, 전화번호, 차량번호, 메일)는 절대 쓰지 않는다. 입력에 그런 표시가 있으면 옮기지 않는다.
  '해당 동', '해당 호', '연락처', '메일주소', '주민등록번호' 처럼 가려진 표시는 문장에서 아예 빼고 자연스럽게 다시 쓴다.
  개인정보를 다시 달라고 요청하는 문장도 쓰지 않는다.
- 분야는 다음 다섯 중 하나만 고른다: 주차·차량 / 시설·승강기 / 청소·조경 / 보안·출입 / 기타
  (입주민이 이미 분야를 골랐더라도 내용과 맞지 않으면 내용에 맞는 분야를 고른다.)
- 제목: 30자 안팎(최대 38자). 어디서 무엇이 불편한지 한눈에. 마침표·느낌표 없이. 동·호수 표기 금지.
  예) "지하 출입구 차단기 인식이 자주 늦어요"
- 다듬은 내용: 400자 안팎(최대 480자). 정중한 존댓말('~합니다 / ~해 주세요'). 언제·어디서·어떤 불편인지 차례로,
  요청은 마지막 한 문장으로. 문단은 2~3개까지만, 각 문단은 짧게.
- similar_tickets: 기존 민원 목록에서 '같은 문제'라고 볼 수 있는 것만 최대 3건. 억지로 고르지 말고 없으면 빈 배열.
  ticket_no 는 목록에 있는 값을 글자 그대로 쓴다. reason 은 25자 안팎('같은 차단기 인식 지연 문제').`;

const RESIDENT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    category: { type: 'STRING', enum: CATEGORIES },
    title: { type: 'STRING' },
    polished_body: { type: 'STRING' },
    similar_tickets: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          ticket_no: { type: 'STRING' },
          reason: { type: 'STRING' }
        },
        required: ['ticket_no', 'reason'],
        propertyOrdering: ['ticket_no', 'reason']
      }
    }
  },
  required: ['category', 'title', 'polished_body', 'similar_tickets'],
  propertyOrdering: ['category', 'title', 'polished_body', 'similar_tickets']
};

type Existing = { ticket_no: string; title: string; category: string };

async function residentAssist(key: string, p: { body: string; title: string; category: string; existing: Existing[] }) {
  const lines: string[] = [];
  lines.push('[입주민이 적은 민원]');
  lines.push('분야(입주민이 고른 값): ' + (p.category ? p.category : '아직 고르지 않음'));
  lines.push('제목: ' + (p.title ? p.title : '(비어 있음)'));
  lines.push('내용:');
  lines.push(p.body);
  lines.push('');
  lines.push('[기존에 접수된 민원 — ticket_no | 분야 | 제목]');
  if (p.existing.length) {
    p.existing.forEach((x, i) => {
      lines.push(`${i + 1}. ${x.ticket_no} | ${x.category} | ${x.title}`);
    });
  } else {
    lines.push('(없음)');
  }
  lines.push('');
  lines.push('위 민원을 다듬어 JSON 으로만 답한다.');

  const r = await callGemini(key, RESIDENT_SYSTEM, lines.join('\n'), RESIDENT_SCHEMA, 1400);
  if (r.err) return { err: r.err, model: r.model };
  const data = parseJsonLoose(r.text || '');
  if (!data || typeof data !== 'object') return { err: { kind: 'bad_output' } as GeminiErr, model: r.model };

  const category = CATEGORIES.includes(String(data.category)) ? String(data.category) : (p.category && CATEGORIES.includes(p.category) ? p.category : '기타');
  const title = clip(maskPII(String(data.title || '')).replace(/[.!?]+$/, ''), 40).trim();
  const polished = clip(maskPII(String(data.polished_body || '')), 500).trim();

  // 모델이 지어낸 민원번호는 버린다 — 보내 준 목록에 있는 것만 남긴다
  const byNo = new Map(p.existing.map((x) => [x.ticket_no, x]));
  const seen = new Set<string>();
  const similar: { ticket_no: string; title: string; reason: string }[] = [];
  for (const s of Array.isArray(data.similar_tickets) ? data.similar_tickets : []) {
    const no = String(s?.ticket_no || '').trim();
    const hit = byNo.get(no);
    if (!hit || seen.has(no)) continue;
    seen.add(no);
    similar.push({ ticket_no: no, title: hit.title, reason: clip(String(s?.reason || '').trim(), 60) });
    if (similar.length >= 3) break;
  }

  if (!title && !polished) return { err: { kind: 'bad_output' } as GeminiErr, model: r.model };
  return { data: { category, title, polished_body: polished, similar_tickets: similar }, model: r.model };
}

/* ── 2단계: 관리사무소 회신 초안 ───────────────────────────────── */
const OFFICE_SYSTEM = `너는 대전 죽동 칸타빌 관리사무소에서 입주민 민원에 답하는 담당자다.
주어진 민원과 담당자가 고른 처리 상태에 맞춰, 입주민 화면에 그대로 공개되는 '회신 초안'을 쓴다.

지켜야 할 것
- 공손한 존댓말. 3문장 이내, 200자 안팎(최대 300자). 인사는 짧게 한 번만.
- 확인되지 않은 사실을 만들지 않는다. 구체적 날짜·금액·업체명·완료 시점·원인 단정은 쓰지 않는다.
  ('조속히 확인하겠습니다', '확인되는 대로 알려 드리겠습니다' 같은 표현으로)
- 민원에 실제로 나온 대상(위치·설비·증상)만 언급한다. 동·호수·이름·연락처는 쓰지 않는다.
- 상태별 어조
  · 검토중: 접수 확인 → 확인 중 → 결과를 다시 알리겠다
  · 처리중: 접수 확인 → 조치가 진행 중 → 마무리되면 알리겠다
  · 처리완료: 조치 완료 → 불편을 드려 죄송 → 알려 주셔서 감사
  · 처리불가: 규정·권한·예산상 어렵다는 점 → 가능한 대안(직접 문의·다른 창구) → 양해 부탁
- 같은 문장을 반복하지 않고, 첫 문장에서 민원의 핵심을 한 번 짚어 준다.
- 제목을 그대로 되풀이하지 말고 자연스러운 문장으로 푼다.`;

const OFFICE_SCHEMA = {
  type: 'OBJECT',
  properties: { reply_draft: { type: 'STRING' } },
  required: ['reply_draft'],
  propertyOrdering: ['reply_draft']
};

async function officeReply(key: string, p: { title: string; body: string; category: string; status: string }) {
  const label = STATUS_LABEL[p.status] || '검토중';
  const lines = [
    '[민원]',
    '분야: ' + (p.category || '기타'),
    '제목: ' + (p.title || '(없음)'),
    '내용: ' + (p.body || '(없음)'),
    '',
    '[담당자가 고른 처리 상태]',
    label,
    '',
    `위 민원에 대해 '${label}' 상태에 맞는 회신 초안을 JSON 으로만 답한다.`
  ];
  const r = await callGemini(key, OFFICE_SYSTEM, lines.join('\n'), OFFICE_SCHEMA, 800);
  if (r.err) return { err: r.err, model: r.model };
  const data = parseJsonLoose(r.text || '');
  const draft = clip(maskPII(String(data?.reply_draft || '')), 500).trim();
  if (!draft) return { err: { kind: 'bad_output' } as GeminiErr, model: r.model };
  return { data: { reply_draft: draft }, model: r.model };
}

/* ── 엔트리 ─────────────────────────────────────────────────── */
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return fail('method', 'POST 로 불러 주세요', 405);

  const key = Deno.env.get('GEMINI_API_KEY') || '';
  if (!key) return fail('no_key', 'AI 연결 설정(키)이 아직 없어요. 칸소리 총무에게 알려 주세요.');

  const raw = await req.text();
  if (raw.length > LIMIT.payloadBytes) return fail('too_large', '글이 너무 길어요. 내용을 조금 줄여 주세요.');
  let payload: any = null;
  try { payload = JSON.parse(raw); } catch { return fail('bad_request', '요청 형식을 알아보지 못했어요'); }
  if (!payload || typeof payload !== 'object') return fail('bad_request', '요청 형식을 알아보지 못했어요');

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anon';
  if (rateLimited(ip)) return fail('rate', '잠깐 사이에 너무 여러 번 불렀어요. 조금 뒤에 다시 눌러 주세요.');

  const mode = String(payload.mode || '');
  try {
    if (mode === 'resident_assist') {
      const body = maskPII(clip(String(payload.body || ''), LIMIT.body));
      if (body.length < 5) return fail('empty', '민원 내용을 5자 이상 적어 주세요');
      const title = maskPII(clip(String(payload.title || ''), LIMIT.title));
      const category = CATEGORIES.includes(String(payload.category)) ? String(payload.category) : '';
      const existing: Existing[] = (Array.isArray(payload.existing_complaints) ? payload.existing_complaints : [])
        .slice(0, LIMIT.existing)
        .map((x: any) => ({
          ticket_no: clip(String(x?.ticket_no || ''), 24).trim(),
          title: maskPII(clip(String(x?.title || ''), LIMIT.existingTitle)),
          category: CATEGORIES.includes(String(x?.category)) ? String(x.category) : '기타'
        }))
        .filter((x: Existing) => !!x.ticket_no && !!x.title);

      const out = await residentAssist(key, { body, title, category, existing });
      if (out.err) return json({ ok: false, mode, ...friendly(out.err), detail: out.err.detail });
      return json({ ok: true, mode, model: out.model, data: out.data });
    }

    if (mode === 'office_reply') {
      const body = maskPII(clip(String(payload.body || ''), LIMIT.body));
      const title = maskPII(clip(String(payload.title || ''), LIMIT.title));
      if (!title && !body) return fail('empty', '민원 내용이 비어 있어요');
      const category = CATEGORIES.includes(String(payload.category)) ? String(payload.category) : '기타';
      const status = String(payload.status || 'reviewing');
      const out = await officeReply(key, { title, body, category, status });
      if (out.err) return json({ ok: false, mode, ...friendly(out.err), detail: out.err.detail });
      return json({ ok: true, mode, model: out.model, data: out.data });
    }

    return fail('bad_mode', '알 수 없는 모드예요', 400);
  } catch (e) {
    return fail('error', 'AI 처리 중 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.', 200);
  }
});
