// Animation helpers shared by every screen, and the "Reduce motion" setting.
// They use React Native's built-in Animated with useNativeDriver: true, which only
// animates opacity and transform (scale, translate). The animation then runs on the
// phone's UI thread, so it stays smooth even while JavaScript is busy (e.g. a fetch).
// Nothing here ever blocks a tap: an animated view can be pressed while it moves.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, Animated, Easing, LayoutAnimation } from "react-native";
import * as Haptics from "expo-haptics";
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

// true when animations must be skipped: the user chose "On" in Settings > Reduce motion,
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
  return useMemo(() => ({ opacity: progress }), [progress]);
}

// Fades the content in while it slides up a little, once, on first show.
//   const slide = useSlideUp(100);  <Animated.View style={[styles.card, slide]}>
// bounce = true: a spring, which overshoots a little (the lesson's answer panel).
export function useSlideUp(delay = 0, bounce = false) {
  const progress = useAppear(delay, bounce);
  return useMemo(() => slideStyle(progress), [progress]);
}

// Grows from small to full size with a little bounce, once, on first show
// (the login logo, the result screen's trophy and streak flame).
export function usePopIn(delay = 0) {
  const progress = useAppear(delay, true);
  return useMemo(() => popStyle(progress), [progress]);
}

// Shared by the helpers above: a value that goes from 0 to 1 once.
function useAppear(delay: number, spring = false) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;

  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    const animation = spring
      ? // A spring has no duration: speed and bounciness set it (about 300 ms here)
        Animated.spring(progress, { toValue: 1, delay, speed: 16, bounciness: 8, useNativeDriver: true })
      : Animated.timing(progress, {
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

// Press feedback: the pressed thing shrinks to 96 % (100 ms), and grows back on release.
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

// Follows a number smoothly: when `target` changes, the value glides to it in 250 ms
// (the lesson's progress bar). With reduced motion it jumps.
export function useAnimatedTo(target: number) {
  const reduced = useReducedMotion();
  const value = useRef(new Animated.Value(target)).current;

  useEffect(() => {
    if (reduced) {
      value.setValue(target);
      return;
    }
    const animation = Animated.timing(value, {
      toValue: target,
      duration: DURATION,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [target, reduced, value]);

  return value;
}

// A value that goes 0 -> 1 -> 0 again and again while `active` (one round = `period` ms).
// Back to 0 (rest) when inactive or with reduced motion.
function useLoopValue(active: boolean, period: number) {
  const reduced = useReducedMotion();
  const value = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active || reduced) {
      value.setValue(0);
      return;
    }
    const half = { duration: period / 2, easing: Easing.inOut(Easing.ease), useNativeDriver: true };
    const loop = Animated.loop(
      Animated.sequence([Animated.timing(value, { toValue: 1, ...half }), Animated.timing(value, { toValue: 0, ...half })]),
    );
    loop.start();
    return () => {
      loop.stop();
      value.setValue(0);
    };
  }, [active, reduced, value, period]);

  return value;
}

// A soft "breathing": grows to `to` (108 %) and back while `active`
// (the mic while recording, the speaker while reading, the next lesson to do).
export function usePulse(active: boolean, to = 1.08) {
  const value = useLoopValue(active, 1400);
  return useMemo(
    () => ({ transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [1, to] }) }] }),
    [value, to],
  );
}

// Floats gently up and down by 6 dp (the icon of an empty or error message)
export function useFloat() {
  const value = useLoopValue(true, 2400);
  return useMemo(
    () => ({ transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, -6] }) }] }),
    [value],
  );
}

// A quick left-right shake (a wrong login, a lost heart). Call shake() to play it.
//   const shake = useShake();  <Animated.View style={shake.style}>  ...  shake.shake();
export function useShake() {
  const reduced = useReducedMotion();
  const x = useRef(new Animated.Value(0)).current;

  return useMemo(() => {
    const step = (toValue: number) => Animated.timing(x, { toValue, duration: 50, useNativeDriver: true });
    return {
      style: { transform: [{ translateX: x }] },
      shake() {
        if (reduced) return; // the error text alone says what went wrong
        x.setValue(0);
        Animated.sequence([step(10), step(-10), step(6), step(-6), step(0)]).start(); // 250 ms
      },
    };
  }, [reduced, x]);
}

// Counts from 0 (or the previous number) up to `target` in 600 ms, for stat cards and XP.
// A number is not a style, so this one runs in JavaScript (useNativeDriver: false):
// the listener copies the value into state, which redraws the text.
export function useCountUp(target: number, duration = 600) {
  const reduced = useReducedMotion();
  const value = useRef(new Animated.Value(reduced ? target : 0)).current;
  const [shown, setShown] = useState(reduced ? target : 0);

  useEffect(() => {
    if (reduced) {
      value.setValue(target);
      setShown(target);
      return;
    }
    const id = value.addListener(({ value: current }) => setShown(Math.round(current)));
    const animation = Animated.timing(value, { toValue: target, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    animation.start();
    return () => {
      animation.stop();
      value.removeListener(id);
    };
  }, [target, reduced, value, duration]);

  return shown;
}

// Animates the next layout change (a badge or a button that changes, a row that moves)
// instead of jumping. Call it just before the setState that changes the layout.
export function useLayoutTransition() {
  const reduced = useReducedMotion();
  return useCallback(() => {
    if (reduced) return;
    // 200 ms; views that appear or disappear fade ("opacity")
    LayoutAnimation.configureNext(LayoutAnimation.create(200, "easeInEaseOut", "opacity"));
  }, [reduced]);
}

// ---------- Haptics ----------
// A short vibration on important actions (log in, send, check an answer).
// Off with reduced motion. Errors are ignored: a phone without a vibrator just stays silent.
export function useHaptics() {
  const reduced = useReducedMotion();
  return useMemo(() => {
    const run = (vibrate: () => Promise<void>) => {
      if (!reduced) vibrate().catch(() => {});
    };
    return {
      light: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
      success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
      error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
    };
  }, [reduced]);
}
