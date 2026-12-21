import type { Lang } from "./types";

export type { Lang };

export function detectLang(search: string): Lang {
  return new URLSearchParams(search).get("lang") === "en" ? "en" : "ko";
}

let current: Lang = typeof window !== "undefined" ? detectLang(window.location.search) : "ko";

export function getLang(): Lang {
  return current;
}

export function setLang(l: Lang): void {
  current = l;
}

export function pick<T>(d: { ko: T; en: T }): T {
  return current === "en" ? d.en : d.ko;
}
