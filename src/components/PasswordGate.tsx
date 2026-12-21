/**
 * 임시 접근 비밀번호 게이트 — 외부인이 URL만 알면 바로 들어오는 것을 막기 위한
 * 가장 단순한 차단이다.
 *
 * ⚠ 진짜 인증이 아니다. 비밀번호가 클라이언트 코드(이 파일)에 그대로 들어 있어
 * 번들만 열어 봐도 알 수 있고, 서버는 이 값을 검증하지 않는다 — 로그인 세션도,
 * API 보호도 아니다. 캐주얼한 접근만 막는 임시 조치로만 쓴다.
 *
 * 통과 여부는 `sessionStorage`에 둔다(브라우저 탭을 닫으면 사라진다) — `localStorage`는
 * 설계 §11에서 금지한 영속 저장소이고, 이 게이트는 애초에 오래 기억할 이유가 없는
 * 값이라 세션 범위가 맞다.
 */
import { useState, type ReactNode } from "react";
import UiButton from "./ui/Button";
import UiInput from "./ui/Input";
import { pick } from "../i18n/lang";
import { shellDict } from "../i18n/dict/shell";

const PASSWORD = "9966";
const SESSION_KEY = "gate-unlocked";

/**
 * 켜고 끄는 두 가지 방법.
 *
 * ① 날짜로 자동 해제: `GATE_EXPIRES_AT` 시각이 지나면 이 값을 건드리지 않아도
 *    저절로 게이트가 사라진다(2026-08-24 월요일 00:00 KST 이후 공개 예정).
 * ② 즉시 켜고 끄기: `GATE_ENABLED`를 `false`로 바꾸면 날짜와 무관하게 바로 꺼진다.
 *    다시 막고 싶으면 `true`로 되돌리고 날짜를 새로 정하면 된다.
 * 둘 중 하나만 고치면 되고, 코드를 지우거나 `App.tsx`의 래핑을 건드릴 필요는 없다.
 */
const GATE_ENABLED = true;
const GATE_EXPIRES_AT = "2026-08-24T00:00:00+09:00";

function isExpired(): boolean {
  return Date.now() >= new Date(GATE_EXPIRES_AT).getTime();
}

function isUnlocked(): boolean {
  if (!GATE_ENABLED || isExpired()) return true;
  try {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    // 프라이버시 모드 등으로 sessionStorage를 못 쓰면 매번 다시 묻는다 — 막다른 화면보다 낫다.
    return false;
  }
}

export default function PasswordGate({ children }: { children: ReactNode }) {
  const t = pick(shellDict);
  const [unlocked, setUnlocked] = useState(isUnlocked);
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);

  if (unlocked) return <>{children}</>;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (value === PASSWORD) {
      try {
        sessionStorage.setItem(SESSION_KEY, "1");
      } catch {
        // 저장이 안 되면 이번 탭에서는 매 새로고침마다 다시 물어야 한다 — 치명적이지 않다.
      }
      setUnlocked(true);
    } else {
      setError(true);
      setValue("");
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <p className="text-center text-base font-bold leading-snug text-brand-700">
          {t.brand1}
          <br />
          {t.brand2}
        </p>
        <p className="mt-4 text-center text-sm text-slate-500">
          {t.gatePrompt}
        </p>
        <UiInput
          type="password"
          inputMode="numeric"
          autoFocus
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(false);
          }}
          className="mt-4 text-center"
        />
        {error && (
          <p className="mt-2 text-center text-sm text-rose-600">{t.gateWrong}</p>
        )}
        <UiButton type="submit" fullWidth className="mt-4">
          {t.gateConfirm}
        </UiButton>
      </form>
    </div>
  );
}
