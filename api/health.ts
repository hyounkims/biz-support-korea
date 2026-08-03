/**
 * Supabase 프로젝트 keep-alive 핑.
 * Supabase 무료 플랜은 7일간 DB 요청이 없으면 프로젝트를 일시정지(pause)한다.
 * Vercel Cron(7일 주기)이 이 엔드포인트를 호출해 DB에 가벼운 select 1건을 날려 정지를 막는다.
 * 화면(도메인) 로직과 무관한 운영용 엔드포인트라 src/ 밖(api/)에 둔다.
 */
export default async function handler(req: any, res: any) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;

  if (!url || !key) {
    res.status(500).json({ status: "error", message: "Supabase 환경변수 미설정" });
    return;
  }

  try {
    const r = await fetch(`${url}/rest/v1/new_applications?select=lookup_id&limit=1`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    res.status(r.ok ? 200 : 502).json({
      status: r.ok ? "ok" : "error",
      supabaseStatus: r.status,
      time: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({
      status: "error",
      message: err instanceof Error ? err.message : String(err),
    });
  }
}
