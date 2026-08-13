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
BIZ_AGE_BANDS = {"lt1": (0, 1), "y1_3": (1, 3), "y3_7": (3, 7), "ge7": (7, 100)}
SALES_BANDS = {"lt5k": (0, 5000), "k5_15": (5000, 15000), "k15_30": (15000, 30000), "ge30": (30000, 10**9)}
AMOUNT_BANDS = {"lt2k": (0, 2000), "k2_4": (2000, 4000), "ge4k": (4000, 10**9)}

def band_of(v, bands):
    for k, (lo, hi) in bands.items():
        if lo <= v < hi:
            return k
    return list(bands)[-1]

res = pd.read_csv(SYNTH + "client_results.csv")
raw = pd.read_csv(SYNTH + "loan_raw.csv")
raw["대출일_dt"] = pd.to_datetime(raw["대출실행일"], format="%Y%m")
raw["개업일_dt"] = pd.to_datetime(raw["개업일자"], format="%Y%m")
raw["업력년"] = (raw["대출일_dt"] - raw["개업일_dt"]).dt.days / 365.25
sales_cols = ["매출액(실행연도Y-3년)", "매출액(실행연도Y-2년)", "매출액(실행연도Y-1년)"]
raw["평균매출_만원"] = raw[sales_cols].mean(axis=1) / 10000

df = res.merge(raw[["대출계좌번호", "업력년", "평균매출_만원", "사고여부"]],
               left_on="대출ID", right_on="대출계좌번호", how="left")
# 실측 부실 라벨(calibration용): 사고여부 == 'Y'
df["부실"] = (df["사고여부"] == "Y").astype(int)

df["ig"] = df["업종코드"].astype(str).str.zfill(5).str[:2].map(DIV2GROUP)
df["ab"] = df["업력년"].apply(lambda v: band_of(v, BIZ_AGE_BANDS))
df["sb"] = df["평균매출_만원"].fillna(8000).apply(lambda v: band_of(v, SALES_BANDS))
df["mb"] = (df["신청금액_원"] / 10000).apply(lambda v: band_of(v, AMOUNT_BANDS))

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
        "lookupId": r["조회번호"], "maskedName": r["신청자명_마스킹"], "industryName": r["업종명"],
        "region": r["사업장소재지"], "fundType": r["자금유형"], "appliedDate": date_iso,
        "amountManwon": int(round(r["신청금액_원"] / 10000)), "pdPct": float(r["예측부도확률_pct"]),
        "grade": r["위험등급"], "thresholdPct": float(r["허용부실률기준_pct"]), "verdict": r["자동판정"],
        "reasons": reasons, "noticeText": r["신청자_안내문"],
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

c1_cond = ((df["자동판정"] == "자동승인") & df["사유1"].str.contains("성실상환") & (df["기여도_신용점수_pp"] > 0))
mask_food = df["ig"] == "food"
c1 = pick(c1_cond & mask_food if (c1_cond & mask_food).any() else c1_cond, "예측부도확률_pct")
vol_in_top3 = (
    df["사유1"].str.contains("매출 변동성|월매출", na=False)
    | df["사유2"].str.contains("매출 변동성|월매출", na=False)
    | df["사유3"].str.contains("매출 변동성|월매출", na=False)
)
c2 = pick((df["자동판정"] == "자동거절") & vol_in_top3 & (df["기여도_신용점수_pp"] <= 0),
          "예측부도확률_pct", asc=False)
c3 = pick((df["자동판정"] == "자동승인") & (df["위험등급"] == "A") & (df["ig"] == "beauty"),
          "예측부도확률_pct")
c4 = pick((df["자동판정"] == "담당자검토"), (df["예측부도확률_pct"] - df["허용부실률기준_pct"]).abs())
c5 = pick((df["자동판정"] == "자동승인") & (df["기여도_씬파일러보정_pp"] > 0), "예측부도확률_pct")
c6 = pick((df["자동판정"] == "자동거절") & df["사유1"].str.contains("연체"), "예측부도확률_pct", asc=False)

