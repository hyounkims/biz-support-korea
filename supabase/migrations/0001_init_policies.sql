-- 소상공인 정책지원 초기 스키마
-- Supabase SQL Editor 에 붙여넣거나 `supabase db push` 로 적용하세요.

create type policy_category as enum (
  'funding',    -- 자금지원
  'tax',        -- 세제혜택
  'consulting', -- 경영컨설팅
  'education',  -- 교육
  'startup',    -- 창업지원
  'etc'         -- 기타
);

create table if not exists public.policies (
  id             uuid primary key default gen_random_uuid(),
  title          text not null,
  category       policy_category not null default 'etc',
  organization   text not null,
  summary        text not null,
  target         text,
  support_amount text,
  apply_url      text,
  start_date     date,
  end_date       date,
  region         text,
  created_at     timestamptz not null default now()
);

create index if not exists policies_category_idx on public.policies (category);
create index if not exists policies_end_date_idx on public.policies (end_date);

-- RLS: 정책 정보는 누구나 조회 가능(공개), 쓰기는 인증 필요
alter table public.policies enable row level security;

create policy "policies are viewable by everyone"
  on public.policies for select
  using (true);

create policy "authenticated users can insert policies"
  on public.policies for insert
  to authenticated
  with check (true);

-- 예시 시드 데이터
insert into public.policies (title, category, organization, summary, target, support_amount, region)
values
  ('소상공인 정책자금 융자', 'funding', '소상공인시장진흥공단', '저금리 운영자금 및 시설자금 융자 지원', '전국 소상공인', '최대 7천만원', '전국'),
  ('노란우산공제 가입 지원', 'tax', '중소기업중앙회', '폐업·노후 대비 공제 및 소득공제 혜택', '소상공인·자영업자', '연 최대 500만원 소득공제', '전국'),
  ('소상공인 경영개선 컨설팅', 'consulting', '소상공인시장진흥공단', '전문가 1:1 경영·마케팅 컨설팅 제공', '업력 1년 이상 소상공인', '무료(자부담 일부)', '전국'),
  ('신사업창업사관학교', 'startup', '소상공인시장진흥공단', '예비창업자 대상 교육 및 창업 지원금', '예비 창업자', '점포경영체험 + 사업화 자금', '전국');
