"""빌드 타임 추출: client_results.csv -> 정적 JSON 3종
배포 전 1회 실행. 원본 CSV는 배포물에 포함되지 않는다.
[v2] 원천이 4테이블 분리 구조에서 실데이터 형식(44열 플랫, loan_raw.csv)으로 교체됨.
     서빙 스키마(client_results.csv)는 v1과 동일하여 화면·어댑터는 무변경.
"""
import json
import os
import numpy as np
import pandas as pd

# 스크립트 위치 기준 경로 — 어느 디렉토리에서 실행해도 동작한다.
#   입력 CSV: final_package/data/        (webapp 밖, 설계 §4.5/§10)
#   출력 JSON: biz-support-korea/public/data/
_HERE = os.path.dirname(os.path.abspath(__file__))
SYNTH = os.path.join(_HERE, "..", "..", "data") + os.sep
OUT = os.path.join(_HERE, "..", "public", "data") + os.sep

# 실데이터는 표준산업분류코드(5자리, KSIC)가 1000개 이상이라 개별 코드 나열 대신
# 상위 2자리(중분류) 단위로 8개 그룹에 매핑한다. serving_table2.py의 DIV_RISK와 계열을 맞출 것.
# 농업/광업/공공행정 등 8개 그룹 밖 분류(전체의 약 1.6%)는 매칭에서 제외된다.
DIV2GROUP = {
    "10":"manuf","11":"manuf","13":"manuf","14":"manuf","15":"manuf","16":"manuf","17":"manuf",
    "18":"manuf","19":"manuf","20":"manuf","21":"manuf","22":"manuf","23":"manuf","24":"manuf",
    "25":"manuf","26":"manuf","27":"manuf","28":"manuf","29":"manuf","30":"manuf","31":"manuf",
    "32":"manuf","33":"manuf","34":"manuf",
    "41":"constr","42":"constr","49":"constr","50":"constr","52":"constr",
    "45":"wholesale","46":"wholesale",
    "47":"retail",
    "55":"food","56":"food",
    "58":"it","59":"it","60":"it","61":"it","62":"it","63":"it","68":"it","70":"it","71":"it","72":"it","73":"it","76":"it",
    "74":"beauty","75":"beauty","95":"beauty","96":"beauty",
    "85":"edu","86":"edu","87":"edu","90":"edu","91":"edu",
}
# 업종그룹 표시 라벨 — constants.ts가 이 JSON을 읽어 쓰므로 라벨의 정의처는 여기다.
# "etc"는 위 DIV2GROUP 8개 그룹 밖 분류(농업/폐기물/전기 등)를 담는 9번째 그룹.
# 이게 없으면 전체의 1.57%가 조용히 누락된다(설계 §5.4).
GROUP_LABELS = [
    ("food", "음식점"), ("retail", "소매"), ("wholesale", "도매"),
    ("beauty", "미용·개인서비스"), ("manuf", "제조"), ("constr", "건설·운송"),
    ("it", "IT·전문서비스"), ("edu", "교육·보건·여가"), ("etc", "기타 업종"),
]
GROUP_LABEL = dict(GROUP_LABELS)


def display_industry_name(raw):
    """표준산업분류명을 화면 표시용으로 다듬는다.

    "그 외 기타 종합 소매업"처럼 '그 외'와 '기타'가 겹쳐 나오는 이름이 많아(45건 중 44건)
    **선행 '그 외 ' 접두만** 떼고 "기타 종합 소매업"으로 보여준다.
    문장 중간의 '그 외'는 건드리지 않는다 — "과실 및 그 외 채소 절임식품 제조업"은
    접두가 아니므로 그대로 둔다(떼면 뜻이 깨진다).
    표시 라벨만 바뀌고 조회 키는 5자리 코드라 통계 매칭에는 영향이 없다.
    """
    name = str(raw)
    prefix = "그 외 "
    return name[len(prefix):] if name.startswith(prefix) else name


res = pd.read_csv(SYNTH + "client_results.csv")
raw = pd.read_csv(SYNTH + "loan_raw.csv")
raw["대출일_dt"] = pd.to_datetime(raw["대출실행일"], format="%Y%m")
raw["개업일_dt"] = pd.to_datetime(raw["개업일자"], format="%Y%m")
raw["업력년"] = (raw["대출일_dt"] - raw["개업일_dt"]).dt.days / 365.25
sales_cols = ["매출액(실행연도Y-3년)", "매출액(실행연도Y-2년)", "매출액(실행연도Y-1년)"]
raw["평균매출_만원"] = raw[sales_cols].mean(axis=1) / 10000
# 매출변동성 = 3개년 CV. `serving_table2.py:41`과 **같은 정의**를 쓴다 —
# 폼에서 3개년을 안 받았을 때 서버가 채울 모집단 기준값을 화면이 말해 줘야 하므로,
# 정의가 어긋나면 "기본값 0.285"라는 안내 자체가 거짓이 된다.
raw["매출변동성"] = (raw[sales_cols].std(axis=1) / raw[sales_cols].mean(axis=1)).clip(0, 1.2)

df = res.merge(raw[["대출계좌번호", "업력년", "평균매출_만원", "사고여부", "고객상태",
                    "CB신용평점", "SOHO신용평점", "매출변동성",
                    "사업장소유구분", "상시근로자수", "총납입대상원금"]],
               left_on="대출ID", right_on="대출계좌번호", how="left")
