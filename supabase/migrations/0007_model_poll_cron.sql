-- 모델 서버 결과 수집을 1분마다 돌린다 (Edge Function `model-poll` 배치 모드).
--
-- 왜 필요한가: 모델 서버는 콜백을 보내지 않고 `POST /results` 폴링 방식이다. 브라우저만
-- 폴링하면 창을 닫는 동안 아무도 묻지 않아 서버 TTL이 지나면 결과를 잃는다. Vercel Cron은
-- Hobby 플랜에서 분 단위로 돌 수 없어(현재 vercel.json이 주 1회) Supabase에서 돌린다.
--
-- ⚠ 이 파일은 git에 들어간다 — **키를 여기 적지 않는다.** Vault에서 읽는다.
--
-- 적용 전 준비 (Supabase 대시보드 / CLI):
--   1) supabase functions deploy model-poll
--   2) supabase secrets set MODEL_API_URL=http://proxy.tipa-gpu.nhncloud.com:30167 MODEL_API_KEY=...
--      (MODEL_USER_ID는 더 이상 필요 없다 — 서버가 봉투의 user_id를 거부한다.
--       이미 설정돼 있어도 해롭지 않으나, 읽는 코드는 없다.)
--   3) Database > Extensions 에서 pg_cron, pg_net 활성화
--   4) Vault에 두 값 저장:
--        select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
--        select vault.create_secret('<service_role_key>', 'service_role_key');
--   5) supabase db push

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 재적용 시 중복 등록을 막는다.
select cron.unschedule('model-poll-batch')
where exists (select 1 from cron.job where jobname = 'model-poll-batch');

select cron.schedule(
  'model-poll-batch',
  '* * * * *',                       -- 매 분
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
    -- 빈 본문 = 배치 모드. 단건은 브라우저가 lookupId를 넣어 호출한다.
    body    := '{}'::jsonb,
    -- 배치가 최대 20건을 순차 조회하므로 여유를 둔다.
    timeout_milliseconds := 55000
  );
  $$
);

comment on extension pg_cron is
  '모델 서버 결과 폴링 스케줄러. 작업명 model-poll-batch — supabase/functions/model-poll 참조';
