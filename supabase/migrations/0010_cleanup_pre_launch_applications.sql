-- 5초 폴링·신용점수 선택입력 수정 배포(2026-08-19) 이전에 쌓인 테스트성 신청 데이터 정리.
--
-- KST 자정을 오프셋으로 직접 못박는다 — 0005에서 DB 세션 타임존을 KST로 바꿨지만
-- timestamptz 컬럼 자체는 내부적으로 UTC 순간을 저장하므로, 세션 타임존 설정에
-- 기대지 않고 여기서 명시한다.
--
-- appeals 테이블은 new_applications를 참조하지 않는다(과거 이력 client_results용이고,
-- 신규 신청 이의제기 흐름은 현재 스텁이라 Supabase에 아무것도 쓰지 않는다) — 같이 지울
-- 것이 없다.
delete from public.new_applications
where created_at < '2026-08-19T00:00:00+09:00';