stories = [
    "신용점수는 낮지만 정책자금 성실상환 이력이 긍정 반영되어 승인된 사례",
    "신용점수는 좋지만 매출 변동성 급증이 위험 신호로 잡혀 거절된 사례",
    "안정적인 매출과 충분한 업력으로 자동 승인된 사례",
    "판정 경계 구간에 해당해 담당자 검토로 연결된 사례",
    "금융 이력이 부족한 초기 사업자도 평가 가능했던 사례",
    "반복 연체 이력과 높은 상환 부담이 겹쳐 자동 거절된 사례",
]
cases = [{"result": to_result(r), "storyLine": s} for r, s in zip([c1, c2, c3, c4, c5, c6], stories)]

# ---- detail-stats.json : 세부업종×자금유형 단위 통계 + 마진 평균 ----
# 유사사례 조회를 "업종그룹×업력×매출×금액 4조건 버킷 매칭"에서 완전히 대체.
# 원천이 전부 승인·실행 대출이라(생존자 편향) 버킷 대표 1건 방식은 항상 좋게 보이는 착시가
# 있었다. 이제는: 세부업종×자금유형의 평균(Level 1)을 기준선으로 잡고, 신청자의 업력/매출/
# 금액 각각을 "그 차원만 반영한 마진 평균"으로 따로 비교한다(marginalize — 3개를 동시에
# 고정하면 표본이 n=0~1로 떨어지는 걸 실측으로 확인함). 기준선보다 나쁘면 업력연장/매출확장/
# 금액축소 중 개선폭이 큰 순으로 추천한다.
# 세부업종 목록은 constants.ts의 INDUSTRY_NAMES_BY_GROUP과 정확히 같은 문자열이어야 한다
# (표준산업분류명 실제 값과 1:1 일치 — 다르면 표본이 0건이 됨).
DETAIL_NAMES = [
    "한식 일반 음식점업", "일식 음식점업", "커피 전문점", "중식 음식점업",
    "전자상거래 소매업", "체인화 편의점", "그 외 기타 종합 소매업",
    "상품 종합 도매업", "신선, 냉동 및 기타 수산물 도매업", "화장품 및 화장용품 도매업",
    "두발 미용업", "피부 미용업", "기타 미용업",
    "그 외 기타 금속가공업", "화장품 제조업", "주형 및 금형 제조업",
    "일반 화물자동차 운송업", "택배업", "도배, 실내장식 및 내장 목공사업",
    "인테리어 디자인업", "응용 소프트웨어 개발 및 공급업", "광고 대행업",
    "일반 교과 학원", "체력단련시설 운영업", "기타 교육지원 서비스업",
]
MIN_N_DETAIL_FUND = 10  # 세부업종×자금유형 표본이 이보다 적으면 세부업종 단독으로 폴백

def marginal_by(g, col, bands):
    out = {}
    for band in bands:
        sub = g[g[col] == band]
        if len(sub) == 0:
            continue
        out[band] = {"n": int(len(sub)), "mean": round(float(sub["예측부도확률_pct"].mean()), 2)}
    return out

def mean_median(series):
    s = series.dropna()
    if len(s) == 0:
        return {"mean": 0.0, "median": 0.0}
    return {"mean": round(float(s.mean()), 1), "median": round(float(s.median()), 1)}

def make_detail_stat(g, fell_back):
    return {
        "n": int(len(g)),
        "mean": round(float(g["예측부도확률_pct"].mean()), 2),
        "std": round(float(g["예측부도확률_pct"].std()) if len(g) > 1 else 0.0, 2),
        "min": round(float(g["예측부도확률_pct"].min()), 2),
        "max": round(float(g["예측부도확률_pct"].max()), 2),
        "fellBackToIndustryOnly": fell_back,
        # 위험도(PD) 기준 비교만으로는 매출 규모 등과 섞여 방향이 헷갈릴 수 있어(예: 희망금액),
        # 업력·연매출·금액 각각의 실제 값(연속값) 평균·중위값을 그대로 같이 제공한다.
        "bizAgeYears": mean_median(g["업력년"]),
        "salesManwon": mean_median(g["평균매출_만원"]),
        "amountManwon": mean_median(g["신청금액_원"] / 10000),
        "byAge": marginal_by(g, "ab", BIZ_AGE_BANDS.keys()),
        "bySales": marginal_by(g, "sb", SALES_BANDS.keys()),
        "byAmount": marginal_by(g, "mb", AMOUNT_BANDS.keys()),
    }

