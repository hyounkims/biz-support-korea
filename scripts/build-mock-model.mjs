// Builds src/domain/mockModelTable.ts from local data (../data/*.csv). Dependency-free.
// Run: node scripts/build-mock-model.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const MIN_N = 30
const MIN_CREDIT_N = 5
const FACTORS = ['신용점수', '매출변동성', '상환부담', '업력', '업종', '자금유형', '기존이력', '씬파일러보정']

export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  const rows = []
  let row = []
  let f = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          f += '"'
          i++
        } else q = false
      } else f += c
    } else if (c === '"') q = true
    else if (c === ',') {
      row.push(f)
      f = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(f)
      f = ''
      if (row.length > 1 || row[0] !== '') rows.push(row)
      row = []
    } else f += c
  }
  if (f !== '' || row.length) {
    row.push(f)
    rows.push(row)
  }
  return rows
}

function quantile(sorted, p) {
  if (!sorted.length) return null
  const idx = (sorted.length - 1) * p
  const lo = Math.floor(idx)
  const hi = Math.ceil(idx)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo)
}
const r2 = (x) => (x == null || Number.isNaN(x) ? null : Math.round(x * 100) / 100)
const sortNum = (a) => a.filter((x) => x != null && !Number.isNaN(x)).sort((x, y) => x - y)
const median = (a) => r2(quantile(sortNum(a), 0.5))

function makeCell(rows, creditCuts) {
  const pds = sortNum(rows.map((r) => r.pd))
  const bucket = { low: [], mid: [], high: [] }
  for (const r of rows) {
    if (r.creditScore == null) continue
    const b = r.creditScore < creditCuts[0] ? 'low' : r.creditScore < creditCuts[1] ? 'mid' : 'high'
    bucket[b].push(r.pd)
  }
  const enough = ['low', 'mid', 'high'].every((k) => bucket[k].length >= MIN_CREDIT_N)
  const good = rows.filter((r) => r.verdict === '자동승인')
  return {
    n: rows.length,
    pd: { p25: r2(quantile(pds, 0.25)), p50: r2(quantile(pds, 0.5)), p75: r2(quantile(pds, 0.75)) },
    pdByCredit: enough ? { low: median(bucket.low), mid: median(bucket.mid), high: median(bucket.high) } : null,
    contrib: Object.fromEntries(FACTORS.map((k) => [k, median(rows.map((r) => r.contrib?.[k])) ?? 0])),
    good: {
      creditScore: median(good.map((r) => r.creditScore)),
      sohoScore: median(good.map((r) => r.sohoScore)),
      salesManwon: median(good.map((r) => r.salesManwon)),
      bizAgeYears: median(good.map((r) => r.bizAgeYears)),
    },
  }
}

/** rows: {code, group, fund, pd (pct), verdict, contrib, creditScore, sohoScore, salesManwon, bizAgeYears} */
export function aggregate(rows) {
  const approved = rows.filter((r) => r.verdict === '자동승인').map((r) => r.pd)
  const rejected = rows.filter((r) => r.verdict === '자동거절').map((r) => r.pd)
  const cutLo = approved.length ? r2(Math.max(...approved)) : 0
  const cutHi = rejected.length ? r2(Math.min(...rejected)) : 100
  const cs = sortNum(rows.map((r) => r.creditScore))
  const creditCuts = [r2(quantile(cs, 1 / 3)) ?? 0, r2(quantile(cs, 2 / 3)) ?? 0]
  const pdSorted = sortNum(rows.map((r) => r.pd))
  const pdDeciles = Array.from({ length: 11 }, (_, i) => r2(quantile(pdSorted, i / 10)) ?? 0)
  const groups = new Map()
  const add = (k, r) => {
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(r)
  }
  for (const r of rows) {
    add(`detailFund:${r.code}|${r.fund}`, r)
    add(`detail:${r.code}`, r)
    add(`groupFund:${r.group}|${r.fund}`, r)
    add(`group:${r.group}`, r)
  }
  const cells = {}
  for (const [k, v] of groups) if (v.length >= MIN_N) cells[k] = makeCell(v, creditCuts)
  cells.all = makeCell(rows, creditCuts)
  return { cutLo, cutHi, creditCuts, pdDeciles, cells }
}

const num = (s) => {
  const x = parseFloat(s)
  return s !== '' && Number.isFinite(x) ? x : null
}

function ym(s) {
  const m = /^(\d{4})(\d{2})/.exec(String(s ?? '').trim())
  return m ? +m[1] * 12 + (+m[2] - 1) : null
}

function toObjs(text) {
  const [h, ...rest] = parseCsv(text)
  return rest.map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ''])))
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const dataDir = resolve(root, '..', 'data')
  const stats = JSON.parse(readFileSync(resolve(root, 'public/data/detail-stats.json'), 'utf8'))
  const groupOf = new Map(stats.industryCodes.map((c) => [c.code, c.group]))
  const loans = new Map(toObjs(readFileSync(resolve(dataDir, 'loan_raw.csv'), 'utf8')).map((o) => [o['대출계좌번호'], o]))
  const rows = []
  for (const o of toObjs(readFileSync(resolve(dataDir, 'client_results.csv'), 'utf8'))) {
    const pd = num(o['예측부도확률_pct'])
    const code = o['업종코드']
    const group = groupOf.get(code)
    if (pd == null || !group || !o['자금유형']) continue
    const l = loans.get(o['대출ID']) ?? {}
    const a = ym(l['개업일자'])
    const b = ym(l['대출실행일'])
    const sales = num(l['매출액(실행연도Y-1년)'] ?? '')
    rows.push({
      code,
      group,
      fund: o['자금유형'],
      pd,
      verdict: o['자동판정'],
      contrib: Object.fromEntries(FACTORS.map((k) => [k, num(o[`기여도_${k}_pp`])])),
      creditScore: num(l['CB신용평점'] ?? ''),
      sohoScore: num(l['SOHO신용평점'] ?? ''),
      salesManwon: sales == null ? null : Math.round(sales / 10000),
      bizAgeYears: a != null && b != null && b >= a ? r2((b - a) / 12) : null,
    })
  }
  const t = aggregate(rows)
  const header = `// GENERATED by scripts/build-mock-model.mjs - do not edit by hand.
export interface MockCell {
  n: number
  pd: { p25: number; p50: number; p75: number }
  pdByCredit: { low: number; mid: number; high: number } | null
  contrib: Record<'신용점수' | '매출변동성' | '상환부담' | '업력' | '업종' | '자금유형' | '기존이력' | '씬파일러보정', number>
  good: { creditScore: number | null; sohoScore: number | null; salesManwon: number | null; bizAgeYears: number | null }
}
export interface MockTable {
  cutLo: number
  cutHi: number
  creditCuts: [number, number]
  pdDeciles: number[]
  cells: Record<string, MockCell>
}
export interface MockRow {
  code: string
  group: string
  fund: string
  pd: number
  verdict: string
  contrib: Partial<Record<string, number | null>>
  creditScore: number | null
  sohoScore: number | null
  salesManwon: number | null
  bizAgeYears: number | null
}

export const MOCK_TABLE: MockTable = ${JSON.stringify(t)}
`
  writeFileSync(resolve(root, 'src/domain/mockModelTable.ts'), header)
  console.log(
    `rows=${rows.length} cells=${Object.keys(t.cells).length} bytes=${Buffer.byteLength(header)} cutLo=${t.cutLo} cutHi=${t.cutHi} allP50=${t.cells.all.pd.p50}`,
  )
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
