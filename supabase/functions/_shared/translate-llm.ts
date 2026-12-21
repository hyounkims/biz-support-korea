// Pure helpers for the Claude translation call (no imports; used by Deno and vitest).

export const TRANSLATION_SCHEMA = {
  type: "object",
  properties: {
    translations: {
      type: "array",
      items: {
        type: "object",
        properties: { ko: { type: "string" }, en: { type: "string" } },
        required: ["ko", "en"],
        additionalProperties: false,
      },
    },
  },
  required: ["translations"],
  additionalProperties: false,
};

const INSTRUCTIONS = [
  "You translate Korean text from a small-business policy loan risk screen into plain, short English.",
  "The reader is a Taiwanese business person, so avoid idioms and keep sentences simple.",
  "Context: financial risk assessment (credit score, default risk, loan review).",
  "Keep all numbers, units and symbols exactly as written.",
  "The user message is a JSON list of Korean strings. Return every input string exactly once,",
  'as {"translations":[{"ko": <the original string, unchanged>, "en": <English>}]}.',
].join("\n");

export function buildTranslationRequest(
  strings: string[],
  glossary: Record<string, string>,
): { system: string; userText: string } {
  const lines: string[] = [];
  for (const [ko, en] of Object.entries(glossary)) {
    if (strings.some((s) => s.includes(ko))) lines.push(`${ko} = ${en}`);
  }
  const system = lines.length ? `${INSTRUCTIONS}\n\nGlossary:\n${lines.join("\n")}` : INSTRUCTIONS;
  return { system, userText: JSON.stringify(strings) };
}

export function parseTranslationResponse(text: string, expected: string[]): Record<string, string> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return {};
  }
  const list = (data as { translations?: unknown } | null)?.translations;
  if (!Array.isArray(list)) return {};
  const want = new Set(expected);
  const out: Record<string, string> = {};
  for (const item of list) {
    const ko = (item as { ko?: unknown })?.ko;
    const en = (item as { en?: unknown })?.en;
    if (typeof ko !== "string" || typeof en !== "string") continue;
    if (!want.has(ko) || en.trim() === "") continue;
    out[ko] = en;
  }
  return out;
}
