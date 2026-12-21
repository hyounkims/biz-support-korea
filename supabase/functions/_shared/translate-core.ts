// Pure helpers: find Korean strings under translatable keys and swap in translations.

const NAMED_KEYS = new Set(["narrative", "factor_name", "message", "explanation", "disclaimer"]);

export function hasHangul(s: string): boolean {
  return /[\u3131-\u318E\uAC00-\uD7A3]/.test(s);
}

export function isTranslatableKey(key: string): boolean {
  return key.endsWith("_ko") || key.endsWith("_text") || NAMED_KEYS.has(key);
}

function isTarget(key: string, v: unknown): v is string {
  return typeof v === "string" && isTranslatableKey(key) && hasHangul(v);
}

export function collectStrings(value: unknown): string[] {
  const seen = new Set<string>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) {
      for (const x of v) walk(x);
    } else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (isTarget(k, x)) seen.add(x);
        else walk(x);
      }
    }
  };
  walk(value);
  return [...seen];
}

export function applyTranslations(value: unknown, map: Record<string, string>): unknown {
  if (Array.isArray(value)) return value.map((x) => applyTranslations(x, map));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(value as Record<string, unknown>)) {
      if (isTarget(k, x)) out[k] = Object.prototype.hasOwnProperty.call(map, x) ? map[x] : x;
      else out[k] = applyTranslations(x, map);
    }
    return out;
  }
  return value;
}
