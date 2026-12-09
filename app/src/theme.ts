// Colors of the app. Every screen takes its colors from useTheme(),
// never from a hard-coded value, so switching dark/light only changes this file.
// The theme is a "resource qualifier": the phone's dark/light mode picks the palette,
// unless the user chose one in Settings.
import { useColorScheme } from "react-native";
import { usePreferences } from "./preferences";

// Dark "Jarvis" palette
export const darkColors = {
  background: "#0A0E14", // near-black page
  surface: "#151B24", // cards, AI bubbles, input bar
  border: "#232C38",
  accent: "#22D3EE", // cyan: user bubbles, buttons
  onAccent: "#0A0E14", // text on cyan
  text: "#E6EDF3",
  muted: "#7D8A99", // labels, placeholders
  error: "#F87171",
  success: "#4ADE80", // "active" badges
  warning: "#FBBF24", // "admin" badges, corrections
};

// The type of a palette: the light palette must have exactly the same keys
export type Colors = typeof darkColors;

// Light palette: darker accent colors, so they stay readable on white
export const lightColors: Colors = {
  background: "#F4F6F9",
  surface: "#FFFFFF",
  border: "#D7DEE6",
  accent: "#0891B2",
  onAccent: "#FFFFFF",
  text: "#0F172A",
  muted: "#5B6676",
  error: "#DC2626",
  success: "#15803D",
  warning: "#B45309",
};

export type Scheme = "dark" | "light";

// The hook every screen uses:  const { colors, scheme } = useTheme();
export function useTheme(): { colors: Colors; scheme: Scheme } {
  const { prefs } = usePreferences();
  const phone = useColorScheme(); // "dark" or "light" from the phone settings (re-renders on change)
  // "system" follows the phone; dark when the phone doesn't say (Andona's own look)
  const scheme: Scheme = prefs.theme === "system" ? (phone === "light" ? "light" : "dark") : prefs.theme;
  return { colors: scheme === "dark" ? darkColors : lightColors, scheme };
}
