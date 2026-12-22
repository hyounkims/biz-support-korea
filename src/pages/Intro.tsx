/**
 * 설명 페이지 (`/`) — 비밀번호 게이트를 통과한 뒤 가장 먼저 보이는 화면.
 *
 * 이동 순서: 비밀번호 게이트 → 이 화면 → [체험하러가기] → `/start`(조건 입력, 구 "/").
 * 이 화면 자체는 아무 것도 계산하지 않는다 — 체험 과정을 미리 보여주고 주의사항을
 * 안내하는 순수 설명용 화면이다.
 */
import { useNavigate } from "react-router-dom";
import UiButton from "../components/ui/Button";
import { pick } from "../i18n/lang";
import { applicantDict } from "../i18n/dict/applicant";
import { useLang } from "../i18n/LanguageProvider";

export default function Intro() {
  const t = pick(applicantDict);
  const navigate = useNavigate();
  const { lang, setLang } = useLang();

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:py-14">
      <section className="mb-8 text-center" aria-label={t.langPickTitle}>
        <h2 className="text-base font-bold text-slate-700">{t.langPickTitle}</h2>
        <div className="mt-3 flex justify-center gap-3">
          {(["ko", "en"] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLang(l)}
              aria-pressed={lang === l}
              className={`min-w-36 rounded-xl border px-8 py-3 text-lg font-bold transition ${
                lang === l
                  ? "border-brand-700 bg-brand-700 text-white"
                  : "border-slate-300 bg-white text-slate-600 hover:border-brand-500"
              }`}
            >
              {l === "ko" ? t.langNameKo : t.langNameEn}
            </button>
          ))}
        </div>
      </section>

      <header className="rounded-3xl bg-gradient-to-br from-brand-700 via-brand-600 to-brand-500 px-6 py-12 text-center text-white shadow-sm sm:px-10 sm:py-16">
        <p className="text-sm font-semibold uppercase tracking-wide text-brand-100">
          {t.introKicker}
        </p>
        <h1 className="mt-3 text-2xl font-extrabold leading-snug sm:text-4xl">
          {t.introTitle1}
          <br className="sm:hidden" />
          {t.introTitle2}
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-brand-50 sm:text-base">
          {t.introLead}
        </p>
        <UiButton
          onClick={() => navigate("/start")}
          size="lg"
          className="mt-8 !bg-white !text-brand-700 hover:!bg-brand-50"
        >
          {t.introStart}
        </UiButton>
      </header>

      <section className="mt-10">
        <h2 className="text-xl font-bold text-brand-700">{t.introProcess}</h2>
        <p className="mt-1 text-sm text-slate-500">
          {t.introProcessNote1}
          <strong>{t.introProcessNoteStrong}</strong>
          {t.introProcessNote2}
        </p>
        <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {t.journeySteps.map((s, i) => (
            <li
              key={s.label}
              className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white">
                {i + 1}
              </span>
              <div>
                <p className="text-sm font-bold text-slate-900">{s.label}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{s.desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-10 rounded-2xl border border-amber-200 bg-amber-50 p-5">
        <h2 className="text-base font-bold text-amber-900">{t.introCheckTitle}</h2>
        <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-amber-800">
          <li>
            {t.introCheck1a}
            <strong>{t.introCheck1b}</strong>
            {t.introCheck1c}
          </li>
          <li>
            {t.introCheck2a}
            <strong>{t.introCheck2b}</strong>
            {t.introCheck2c}
          </li>
        </ul>
      </section>

      <div className="mt-10 flex justify-center">
        <UiButton onClick={() => navigate("/start")} size="lg">
          {t.introStart}
        </UiButton>
      </div>
    </div>
  );
}