# 실측 결말 — client_results 42,655건은 **전부 승인·실행된 과거 이력**이다(원천에 승인/거절
# 컬럼이 아예 없고 대출실행일 결측이 0건). 따라서 이 데이터로 말할 수 있는 것은 "심사 결과"가
# 아니라 **실행 후 어떻게 됐는가**뿐이다(설계 §9.3 ⑨).
df["부실"] = (df["사고여부"] == "Y").astype(int)
df["폐업"] = (df["고객상태"] == "폐업").astype(int)

df["code5"] = df["업종코드"].astype(str).str.zfill(5)
# 8개 그룹 밖 분류는 버리지 않고 "etc" 그룹으로 받는다 — partition이 전체를 덮어야 하므로.
df["ig"] = df["code5"].str[:2].map(DIV2GROUP).fillna("etc")
df["신청금액_만원"] = df["신청금액_원"] / 10000
# 연매출은 결측을 채우지 않는다. 과거 fillna(8000)이 있었으나, 이 통계는 신청자에게
# "이 업종 평균 연매출 X만원"으로 직접 표시되므로 채운 값은 잘못된 공표 수치가 된다(설계 §8).

# 모형이 산출한 8개 요인 기여도(pp). `client_results`에 다 들어 있는데 화면에는 Top3 텍스트만
# 나가고 있었다 — 사유 3건은 이 8개를 절대값 순으로 자른 결과다.
# **0은 결측이 아니다**: 기존이력 "이력없음", 씬파일러 미해당이 0.00으로 나온다.
CONTRIB_FACTORS = ["신용점수", "매출변동성", "상환부담", "업력",
                   "업종", "자금유형", "기존이력", "씬파일러보정"]


def to_result(r):
    reasons = []
    for k in (1, 2, 3):
        t, v = r[f"사유{k}"], r[f"사유{k}_영향_pp"]
        if isinstance(t, str) and t.strip():
            reasons.append({"text": t, "impactPp": round(float(v), 2)})
    ymd = str(r["신청일"])
    date_iso = f"{ymd[:4]}-{ymd[4:6]}-01"
    ig = r.get("ig") if hasattr(r, "get") else r["ig"]
    return {
        "lookupId": r["조회번호"], "maskedName": r["신청자명_마스킹"],
        "industryName": display_industry_name(r["업종명"]),
        # 담당자 화면의 "동종 집단 대비 이 건" 비교에 필요한 값 (설계 §5.2).
        # 신청자 화면은 쓰지 않는다 — 체험자가 입력한 조건이 아니므로.
        "industryKey": r["code5"],
        "bizAgeYears": None if pd.isna(r["업력년"]) else round(float(r["업력년"]), 2),
        "salesManwon": None if pd.isna(r["평균매출_만원"]) else round(float(r["평균매출_만원"]), 1),
        "region": r["사업장소재지"], "fundType": r["자금유형"], "appliedDate": date_iso,
        "amountManwon": int(round(r["신청금액_원"] / 10000)), "pdPct": float(r["예측부도확률_pct"]),
        "grade": r["위험등급"], "thresholdPct": float(r["허용부실률기준_pct"]), "verdict": r["자동판정"],
        "reasons": reasons, "noticeText": r["신청자_안내문"],
        "contributions": {f: round(float(r[f"기여도_{f}_pp"]), 2) for f in CONTRIB_FACTORS},
        "industryGroup": None if pd.isna(ig) else ig,
    }

def pick(cond, sort_key=None, asc=True):
    sub = df[cond]
    if sort_key is not None:
        if isinstance(sort_key, str):
            sub = sub.sort_values(sort_key, ascending=asc)
        else:
            sub = sub.assign(_k=sort_key.loc[sub.index]).sort_values("_k", ascending=asc)
    return sub.iloc[0]

# 화면(Landing의 TRACK_GROUP_NOTE)이 "신속 3건 모두 정상 상환", "일반 1건 정상 상환"이라고
# 단정하므로 **선택 조건에 `부실 == 0`을 넣는다.** 지금 데이터에서 우연히 맞는 상태로 두면
# 데이터가 바뀔 때 문장이 조용히 거짓이 된다(c2/c6에 이미 쓴 방식).
c1_cond = ((df["자동판정"] == "자동승인") & df["사유1"].str.contains("성실상환")
           & (df["기여도_신용점수_pp"] > 0) & (df["부실"] == 0))
mask_food = df["ig"] == "food"
c1 = pick(c1_cond & mask_food if (c1_cond & mask_food).any() else c1_cond, "예측부도확률_pct")
vol_in_top3 = (
    df["사유1"].str.contains("매출 변동성|월매출", na=False)
    | df["사유2"].str.contains("매출 변동성|월매출", na=False)
    | df["사유3"].str.contains("매출 변동성|월매출", na=False)
)
# 스토리가 "실행 후 실제로 부실이 됐다"고 말하므로 **선택 조건에 그 사실을 넣는다** —
# 문장과 데이터가 어긋날 수 없게 만드는 편이 나중에 assert로 잡는 것보다 안전하다.
c2 = pick((df["자동판정"] == "자동거절") & vol_in_top3 & (df["기여도_신용점수_pp"] <= 0)
          & (df["부실"] == 1),
          "예측부도확률_pct", asc=False)
