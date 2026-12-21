import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { detectLang, getLang, pick, setLang as setModuleLang, type Lang } from "./lang";
import { shellDict } from "./dict/shell";

export function withLangParam(search: string, lang: Lang): string {
  const p = new URLSearchParams(search);
  if (lang === "en") p.set("lang", "en");
  else p.delete("lang");
  const s = p.toString();
  return s ? `?${s}` : "";
}

interface LangCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
}

const Ctx = createContext<LangCtx>({ lang: "ko", setLang: () => {} });

export function useLang(): LangCtx {
  return useContext(Ctx);
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [lang, setLangState] = useState<Lang>(getLang());

  // 이동 후 ?lang=en이 사라졌으면 다시 붙인다
  useEffect(() => {
    if (getLang() === "en" && detectLang(location.search) !== "en") {
      navigate({ search: withLangParam(location.search, "en") }, { replace: true, state: location.state });
    }
  }, [location.search, location.state, navigate]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = pick(shellDict).docTitle;
  }, [lang]);

  const setLang = useCallback(
    (l: Lang) => {
      setModuleLang(l);
      setLangState(l);
      navigate({ search: withLangParam(location.search, l) }, { replace: true, state: location.state });
    },
    [navigate, location.search, location.state],
  );

  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return (
    <Ctx.Provider value={value}>
      <div key={lang} style={{ display: "contents" }}>
        {children}
      </div>
    </Ctx.Provider>
  );
}
