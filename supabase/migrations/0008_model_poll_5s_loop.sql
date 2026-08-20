-- 결과 수집 폴링을 5초 간격으로 바꾼다 — 단, Supabase pg_cron은 초 단위 스케줄을
-- 지원하지 않는다(2026-08-19 확인: 표준 pg_cron 1.5+ 문법은 있으나 Supabase 쪽 구현에서
-- 동작하지 않아 이후 버전에서 되돌려졌다). 그래서 pg_cron 트리거는 계속 1분 간격으로 두고,
-- 엣지펑션 한 번 실행 안에서 5초 간격 내부 루프를 돌려 실질적인 5초 폴링을 만든다.
--
-- 이 변경으로 브라우저는 더 이상 모델 서버에 직접(엣지펑션 경유) 묻지 않는다 — 대기 순번은
-- 이 루프가 new_applications.server_queue_position에 적어 두고, 브라우저는 기존 3초
-- DB 폴링(getApplicationRow/resolveCase)으로만 그 값을 읽는다.

alter table public.new_applications
  add column if not exists server_queue_position integer;

comment on column public.new_applications.server_queue_position is
  '모델 서버가 준 실제 대기 순번(모르면 null). model-poll 배치 루프만 쓴다.';

-- 배치 루프 동시 실행 방지용 단일 행 락.
-- 1분마다 오는 cron 트리거가 이전 실행(최대 ~55초짜리 백그라운드 루프)과 겹치는 것을 막는다.
create table if not exists public.model_poll_lock (
  id smallint primary key default 1,
  locked_until timestamptz not null default '1970-01-01T00:00:00Z',
  constraint model_poll_lock_singleton check (id = 1)
);

insert into public.model_poll_lock (id, locked_until)
  values (1, '1970-01-01T00:00:00Z')
  on conflict (id) do nothing;

-- service_role(엣지펑션)만 접근한다. RLS를 켜 두고 정책은 만들지 않는다 —
-- anon/authenticated 키로는 select/update 둘 다 막힌다(new_applications의 update와 같은 패턴).
alter table public.model_poll_lock enable row level security;

-- pg_cron 트리거 재등록: 엣지펑션이 이제 즉시 ack를 반환하고(EdgeRuntime.waitUntil로
-- 실제 폴링은 백그라운드에서 계속) 응답하므로, 0007에서 55초로 잡았던 타임아웃을
-- 다시 짧게 되돌린다 — 더 이상 왕복 안에서 배치 전체가 끝나길 기다리지 않는다.
select cron.unschedule('model-poll-batch')
where exists (select 1 from cron.job where jobname = 'model-poll-batch');

select cron.schedule(
  'model-poll-batch',
  '* * * * *',                       -- 매 분 (Supabase pg_cron 최소 단위)
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
               || '/functions/v1/model-poll',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization', 'Bearer '
                   || (select decrypted_secret from vault.decrypted_secrets
                       where name = 'service_role_key')
               ),
    body    := '{}'::jsonb,
    -- ack만 기다리면 되므로 10초면 충분하다. 실제 폴링 루프는 응답과 무관하게 계속된다.
    timeout_milliseconds := 10000
  );
  $$
);

comment on extension pg_cron is
  '모델 서버 결과 폴링 스케줄러(1분 트리거). 실제 5초 간격 반복은 model-poll 함수 내부
   백그라운드 루프가 담당 — jobname model-poll-batch, supabase/functions/model-poll 참조';
