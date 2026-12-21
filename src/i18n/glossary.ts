import { getLang } from "./lang";

/** 사전 기반 번역기. ko면 그대로, en이면 전체 일치 → 공백 토큰 전부 일치할 때만 번역, 아니면 원문. */
export function createTranslator(dict: Record<string, string>): (ko: string) => string {
  const has = (k: string) => Object.prototype.hasOwnProperty.call(dict, k);
  return (ko: string): string => {
    if (getLang() !== "en" || ko === "") return ko;
    if (has(ko)) return dict[ko];
    const tokens = ko.split(/\s+/).filter(Boolean);
    if (tokens.length < 2 || !tokens.every(has)) return ko;
    return tokens.map((t) => dict[t]).join(" ");
  };
}

const files = import.meta.glob<Record<string, string>>("./glossary/*.json", { eager: true, import: "default" });
const merged: Record<string, string> = Object.assign({}, ...Object.values(files));

export const tr = createTranslator(merged);
