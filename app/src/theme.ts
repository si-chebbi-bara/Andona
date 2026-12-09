// Colors of the app. Every screen takes its colors from useTheme(),
// never from a hard-coded value, so switching dark/light only changes this file.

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

// The type of a palette: the light palette (Phase 5) must have the same keys
export type Colors = typeof darkColors;

export type Scheme = "dark" | "light";

// The hook every screen uses:  const { colors } = useTheme();
// For now the app is always dark; Phase 5 adds the light palette and the switch.
export function useTheme(): { colors: Colors; scheme: Scheme } {
  return { colors: darkColors, scheme: "dark" };
}
