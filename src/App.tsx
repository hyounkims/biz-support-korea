import { useEffect, useMemo, useState } from 'react'
import { supabase } from './lib/supabase'
import type { Policy, PolicyCategory } from './types/database'
import './App.css'

const CATEGORY_LABELS: Record<PolicyCategory, string> = {
  funding: '자금지원',
  tax: '세제혜택',
  consulting: '경영컨설팅',
  education: '교육',
  startup: '창업지원',
  etc: '기타',
}

function App() {
  const [policies, setPolicies] = useState<Policy[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [keyword, setKeyword] = useState('')
  const [category, setCategory] = useState<PolicyCategory | 'all'>('all')

  useEffect(() => {
    async function load() {
      setLoading(true)
      const { data, error } = await supabase
        .from('policies')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) setError(error.message)
      else setPolicies(data ?? [])
      setLoading(false)
    }
    load()
  }, [])

  const filtered = useMemo(() => {
    return policies.filter((p) => {
      const matchCategory = category === 'all' || p.category === category
      const matchKeyword =
        keyword.trim() === '' ||
        p.title.includes(keyword) ||
        p.summary.includes(keyword) ||
        p.organization.includes(keyword)
      return matchCategory && matchKeyword
    })
  }, [policies, keyword, category])

  return (
    <div className="app">
      <header className="app-header">
        <h1>소상공인 정책지원 안내</h1>
        <p>소상공인·자영업자를 위한 정부·지자체 지원 정책을 한눈에 확인하세요.</p>
      </header>

      <div className="filters">
        <input
          type="search"
          placeholder="정책명, 기관, 키워드 검색"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
        <div className="category-chips">
          <button
            className={category === 'all' ? 'chip active' : 'chip'}
            onClick={() => setCategory('all')}
          >
            전체
          </button>
          {(Object.keys(CATEGORY_LABELS) as PolicyCategory[]).map((c) => (
            <button
              key={c}
              className={category === c ? 'chip active' : 'chip'}
              onClick={() => setCategory(c)}
            >
              {CATEGORY_LABELS[c]}
            </button>
          ))}
        </div>
      </div>

      {loading && <p className="state">불러오는 중…</p>}
      {error && (
        <p className="state error">
          데이터를 불러오지 못했습니다: {error}
          <br />
          <small>.env.local 의 Supabase 설정과 policies 테이블을 확인하세요.</small>
        </p>
      )}
      {!loading && !error && filtered.length === 0 && (
        <p className="state">조건에 맞는 정책이 없습니다.</p>
      )}

      <ul className="policy-list">
        {filtered.map((p) => (
          <li key={p.id} className="policy-card">
            <div className="policy-card-top">
              <span className={`badge badge-${p.category}`}>
                {CATEGORY_LABELS[p.category]}
              </span>
              <span className="org">{p.organization}</span>
            </div>
            <h2>{p.title}</h2>
            <p className="summary">{p.summary}</p>
            <dl className="meta">
              {p.target && (
                <>
                  <dt>지원대상</dt>
                  <dd>{p.target}</dd>
                </>
              )}
              {p.support_amount && (
                <>
                  <dt>지원내용</dt>
                  <dd>{p.support_amount}</dd>
                </>
              )}
              {p.region && (
                <>
                  <dt>지역</dt>
                  <dd>{p.region}</dd>
                </>
              )}
              {p.end_date && (
                <>
                  <dt>마감일</dt>
                  <dd>{p.end_date}</dd>
                </>
              )}
            </dl>
            {p.apply_url && (
              <a
                className="apply"
                href={p.apply_url}
                target="_blank"
                rel="noreferrer"
              >
                신청하러 가기 →
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export default App
