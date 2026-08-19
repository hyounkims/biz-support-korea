/**
 * 모델 서버 상태 — `/api/model-health` 프록시를 읽는다.
 *
 * 화면이 이걸 쓰는 이유는 하나다: **mock 모드면 그 사실을 밝힌다.**
 * 지어낸 예측을 실제 예측으로 보여주지 않는 것이 이 프로젝트에서 가장 여러 번 고친 문제다.
 */
export interface ModelHealth {
  /** MODEL_API_URL이 설정돼 있는가 */
  configured: boolean;
  /** 서버에 닿았는가. false면 `reason`에 이유가 있다 */
  reachable: boolean;
  /** "mock" | "model" — mock이면 예측이 실제 모형 산출값이 아니다 */
  inferenceMode: string | null;
  brokerReady: boolean | null;
  resultBackendReady: boolean | null;
  reason: string | null;
}

/** 판정 헬퍼 — 여러 화면이 같은 기준을 쓰게 한다 */
export function isMockMode(h: ModelHealth | null): boolean {
  return h != null && h.reachable && h.inferenceMode !== null && h.inferenceMode !== "model";
}

let cache: ModelHealth | null = null;
let inFlight: Promise<ModelHealth> | null = null;

/**
 * 한 번 읽어 캐시한다 — 여러 화면이 동시에 물어도 요청은 한 번이다.
 * 상태가 바뀌는 빈도(서버 배포 시점)에 비해 화면 수명이 짧아 세션 캐시로 충분하다.
 */
export function getModelHealth(): Promise<ModelHealth> {
  if (cache) return Promise.resolve(cache);
  if (!inFlight) {
    inFlight = fetch("/api/model-health")
      .then((r) => r.json())
      .then((d: Record<string, unknown>) => {
        const health: ModelHealth = {
          configured: d.configured !== false,
          // 프록시가 reachable:false를 명시하지 않으면 닿은 것이다.
          reachable: d.reachable !== false && d.configured !== false,
          inferenceMode: typeof d.inference_mode === "string" ? d.inference_mode : null,
          brokerReady: typeof d.broker_ready === "boolean" ? d.broker_ready : null,
          resultBackendReady:
            typeof d.result_backend_ready === "boolean" ? d.result_backend_ready : null,
          reason: typeof d.reason === "string" ? d.reason : null,
        };
        cache = health;
        inFlight = null;
        return health;
      })
      .catch((err) => {
        inFlight = null;
        // 상태를 못 읽은 것과 mock인 것은 다르다 — 못 읽었으면 배지를 띄우지 않는다.
        return {
          configured: true,
          reachable: false,
          inferenceMode: null,
          brokerReady: null,
          resultBackendReady: null,
          reason: err instanceof Error ? err.message : String(err),
        };
      });
  }
  return inFlight;
}
