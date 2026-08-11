-- 0003 마이그레이션에서 status 컬럼을 default 'pending'으로 추가했기 때문에,
-- 비동기 설계 이전에 이미 완료되어 result가 채워져 있던 기존 행들이 전부
-- 잘못 'pending'으로 표시된다. 결과가 이미 있는 행은 done으로 보정한다.
update public.new_applications
set status = 'done'
where status = 'pending' and result is not null;
