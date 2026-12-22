import { describe, expect, it } from 'vitest'
// @ts-expect-error plain ESM script without types
import { aggregate, parseCsv } from './build-mock-model.mjs'

const contrib = { 신용점수: 1, 매출변동성: 2, 상환부담: 3, 업력: 4, 업종: 5, 자금유형: 6, 기존이력: 7, 씬파일러보정: 8 }
function mk(n: number, over: Record<string, unknown> = {}) {
  return Array.from({ length: n }, (_, i) => ({
    code: '56111',
    group: 'food',
    fund: '혁신성장촉진자금(운전)',
    pd: i + 1,
    verdict: i < n / 2 ? '자동승인' : i === n - 1 ? '자동거절' : '담당자검토',
    contrib,
    creditScore: 600 + i,
    sohoScore: 700,
    salesManwon: 1000,
    bizAgeYears: 5,
    ...over,
  }))
}

describe('aggregate', () => {
  const t = aggregate(mk(40))
  it('makes the five cell levels', () => {
    for (const k of [
      'detailFund:56111|혁신성장촉진자금(운전)',
      'detail:56111',
      'groupFund:food|혁신성장촉진자금(운전)',
      'group:food',
      'all',
    ])
      expect(t.cells[k]).toBeDefined()
    expect(t.cells.all.n).toBe(40)
    expect(t.pdDeciles).toHaveLength(11)
  })
  it('cutLo/cutHi from verdicts', () => {
    expect(t.cutLo).toBe(20)
    expect(t.cutHi).toBe(40)
  })
  it('p50 on tiny fixture', () => {
    expect(t.cells.all.pd.p50).toBe(20.5)
    expect(t.cells.all.contrib['업력']).toBe(4)
    expect(t.cells.all.pdByCredit.low).toBeLessThan(t.cells.all.pdByCredit.high)
  })
  it('omits cells with n<30 but keeps all', () => {
    const t2 = aggregate([...mk(40), ...mk(5, { code: '11111', group: 'retail' })])
    expect(t2.cells['detail:11111']).toBeUndefined()
    expect(t2.cells['detail:56111']).toBeDefined()
    expect(aggregate(mk(5)).cells.all).toBeDefined()
  })
})

describe('parseCsv', () => {
  it('handles quoted commas and BOM', () => {
    expect(parseCsv('﻿a,b\n"x,1","y ""q"""\n')).toEqual([
      ['a', 'b'],
      ['x,1', 'y "q"'],
    ])
  })
})
