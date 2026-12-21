/** 도메인 상수·검증 메시지·안내문 조립용 문구 (ko/en) */
import { eulReul, eunNeun, iGa } from "../../lib/josa";

const ko = {
  bands: {
    bizAge: { lt1: "1년 미만", y1_3: "1~3년", y3_7: "3~7년", ge7: "7년 이상" },
    sales: { lt15k: "1.5억 미만", k15_30: "1.5억~3억", k30_70: "3억~7억", ge70: "7억 이상" },
    amount: { lt2k: "2천만원 미만", k2_4: "2천만~4천만", k4_6: "4천만~6천만", ge6k: "6천만원 이상" },
  },
  track: {
    자동승인: {
      track: "신속심사",
      newLabel: "신속심사 대상",
      pastLabel: "신속심사 구간",
      hint: "모형이 위험도를 낮게 본 구간이라 서류 확인이 비교적 간단한 트랙입니다. 승인 여부는 담당자가 직접 확인한 뒤 결정합니다.",
    },
    담당자검토: {
      track: "일반심사",
      newLabel: "일반심사 대상",
      pastLabel: "일반심사 구간",
      hint: "위험도가 경계 구간에 있어 담당자가 통상 절차로 살펴보는 트랙입니다.",
    },
    자동거절: {
      track: "정밀심사",
      newLabel: "정밀심사 대상",
      pastLabel: "정밀심사 구간",
      hint: "모형이 위험도를 높게 본 구간이라 담당자가 서류를 더 꼼꼼히 확인하는 트랙입니다. 거절이 아닙니다 — 과거 이 구간에서도 정상 상환한 사례가 상당수 있습니다.",
    },
  },
  pastQualifier: "지금 기준",
  pastCaseNotice:
    "이 건은 과거에 승인·실행된 대출입니다. 표시된 심사 트랙은 모형이 사후에 다시 평가해 지금 기준으로 환산한 구간이며, 당시 이 절차로 심사된 것이 아닙니다.",
  humanReviewTooltip:
    "이 표시는 담당자가 어느 정도로 자세히 볼지를 나타냅니다. 승인·거절 결정이 아니며, 모든 심사는 담당자가 직접 합니다.",
  humanReviewNotice:
    "이 결과는 최종 결정이 아닙니다. 모든 신청은 담당자가 서류와 사업 상황을 직접 확인한 뒤 심사하며, 모형이 배정한 심사 트랙은 담당자가 참고하는 자료 중 하나입니다.",
  pipeline: [
    { label: "조건 입력", desc: "업종·자금유형과 업력·연매출·희망금액을 입력합니다." },
    {
      label: "유사 집단 비교",
      desc: "같은 조건으로 대출받은 분들의 실제 평균과 비교합니다. 심사가 아니라 참고 자료입니다.",
    },
    { label: "심사 접수", desc: "조회번호가 발급되고 신청 조건이 모형 서버로 전달됩니다." },
    {
      label: "모형 계산 및 결과",
      desc: "위험도와 등급, 위험 요인을 산출하고 심사 트랙을 배정합니다. 건당 1분 정도 걸립니다.",
    },
    {
      label: "담당자 검토",
      desc: "담당자가 서류와 사업 상황을 직접 확인합니다. 배정된 트랙(신속 / 일반 / 정밀)에 따라 확인하는 깊이가 달라지며, 모형 결과는 참고 자료 중 하나입니다.",
    },
    { label: "최종 결정", desc: "지원 여부는 담당자가 결정해 통지합니다." },
  ],
  factorDesc: {
    신용점수: "CB·SOHO 신용평점",
    매출변동성: "최근 3개년 매출의 흔들림 정도",
    상환부담: "매출 대비 신청금액 비율",
    업력: "개업 이후 경과 기간",
    업종: "업종별 평균 부실 수준",
    자금유형: "정책자금 종류별 위험 특성",
    기존이력: "과거 정책자금 성실상환·연체 이력",
    씬파일러보정: "금융 이력이 부족한 경우의 보정",
  },
  applyLabel: {
    creditScore: "CB신용평점",
    sohoScore: "SOHO신용평점",
    industryCode: "표준산업분류코드",
    fundType: "정책자금명",
    principalWon: "총납입대상원금",
    salesY1Won: "매출액 (작년)",
    salesY2Won: "매출액 (재작년)",
    salesY3Won: "매출액 (3년 전)",
    openedYm: "개업일자",
    region: "사업장소재지",
    ownershipType: "사업장소유구분",
    employeeCount: "상시근로자수",
    priorFundHistory: "과거 정책자금 이력",
  },
  validation: {
    openedYmEmpty: "개업일자를 입력해 주세요.",
    openedYmFormat: "개업일자는 YYYYMM 6자리로 입력해 주세요. (예: 202006)",
    openedYmMonth: "월은 01~12 사이여야 합니다.",
    openedYmYear: "개업 연도를 확인해 주세요.",
    openedYmFuture: "개업일자가 미래로 되어 있습니다.",
    industryCodeEmpty: "표준산업분류코드가 필요합니다. 업종을 검색해 골라 주세요.",
    industryCodeFormat: "표준산업분류코드는 숫자 5자리입니다.",
    fundTypeEmpty: "정책자금명을 선택해 주세요.",
    regionEmpty: "사업장소재지를 선택해 주세요.",
    ownershipEmpty: "사업장소유구분을 선택해 주세요.",
    invalidChoice: "선택할 수 없는 값입니다.",
    enterNumber: (label: string) => `${eulReul(label)} 입력해 주세요.`,
    mustBePositive: (label: string) => `${eunNeun(label)} 0보다 커야 합니다.`,
    tooSmall: (label: string, min: string) => `${iGa(label)} 너무 작습니다. (실제 사례 최소 ${min})`,
    tooLarge: (label: string, max: string) => `${iGa(label)} 너무 큽니다. (실제 사례 최대 ${max})`,
  },
  compare: {
    outlierWorse: (max: string) =>
      `이 조건군에서 관측된 최댓값(${max}%)보다도 위험도가 높습니다. 이 조건군 내에서 가장 위험한 축에 해당합니다.`,
    positive: (mean: string) => `이 조건군 평균(${mean}%)보다 낮아 상대적으로 안정적인 편입니다.`,
    caution: (mean: string) =>
      `이 조건군 평균(${mean}%)보다 높은 편입니다 — 서류·상환계획을 한 번 더 검토해 보세요.`,
    average: (mean: string) =>
      `이 조건군 평균(${mean}%)과 비슷한 수준입니다 — 서류를 꼼꼼히 준비하면 좋습니다.`,
  },
  notice: {
    headline: (newLabel: string) => `${newLabel}입니다`,
    body: {
      자동승인:
        "모형이 위험 신호를 적게 본 구간이라, 담당자가 서류를 확인하는 절차가 비교적 간단합니다. 승인 여부는 담당자가 직접 확인한 뒤 결정합니다.",
      담당자검토:
        "모형이 본 위험도가 경계 구간에 있어, 담당자가 통상 절차로 서류와 사업 상황을 살펴봅니다.",
      자동거절:
        "모형이 위험 신호를 많이 본 구간이라, 담당자가 서류를 더 꼼꼼히 확인합니다. 다만 모형이 보지 못한 사정이 있을 수 있어 최종 판단은 담당자가 합니다.",
    },
    tail: {
      자동승인: "위험이 낮게 나와도 서류는 그대로 확인합니다.",
      담당자검토:
        "위험 요인과 상쇄 요인이 비슷해 결과가 갈리는 구간이라, 담당자가 통상 절차로 확인합니다.",
      자동거절: "거절이 아니라 더 자세히 보는 단계입니다.",
    },
    fraction: (d: number) => `(${d}건 중 1건)`,
    normalReject: (pct: number, frac: string) => `${pct}%${frac}는 끝까지 정상 상환했습니다`,
    normalOther: (pct: number) => `나머지 ${pct}%는 정상 상환했습니다`,
    precedent: (defaultPct: number, normal: string, tail: string) =>
      `과거 이 구간에서 실행된 대출의 실제 부실률은 ${defaultPct}%였고, ${normal}. ${tail}`,
    riskPd: (pd: string) => `예측 위험도 ${pd}%`,
    grade: (g: string) => `${g}등급`,
    percentile: (p: string) => `전체 상위 ${p}%`,
    threshold: (t: string) => `허용 기준선 ${t}%`,
  },
  detail: {
    dimension: { bizAge: "업력", sales: "연매출", amount: "희망금액" },
    noSource: "이 건은 해당 정보가 원천에 없습니다",
    selectedBand: (band: string) => `선택하신 구간은 '${band}'입니다`,
    yourValue: (v: string) => `귀하는 ${v}입니다`,
    ageTitle: "업력이 짧은 편입니다 — 안정성을 보여주는 서류를 꼼꼼히 준비하세요",
    ageDetail: (mean: string, median: string, mine: string) =>
      `같은 조건 신청자의 평균 업력은 ${mean}(중위값 ${median})인데 ${mine}. ` +
      `업력은 단기간에 늘릴 수 없으므로, 매출 증빙·거래처 계약서·임대차 계약서처럼 ` +
      `사업의 지속성과 안정성을 보여주는 자료를 빠짐없이 준비하는 것이 도움이 됩니다.`,
    salesTitle: "연매출 규모가 평균보다 작습니다",
    salesDetail: (mean: string, median: string, mine: string) =>
      `같은 조건 신청자의 평균 연매출은 ${mean}(중위값 ${median})인데 ${mine}. ` +
      `카드·현금·온라인 매출이 신고 매출에 모두 반영됐는지 먼저 확인해 보세요. ` +
      `최근 매출이 늘고 있다면 그 추세를 함께 제출하는 것이 유리할 수 있습니다.`,
    amountTitle: "희망금액이 평균보다 큽니다",
    ratioNote: (mine: string, group: string) =>
      ` 매출 대비 신청금액 비율로 보면 귀하는 ${mine}%, 이 집단 평균은 ${group}%입니다.`,
    ratioLow: " 비율 자체는 평균보다 낮아 상환부담이 무리한 수준은 아닙니다.",
    amountDetail: (mean: string, median: string, mine: string, ratioNote: string) =>
      `같은 조건 신청자의 평균 신청금액은 ${mean}(중위값 ${median})인데 ${mine}.` +
      ratioNote +
      ` 금액을 조정하면 상환부담이 줄어 심사에 유리할 수 있습니다.`,
  },
};

