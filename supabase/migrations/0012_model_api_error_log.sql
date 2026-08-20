-- 모델 서버 호출 실패 로그 — "어떤 콜을 언제 보냈고 결과가 뭐였는지"를 남긴다.
--
-- 왜 필요한가: 지금까지 실패는 new_applications.error_message에만 기록됐다. 그 컬럼은
-- **행마다 최신 값 하나만 덮어써서** 언제·무슨 요청으로·서버가 정확히 뭐라고 답했는지가
-- 남지 않는다(재시도가 여러 번이면 이전 실패는 사라진다). 이 테이블은 append-only라
-- 실패 이력을 전부 보존한다 — 2026-08-20에 겪은 것처럼 모델 서버가 통째로 죽었을 때
-- "언제부터 안 됐는지"를 사후에 알 방법이 지금까지 없었다.
--
-- 성공한 호출은 기록하지 않는다 — 이 테이블은 문제를 좇기 위한 것이지 전체 호출 감사
-- 로그가 아니다(전량 기록은 이 프로젝트 트래픽 규모에서 실익 없이 테이블만 키운다).

create table if not exists public.model_api_error_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  -- 우리 쪽 어디서 호출했는가: 'api/score'(제출) | 'model-poll'(결과 조회·소재지 폴백 재제출)
  source text not null,
  -- 모델 서버 쪽 엔드포인트: '/model' | '/results'
  endpoint text not null,
  -- 배치 조회(/results)는 여러 task_id를 한 번에 보내므로 배열로 둔다.
  -- 단건 호출(/model)은 원소 1개짜리 배열로 통일해 컬럼을 나누지 않는다.
  task_ids text[] not null,
  -- 화면에서 이 실패를 찾아볼 조회번호. 배치 조회는 여러 건에 걸치므로 null일 수 있다.
  lookup_id text,
  -- 실제로 보낸 요청 본문 — 무엇을 보냈는지 그대로 남긴다(디버깅에 원본이 필요하다,
  -- 이 프로젝트의 다른 곳과 같은 원칙: 원본을 변환해서만 저장하지 않는다).
  request_body jsonb,
  -- null이면 응답 자체를 못 받은 것(네트워크 오류·타임아웃) — 상태 코드가 있는 실패와 구분된다.
  http_status int,
  response_body text,
  error_message text not null
);

comment on table public.model_api_error_log is
  '모델 서버 호출 실패 이력. 성공은 기록하지 않는다 — new_applications.error_message는
   최신 값만 남아 이력 추적이 안 됐던 것을 보완한다.';

-- model_poll_lock과 같은 패턴 — service_role(Vercel 함수·Edge Function)만 쓴다.
-- 담당자 화면에 조회 UI가 생기면 그때 select 정책을 추가한다.
alter table public.model_api_error_log enable row level security;

create index if not exists model_api_error_log_created_at_idx
  on public.model_api_error_log (created_at desc);
create index if not exists model_api_error_log_lookup_id_idx
  on public.model_api_error_log (lookup_id)
  where lookup_id is not null;
