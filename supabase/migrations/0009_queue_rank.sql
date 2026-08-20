-- 신청자 화면에 "대기 몇 번째"를 보여주기 위한 컬럼.
--
-- 왜 필요한가: model-poll의 5초 내부 루프가 이미 pending 목록을 순서대로 가져오고
-- 있는데(0008), 화면은 모델 서버가 준 server_queue_position만 우선해서 쓰도록 되어
-- 있었다. 그런데 실제 모델 서버는 이 값을 거의/전혀 내려주지 않아 신청자 화면엔 대기
-- 순번이 뜬 적이 없었다. 담당자 화면은 자체 DB pending 카운트(getQueuePosition)로 이미
-- 잘 보여주고 있으므로, 같은 계산을 model-poll 루프가 대신 해서 여기 저장해 둔다 —
-- 신청자 화면은 폴링 구조를 바꾸지 않고 이 컬럼만 읽으면 된다.

alter table public.new_applications
  add column if not exists queue_rank integer;

comment on column public.new_applications.queue_rank is
  'model-poll 배치 루프가 5초마다 계산해 넣는 로컬 대기 순번(정체 건 제외, 1부터 시작).
   모델 서버가 준 server_queue_position과 별개 컬럼 — 화면은 server_queue_position을
   우선하고, 없으면 이 값을 쓴다.';
