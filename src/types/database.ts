// Supabase 데이터베이스 타입 정의.
// 실제 스키마 확정 후 `supabase gen types typescript` 로 자동 생성하여 교체하세요.

export type PolicyCategory =
  | 'funding' // 자금지원
  | 'tax' // 세제혜택
  | 'consulting' // 경영컨설팅
  | 'education' // 교육
  | 'startup' // 창업지원
  | 'etc' // 기타

export interface Policy {
  id: string
  title: string // 정책명
  category: PolicyCategory
  organization: string // 주관기관
  summary: string // 요약
  target: string | null // 지원대상
  support_amount: string | null // 지원내용/금액
  apply_url: string | null // 신청 링크
  start_date: string | null // 접수 시작일
  end_date: string | null // 접수 마감일
  region: string | null // 지역
  created_at: string
}

export interface Database {
  public: {
    Tables: {
      policies: {
        Row: Policy
        Insert: Omit<Policy, 'id' | 'created_at'> & {
          id?: string
          created_at?: string
        }
        Update: Partial<Omit<Policy, 'id'>>
      }
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: {
      policy_category: PolicyCategory
    }
  }
}
