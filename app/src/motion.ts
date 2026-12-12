// Animation helpers shared by every screen, and the "Reduce motion" setting.
// They use React Native's built-in Animated with useNativeDriver: true, which only
// animates opacity and transform (scale, translate). The animation then runs on the
// phone's UI thread, so it stays smooth even while JavaScript is busy (e.g. a fetch).
// Nothing here ever blocks a tap: an animated view can be pressed while it moves.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, Animated, Easing } from "react-native";
import { usePreferences } from "./preferences";

// Durations: screens and lists take at most 250 ms, press feedback 100 ms.
export const DURATION = 250;
const PRESS_DURATION = 100;
const SLIDE_DISTANCE = 16; // how far (in dp) content slides up while it fades in
const MAX_STAGGER = 8; // only the first 8 items of a list are animated, the rest just appear
const STAGGER_STEP = 30; // ms between two items of a list

// ---------- Reduce motion ----------

// The phone's own accessibility setting (Android: Settings > Accessibility >
// "Remove animations"). Read once, then kept up to date by ONE listener for the whole app.
// useSyncExternalStore re-renders every component that reads it when the setting changes.
let phoneReduceMotion = false;
const listeners = new Set<() => void>();

function setPhoneReduceMotion(value: boolean) {
  if (value === phoneReduceMotion) return;
  phoneReduceMotion = value;
  listeners.forEach((listener) => listener());
}

AccessibilityInfo.isReduceMotionEnabled()
  .then(setPhoneReduceMotion)
  .catch(() => {}); // unknown: keep animations on
AccessibilityInfo.addEventListener("reduceMotionChanged", setPhoneReduceMotion);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// true when animations must be skipped: the user chose "On" in Settings > Motion,
// or chose "System" (the default) and the phone's own setting is on.
export function useReducedMotion(): boolean {
  const { prefs } = usePreferences();
  const phone = useSyncExternalStore(subscribe, () => phoneReduceMotion);
  return prefs.reduceMotion === "on" || (prefs.reduceMotion === "system" && phone);
}

// ---------- Screen transitions (React Navigation) ----------
// Measured in react-native-screens: on Android the native "slide_from_right" lasts 400 ms
// and the Android 13 default 450 ms, but "fade" only 150 ms, so stacks fade.
// Tabs "shift": the new tab slides in slightly while it fades (150 ms).
// With reduced motion: "none", the new screen is simply there.
export function useStackAnimation() {
  return useReducedMotion() ? ("none" as const) : ("fade" as const);
}

export function useTabAnimation() {
  return useReducedMotion() ? ("none" as const) : ("shift" as const);
}

// ---------- Helpers ----------
// Each one returns a style to put on an <Animated.View>. With reduced motion the
// value starts at its final state, so the content is simply there, without movement.

// Fades the content in once, when the screen (or component) first appears.
//   const fade = useFadeIn();  <Animated.View style={fade}>
export function useFadeIn(delay = 0) {
  const progress = useAppear(delay);
  return { opacity: progress };
}

// Fades the content in while it slides up a little, once, on first show.
//   const slide = useSlideUp(100);  <Animated.View style={[styles.card, slide]}>
export function useSlideUp(delay = 0) {
  const progress = useAppear(delay);
  return useMemo(() => slideStyle(progress), [progress]);
}

// Shared by useFadeIn and useSlideUp: a value that goes from 0 to 1 once.
function useAppear(delay: number) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;

  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: DURATION,
      delay,
      easing: Easing.out(Easing.cubic), // fast start, soft stop
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop(); // the screen closed before the end
    // Played only once, on first show: a later change must not replay it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return progress;
}

// progress 0 -> 1 becomes: invisible and 16 dp lower -> visible at its place
function slideStyle(progress: Animated.Value) {
  return {
    opacity: progress,
    transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [SLIDE_DISTANCE, 0] }) }],
  };
}

// progress 0 -> 1 becomes: invisible and small -> visible at full size ("pop")
function popStyle(progress: Animated.Value) {
  return {
    opacity: progress,
    transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
  };
}

// Press feedback: the pressed thing shrinks to 96 %, then springs back on release.
// With reduced motion it only dims (opacity, instantly), so there is still feedback.
//   const press = usePressScale();
//   <AnimatedPressable onPressIn={press.onPressIn} onPressOut={press.onPressOut} style={[styles.x, press.style]}>
export function usePressScale() {
  const reduced = useReducedMotion();
  const pressed = useRef(new Animated.Value(0)).current; // 0 = released, 1 = pressed

  return useMemo(() => {
    function to(value: 0 | 1) {
      if (reduced) {
        pressed.setValue(value);
        return;
      }
      Animated.timing(pressed, {
        toValue: value,
        duration: PRESS_DURATION,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();
    }
    const style = reduced
      ? { opacity: pressed.interpolate({ inputRange: [0, 1], outputRange: [1, 0.7] }) }
      : { transform: [{ scale: pressed.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) }] };
    return { style, onPressIn: () => to(1), onPressOut: () => to(0) };
  }, [reduced, pressed]);
}

// Makes the items of a list appear one after the other (only the first 8; the others,
// and items added later, are simply shown). Played once, when the list first has items.
//   const stagger = useStagger(items.length);
//   renderItem={({ item, index }) => <Animated.View style={stagger(index)}>...}
// kind "pop" grows the items from small instead of sliding them up (lesson path nodes).
export function useStagger(count: number, kind: "slide" | "pop" = "slide") {
  const reduced = useReducedMotion();
  // useState(() => ...): the 8 values are created on the first render only
  const [values] = useState(() => Array.from({ length: MAX_STAGGER }, () => new Animated.Value(reduced ? 1 : 0)));
  const played = useRef(false);

  useEffect(() => {
    if (played.current || count === 0) return; // wait for the first items
    played.current = true;
    if (reduced) {
      values.forEach((value) => value.setValue(1));
      return;
    }
    const shown = Math.min(count, MAX_STAGGER);
    values.slice(shown).forEach((value) => value.setValue(1)); // never used: ready if items are added
    Animated.stagger(
      STAGGER_STEP,
      values.slice(0, shown).map((value) =>
        Animated.timing(value, { toValue: 1, duration: DURATION, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ),
    ).start();
  }, [count, reduced, values]);

  // Built once: renderItem then gets the same style object on every render
  const styles = useMemo(
    () => values.map((value) => (kind === "pop" ? popStyle(value) : slideStyle(value))),
    [values, kind],
  );
  return (index: number) => (index < MAX_STAGGER ? styles[index] : undefined);
}
