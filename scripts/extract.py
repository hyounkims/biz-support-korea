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
    return {
        "lookupId": r["조회번호"], "maskedName": r["신청자명_마스킹"], "industryName": r["업종명"],
        "region": r["사업장소재지"], "fundType": r["자금유형"], "appliedDate": date_iso,
        "amountManwon": int(round(r["신청금액_원"] / 10000)), "pdPct": float(r["예측부도확률_pct"]),
        "grade": r["위험등급"], "thresholdPct": float(r["허용부실률기준_pct"]), "verdict": r["자동판정"],
        "reasons": reasons, "noticeText": r["신청자_안내문"],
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

index = {}
for (ig, ab, sb, mb), g in df.groupby(["ig", "ab", "sb", "mb"]):
    if pd.isna(ig):
        continue
    rep = g.iloc[(g["예측부도확률_pct"] - g["예측부도확률_pct"].median()).abs().argmin()]
    index[f"{ig}|{ab}|{sb}|{mb}"] = to_result(rep)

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

os.makedirs(OUT, exist_ok=True)
for name, obj in [("cases.json", cases), ("match-index.json", index),
                  ("staff-demo.json", staff), ("stats.json", stats)]:
    with open(OUT + name, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{name}: {os.path.getsize(OUT + name)/1024:.0f} KB",
          f"({len(obj)}건)" if not isinstance(obj, dict) else f"({len(obj)}버킷)")

total = len(set(DIV2GROUP.values())) * len(BIZ_AGE_BANDS) * len(SALES_BANDS) * len(AMOUNT_BANDS)
print(f"버킷 커버리지: {len(index)}/{total} ({len(index)/total*100:.0f}%)")
