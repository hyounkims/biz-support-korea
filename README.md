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

## 데이터 갱신 → 배포 워크플로

새 심사 결과(`client_results.csv`)가 나오면 아래 순서로 배포한다.
화면·어댑터는 서빙 스키마가 동일한 한 **무변경**(설계 §8) — 손댈 것은 "CSV → JSON 재추출 → 커밋"뿐이다.

### 🙋 직접 해야 하는 일 (로컬)

```bash
# 1) 새 CSV를 final_package/data/ 에 교체
#    client_results.csv + loan_raw.csv 둘 다 필요 (extract.py가 둘 다 읽음)

# 2) 정적 JSON 3종 재생성 → public/data/{cases,match-index,staff-demo}.json
npm run extract

# 3) 커밋 & 푸시
git add public/data && git commit -m "data: refresh" && git push
```

### ⚙️ 자동으로 되는 일 (push 이후)

- `master` push → Vercel이 감지해 `npm run build`(tsc + vite) → **프로덕션 자동 배포**
- PR 생성 → **프리뷰 URL 자동 생성**

> **`extract.py`는 자동 실행되지 않는다.** Vercel 빌드 환경엔 Python·pandas가 없고
> 원본 CSV도 리포에 없다(설계상 `data/`는 webapp 밖). 따라서 재추출은 **커밋 전 로컬 단계**다.
> `prebuild`로 묶어 Vercel에서 돌리는 방식은 불가능.

### 최초 1회 준비 (extract 실행 환경)

```bash
python -m pip install pandas numpy   # extract.py 의존성
```

경로는 스크립트 위치 기준 상대경로라 어느 디렉토리에서 실행해도 동작한다
(입력 `../../data/`, 출력 `../public/data/`).

## 확장 (설계 §3)

- **L1.5**: `scoring.ts`를 AWS 스코어링 API 호출로 교체 (화면 무변경)
- **L2**: `state.ts`를 Supabase(appeals/new_applications) 구현으로 교체 + RLS 정책.
  이때만 `@supabase/supabase-js`와 `VITE_SUPABASE_*` 환경변수 도입.
