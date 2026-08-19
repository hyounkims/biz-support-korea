# AI 소상공인 금융지원 의사결정 — 사용자 체험판

소상공인시장진흥공단 / (주)관악연구소(GLAB). AI+OpenData 챌린지 체험판.
설계 스펙은 상위 폴더의 `PROJECT_DESIGN.md` 참조 — **이 README와 충돌하면 설계 문서가 기준**이다.

## 스택

- Vite + React + TypeScript + Tailwind CSS v4
- 라우팅: react-router-dom
- 배포: Vercel (정적 `dist/` + 서버리스 함수 3개)
- 상태 저장: Supabase (신규 신청·이의제기만 — 심사 결과 4만여 건은 넣지 않는다, 설계 §4.5)

## 역할 분담 (중요)

```
[모델 서버 (FastAPI, 타 팀)]        실제 예측 — PD·등급·판정·사유
        │ 비동기 (계산 1분+)
        ▼
[이 프로젝트]  ① input을 제대로 보내기   ② 결과 오기 전 보조 정보 제공
```

**웹은 모델의 산출물(PD)을 재가공하지 않는다.** 웹이 담당하는 보조 정보는
"같은 세부업종·자금유형으로 대출받은 사람들의 실제 스펙(업력·연매출·신청금액) 평균 대비
내 조건은 어디쯤인가"이며, 이건 신청자가 직접 이해하고 행동할 수 있는 수치다.

> 과거에 유사사례 1건을 보여주다 폐기했다 — 원천이 **승인·실행된 대출만**이라 항상 좋은
> 결과만 나왔다(생존자 편향). 자세한 경위는 설계 §9.2.

## 아키텍처

화면은 도메인 타입(`CaseResult` 등)만 알고, 데이터 출처는 **어댑터**로 격리한다.

```
src/
├─ domain/
│  ├─ types.ts        # 도메인 계약 (설계 §5.3)
│  ├─ query.ts        # MatchQuery ↔ ScoringRequest / CaseResult 변환
│  ├─ pipeline.ts     # 심사 6단계 + 모형 요인 8개 (우측 패널)
│  ├─ constants.ts    # 밴드 라벨, 판정/등급 색상 토큰
│  └─ bands.ts        # 숫자 ↔ 밴드 변환 단일 정의처 (설계 §5.4-(3))
├─ adapters/          # 컴포넌트는 이 계층만 호출한다 (직접 fetch 금지)
│  ├─ lookup.ts       #   대표 사례 6건 (cases.json)
│  ├─ taxonomy.ts     #   업종 드롭다운 소스 (detail-stats.json)
│  ├─ detailStats.ts  #   유사조건 통계 비교 + 추천 + 전례 한계 판정
│  ├─ industryStats.ts#   업종 PD 분포 (industry-stats.json)
│  ├─ stats.ts        #   모니터링 집계 (stats.json — riskBands/actualDefault, 구 verdictDist)
│  ├─ notice.ts      #   신청자 안내문 조립 (모형 원문을 쓰지 않는 이유는 파일 주석)
│  ├─ staff.ts        #   검토 리스트 (접수 건만 — 과거 사례는 비교군)
│  ├─ applications.ts #   신규 신청 접수·폴링 (Supabase)
│  ├─ resolve.ts      #   정적 + 동적 병합 조회 (설계 §4.5)
│  ├─ state.ts        #   이의제기 — 아직 스텁(안내 문구만)
│  └─ supabaseClient.ts
├─ components/        # AppShell(3단 셸) / SideNav / ApplicantProgressPanel /
│                     # StaffContextPanel / BaselineComparison / VerdictBadge /
│                     # RiskSpectrum / ReasonBars / DistributionChart /
│                     # ConfirmScoringModal / ExperienceBadge
└─ pages/             # Landing / Preview / Result / Staff* 4장
api/                  # Vercel 서버리스 함수
├─ score.ts           #   브라우저 → FastAPI 제출 프록시 (콜백 URL 동봉)
├─ score-callback.ts  #   FastAPI → new_applications done/error 갱신 (service_role)
└─ health.ts          #   Supabase keep-alive (7일 Cron)
public/data/          # extract.py 산출물 4종
scripts/extract.py    # CSV → 정적 JSON (로컬 수동 실행)
supabase/migrations/  # 0001~0006 (0006 = 담당자 결정)
```

**왜 서버리스 함수가 있나** — 모델 계산이 1분 이상 걸려 동기 응답이 불가능하다. 콜백으로
결과를 받아 DB를 갱신해야 하는데, 그러려면 `SUPABASE_SERVICE_ROLE_KEY`와 `MODEL_API_KEY`가
필요하고 이 키들은 브라우저에 노출할 수 없다. 함수 3개는 얇은 프록시·수신부일 뿐이다.

## 화면

