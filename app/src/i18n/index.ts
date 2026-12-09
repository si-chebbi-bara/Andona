// A tiny translation helper: every text the user sees goes through t("some.key").
// The texts live in en.json and fr.json (same keys, different language).
import en from "./en.json";
import fr from "./fr.json";

export type Language = "en" | "fr";

// All the keys of en.json. TypeScript then refuses t("a.typo").
export type TKey = keyof typeof en;

// Typed as "every key of en.json": if fr.json forgets a key, tsc fails.
const dictionaries: Record<Language, Record<TKey, string>> = { en, fr };

// The language in use right now. Phase 5 sets it from the phone and from Settings.
let current: Language = "en";

export function setLanguage(language: Language) {
  current = language;
}

export function getLanguage(): Language {
  return current;
}

// t("chat.answeredBy", { provider: "Gemini" }) -> "answered by Gemini"
// Each {name} in the text is replaced by vars.name.
export function t(key: TKey, vars?: Record<string, string | number>): string {
  let text = dictionaries[current][key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}

// The hook screens use:  const { t } = useI18n();
// For now the language never changes while the app runs; Phase 5 makes the
// screens re-render when the user switches it in Settings.
export function useI18n() {
  return { t, language: current };
}
