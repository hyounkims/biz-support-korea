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

# ---- match-index.json : 유사 사례 "그룹 통계" (개별 대표 사례 아님) ----
# 원천 데이터가 전부 승인·실행된 대출이라(생존자 편향), 버킷 대표로 1건을 뽑으면
# "이 조건은 항상 좋게 나온다"는 착시가 생긴다(특히 표본이 적은 버킷은 그 1건의 특이값이
# 그대로 노출됨). 그래서 개별 사례 대신 버킷 전체의 표본수·실제부실률을 집계해 등급/판정을
# 사후적으로 매긴다 — "이 조건 승인자들 중 실제로 몇 %가 부실이 났는가"를 보여주는 방식.
GRADE_LBLS = ["A", "B", "C", "D1", "D2", "E"]
KOR_POS = {"신용점수":"신용점수가 동일 업종 평균보다 낮음","매출변동성":"월매출 변동성이 업종 평균 대비 큼",
           "상환부담":"매출 대비 신청금액 부담이 높음","업력":"사업 운영 기간이 짧음",
           "업종":"업종 평균 부실률이 높은 편","자금유형":"신청 자금유형의 위험도가 높은 편",
           "기존이력":"과거 정책자금 연체 이력 존재","씬파일러보정":"금융 이력 정보가 부족함"}
KOR_NEG = {"신용점수":"신용점수가 양호함","매출변동성":"매출 흐름이 안정적임",
           "상환부담":"매출 대비 신청금액 부담이 낮음","업력":"사업 운영 기간이 충분함",
           "업종":"업종 평균 부실률이 낮은 편","자금유형":"신청 자금유형의 위험도가 낮은 편",
           "기존이력":"기존 정책자금 성실상환 이력(긍정 반영)","씬파일러보정":""}
FACTORS = list(KOR_POS.keys())

# 등급/판정 경계선은 serving_table2.py와 동일한 분위수 산식으로 이 데이터에서 재계산한다
# (하드코딩 없이 항상 client_results.csv와 정합되도록).
pd_frac = df["예측부도확률_pct"] / 100.0
_grade_cum = [0.463, 0.629, 0.750, 0.830, 0.897]
grade_bins = [0.0] + [pd_frac.quantile(q) * 100 for q in _grade_cum] + [100.0]
cut_lo = pd_frac.quantile(0.749) * 100
cut_hi = pd_frac.quantile(0.854) * 100
ALLOW = float(df["허용부실률기준_pct"].iloc[0])

MIN_N_WARN = 10  # 이보다 표본이 적으면 안내문에 신뢰도 주의를 덧붙인다

def group_notice(n_g, rate, grade_g, verdict_g, top_reason):
    base = (f"이 조건과 유사한 승인 사례 {n_g}건 중 {rate:.1f}%에서 실제 부실이 발생했습니다. "
            f"이는 {grade_g}등급 수준입니다.")
    if verdict_g == "자동승인":
        base += f" 허용 기준선({ALLOW:.1f}%) 이내입니다."
    elif verdict_g == "자동거절":
        base += f" 허용 기준선({ALLOW:.1f}%)을 초과합니다. 실제 승인자 중에서도 상대적으로 위험이 높았던 구간입니다."
    else:
        base += " 판정 경계 구간에 해당합니다."
    if top_reason:
        base += f" 주요 특징: {top_reason}."
    if n_g < MIN_N_WARN:
        base += f" (표본이 적어({n_g}건) 참고용으로만 활용하시기 바랍니다.)"
    return base

index = {}
for (ig, ab, sb, mb), g in df.groupby(["ig", "ab", "sb", "mb"]):
    if pd.isna(ig):
        continue
    n_g = len(g)
    rate = float(g["부실"].mean() * 100)
    pred_mean = float(g["예측부도확률_pct"].mean())
    grade_g = str(pd.cut([rate], grade_bins, labels=GRADE_LBLS, include_lowest=True)[0])
    if rate < cut_lo:
        verdict_g = "자동승인"
    elif rate >= cut_hi:
        verdict_g = "자동거절"
    else:
        verdict_g = "담당자검토"

    avg_contrib = {c: float(g[f"기여도_{c}_pp"].mean()) for c in FACTORS}
    ranked = sorted(avg_contrib.items(), key=lambda kv: abs(kv[1]), reverse=True)
    reasons = []
    for c, v in ranked:
        txt = KOR_POS[c] if v > 0 else KOR_NEG[c]
        if txt:
            reasons.append({"text": txt, "impactPp": round(v, 2)})
        if len(reasons) == 3:
            break

    index[f"{ig}|{ab}|{sb}|{mb}"] = {
        "query": {"industryGroup": ig, "bizAgeBand": ab, "salesBand": sb, "amountBand": mb},
        "sampleSize": n_g,
        "actualDefaultRatePct": round(rate, 2),
        "predPdPct": round(pred_mean, 2),
        "grade": grade_g,
        "thresholdPct": ALLOW,
        "verdict": verdict_g,
        "reasons": reasons,
        "noticeText": group_notice(n_g, rate, grade_g, verdict_g, reasons[0]["text"] if reasons else ""),
    }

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
for name, obj in [("cases.json", cases), ("match-index.json", index),
                  ("staff-demo.json", staff), ("stats.json", stats),
                  ("industry-stats.json", industry_stats)]:
    with open(OUT + name, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{name}: {os.path.getsize(OUT + name)/1024:.0f} KB",
          f"({len(obj)}건)" if not isinstance(obj, dict) else f"({len(obj)}버킷)")

total = len(set(DIV2GROUP.values())) * len(BIZ_AGE_BANDS) * len(SALES_BANDS) * len(AMOUNT_BANDS)
print(f"버킷 커버리지: {len(index)}/{total} ({len(index)/total*100:.0f}%)")
