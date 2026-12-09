// A tiny translation helper: every text the user sees goes through t("some.key").
// The texts live in en.json and fr.json (same keys, different language).
// The language is a "resource qualifier": the phone's language picks the file,
// unless the user chose one in Settings.
import { getLocales, useLocales } from "expo-localization";
import { usePreferences } from "../preferences";
import en from "./en.json";
import fr from "./fr.json";

export type Language = "en" | "fr";

// All the keys of en.json. TypeScript then refuses t("a.typo").
export type TKey = keyof typeof en;

// Typed as "every key of en.json": if fr.json forgets a key, tsc fails.
const dictionaries: Record<Language, Record<TKey, string>> = { en, fr };

// The phone's first language: French if it is French, English for everything else
function phoneLanguage(locales = getLocales()): Language {
  return locales[0]?.languageCode === "fr" ? "fr" : "en";
}

// The language in use right now. Kept here so t() also works outside screens (api.ts, voice.ts).
let current: Language = phoneLanguage();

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

// The hook screens use:  const { t, language } = useI18n();
// It reads the Settings choice through usePreferences, so when the user switches the
// language every screen that called useI18n() re-renders with the new texts.
export function useI18n() {
  const { prefs } = usePreferences();
  const locales = useLocales(); // also re-renders if the phone's language changes
  const language: Language = prefs.language === "system" ? phoneLanguage(locales) : prefs.language;
  current = language; // keep the plain t() in step before this screen draws its texts
  return { t, language };
}
