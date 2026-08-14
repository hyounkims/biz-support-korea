-- 담당자 결정 저장 (설계 §7.2-4)
--
-- 흐름: 신청자 접수 → 모형 심사 → **담당자 결정** → 결과. 지금까지 확정 버튼은 로컬 state라
-- 눌러도 아무 일이 없었다. 결정을 서버에 남겨 검토 리스트와 상세에 반영한다.
--
-- **상태만 저장한다** — 결정 사유나 변경 이력은 남기지 않는다(별도 decisions 테이블 없음).
-- 나중에 이력이 필요해지면 그때 테이블을 만들고 이 컬럼을 최신 상태 캐시로 두면 된다.

alter table public.new_applications
  add column if not exists decision text
    check (decision is null or decision in ('approved', 'rejected', 'held'));

comment on column public.new_applications.decision is
  '담당자 결정: approved(승인 확정) / rejected(거절 확정) / held(보류). null이면 미결정';

-- 담당자 화면은 실인증이 없다(설계 §7.2 — 발표 시연용 모드 전환 스위치).
-- 그래서 anon이 update할 수 있어야 하는데, 행 전체 update를 열면 result·input_query까지
-- 조작할 수 있다. **컬럼 단위 GRANT로 decision만 쓰게 제한**한다 — RLS 정책만으로는
-- 컬럼을 제한할 수 없으므로 두 장치를 함께 쓴다(설계 §4.5 "RLS 정책으로 DB 쪽에서 강제").
grant update (decision) on public.new_applications to anon;

drop policy if exists "anyone_can_set_decision" on public.new_applications;
create policy "anyone_can_set_decision" on public.new_applications
  for update using (true) with check (true);
