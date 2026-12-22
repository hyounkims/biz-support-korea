-- 0015: mock 모델 큐 (설계 §3.3) - 미리 만든 결과를 건당 N초 간격으로 확정한다.

alter table public.new_applications
  add column if not exists mock_result jsonb,
  add column if not exists mock_result_en jsonb,
  add column if not exists mock_ready_at timestamptz;

create or replace function public.mock_enqueue(
  p_lookup_id text,
  p_result jsonb,
  p_result_en jsonb,
  p_seconds int default 10
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ready timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('mock_queue'));
  v_ready := greatest(
    now(),
    coalesce(
      (select max(mock_ready_at) from public.new_applications
        where status = 'pending' and mock_ready_at is not null),
      now()
    )
  ) + make_interval(secs => p_seconds);
  update public.new_applications
     set mock_result = p_result,
         mock_result_en = p_result_en,
         mock_ready_at = v_ready
   where lookup_id = p_lookup_id;
  return v_ready;
end;
$$;

revoke execute on function public.mock_enqueue(text, jsonb, jsonb, int) from public, anon, authenticated;
grant execute on function public.mock_enqueue(text, jsonb, jsonb, int) to service_role;

-- 0013 reset 트리거 함수: 같은 UPDATE가 result_en을 직접 채우면(mock) 번역을 다시 하지 않는다.
create or replace function public.new_applications_translation_reset()
returns trigger
language plpgsql
as $$
begin
  if NEW.status in ('done', 'error')
     and (NEW.result is distinct from OLD.result
          or NEW.error_message is distinct from OLD.error_message) then
    if NEW.result_en is not null and NEW.result_en is distinct from OLD.result_en then
      NEW.translation_status := 'done';
      NEW.translated_at := now();
    else
      NEW.translation_status := 'pending';
      NEW.result_en := null;
      NEW.error_message_en := null;
      NEW.translation_attempts := 0;
    end if;
  end if;
  return NEW;
end;
$$;
