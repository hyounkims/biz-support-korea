-- DB 세션 기본 타임존을 한국시간(KST)으로 설정.
-- timestamptz 컬럼의 저장값(UTC 기준 순간)은 바뀌지 않는다 — 표시 시 사용하는
-- 오프셋만 바뀐다(Supabase Studio, SQL 쿼리 결과 등에서 UTC 대신 KST로 보임).
alter database postgres set timezone to 'Asia/Seoul';
