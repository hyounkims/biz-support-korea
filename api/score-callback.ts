/**
 * ⚠ **현재 모델 서버는 이 엔드포인트를 쓰지 않는다** (2026-08-19).
 *
 * 실제 서버(proxy.tipa-gpu.nhncloud.com)는 콜백을 보내지 않고 `POST /result` 폴링 방식이다 —
 * 결과 수집은 Supabase Edge Function `model-poll`이 맡는다. 지우지 않고 남겨 두는 이유:
 * 콜백을 보내는 서버로 교체될 수 있고, 그때 이 계약이 그대로 유효하다.
 *
 * 아래는 콜백 계약 문서다.
 *
 * 모델 계산 완료 콜백 수신 — FastAPI가 계산을 끝내면 이 엔드포인트로 결과를 보내온다.
 * new_applications의 해당 행을 done/error로 갱신한다.
 *
 * anon 키는 RLS상 update 권한이 없으므로(설계상 의도적으로 정책 없음),
 * 이 엔드포인트만 SUPABASE_SERVICE_ROLE_KEY로 RLS를 우회해 갱신한다.
 * 이 키는 브라우저에 절대 노출되지 않는다(VITE_ 접두사 없음 — 서버리스 함수 안에서만 사용).
 *
 * 요청 (FastAPI → 이 함수):
 *   Header: Authorization: Bearer <MODEL_API_KEY>  (제출 때와 동일한 공유키)
 *   Body:   { lookupId, result } 또는 실패 시 { lookupId, error }
 */
import { createClient } from "@supabase/supabase-js";

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "POST만 허용됩니다." });
    return;
  }

  if (req.headers.authorization !== `Bearer ${process.env.MODEL_API_KEY}`) {
    res.status(401).json({ error: "인증 실패" });
    return;
  }

  const { lookupId, result, error: modelError } = req.body ?? {};
  if (!lookupId) {
    res.status(422).json({ error: "lookupId가 필요합니다." });
    return;
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    res.status(500).json({ error: "Supabase 서비스 키가 설정되지 않았습니다." });
    return;
  }
  const supabase = createClient(supabaseUrl, serviceKey);

  const { error: dbError } = await supabase
    .from("new_applications")
    .update(
      modelError
        ? { status: "error", error_message: String(modelError) }
        : { status: "done", result },
    )
    .eq("lookup_id", lookupId);

  if (dbError) {
    res.status(500).json({ error: dbError.message });
    return;
  }
  res.status(200).json({ ok: true });
}
