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
 *      전체의 **16.0%**가 여기 해당하므로 무시할 규모가 아니다 — rollup일 때
 *      null + industryGroup 폴백을 합의해야 한다(설계 §5.4-(1)).
 *   4) **선택 입력 필드 5개**(2026-08-15). 신청자가 비울 수 있으므로 전부 optional이다:
 *        creditBand / creditScore(number|null) / salesY1~Y3Manwon / priorFundHistory
 *      - `creditScore: null`은 "모른다"는 뜻이다. **씬파일러 판정(CB 결측)은 서버가 한다** —
 *        웹은 그 인과를 만들지 않는다(설계 §9.3 ⑬).
 *      - `priorFundHistory`는 **자기 신고**다. 모형의 `기존정책자금이력`은 같은 기업의 과거
 *        대출 결과에서 유도한 값이라(serving_table2.py:21-33) 성격이 다르다 — 같은 변수로
 *        쓸지 별도 취급할지 합의가 필요하다.
 *   5) **미입력 필드를 무엇으로 채웠는지 응답에 실어 달라.** 화면이 "이 요인은 기본값으로
 *      계산됐다"고 밝히는 근거가 된다(설계 §9.3 ⑭). 없으면 웹이 제출 입력에서 파생하는데,
 *      서버가 보낸 필드를 무시하는 순간 그 파생은 거짓이 된다.
 *      제안 형태: `result.appliedDefaults: string[]`  (예: ["신용점수", "매출변동성"])
 *   6) **8개 요인 기여도를 결과에 실어 달라.** 지금 `reasons`(Top3 텍스트)만 오는데,
 *      담당자가 상쇄 관계("연체 이력이 있지만 성실상환도 있어 상쇄 중")를 판단하려면
 *      잘린 목록으로 부족하다. 과거 사례는 `client_results`에 `기여도_{요인}_pp`가 다 있어
 *      화면이 8개를 그리는데, 신규 건은 Top3로 폴백된다 — 같은 화면이 대상에 따라 얕아진다.
 *      제안 형태: `result.contributions: { 신용점수: -0.71, … }`  (8개, 단위 %p)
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