c3 = pick((df["자동판정"] == "자동승인") & (df["위험등급"] == "A") & (df["ig"] == "beauty")
          & (df["부실"] == 0),
          "예측부도확률_pct")
c4 = pick((df["자동판정"] == "담당자검토") & (df["부실"] == 0),
          (df["예측부도확률_pct"] - df["허용부실률기준_pct"]).abs())
c5 = pick((df["자동판정"] == "자동승인") & (df["기여도_씬파일러보정_pp"] > 0) & (df["부실"] == 0),
          "예측부도확률_pct")
# 반대로 이 건은 "모형은 위험하게 봤지만 정상 상환한" 사례여야 한다(모형 오탐 예시).
c6 = pick((df["자동판정"] == "자동거절") & df["사유1"].str.contains("연체") & (df["부실"] == 0),
          "예측부도확률_pct", asc=False)

# 스토리는 **모형이 무엇을 봤는가 + 실행 후 실제로 어떻게 됐는가**로 쓴다.
# "거절된 사례"라고 쓰면 안 된다 — 6건 모두 실제로는 승인·실행된 대출이다(설계 §9.3 ⑨).
#
# 화면에서 카드는 **트랙별로 묶이고 그룹 머리가 트랙명과 실제 부실률을 말한다**(Landing.tsx).
# 그래서 문장은 "어느 트랙인지"를 되풀이하지 않고 **어떤 요인이 잡혔는지**에 집중한다.
# 허용 기준선을 트랙 배정의 이유로 쓰지 않는다 — 기준선은 경계가 아니다(설계 §9.3 ⑬).
stories = [
    "신용점수는 낮지만 정책자금 성실상환 이력이 함께 잡혀 위험 신호가 상쇄된 건입니다.",
    "신용점수는 좋았지만 매출 변동성이 큰 위험 신호로 잡힌 건입니다. 신용점수만 봤다면 걸러내지 못했을 사례입니다.",
    "안정적인 매출과 충분한 업력이 함께 확인된 건입니다.",
    "위험 요인과 상쇄 요인이 비슷한 크기로 잡혀 판단이 갈리는 건입니다. 연체 이력이 많았습니다.",
    "금융 이력이 거의 없는 초기 사업자인데, 매출과 업력 등 다른 요인으로 평가할 수 있었던 건입니다.",
    "연체 이력이 가장 큰 위험 신호로 잡힌 건입니다. 모형이 놓칠 수 있는 사정이 있어 담당자 확인이 필요한 사례입니다.",
]

# 과거 건의 화면 표기는 "판정"이 아니라 "모형 위험구간 + 실제 결말"이다.
RISK_BAND_OF = {"자동승인": "low", "담당자검토": "mid", "자동거절": "high"}

def to_outcome(r):
    defaulted = bool(r["부실"])
    closed = bool(r["폐업"])
    band = RISK_BAND_OF[r["자동판정"]]
    return {
        "defaulted": defaulted,
        "closed": closed,
        "label": ("부실(폐업)" if defaulted and closed else "부실" if defaulted else "정상 상환"),
        "modelRisk": band,
        # 모형 평가와 실제 결말이 같은 방향인가 — 어긋난 건(오탐/미탐)도 감추지 않고 보여준다.
        "modelAgreed": (band == "high") == defaulted,
    }

cases = [
    {"result": to_result(r), "storyLine": st, "outcome": to_outcome(r)}
    for r, st in zip([c1, c2, c3, c4, c5, c6], stories)
]

# 문장과 데이터가 어긋나면 빌드를 세운다 — 커버리지를 "주장"하지 않는다는 원칙과 같다(설계 §9.2).
assert cases[1]["outcome"]["defaulted"], "2번 사례는 실제로 부실이 된 건이어야 한다"
assert not cases[5]["outcome"]["defaulted"], "6번 사례는 정상 상환한 건이어야 한다"

# ---- detail-stats.json : 업종 taxonomy + 세부업종(×자금유형) 실제 스펙 통계 ----
# 설계 §5.4 / §8. 신청자에게 "같은 조건으로 대출받은 사람들의 실제 스펙 평균 대비 내 위치"를
# 보여주기 위한 자료다. PD(모델 산출물)를 웹에서 재가공하지 않는다 — PD는 참고 수치만 남긴다.
#
# taxonomy를 코드에 적지 않고 여기서 생성하는 이유: 과거 업종명 25개를 constants.ts와
# 이 파일에 손으로 이중 관리했고, 그 25개는 전체 42,655건 중 39.2%만 덮었다(설계 §9.2 ②).
# 이제 규칙은 partition이며 Σ == 전체 행수를 assert로 검증한다.
MIN_N_DETAIL = 30   # 5자리 세세분류를 개별 항목으로 세울 최소 표본 (미달은 그룹 rollup)
MIN_N_FUND = 30     # 자금유형을 쪼갤 최소 표본
MIN_N_FUND_MIX = 10 # 자금유형 현황 카드에 노출할 최소 표본
ROLLUP_SUFFIX = ":__other__"

