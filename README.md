# AI 소상공인 금융지원 의사결정 — 사용자 체험판

소상공인시장진흥공단 / (주)관악연구소(GLAB). AI+OpenData 챌린지 체험판.
설계 스펙은 상위 폴더의 `PROJECT_DESIGN.md` 참조.

## 스택

- Vite + React + TypeScript + Tailwind CSS v4
- 라우팅: react-router-dom
- 배포: Vercel (정적 자산 — **L1은 백엔드 없음**)

## 아키텍처 (L1)

화면은 도메인 타입(`CaseResult` 등)만 알고, 데이터 출처는 **어댑터**로 격리한다.

```
src/
├─ domain/
│  ├─ types.ts        # CaseResult, Verdict, Grade, MatchQuery (설계 §5.3)
│  └─ constants.ts    # 버킷 라벨(§5.4), 판정/등급 색상 토큰
├─ adapters/
│  ├─ lookup.ts       # L1 활성: 정적 JSON fetch (cases / match-index)
│  ├─ staff.ts        # 담당자 화면용 staff-demo.json
│  ├─ state.ts        # L2 소켓 (현재 스텁 — 이의제기 안내만)
│  └─ scoring.ts      # L1.5 소켓 (현재 스텁)
├─ components/        # ExperienceBadge / RiskSpectrum / ReasonBars
└─ pages/             # Landing / Result / StaffHome / StaffDetail
public/data/          # extract.py 산출물 (cases / match-index / staff-demo)
scripts/              # extract.py (client_results.csv → 정적 JSON)
```

**원칙**: 컴포넌트는 정적 JSON을 직접 fetch하지 않고 어댑터만 호출한다.
데이터 교체 시 `scripts/extract.py` 재실행 → `public/data/*.json` 갱신으로 끝난다.

## 화면

- `/` 체험 시작 — 대표 사례 6건 + 조건 입력 폼(유사 사례 조회)
- `/result/:lookupId` 결과 — 판정 배너 / 위험등급 스펙트럼 / 사유 Top3 / 다음 행동
- `/staff` 운영 홈 — 지표 카드 / 자동처리 비율 / 검토 대기 큐
- `/staff/:lookupId` 건 상세 — 기여도 / 안내문 수정 / 확정 버튼(시연)

## 실행

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # tsc + vite build → dist/
```

## 정적 데이터 재생성

```bash
python scripts/extract.py   # ../data/client_results.csv → public/data/*.json
```

## 확장 (설계 §3)

- **L1.5**: `scoring.ts`를 AWS 스코어링 API 호출로 교체 (화면 무변경)
- **L2**: `state.ts`를 Supabase(appeals/new_applications) 구현으로 교체 + RLS 정책.
  이때만 `@supabase/supabase-js`와 `VITE_SUPABASE_*` 환경변수 도입.