const en: typeof ko = {
  bands: {
    bizAge: { lt1: "Under 1 yr", y1_3: "1-3 yrs", y3_7: "3-7 yrs", ge7: "7+ yrs" },
    sales: {
      lt15k: "Under KRW 150M",
      k15_30: "KRW 150M-300M",
      k30_70: "KRW 300M-700M",
      ge70: "KRW 700M+",
    },
    amount: {
      lt2k: "Under KRW 20M",
      k2_4: "KRW 20M-40M",
      k4_6: "KRW 40M-60M",
      ge6k: "KRW 60M+",
    },
  },
  track: {
    자동승인: {
      track: "Fast-track review",
      newLabel: "Fast-track review",
      pastLabel: "Fast-track range",
      hint: "The model saw low risk in this range, so document checks are relatively simple. A reviewer still checks the documents and makes the approval decision.",
    },
    담당자검토: {
      track: "Standard review",
      newLabel: "Standard review",
      pastLabel: "Standard range",
      hint: "Risk is in the borderline range, so a reviewer checks the case through the usual process.",
    },
    자동거절: {
      track: "In-depth review",
      newLabel: "In-depth review",
      pastLabel: "In-depth range",
      hint: "The model saw higher risk in this range, so a reviewer checks the documents more closely. This is not a rejection. In the past, many cases in this range were repaid normally.",
    },
  },
  pastQualifier: "Current criteria",
  pastCaseNotice:
    "This is a loan that was approved and disbursed in the past. The review track shown is a range the model re-evaluated afterwards on current criteria. It was not reviewed through this process at the time.",
  humanReviewTooltip:
    "This label shows how closely a reviewer will look at the case. It is not an approval or rejection decision. A reviewer makes every decision.",
  humanReviewNotice:
    "This result is not a final decision. A reviewer checks every application's documents and business situation directly. The review track assigned by the model is only one of the materials the reviewer refers to.",
  pipeline: [
    {
      label: "Enter conditions",
      desc: "Enter industry, fund type, years in business, annual sales and requested amount.",
    },
    {
      label: "Compare with similar group",
      desc: "Compare with the actual averages of borrowers under the same conditions. This is reference material, not a review.",
    },
    {
      label: "Submit for review",
      desc: "A reference number is issued and your conditions are sent to the model server.",
    },
    {
      label: "Model calculation and result",
      desc: "The model works out the risk score, grade and risk factors, and assigns a review track. It takes about 1 minute per case.",
    },
    {
      label: "Reviewer check",
      desc: "A reviewer checks your documents and business situation directly. How deep the check goes depends on the assigned track (fast-track / standard / in-depth). The model result is only one reference.",
    },
    { label: "Final decision", desc: "A reviewer decides on support and notifies you." },
  ],
  factorDesc: {
    신용점수: "CB and SOHO credit scores",
    매출변동성: "How much sales swung over the last 3 years",
    상환부담: "Requested amount as a share of sales",
    업력: "Time since the business opened",
    업종: "Average default level of the industry",
    자금유형: "Risk traits of each policy fund type",
    기존이력: "Past policy fund repayment or delinquency record",
    씬파일러보정: "Adjustment for applicants with a thin credit history",
  },
  applyLabel: {
    creditScore: "CB credit score",
    sohoScore: "SOHO credit score",
    industryCode: "Industry code (KSIC)",
    fundType: "Policy fund name",
    principalWon: "Total principal",
    salesY1Won: "Sales (last year)",
    salesY2Won: "Sales (2 years ago)",
    salesY3Won: "Sales (3 years ago)",
    openedYm: "Opening date",
    region: "Business location",
    ownershipType: "Premises ownership",
    employeeCount: "Number of regular employees",
    priorFundHistory: "Past policy fund record",
  },
  validation: {
    openedYmEmpty: "Enter the opening date.",
    openedYmFormat: "Enter the opening date as 6 digits, YYYYMM. (e.g. 202006)",
    openedYmMonth: "The month must be between 01 and 12.",
    openedYmYear: "Check the opening year.",
    openedYmFuture: "The opening date is in the future.",
    industryCodeEmpty: "An industry code is required. Search and pick an industry.",
    industryCodeFormat: "The industry code is 5 digits.",
    fundTypeEmpty: "Select a policy fund.",
    regionEmpty: "Select a business location.",
    ownershipEmpty: "Select a premises ownership type.",
    invalidChoice: "This value cannot be selected.",
    enterNumber: (label) => `Enter ${label}.`,
    mustBePositive: (label) => `${label} must be greater than 0.`,
    tooSmall: (label, min) => `${label} is too small. (Lowest in real cases: ${min})`,
    tooLarge: (label, max) => `${label} is too large. (Highest in real cases: ${max})`,
  },
  compare: {
    outlierWorse: (max) =>
      `Risk is higher than the highest value seen in this group (${max}%). It is among the riskiest cases in this group.`,
    positive: (mean) => `Lower than the group average (${mean}%), so relatively stable.`,
    caution: (mean) =>
      `Higher than the group average (${mean}%). Review your documents and repayment plan once more.`,
    average: (mean) => `Close to the group average (${mean}%). Prepare your documents carefully.`,
  },
  notice: {
    headline: (newLabel) => `Assigned to ${newLabel.toLowerCase()}`,
    body: {
      자동승인:
        "The model saw few risk signals in this range, so the reviewer's document check is relatively simple. A reviewer still checks directly and decides on approval.",
      담당자검토:
        "The risk the model saw is in the borderline range, so a reviewer checks your documents and business situation through the usual process.",
      자동거절:
        "The model saw many risk signals in this range, so a reviewer checks your documents more closely. There may be circumstances the model could not see, so the final judgment is the reviewer's.",
    },
    tail: {
      자동승인: "Even when risk looks low, the documents are still checked.",
      담당자검토:
        "Risk and offsetting factors are close in this range, so outcomes split. A reviewer checks through the usual process.",
      자동거절: "This is not a rejection. It is a step where the case is looked at more closely.",
    },
    fraction: (d) => `(1 in ${d})`,
    normalReject: (pct, frac) => `${pct}%${frac} repaid in full`,
    normalOther: (pct) => `the other ${pct}% repaid normally`,
    precedent: (defaultPct, normal, tail) =>
      `In the past, the actual default rate of loans in this range was ${defaultPct}%, and ${normal}. ${tail}`,
    riskPd: (pd) => `Predicted risk ${pd}%`,
    grade: (g) => `Grade ${g}`,
    percentile: (p) => `Top ${p}% overall`,
    threshold: (t) => `Allowed threshold ${t}%`,
  },
  detail: {
    dimension: { bizAge: "Years in business", sales: "Annual sales", amount: "Requested amount" },
    noSource: "this case has no data for this item in the source",
    selectedBand: (band) => `the range you selected is '${band}'`,
    yourValue: (v) => `yours is ${v}`,
    ageTitle: "Your business is on the young side. Prepare documents that show stability.",
    ageDetail: (mean, median, mine) =>
      `Applicants under the same conditions have an average of ${mean} in business (median ${median}), and ${mine}. ` +
      `You cannot add years in business quickly, so prepare materials that show continuity and stability, such as sales proof, customer contracts and lease contracts.`,
    salesTitle: "Annual sales are below average",
    salesDetail: (mean, median, mine) =>
      `Applicants under the same conditions have average annual sales of ${mean} (median ${median}), and ${mine}. ` +
      `First check that card, cash and online sales are all included in your reported sales. ` +
      `If recent sales are rising, it may help to submit that trend too.`,
    amountTitle: "Requested amount is above average",
    ratioNote: (mine, group) =>
      ` As a share of sales, your requested amount is ${mine}% and the group average is ${group}%.`,
    ratioLow: " Your ratio is lower than the average, so the repayment burden is not excessive.",
    amountDetail: (mean, median, mine, ratioNote) =>
      `Applicants under the same conditions have an average requested amount of ${mean} (median ${median}), and ${mine}.` +
      ratioNote +
      ` Adjusting the amount lowers the repayment burden and may help your review.`,
  },
};

export const domainDict = { ko, en };