def dim_stat(series):
    """한 차원의 평균·중위값·사분위. 결측은 제외하고 유효 n을 따로 기록한다.
    차원마다 n이 다르다 — 연매출만 결측 17.9%(3개년 전부 결측 7,629건)."""
    s = series.dropna()
    if len(s) == 0:
        return {"n": 0, "mean": 0.0, "median": 0.0, "p25": 0.0, "p75": 0.0,
                "min": 0.0, "max": 0.0, "p5": 0.0, "p95": 0.0}
    return {
        "n": int(len(s)),
        "mean": round(float(s.mean()), 1),
        "median": round(float(s.median()), 1),
        "p25": round(float(s.quantile(0.25)), 1),
        "p75": round(float(s.quantile(0.75)), 1),
        # 전례(과거 실행 사례) 범위. 화면의 판정선으로는 p5/p95를 쓰고 min/max는 참고 표기용이다 —
        # 원본 최소값에 극단 사례가 섞여 있다(업력 0.0년 85건, 연매출 0원 77건, 0 초과 최소 0.2만원).
        # 그걸 "전례 한계"로 보여주면 "아무 조건이나 실행됐다"는 잘못된 신호가 된다.
        "min": round(float(s.min()), 1),
        "max": round(float(s.max()), 1),
        "p5": round(float(s.quantile(0.05)), 1),
        "p95": round(float(s.quantile(0.95)), 1),
    }

def make_stat(g, level):
    """집단 1개의 통계. level은 폴백 사다리에서 이 노드가 어느 단위인지 — 화면이 근거
    단위와 n을 함께 표기해야 하므로(다른 레벨의 숫자가 같은 근거처럼 읽히면 안 됨)."""
    return {
        "level": level,
        "n": int(len(g)),
        "bizAgeYears": dim_stat(g["업력년"]),
        "salesManwon": dim_stat(g["평균매출_만원"]),
        "amountManwon": dim_stat(g["신청금액_만원"]),
        # 참고용 — 주 비교 지표가 아니다(실제 예측은 모델 서버 몫).
        "pdPct": {
            "mean": round(float(g["예측부도확률_pct"].mean()), 2),
            "median": round(float(g["예측부도확률_pct"].median()), 2),
        },
    }

# --- (1) taxonomy: 전체를 덮는 partition 생성 ---
groups = []
industries = []
by_detail = {}       # 세부업종(또는 rollup) 단독
by_detail_fund = {}  # 세부업종(또는 rollup) × 자금유형

detail_counts = df["code5"].value_counts()
named_codes = set(detail_counts[detail_counts >= MIN_N_DETAIL].index)

for gkey, glabel in GROUP_LABELS:
    g_all = df[df["ig"] == gkey]
    if len(g_all) == 0:
        continue
    groups.append({"key": gkey, "label": glabel, "n": int(len(g_all))})

    named_in_group = sorted(
        (c for c in g_all["code5"].unique() if c in named_codes),
        key=lambda c: -int(detail_counts[c]),
    )
    leaf_keys = []
    for code in named_in_group:
        g_code = g_all[g_all["code5"] == code]
        # 같은 5자리 코드에 표기가 여러 개인 경우가 있어 최빈 업종명을 라벨로 쓴다.
        name = display_industry_name(g_code["업종명"].mode().iat[0])
        industries.append({"key": code, "name": name, "group": gkey, "n": int(len(g_code))})
        leaf_keys.append((code, g_code))

    # 개별 항목이 되지 못한 나머지를 그룹 rollup으로 흡수 — 여기가 Σ를 100%로 만드는 부분.
    g_rest = g_all[~g_all["code5"].isin(named_codes)]
    if len(g_rest) > 0:
        rkey = gkey + ROLLUP_SUFFIX
        # rollup은 "그 외" 대신 "기타"를 쓴다 — 접두를 그냥 떼면 그룹 전체와 구분이 안 된다.
        rname = "기타 업종 전체" if gkey == "etc" else f"기타 {glabel} 업종"
        industries.append({"key": rkey, "name": rname, "group": gkey, "n": int(len(g_rest))})
        leaf_keys.append((rkey, g_rest))

    for key, g_leaf in leaf_keys:
        by_detail[key] = make_stat(g_leaf, "detail")
        for fund, g_fund in g_leaf.groupby("자금유형"):
            if len(g_fund) >= MIN_N_FUND:
                by_detail_fund[f"{key}|{fund}"] = make_stat(g_fund, "detailFund")

# 커버리지를 "주장"하지 않고 기계로 검증한다 — 이 assert가 없어서 39.2%짜리가 배포됐다.
leaf_sum = sum(i["n"] for i in industries)
assert leaf_sum == len(df), f"taxonomy가 모수를 덮지 못함: Σ={leaf_sum} != total={len(df)}"
assert sum(g["n"] for g in groups) == len(df), "업종그룹 합이 모수와 불일치"

