/**
 * 스코어링 제출 프록시 — L1.5 비동기 계약.
 * 모델 계산이 1분 이상 걸릴 수 있어 결과를 기다리지 않는다. FastAPI에 "제출"만 전달하고
 * 콜백 URL을 동봉한다 — 계산이 끝나면 FastAPI가 /api/score-callback 으로 결과를 보내온다.
 *
 * 요청 (브라우저 → 이 함수): { lookupId, ...ScoringRequest } (JSON)
 * 이 함수 → FastAPI: { lookupId, callbackUrl, ...ScoringRequest }
 * FastAPI 응답: 제출 수락 여부만 즉시 반환 (계산 결과 아님)
 *
 * 필요 환경변수 (Vercel):
 *   MODEL_API_URL — FastAPI 베이스 URL
 *   MODEL_API_KEY — 공유 비밀키 (제출 시 Authorization 헤더, 콜백 수신 시 검증에도 동일하게 사용)
 */
export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "POST만 허용됩니다." });
    return;
  }

  const baseUrl = process.env.MODEL_API_URL;
  if (!baseUrl) {
    res.status(503).json({ error: "모델링 서버가 아직 연결되지 않았습니다." });
    return;
  }

  const { lookupId, ...scoringReq } = req.body ?? {};
  if (!lookupId) {
    res.status(422).json({ error: "lookupId가 필요합니다." });
    return;
  }

  // 배포 host 기준으로 콜백 주소 구성 — 프로덕션/프리뷰 배포마다 자동으로 맞는 주소가 됨
  const callbackUrl = `https://${req.headers.host}/api/score-callback`;

  try {
    const upstream = await fetch(`${baseUrl}/score`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.MODEL_API_KEY
          ? { Authorization: `Bearer ${process.env.MODEL_API_KEY}` }
          : {}),
      },
      body: JSON.stringify({ lookupId, callbackUrl, ...scoringReq }),
    });

    const data = await upstream.json().catch(() => ({}));
    res.status(upstream.status).json(data);
  } catch (err) {
    res.status(503).json({
      error: "모델링 서버 호출에 실패했습니다.",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}
