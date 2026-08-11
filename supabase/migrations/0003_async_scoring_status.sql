-- 비동기 스코어링(웹훅 콜백) 지원: 신청 접수 시점에는 결과가 없고,
-- FastAPI 콜백이 도착했을 때만 result가 채워진다.
alter table public.new_applications
  alter column result drop not null,
  add column status text not null default 'pending'
    check (status in ('pending', 'done', 'error')),
  add column error_message text;

-- update는 의도적으로 RLS 정책을 추가하지 않는다.
-- 콜백 엔드포인트(api/score-callback.ts)만 SUPABASE_SERVICE_ROLE_KEY로 RLS를 우회해 갱신한다.
-- anon 키로는 계속 insert/select만 가능 (기존 0002 정책 그대로 유지).