# --- (2) 그룹 단위 폴백 노드 + 자금유형 현황 ---
# 자금유형 비교는 업종그룹 단위로만 신뢰할 수 있다: 세부업종(n>=30) 안에서 n>=30인
# 자금유형은 평균 0.8개뿐이다(설계 §8-4).
by_group = {}
by_group_fund = {}
fund_mix_by_group = {}
for gkey, _ in GROUP_LABELS:
    g_all = df[df["ig"] == gkey]
    if len(g_all) == 0:
        continue
    by_group[gkey] = make_stat(g_all, "group")
    mix = []
    for fund, g_fund in g_all.groupby("자금유형"):
        if len(g_fund) >= MIN_N_FUND:
            by_group_fund[f"{gkey}|{fund}"] = make_stat(g_fund, "groupFund")
        if len(g_fund) >= MIN_N_FUND_MIX:
            mix.append({
                "fundType": fund,
                "n": int(len(g_fund)),
                "bizAgeMean": dim_stat(g_fund["업력년"])["mean"],
                "salesMean": dim_stat(g_fund["평균매출_만원"])["mean"],
                "amountMean": dim_stat(g_fund["신청금액_만원"])["mean"],
            })
    fund_mix_by_group[gkey] = sorted(mix, key=lambda m: -m["n"])

# 자금유형은 통계 조회의 키이므로(byDetailFund/byGroupFund) 반드시 데이터에서 뽑는다.
# 코드에 적으면 한 글자만 달라도 표본 0건이 된다 — 업종명 25개가 그렇게 어긋났다(설계 §9.2 ②).
fund_types = [
    {"name": str(f), "n": int(c)}
    for f, c in df["자금유형"].value_counts().items()
]

# ---- 신용점수 밴드 : 경계도 대표값도 **데이터에서** 정한다 ----
#
# 손으로 "600 미만 / 600~750 / 750 이상" 같은 경계를 적으면 안 된다 — 실데이터 CB신용평점은
# 1000점 척도라 p10이 이미 740이고, 그런 경계는 90%를 한 구간에 몰아넣는다.
# 매출·금액 밴드가 한 구간에 50~59% 쏠려 재조정했던 것과 같은 실수다(설계 §9.2 ③).
#
# 경계는 4분위, 대표값은 **그 구간의 실제 중앙값**이다(bands.ts의 업력·매출·금액과 같은 규칙).
_cb = df["CB신용평점"].dropna()
_cb_edges = [round(float(_cb.quantile(q)) / 10) * 10 for q in (0.25, 0.50, 0.75)]
_cb_keys = ["lt1", "b2", "b3", "ge4"]
credit_bands = []
for i, key in enumerate(_cb_keys):
    lo = _cb_edges[i - 1] if i > 0 else None
    hi = _cb_edges[i] if i < len(_cb_edges) else None
    sub_cb = _cb[((_cb >= lo) if lo is not None else True) & ((_cb < hi) if hi is not None else True)]
    credit_bands.append({
        "key": key,
        "min": None if lo is None else int(lo),
        "max": None if hi is None else int(hi),
        "n": int(len(sub_cb)),
        "pct": round(len(sub_cb) / len(_cb) * 100, 1),
        # 대표값 = 실제 중앙값. 사용자가 구간만 고르면 이 값으로 보낸다.
        "median": int(sub_cb.median()),
    })
# 한 구간에 절반 이상이 몰리면 밴드가 정보를 잃는다 — 산출 단계에서 막는다.
_max_share = max(b["pct"] for b in credit_bands)
assert _max_share < 50, f"신용점수 밴드가 한 구간에 쏠렸다: {_max_share}%"

# 미입력 시 서버가 채울 모집단 기준값. 화면이 "기본값으로 계산됐다"고 말할 때
# **무엇으로 채웠는지**를 함께 밝히기 위한 값이다(수치를 지어내지 않는다, 설계 §9.3 ⑥).
# ---- 심사 신청에 필요한 필수 항목의 선택지·유효 범위 ----
#
# 손으로 적지 않는 이유는 업종명 25개 사고와 같다(설계 §9.2 ②). 특히:
#   - 표준산업분류코드는 1,015종인데 위 taxonomy(`industries`)는 표본 30건 이상인 270종뿐이다.
#     rollup("기타 ○○ 업종")을 고른 사용자는 고를 코드가 없으므로 **전체 목록**이 필요하다.
#   - 유효 범위를 코드에 박으면 실데이터 교체 시 조용히 어긋난다.

# 전체 업종코드 — rollup 선택자가 정확한 업종을 찾을 때 쓴다(약 1,015종).
_codes = (df.groupby(["code5", "ig"])["업종명"].first().reset_index())
industry_codes = [
    {"code": r["code5"], "name": display_industry_name(r["업종명"]), "group": r["ig"]}
    for _, r in _codes.sort_values("code5").iterrows()
]
assert len(industry_codes) > 900, f"업종코드가 너무 적다: {len(industry_codes)}종"

# 사업장소유구분 — 실측 2종(임차/자가). 결측 30건은 선택지에서 제외한다.
ownership_types = [
    {"value": str(v), "n": int(c), "pct": round(c / df["사업장소유구분"].notna().sum() * 100, 1)}
    for v, c in df["사업장소유구분"].value_counts().items()
]

