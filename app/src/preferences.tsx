// Settings that live only on this phone (not in the database): they are personal to
// the device, and work even before login. Saved as one JSON text in expo-secure-store.
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as SecureStore from "expo-secure-store";

const STORAGE_KEY = "andona_preferences";

export type LanguageChoice = "system" | "en" | "fr"; // "system" = follow the phone
export type ThemeChoice = "system" | "dark" | "light";
export type MotionChoice = "system" | "on" | "off"; // "on" = reduce motion (no animations)

const DEFAULTS = {
  autoRead: false, // read every new AI answer aloud
  language: "system" as LanguageChoice,
  theme: "system" as ThemeChoice,
  reduceMotion: "system" as MotionChoice, // "system" = follow the phone's accessibility setting
};

export type Preferences = typeof DEFAULTS;

type PreferencesState = {
  prefs: Preferences;
  // setPreference("autoRead", true): the key and the value type must match
  setPreference: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
};

const PreferencesContext = createContext<PreferencesState | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Preferences>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);

  // Read the saved settings once at startup
  useEffect(() => {
    SecureStore.getItemAsync(STORAGE_KEY)
      .then((saved) => {
        // Spread over DEFAULTS: a setting added in a newer version gets its default value
        if (saved) setPrefs({ ...DEFAULTS, ...JSON.parse(saved) });
      })
      .catch(() => {}) // unreadable or broken JSON: keep the defaults
      .finally(() => setLoaded(true));
  }, []);

  const setPreference = useCallback(<K extends keyof Preferences>(key: K, value: Preferences[K]) => {
    setPrefs((current) => {
      const next = { ...current, [key]: value };
      SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const value = useMemo(() => ({ prefs, setPreference }), [prefs, setPreference]);

  // Draw nothing until the settings are read (a few ms), so the app never
  // flashes the wrong theme or language for a moment.
  if (!loaded) return null;

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

// The hook screens use:  const { prefs, setPreference } = usePreferences();
export function usePreferences() {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error("usePreferences must be used inside <PreferencesProvider> (see App.tsx).");
  return context;
}
