/**
 * 스코어링 제출 프록시 — L1.5 비동기 계약.
 * 모델 계산이 1분 이상 걸릴 수 있어 결과를 기다리지 않는다. FastAPI에 "제출"만 전달하고
 * 콜백 URL을 동봉한다 — 계산이 끝나면 FastAPI가 /api/score-callback 으로 결과를 보내온다.
 *
 * 요청 (브라우저 → 이 함수): { lookupId, ...ScoringRequest } (JSON)
 * 이 함수 → FastAPI: { lookupId, callbackUrl, ...ScoringRequest }
 * FastAPI 응답: 제출 수락 여부만 즉시 반환 (계산 결과 아님)
 *
 * 이 함수는 body를 그대로 전달한다(pass-through) — ScoringRequest 필드가 늘어나도
 * 여기는 손댈 필요가 없다. 단, **아래 변경을 모델 서버 담당자와 확인해야 한다**:
 *
 *   1) 추가된 수치 필드 3개: bizAgeYears(년, 소수점) / salesManwon / amountManwon.
 *      요청 스키마가 strict validation이면 미지의 필드로 **422가 나 전 건 실패**한다.
 *   2) salesBand / amountBand의 **값 목록이 바뀌었다**(필드명은 동일).
 *      mock 스케일 경계가 실데이터에서 한 구간에 50~59%씩 쏠려 재조정했다(설계 §9.2 ③).
 *        salesBand:  lt5k/k5_15/k15_30/ge30  →  lt15k/k15_30/k30_70/ge70
 *        amountBand: lt2k/k2_4/ge4k          →  lt2k/k2_4/k4_6/ge6k
 *   3) industryKey: 5자리 표준산업분류 코드지만, 표본이 적은 업종은
 *      "food:__other__" 같은 **합성 rollup 키**가 온다(대응 코드가 없음).
 *      따라서 표시·저장용으로만 쓸 수 있다 — 모델 피처로 쓰려면
 *      rollup일 때 null + industryGroup 폴백을 합의해야 한다(설계 §5.4-(1)).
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
