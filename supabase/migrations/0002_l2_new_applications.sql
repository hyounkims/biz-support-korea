-- L2: 신규 신청/이의제기 스키마 (PROJECT_DESIGN.md §4.5 SQL 그대로)
-- 원칙: client_results(4.3만 건)는 Supabase에 넣지 않는다. 서비스 사용 중 새로 생기는 것만 저장.
-- 테이블 생성과 RLS는 반드시 한 번에 실행한다 (설계 §10).

-- 설계와 무관했던 초기 부트스트랩 테이블 정리
drop table if exists public.policies;
drop type if exists public.policy_category;

-- 이의제기 (FK 없음: 참조 대상인 client_results가 Supabase 밖에 있음)
create table public.appeals (
  id           uuid primary key default gen_random_uuid(),
  lookup_id    text not null,
  reason_text  text not null check (char_length(reason_text) <= 500),
  status       text not null default 'pending',
  created_at   timestamptz not null default now()
);
alter table public.appeals enable row level security;
create policy "anyone_can_submit_appeal" on public.appeals for insert
  with check (status = 'pending' and lookup_id is not null);

-- 신규 신청: 입력(ScoringRequest)과 결과(CaseResult)를 그대로 저장
create table public.new_applications (
  lookup_id     text primary key default gen_random_uuid()::text,
  input_query   jsonb not null,
  result        jsonb not null,
  created_at    timestamptz not null default now()
);
alter table public.new_applications enable row level security;
create policy "anyone_can_insert_application" on public.new_applications
  for insert with check (true);
create policy "anyone_can_read_own_application" on public.new_applications
  for select using (true);
