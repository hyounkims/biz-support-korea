-- 사업장소재지로 인한 INFERENCE_FAILED를 한 번 자동 복구하기 위한 컬럼.
--
-- 왜 필요한가: sigunguRegions.ts의 TODO대로, 어휘에 있는 정식표기 소재지도 원인 불명으로
-- 실패하는 조합이 있다. model-poll이 failed를 보면 소재지를 폴백 값(서울특별시 강남구)으로
-- 바꿔 한 번만 재제출한다 — 이때 원래 신청 정보(input_query)는 그대로 두고 별도 컬럼에
-- 무엇으로 재조회했는지만 남긴다(담당자 화면 추적용, 신청자에게는 "범위를 넓혔다"고만 안내).
--
-- model_task_id가 필요한 이유: 모델 서버는 task_id 재제출을 409로 거부한다(이미 존재).
-- lookup_id는 화면 URL·조회번호로 계속 써야 하므로, 모델 서버에 실제로 보낸 task_id를
-- 별도로 기억해 두고 폴링(`/results`)도 이 값으로 한다.

alter table public.new_applications
  add column if not exists model_task_id text,
  add column if not exists region_fallback_applied boolean not null default false,
  add column if not exists fallback_region text,
  add column if not exists retried_at timestamptz;

comment on column public.new_applications.model_task_id is
  '모델 서버에 실제로 제출한 task_id. null이면 lookup_id를 그대로 쓴 것 — 소재지 폴백
   재제출 때만 lookup_id와 달라진다(예: {lookup_id}-r2).';
comment on column public.new_applications.region_fallback_applied is
  '소재지 폴백 재시도를 이미 한 번 썼는가. true면 다시 실패해도 재시도하지 않고 error로
   확정한다(무한 재시도 방지).';
comment on column public.new_applications.fallback_region is
  '실제로 재조회에 쓴 대체 소재지(예: "서울특별시 강남구"). 신청자 화면에는 소재지명을
   밝히지 않고 "범위를 넓혔다"고만 안내하지만, 담당자 화면에서는 이 값을 보여준다.';
comment on column public.new_applications.retried_at is
  '폴백 재제출 시각. not_found 유예 판정을 created_at이 아니라 이 시각 기준으로 다시
   계산해야 한다 — 안 그러면 재제출 직후 첫 폴링에서 바로 만료로 확정된다.';