def field_range(series, *, allow_zero):
    """
    필수 숫자 항목의 유효 범위.

    `p1`을 하한 후보로 함께 내보내는 이유: `allow_zero=False`인 필드에 0값이 섞여 있으면
    (원천 오류) min을 그대로 하한으로 쓰는 게 명백한 오입력을 통과시킬 수 있다.
    `allowZero`는 **그 도메인에서 0이 정상값인지**를 데이터가 아니라 의미로 정한다 —
    상시근로자수 0명은 전체의 43%인 정상값이다. 신용평점 2종(CB·SOHO)은 (2026-08-20 정정)
    **그 필드의 실제 관측 최솟값**을 그대로 하한으로 쓴다 — 값이 있는 건 중 최저치보다
    낮은 값은 오입력으로 막는다. 두 점수가 같은 값일 이유는 없다: 실측 결과 SOHO신용평점은
    우연히 0인 행이 17건 있어 하한이 0이 되고, CB신용평점은 그런 행이 없어 하한이 270이다
    (2026-08-19엔 이 둘을 똑같이 0으로 강제했다가 CB에서 되돌렸다 — 척도가 0부터
    시작한다는 것과 이 표본의 실제 관측 최솟값이 0이라는 것은 다른 이야기다).
    """
    v = series.dropna()
    nonzero = v[v > 0]
    return {
        "min": float(v.min()),
        "max": float(v.max()),
        "p1": float(nonzero.quantile(0.01)),
        "p99": float(nonzero.quantile(0.99)),
        "allowZero": allow_zero,
        "zeroCount": int((v == 0).sum()),
    }

field_ranges = {
    # 2026-08-20: 신용점수 2종은 데이터의 실제 최솟값을 하한으로 쓴다(위 주석 참조).
    # allow_zero=True는 "0을 오입력으로 특별 취급하지 않는다"는 뜻이지 "하한이 0"이라는
    # 뜻이 아니다 — checkNumber(applyForm.ts)가 allowZero일 때 range.min을 그대로 하한으로
    # 쓰므로, 이 값이 얼마든 그게 하한이 된다.
    "creditScore": field_range(df["CB신용평점"], allow_zero=True),
    # 이 모의 데이터 생성기(data/generate_raw.py)가 SOHO신용평점을 300~950으로만 만들어
    # 관측 최댓값이 900(딱 1건)에 그친다. 실제 SOHO신용평가 척도는 CB와 마찬가지로
    # 1000점 만점이다(사용자 확인) — 분포(min/p1/p99/zeroCount)는 실측 그대로 두고
    # 상한만 실제 척도값 1000으로 고정한다.
    "sohoScore": {**field_range(df["SOHO신용평점"], allow_zero=True), "max": 1000.0},
    # 0명이 18,496건(43%)이다. `parseNumber`의 `v > 0`을 그대로 쓰면 이 값을 미입력으로
    # 삼켜 버린다(설계 §9.3 ⑯).
    "employeeCount": field_range(df["상시근로자수"], allow_zero=True),
    "principalWon": field_range(df["총납입대상원금"], allow_zero=False),
    "salesWon": field_range(df["평균매출_만원"] * 10000, allow_zero=False),
}

population_defaults = {
    "creditScore": int(_cb.median()),
    "salesVolatility": round(float(df["매출변동성"].median()), 3),
    # 씬파일러 = CB신용평점 결측(serving_table2.py:71). "대출 이력 없음"이 아니다.
    "thinFilePct": round(float(df["CB신용평점"].isna().mean()) * 100, 1),
    "priorHistory": "이력없음",
}

detail_stats = {
    "meta": {
        "totalRows": int(len(df)),
        "minNDetail": MIN_N_DETAIL,
        "minNFund": MIN_N_FUND,
        "rollupSuffix": ROLLUP_SUFFIX,
    },
    "groups": groups,
    "industries": industries,
    "fundTypes": fund_types,
    "creditBands": credit_bands,
    "populationDefaults": population_defaults,
    "industryCodes": industry_codes,
    "ownershipTypes": ownership_types,
    "fieldRanges": field_ranges,
    "byDetailFund": by_detail_fund,
    "byDetail": by_detail,
    "byGroupFund": by_group_fund,
    "byGroup": by_group,
    "fundMixByGroup": fund_mix_by_group,
}

# staff-demo.json은 더 이상 만들지 않는다.
# 담당자 검토 리스트에는 **서버에 접수된 건만** 들어가고(new_applications), 과거 실행 사례는
# 리스트가 아니라 **비교군**으로만 쓴다 — 비교는 detail-stats.json의 집계(평균·전례 한계)로
# 충분하므로 개별 30건을 배포할 이유가 없다.

# ---- stats.json : 모니터링 통계 (담당자 화면 §7.2-6, 정적 집계) ----
# 원천 4만여 건을 브라우저에 내리지 않고, 집계 수치만 추출한다 (설계 §4.5).
GRADE_ORDER = ["A", "B", "C", "D1", "D2", "E"]
VERDICT_ORDER = ["자동승인", "담당자검토", "자동거절"]
n = len(df)

grade_dist = [
    {"grade": g, "count": int((df["위험등급"] == g).sum())}
    for g in GRADE_ORDER
]
# 이 값은 성능 지표가 아니라 **정책 변수**다. serving_table2.py:129-130이 목표 비중을
# 재현하도록 PD 분위수로 컷을 잡으므로 항상 같은 값이 나온다 — 허용 기준선을 어디 두느냐로
# 정해지는 값이다(설계 §9.3 ⑩). 이름에 그 성격이 드러나게 policyCutRate로 낸다.
policy_cut_rate = round(float(df["자동판정"].isin(["자동승인", "자동거절"]).mean()) * 100, 1)

