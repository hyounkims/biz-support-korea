/**
 * Supabase 클라이언트 초기화 — 외부 SaaS 코드는 어댑터 계층 안에만 격리한다 (설계 §4.2-5).
 * 화면 컴포넌트는 이 파일을 직접 import하지 않는다.
 */
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  console.warn(
    "[supabase] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY 미설정 — .env.local 확인",
  );
}

export const supabase = createClient(url ?? "", anonKey ?? "");
