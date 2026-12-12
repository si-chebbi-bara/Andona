import { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { useReducedMotion } from "../motion";

const DOTS = 12;
const DISTANCE = 72; // how far (dp) the outer dots fly

// A small celebration when a lesson is passed: 12 colored dots fly out from the
// center and fade away, once. Just a few Animated.Views (no library, no image).
// Put it inside a view; it covers that view and lets taps through.
// Nothing at all with reduced motion.
export default function Burst({ colors }: { colors: string[] }) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(0)).current; // 0 = at the center, 1 = gone

  useEffect(() => {
    if (reduced) return;
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 700,
      delay: 150, // just after the trophy starts to pop
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reduced, progress]);

  // Each dot goes in its own direction (like the hours of a clock), on two rings
  const dots = useMemo(
    () =>
      Array.from({ length: DOTS }, (_, i) => {
        const angle = (i / DOTS) * 2 * Math.PI;
        const distance = i % 2 ? DISTANCE : DISTANCE * 0.7;
        return {
          color: colors[i % colors.length],
          style: {
            // appears fast, stays, fades at the end
            opacity: progress.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(angle) * distance] }) },
              { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(angle) * distance] }) },
              { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
            ],
          },
        };
      }),
    [progress, colors],
  );

  if (reduced) return null;

  return (
    <View style={styles.layer}>
      {dots.map((dot, i) => (
        <Animated.View key={i} style={[styles.dot, { backgroundColor: dot.color }, dot.style]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Covers the parent, dots start at its center; pointerEvents "none": taps go through
  layer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    pointerEvents: "none",
  },
  dot: { position: "absolute", width: 9, height: 9, borderRadius: 5 },
});