# 모형 위험구간별 **실제 부실률** — 전부 통과된 이력이므로 이것이 유일하게 말할 수 있는 사실이다.
risk_bands = []
for v in VERDICT_ORDER:
    sub_v = df[df["자동판정"] == v]
    if len(sub_v) == 0:
        continue
    risk_bands.append({
        "verdict": v,                                  # 원본 키 (매칭용)
        "band": RISK_BAND_OF[v],                       # low / mid / high
        "count": int(len(sub_v)),
        "pct": round(100 * len(sub_v) / n, 1),
        "defaultPct": round(float(sub_v["부실"].mean()) * 100, 1),
    })

# 판별력: 위험도 높음 구간이 전체 부실을 얼마나 포함하는가
high = df[df["자동판정"] == "자동거절"]
total_default = int(df["부실"].sum())
risk_capture = {
    "topBandPct": round(100 * len(high) / n, 1),
    "defaultSharePct": round(100 * int(high["부실"].sum()) / total_default, 1) if total_default else 0.0,
}

# 등급별 예측 PD 평균 vs 실측 부실률 (calibration)
calibration = []
for g in GRADE_ORDER:
    sub = df[df["위험등급"] == g]
    if len(sub) == 0:
        continue
    calibration.append({
        "grade": g,
        "predPd": round(float(sub["예측부도확률_pct"].mean()), 2),
        "actualPd": round(float(sub["부실"].mean()) * 100, 2),
        "count": int(len(sub)),
    })

# 월별 **실측 부실률** 추이 (신청일 YYYYMM 기준).
# 이전에는 월별 자동처리 비중을 냈는데, 컷이 전체 분포로 고정돼 있어 그 달의 위험 구성만
# 반영하는 값이었다 — 부실률이 담당자에게 훨씬 직접적인 정보다.
df["월"] = df["신청일"].astype(str).str.slice(0, 6)
trend = []
for m, g in sorted(df.groupby("월")):
    trend.append({
        "month": f"{m[:4]}-{m[4:6]}",
        "defaultPct": round(float(g["부실"].mean()) * 100, 1),
        "count": int(len(g)),
    })

stats = {
    "total": int(n),
    # 이 데이터가 "전부 실행된 과거 이력"임을 산출물에 못박는다 — 화면이 판정 분포로 오해하지 않게.
    "sourceKind": "executed",
    "actualDefault": {"count": total_default, "pct": round(100 * total_default / n, 1)},
    "closedBusiness": {
        "count": int(df["폐업"].sum()),
        "pct": round(100 * float(df["폐업"].mean()), 1),
    },
    "riskBands": risk_bands,
    "riskCapture": risk_capture,
    "policyCutRate": policy_cut_rate,
    "gradeDist": grade_dist,
    "calibration": calibration,
    "trend": trend,
}

# ---- industry-stats.json : 업종(그룹/그룹×자금유형)별 PD 분포 통계 ----
# "유사사례가 전부 승인건이라 편중돼 보인다" 문제를, 개별 대표 대신
# "이 조건군의 PD 분포 안에서 지금 값이 어디쯤 있는지"로 보여주기 위한 자료.
# 실제 분포가 정규분포가 아니라(치우침 큼) 이론적 곡선 대신 실제 히스토그램을 뽑는다.
HIST_BIN_WIDTH = 10  # %p 단위 고정 구간
MIN_N_FOR_FUND = 10  # 이보다 표본이 적은 업종×자금유형 조합은 생성하지 않음(프론트에서 업종 단위로 폴백)

def make_dist_stat(pd_series):
    n_g = int(len(pd_series))
    edges = list(range(0, 101, HIST_BIN_WIDTH))
    hist = []
    for lo, hi in zip(edges[:-1], edges[1:]):
        if hi == edges[-1]:
            cnt = int(((pd_series >= lo) & (pd_series <= hi)).sum())
        else:
            cnt = int(((pd_series >= lo) & (pd_series < hi)).sum())
        hist.append({"binStart": lo, "binEnd": hi, "count": cnt})
    return {
        "n": n_g,
        "mean": round(float(pd_series.mean()), 2),
        "std": round(float(pd_series.std()) if n_g > 1 else 0.0, 2),
        "min": round(float(pd_series.min()), 2),
        "max": round(float(pd_series.max()), 2),
        "histogram": hist,
    }

# ig는 이제 결측이 없다("etc"로 채움) — 9개 그룹 전부 항목이 생긴다.
by_industry = {ig: make_dist_stat(g["예측부도확률_pct"]) for ig, g in df.groupby("ig")}

by_industry_fund = {}
for (ig, fund), g in df.groupby(["ig", "자금유형"]):
    if len(g) < MIN_N_FOR_FUND:
        continue
    by_industry_fund[f"{ig}|{fund}"] = make_dist_stat(g["예측부도확률_pct"])

industry_stats = {"byIndustry": by_industry, "byIndustryFund": by_industry_fund}

