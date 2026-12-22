/**
 * 모델 서버 상태 프록시 — `GET /health` (인증 불필요).
 *
 * ## 왜 프록시하는가
 *
 * `inference_mode`가 **`mock`이면 예측이 지어낸 값이다.** 그런 값을 실제 예측으로 화면에
 * 보여주면 이 프로젝트에서 가장 여러 번 고쳐 온 실수(근거 없는 수치를 근거처럼)를 그대로
 * 되풀이한다 — 화면에 배지로 밝히기 위해 이 상태를 읽어 온다.
 *
 * 현재 서버(`:30167`)는 `inference_mode: "model"` · `model_pipeline_present: true`로
 * 올라와 있다(2026-08-19 확인). **그래도 이 프록시를 걷어내지 않는다** — 서버가 mock으로
 * 되돌아가는 것을 화면이 알아채야 하고, 그걸 알 수 있는 곳은 여기뿐이다.
 *
 * `broker_ready`·`result_backend_ready`도 함께 넘긴다. 결과가 늦을 때 담당자가 원인을
 * 바로 볼 수 있어야 한다(Redis/Celery 문제인지 우리 문제인지).
 *
 * 브라우저가 모델 서버를 직접 부르지 않는 이유: 서버가 http이고 우리는 https라
 * mixed content로 차단된다. 프록시가 그 경계를 넘어 준다.
 */
export default async function handler(req: any, res: any) {
  if (process.env.MODEL_MODE === "mock") {
    // 데모 mock 모드 — RA 서버를 부르지 않는다. 화면 배지가 mock임을 밝힌다.
    res.status(200).json({
      configured: true,
      reachable: true,
      inference_mode: "mock",
      broker_ready: true,
      result_backend_ready: true,
      model_pipeline_present: false,
      mode: "mock",
    });
    return;
  }
  const baseUrl = process.env.MODEL_API_URL;
  if (!baseUrl) {
    res.status(200).json({ configured: false, reason: "MODEL_API_URL 미설정" });
    return;
  }

  try {
    const upstream = await fetch(`${baseUrl}/health`, {
      signal: AbortSignal.timeout(8000),
    });
    const body = await upstream.json().catch(() => ({}));
    // 상태 조회는 자주 불리므로 짧게 캐시한다 — 매 렌더마다 외부 서버를 두드리지 않게.
    res.setHeader("Cache-Control", "public, max-age=30");
    res.status(200).json({ configured: true, httpStatus: upstream.status, ...body });
  } catch (err) {
    res.status(200).json({
      configured: true,
      reachable: false,
      reason: err instanceof Error ? err.message : String(err),
    });
  }
}
