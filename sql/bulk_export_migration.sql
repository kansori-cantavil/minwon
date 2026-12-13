-- 칸소리 민원 창구 — 카톡 일괄등록(임원 전용) + 현황 내보내기 RPC (v20261213h)
-- 1) admin_bulk_import_kakao : 카톡 대화 분석으로 뽑은 후보를 '대화 분석' 상태로 일괄 저장 (staff 전용)
-- 2) admin_export_complaints : 현황 다운로드(엑셀·PDF)용 전체 목록 — 동·호수 제외, office 는 '대화 분석' 제외

-- ── 1. 카톡 일괄등록 ─────────────────────────────────────────────
create or replace function public.admin_bulk_import_kakao(p_token text, p_items jsonb)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, extensions
as $$
declare
  v_role text;
  v_item jsonb;
  v_n int := 0;
  v_skip int := 0;
  v_ids jsonb := '[]'::jsonb;
  v_id uuid;
  v_title text;
  v_content text;
  v_cat text;
  v_loc text;
  v_detail text;
  v_sub timestamptz;
  v_batch text;
begin
  v_role := public.admin_session_role(p_token);
  if v_role is null then return jsonb_build_object('ok', false, 'error', 'unauthorized'); end if;
  -- 카톡 일괄등록은 칸소리 임원 전용 (관리사무소는 화면에도, 서버에도 없다)
  if v_role <> 'staff' then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    return jsonb_build_object('ok', false, 'error', 'bad_items');
  end if;
  if jsonb_array_length(p_items) = 0 then return jsonb_build_object('ok', false, 'error', 'empty'); end if;
  if jsonb_array_length(p_items) > 200 then return jsonb_build_object('ok', false, 'error', 'too_many'); end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_title := left(btrim(coalesce(v_item->>'title', '')), 80);
    if v_title = '' then
      v_skip := v_skip + 1;
      continue;
    end if;

    -- 같은 제목의 '대화 분석' 건이 이미 있으면 건너뛴다(같은 파일을 두 번 올려도 중복이 쌓이지 않게)
    if exists (select 1 from public.complaints c
                where c.status = '대화 분석'
                  and lower(btrim(c.title)) = lower(v_title)) then
      v_skip := v_skip + 1;
      continue;
    end if;

    v_content := left(btrim(coalesce(v_item->>'content', '')), 2000);
    v_cat := coalesce(nullif(btrim(v_item->>'category'), ''), '기타');
    if v_cat not in ('주차·차량', '시설·승강기', '청소·조경', '보안·출입', '기타') then
      v_cat := '기타';
    end if;
    v_loc := coalesce(nullif(btrim(v_item->>'location_type'), ''), 'common');
    if v_loc not in ('common', 'dong', 'parking') then v_loc := 'common'; end if;
    v_detail := nullif(left(btrim(coalesce(v_item->>'location_detail', '')), 60), '');
    begin
      v_sub := nullif(btrim(coalesce(v_item->>'submitted_at', '')), '')::timestamptz;
    exception when others then
      v_sub := null;
    end;
    v_sub := coalesce(v_sub, now());
    v_batch := to_char(v_sub at time zone 'Asia/Seoul', 'YYYY-MM');

    insert into public.complaints
      (source, category, location_type, location_detail, title, content,
       status, is_public, dong_ho_private, author_label, submitted_at, batch_month)
    values
      ('kakao', v_cat, v_loc, v_detail, v_title, coalesce(v_content, ''),
       '대화 분석', true, null, null, v_sub, v_batch)
    returning id into v_id;

    v_n := v_n + 1;
    v_ids := v_ids || to_jsonb(v_id);
  end loop;

  return jsonb_build_object('ok', true, 'role', v_role, 'inserted', v_n, 'skipped', v_skip, 'ids', v_ids);
end $$;
revoke all on function public.admin_bulk_import_kakao(text, jsonb) from public;
grant execute on function public.admin_bulk_import_kakao(text, jsonb) to anon, authenticated;

-- ── 2. 현황 내보내기 (엑셀·PDF 공통) ─────────────────────────────
-- 동·호수(dong_ho_private)는 어떤 역할에도 내보내지 않는다.
-- 관리사무소(office)는 '대화 분석' 건을 내보내지 않는다(화면과 같은 기준).
create or replace function public.admin_export_complaints(
  p_token text,
  p_status text default null,
  p_category text default null,
  p_dup text default null,
  p_limit integer default 2000
)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, extensions
as $$
declare
  v_role text;
  v_status text := nullif(nullif(p_status, ''), 'all');
  v_category text := nullif(nullif(p_category, ''), 'all');
  v_dup text := nullif(nullif(p_dup, ''), 'all');
  v_statuses text[];
  v_limit int := least(greatest(coalesce(p_limit, 2000), 1), 5000);
  v_total int;
  v_rows jsonb;
begin
  v_role := public.admin_session_role(p_token);
  if v_role is null then return jsonb_build_object('ok', false, 'error', 'unauthorized'); end if;
  if v_dup not in ('dup', 'unique') then v_dup := null; end if;
  if v_role = 'office' and v_status = '대화 분석' then v_status := null; end if;

  if v_status = 'open' then
    v_statuses := array['received', 'reviewing', 'working'];
  elsif v_status is null then
    v_statuses := null;
  else
    v_statuses := array[v_status];
  end if;

  select count(*) into v_total
    from public.complaints c
   where (v_role <> 'office' or c.status <> '대화 분석')
     and (v_statuses is null or c.status = any (v_statuses))
     and (v_category is null or c.category = v_category)
     and (v_dup is null or (v_dup = 'dup' and c.duplicate_of is not null)
                       or (v_dup = 'unique' and c.duplicate_of is null));

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows from (
    select c.ticket_no, c.category, c.status, c.location_type, c.location_detail,
           c.title, c.content, c.public_reply, c.author_label, c.source,
           coalesce(c.agenda_at, c.submitted_at) as shown_at,
           c.submitted_at, c.completed_at
      from public.complaints c
     where (v_role <> 'office' or c.status <> '대화 분석')
       and (v_statuses is null or c.status = any (v_statuses))
       and (v_category is null or c.category = v_category)
       and (v_dup is null or (v_dup = 'dup' and c.duplicate_of is not null)
                         or (v_dup = 'unique' and c.duplicate_of is null))
     order by coalesce(c.agenda_at, c.submitted_at) desc
     limit v_limit
  ) t;

  return jsonb_build_object('ok', true, 'role', v_role, 'total', v_total, 'rows', v_rows);
end $$;
revoke all on function public.admin_export_complaints(text, text, text, text, integer) from public;
grant execute on function public.admin_export_complaints(text, text, text, text, integer) to anon, authenticated;

select 'ok' as result;
