-- 0013: 영어 번역 컬럼/메모리 테이블/트리거/스윕 cron (설계 §3.3)

alter table public.new_applications
  add column if not exists result_en jsonb,
  add column if not exists error_message_en text,
  add column if not exists translation_status text,
  add column if not exists translation_attempts int not null default 0,
  add column if not exists translated_at timestamptz;

alter table public.new_applications
  drop constraint if exists new_applications_translation_status_check;
alter table public.new_applications
  add constraint new_applications_translation_status_check
  check (translation_status is null or translation_status in ('pending', 'done', 'error'));

create table if not exists public.translation_memory (
  ko text primary key,
  en text not null,
  source text not null check (source in ('glossary', 'llm')),
  created_at timestamptz default now()
);

alter table public.translation_memory enable row level security;
-- 정책 없음: service_role(엣지펑션)만 접근한다.

comment on table public.translation_memory is
  '한국어 문구 -> 영어 번역 메모리. glossary(시드) 또는 llm(translate-row)이 채운다.';

-- BEFORE: result/error_message가 바뀌면 번역을 처음부터 다시 한다.
create or replace function public.new_applications_translation_reset()
returns trigger
language plpgsql
as $$
begin
  if NEW.status in ('done', 'error')
     and (NEW.result is distinct from OLD.result
          or NEW.error_message is distinct from OLD.error_message) then
    NEW.translation_status := 'pending';
    NEW.result_en := null;
    NEW.error_message_en := null;
    NEW.translation_attempts := 0;
  end if;
  return NEW;
end;
$$;

drop trigger if exists new_applications_translation_reset on public.new_applications;
create trigger new_applications_translation_reset
  before update on public.new_applications
  for each row execute function public.new_applications_translation_reset();

-- AFTER: pending으로 바뀐 순간 translate-row를 부른다. UPDATE를 절대 실패시키지 않는다.
create or replace function public.new_applications_translation_kick()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, vault, net
as $$
begin
  if NEW.translation_status = 'pending'
     and OLD.translation_status is distinct from 'pending' then
    begin
      perform net.http_post(
        url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
                   || '/functions/v1/translate-row',
        headers := jsonb_build_object(
                     'Content-Type', 'application/json',
                     'Authorization', 'Bearer '
                       || (select decrypted_secret from vault.decrypted_secrets
                           where name = 'service_role_key')
                   ),
        body    := jsonb_build_object('lookupId', NEW.lookup_id),
        timeout_milliseconds := 10000
      );
    exception when others then
      null;
    end;
  end if;
  return NEW;
end;
$$;

revoke execute on function public.new_applications_translation_kick() from public, anon, authenticated;

drop trigger if exists new_applications_translation_kick on public.new_applications;
create trigger new_applications_translation_kick
  after update on public.new_applications
  for each row execute function public.new_applications_translation_kick();

select cron.unschedule('translate-sweep')
where exists (select 1 from cron.job where jobname = 'translate-sweep');

select cron.schedule(
  'translate-sweep',
  '* * * * *',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
               || '/functions/v1/translate-row',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization', 'Bearer '
                   || (select decrypted_secret from vault.decrypted_secrets
                       where name = 'service_role_key')
               ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
  $$
);