by_detail = {}       # 세부업종 단독 (폴백 소스)
by_detail_fund = {}  # 세부업종×자금유형 (표본 충분한 것만)
for name in DETAIL_NAMES:
    g_name = df[df["업종명"] == name]
    if len(g_name) == 0:
        continue
    by_detail[name] = make_detail_stat(g_name, fell_back=False)
    for fund, g_fund in g_name.groupby("자금유형"):
        if len(g_fund) < MIN_N_DETAIL_FUND:
            continue
        by_detail_fund[f"{name}|{fund}"] = make_detail_stat(g_fund, fell_back=False)

detail_stats = {"byDetailFund": by_detail_fund, "byDetail": by_detail}

rev = df[df["자동판정"] == "담당자검토"].copy()
rev["gap"] = (rev["예측부도확률_pct"] - rev["허용부실률기준_pct"]).abs()
staff = [to_result(r) for _, r in rev.nsmallest(30, "gap").iterrows()]

# ---- stats.json : 모니터링 통계 (담당자 화면 §7.2-6, 정적 집계) ----
# 원천 4만여 건을 브라우저에 내리지 않고, 집계 수치만 추출한다 (설계 §4.5).
GRADE_ORDER = ["A", "B", "C", "D1", "D2", "E"]
VERDICT_ORDER = ["자동승인", "담당자검토", "자동거절"]
n = len(df)

verdict_dist = [
    {"verdict": v, "count": int((df["자동판정"] == v).sum()),
     "pct": round(float((df["자동판정"] == v).mean()) * 100, 1)}
    for v in VERDICT_ORDER
]
grade_dist = [
    {"grade": g, "count": int((df["위험등급"] == g).sum())}
    for g in GRADE_ORDER
]
auto_rate = round(float(df["자동판정"].isin(["자동승인", "자동거절"]).mean()) * 100, 1)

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

# 월별 자동처리 비중 추이 (신청일 YYYYMM 기준)
df["월"] = df["신청일"].astype(str).str.slice(0, 6)
trend = []
for m, g in sorted(df.groupby("월")):
    trend.append({
        "month": f"{m[:4]}-{m[4:6]}",
        "autoRate": round(float(g["자동판정"].isin(["자동승인", "자동거절"]).mean()) * 100, 1),
        "count": int(len(g)),
    })

stats = {
    "total": int(n),
    "autoProcessRate": auto_rate,
    "verdictDist": verdict_dist,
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

by_industry = {}
for ig, g in df.groupby("ig"):
    if pd.isna(ig):
        continue
    by_industry[ig] = make_dist_stat(g["예측부도확률_pct"])

by_industry_fund = {}
for (ig, fund), g in df.groupby(["ig", "자금유형"]):
    if pd.isna(ig) or len(g) < MIN_N_FOR_FUND:
        continue
    by_industry_fund[f"{ig}|{fund}"] = make_dist_stat(g["예측부도확률_pct"])

industry_stats = {"byIndustry": by_industry, "byIndustryFund": by_industry_fund}

os.makedirs(OUT, exist_ok=True)
for name, obj in [("cases.json", cases), ("staff-demo.json", staff), ("stats.json", stats),
                  ("industry-stats.json", industry_stats), ("detail-stats.json", detail_stats)]:
    with open(OUT + name, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{name}: {os.path.getsize(OUT + name)/1024:.0f} KB",
          f"({len(obj)}건)" if not isinstance(obj, dict) else f"({len(obj)}버킷)")

print(f"세부업종×자금유형 조합: {len(by_detail_fund)}개 (표본 10건 이상)")
print(f"세부업종 단독(폴백): {len(by_detail)}개")

# 이전 match-index.json은 더 이상 생성하지 않음 — 남아있던 배포본 정리
_old = OUT + "match-index.json"
if os.path.exists(_old):
    os.remove(_old)
    print("match-index.json 삭제 (구 버킷 매칭 방식 폐기)")
