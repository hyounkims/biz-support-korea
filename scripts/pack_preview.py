"""미리보기 아티팩트용 데이터 팩킹
match-index를 룩업테이블+튜플로 압축해 JS 상수 프래그먼트 생성"""
import json

DATA = "/home/claude/webapp/public/data/"
cases = json.load(open(DATA + "cases.json"))
index = json.load(open(DATA + "match-index.json"))

grades = ["A", "B", "C", "D1", "D2", "E"]
verdicts = ["자동승인", "담당자검토", "자동거절"]

reasons, inds, funds, regs = [], [], [], []
def iid(lst, v):
    if v not in lst:
        lst.append(v)
    return lst.index(v)

compact = {}
for key, r in index.items():
    rs = []
    for x in r["reasons"]:
        rs += [iid(reasons, x["text"]), x["impactPp"]]
    compact[key] = [
        r["pdPct"], grades.index(r["grade"]), verdicts.index(r["verdict"]),
        r["amountManwon"], iid(inds, r["industryName"]), iid(funds, r["fundType"]),
        iid(regs, r["region"]), r["maskedName"], r["appliedDate"], rs,
    ]

frag = (
    "const CASES = " + json.dumps(cases, ensure_ascii=False, separators=(",", ":")) + ";\n"
    "const GRADES = " + json.dumps(grades, ensure_ascii=False) + ";\n"
    "const VERDICTS = " + json.dumps(verdicts, ensure_ascii=False) + ";\n"
    "const REASONS = " + json.dumps(reasons, ensure_ascii=False, separators=(",", ":")) + ";\n"
    "const INDS = " + json.dumps(inds, ensure_ascii=False, separators=(",", ":")) + ";\n"
    "const FUNDS = " + json.dumps(funds, ensure_ascii=False, separators=(",", ":")) + ";\n"
    "const REGS = " + json.dumps(regs, ensure_ascii=False, separators=(",", ":")) + ";\n"
    "const IDX = " + json.dumps(compact, ensure_ascii=False, separators=(",", ":")) + ";\n"
)
open("/tmp/data_frag.js", "w", encoding="utf-8").write(frag)
print(f"프래그먼트 크기: {len(frag)/1024:.0f} KB | 사유 {len(reasons)}종, 업종 {len(inds)}종")