os.makedirs(OUT, exist_ok=True)
total_kb = 0
for name, obj in [("cases.json", cases), ("stats.json", stats),
                  ("industry-stats.json", industry_stats), ("detail-stats.json", detail_stats)]:
    with open(OUT + name, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    kb = os.path.getsize(OUT + name) / 1024
    total_kb += kb
    print(f"{name}: {kb:.0f} KB")
print(f"합계 {total_kb:.0f} KB (목표 1024 KB 미만) {'OK' if total_kb < 1024 else '초과!'}")

# ---- taxonomy 검증 리포트 (설계 §5.4 / §8-1) ----
n_named = sum(1 for i in industries if not i["key"].endswith(ROLLUP_SUFFIX))
n_rollup = len(industries) - n_named
named_rows = sum(i["n"] for i in industries if not i["key"].endswith(ROLLUP_SUFFIX))
print()
print("=== 업종 taxonomy ===")
print(f"taxonomy leaf Σn = {leaf_sum} / total {len(df)} ({100 * leaf_sum / len(df):.1f}%)  [assert 통과]")
print(f"  개별 세부업종 {n_named}개 (n>={MIN_N_DETAIL}) = {named_rows}건 ({100 * named_rows / len(df):.1f}%)")
print(f"  그룹 rollup {n_rollup}개 = {leaf_sum - named_rows}건 ({100 * (leaf_sum - named_rows) / len(df):.1f}%)")
print(f"  업종그룹 {len(groups)}개: " + ", ".join(f"{g['key']}({g['n']})" for g in groups))
print(f"통계 노드: detailFund {len(by_detail_fund)} / detail {len(by_detail)} / "
      f"groupFund {len(by_group_fund)} / group {len(by_group)}")
print(f"자금유형 {len(fund_types)}종 (데이터에서 추출)")

# 매출 결측 현황 — 차원별 n이 다른 이유를 빌드마다 눈으로 확인한다(설계 §8-2)
n_sales_missing = int(df["평균매출_만원"].isna().sum())
print(f"연매출 결측 {n_sales_missing}건 ({100 * n_sales_missing / len(df):.1f}%) - 채우지 않고 제외함")
print()
print("=== 과거 이력의 실측 결말 (전부 승인·실행된 건) ===")
print(f"전체 {n:,}건 | 실제 부실 {total_default:,}건 ({100 * total_default / n:.1f}%)"
      f" | 폐업 {int(df['폐업'].sum()):,}건")
for b in risk_bands:
    print(f"  위험도 {b['band']:4} ({b['verdict']}) {b['count']:>6,}건 {b['pct']:>5.1f}%"
          f"  실제 부실률 {b['defaultPct']:>5.1f}%")
print(f"  판별력: 상위 {risk_capture['topBandPct']}% 구간이 전체 부실의"
      f" {risk_capture['defaultSharePct']}% 포함")
print(f"  정책 변수(policyCutRate) {policy_cut_rate}% - 기준선 위치로 정해지는 값, 성능 지표 아님")

print()
print("=== 신용점수 밴드 (CB신용평점 실측 4분위) ===")
for b in credit_bands:
    rng = f"{b['min'] or ''}~{b['max'] or ''}".strip("~")
    print(f"  {b['key']:>4} {rng:>9}  n={b['n']:6,}  {b['pct']:5.1f}%  대표값(중앙값) {b['median']}")
print(f"  미입력 시 모집단 기준값: 신용점수 {population_defaults['creditScore']} · "
      f"매출변동성 {population_defaults['salesVolatility']} · "
      f"씬파일러 {population_defaults['thinFilePct']}%")

print()
print("=== 심사 신청 필수 항목 (선택지·유효 범위) ===")
print(f"  업종코드 전체 {len(industry_codes):,}종 (taxonomy 개별 항목은 {sum(1 for i in industries if not i['key'].endswith(ROLLUP_SUFFIX))}종)")
print("  사업장소유구분: " + " / ".join(f"{o['value']} {o['pct']}%" for o in ownership_types))
for k, r in field_ranges.items():
    zero = f" · 0값 {r['zeroCount']:,}건" + (" (정상)" if r["allowZero"] else " (오류로 처리)")
    print(f"  {k:>14}: {r['min']:,.0f} ~ {r['max']:,.0f}  p1 {r['p1']:,.0f} / p99 {r['p99']:,.0f}{zero}")

# 밴드 경계 조정용 참고 분위수 (constants.ts 경계를 손볼 때 근거로 쓴다, 설계 §5.4-(2))
print()
print("=== 밴드 경계 참고 분위수 ===")
for label, s in [("업력(년)", df["업력년"]), ("연매출(만원)", df["평균매출_만원"]),
                 ("희망금액(만원)", df["신청금액_만원"])]:
    q = s.dropna().quantile([0.25, 0.5, 0.75, 0.9])
    print(f"  {label}: p25={q[0.25]:.0f} p50={q[0.5]:.0f} p75={q[0.75]:.0f} p90={q[0.9]:.0f}")

# 더 이상 생성하지 않는 산출물 정리 — 배포본에 남아 있으면 그대로 서빙되므로 지운다.
for _name, _why in [
    ("match-index.json", "구 버킷 매칭 방식 폐기"),
    ("staff-demo.json", "검토 리스트는 접수 건만 — 과거 사례는 비교군으로만 쓴다"),
]:
    _old = OUT + _name
    if os.path.exists(_old):
        os.remove(_old)
        print(f"\n{_name} 삭제 ({_why})")