**신청자용**
- `/` 체험 시작 — 대표 사례 6건 + 조건 입력 폼
- `/preview` **가상 결과** — 업종 평균 대비 비교·추천. 심사·저장 없음
- `/result/:lookupId` 결과 — 비교(즉시) + 서버 심사 결과(폴링, 대기 순번 표시)

**담당자용** (인증 없음, 모드 전환 스위치)
- `/staff` 운영 홈 — **검토 리스트**(서버 접수 건만) + 비교 기준(과거 누적 집계)
- `/staff/new/:lookupId` 건 상세 — 신청자 입력 / 모형 결과 / **과거 사례 대비 비교** /
  **담당자 결정**(승인·거절·보류 저장)
- `/staff/stats` 모니터링 통계 — 판정·등급 분포, calibration, 월별 추이

## 실행

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # tsc + vite build → dist/
npm run extract  # CSV → public/data/*.json 재생성 (python + pandas 필요)
```

`.env.local` 필요:

```
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
```

Vercel에는 추가로 `MODEL_API_URL`, `MODEL_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
(`VITE_` 접두사 없음 = 브라우저에 노출되지 않음).

**모델 서버 주소는 코드가 아니라 환경변수에 있다.** 2026-08-19에 `:30069` → `:30167`로
이전했으므로 아래를 실행해야 반영된다 — 코드만 고쳐서는 바뀌지 않는다:

```bash
# Vercel (제출·상태 프록시)
vercel env add MODEL_API_URL production   # http://proxy.tipa-gpu.nhncloud.com:30167
vercel env add MODEL_API_KEY production   # Bearer 토큰

# Supabase (결과 폴링 Edge Function)
supabase secrets set MODEL_API_URL=http://proxy.tipa-gpu.nhncloud.com:30167
supabase secrets set MODEL_API_KEY=<토큰>
supabase functions deploy model-poll
```

두 곳의 값이 **같아야 한다**. `MODEL_USER_ID`는 폐기했다 — 서버가 봉투에서 거부한다.

> `MODEL_API_URL`이 없으면 신규 신청은 계속 "심사 중"으로 남는다 — **정상 동작**이다.
> 통계 비교 섹션은 모델 서버·Supabase 없이도 항상 보여야 한다(설계 §7.1).

## 데이터 갱신 → 배포 워크플로

새 심사 결과(`client_results.csv`)가 나오면 아래 순서로 배포한다.
화면·어댑터는 서빙 스키마가 동일한 한 **무변경**(설계 §8).

### 🙋 직접 해야 하는 일 (로컬)

```bash
# 1) 새 CSV를 final_package/data/ 에 교체
#    client_results.csv + loan_raw.csv 둘 다 필요 (extract.py가 둘 다 읽음)

# 2) 정적 JSON 4종 재생성
npm run extract
#    → taxonomy Σn == 전체 행수 assert 통과를 반드시 확인할 것

# 3) 커밋 & 푸시
git add public/data && git commit -m "data: refresh" && git push
```

### ⚙️ 자동으로 되는 일 (push 이후)

- `master` push → Vercel이 `npm run build` → **프로덕션 자동 배포**
- PR 생성 → **프리뷰 URL 자동 생성**

> **`extract.py`는 자동 실행되지 않는다.** Vercel 빌드 환경엔 Python·pandas가 없고
> 원본 CSV도 리포에 없다(설계상 `data/`는 앱 밖). 재추출은 **커밋 전 로컬 단계**다.

### 최초 1회 준비

```bash
python -m pip install pandas numpy
```

경로는 스크립트 위치 기준 상대경로라 어느 디렉토리에서 실행해도 동작한다
(입력 `../../data/`, 출력 `../public/data/`).

## 코딩 시 지킬 것

- 컴포넌트가 `public/data/*.json`을 직접 fetch하지 않는다 — 항상 어댑터를 통해서
- **화면에 표시할 수치를 역산·폴백으로 만들어내지 않는다.** 근거가 없으면 "정보 없음"으로 둔다
  (담당자 홈의 가짜 지표 사고 — 설계 §9.3 ⑥)
- **구간 표기는 `REVIEW_TRACK_STYLE` 한 곳만 쓴다.** 화면에 `자동승인`/`자동거절`/`자동판정`,
  `승인 유력`/`거절 유력`을 문자열로 쓰지 않는다 — 모형은 승인·거절을 결정하지 않고
  **담당자가 어느 정도로 볼지(신속/일반/정밀 심사)를 나눈다** (설계 §5.2)
- **과거 이력과 신규 접수건은 시제로 구분한다.** `client_results` 42,655건은 전부 승인·실행된
  이력이고 이 트랙 체계로 심사된 것이 아니다 — 과거 건은 `pastLabel`("지금 기준: 정밀심사 구간")
  + 실제 결말, 신규 접수건은 `newLabel`("정밀심사 대상"). 표·CSV 헤더에도 "지금 기준"을
  넣는다 (설계 §9.3 ⑨)
- **모형이 생성한 `noticeText`를 신청자 화면에 그대로 내보내지 않는다.** 원문에
  "지원이 어렵습니다"가 들어 있어 라벨 교정을 무력화한다 — `domain/notice.ts`의
  `composeTrackNotice`가 구조화 필드로 조립한다 (설계 §9.3 ⑫)
- **화면이 나열한 모형 요인과 실제 전송 필드가 어긋나면 안 된다.** "모형이 보는 것 8가지"를
  보여주면서 4개만 보내면 설명이 개인의 것이 아니게 된다 — 폼을 늘리든 무엇이 기본값으로
  계산됐는지 밝히든, 둘 중 하나는 해야 한다 (설계 §9.3 ⑭)
- **모델 서버에 보내는 필드는 허용 목록으로 조립한다.** `ScoringRequest`를 스프레드하면
  **정의되지 않은 필드 하나로 전 건 422**가 되고, 반대로 정의된 12개 중 **하나라도 키가
  빠져도 422**다. 값이 없으면 키를 빼는 게 아니라 `null`을 보낸다 —
  `src/domain/modelRequest.ts`의 `INPUT_FIELDS`(보낼 키 12개)와 `REQUIRED_FIELDS`
  (값이 있어야 하는 키 10개)를 나눠 둔 이유다. `api/*.ts`는 타입검사되지 않으므로 매핑을
  그쪽에 두지 않는다 (설계 §5.3-a)
- **조회 봉투에도 `user_id`를 넣지 않는다.** `/model`·`/results` 둘 다
  `additionalProperties: false`다 — 제출 쪽에서 한 번 겪은 실수가 조회 쪽에도 그대로 있다.
  만료는 404가 아니라 **200 본문의 `status:"not_found"`**로 오므로 HTTP 상태만 보면
  그 행이 영원히 pending으로 남는다 (설계 §5.3-a)
- **⚠ 사업장소재지는 학습 어휘 안의 값이어야 한다.** 지금 폼이 보내는 광역 17개
  ("서울특별시")는 접수는 되지만 **약 50초 뒤 `INFERENCE_FAILED`로 끝난다.** 실재하는
  시·군·구여도 어휘에 없으면 실패한다(`제주 서귀포시`). 폼에 시·군·구 선택을 붙이기 전까지
  **성공 건이 나오지 않는다** (설계 §5.3-b)
- **외부 응답은 원본을 함께 저장한다.** `{schema, raw}` — 형태를 모르는 부분이 있으면
  변환만 남기면 실제 값이 왔을 때 확인할 수 없다 (설계 §9.3 ⑰)
- **탭별 데이터 의존성을 지킨다.** 결과 화면 3탭 중 **통계 비교 탭은 모델 서버·Supabase
  가용성에 의존하지 않는다** — 정적 JSON과 사용자 입력만 쓴다. 모델링 예측 탭이 비어 있어도
  통계 탭은 완결되어 있어야 한다 (설계 §7.1)
- **0이 정상값인 필드에 `v > 0` 파서를 쓰지 않는다.** 상시근로자수는 0명이 43%다 —
  `parseNumberAllowZero`와 `fieldRanges.allowZero`를 쓴다 (설계 §9.3 ⑯)
- **기다리는 상태에는 만료를 둔다.** pending이 `STALE_PENDING_MINUTES`를 넘으면 "응답 지연"으로
  표시하고 폴링을 멈춘다. 단 **`status`는 덮지 않는다** — 늦게 도착한 콜백을 잃는다
  (설계 §6, §9.3 ⑮)
- **`허용부실률기준_pct`를 트랙 경계로 쓰지 않는다.** 경계가 아니라 두 컷의 평균이라
  일반심사 구간의 31%가 이 값을 넘는다 — 트랙은 `verdict`에서만 읽는다 (설계 §9.3 ⑬)
- **모델 결과가 없다는 이유로 사용자가 제출한 입력값을 가리지 않는다** (설계 §9.3 ⑦)
- **업종·분류 리스트를 코드에 하드코딩하지 않는다** — 데이터에서 생성한다.
  손으로 적은 업종명 25개가 전체의 39.2%만 덮은 사고가 있었다(설계 §9.2)
- `localStorage` 등 브라우저 저장소 사용 금지 — 상태는 어댑터를 통해서만
- 개인정보 원문(실명·생년월일)을 어디에도 하드코딩·노출하지 않는다
- 신규 기능 추가 시 설계 §1.1 공공성 4개 항목 위배 여부를 매번 확인

## 남은 일

1. **마이그레이션 0006 적용** — `supabase/migrations/0006_staff_decision.sql`.
   적용 전에는 담당자 결정 저장이 안내 문구만 띄운다 (`npx supabase db push`)
2. **모델 서버 연동** — `MODEL_API_URL` 미설정. 설계 §6의 미해결 확인 항목 2건 합의 선행
3. 이의제기(`appeals`) 실제 접수 — `state.ts`가 아직 스텁
