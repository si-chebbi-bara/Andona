import { useEffect, useMemo, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { useReducedMotion } from "../motion";

// Three dots that hop one after the other while the AI writes its answer
// (like "someone is typing"). With reduced motion they stay still.
export default function TypingDots({ color }: { color: string }) {
  const reduced = useReducedMotion();
  // One animated value per dot: 0 = resting, 1 = up
  const [dots] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));

  useEffect(() => {
    if (reduced) return;
    const hop = (dot: Animated.Value) =>
      Animated.sequence([
        Animated.timing(dot, { toValue: 1, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(dot, { toValue: 0, duration: 200, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]);
    // dot 1, then dot 2 (120 ms later), then dot 3, a short rest, and again
    const loop = Animated.loop(Animated.sequence([Animated.stagger(120, dots.map(hop)), Animated.delay(250)]));
    loop.start();
    return () => {
      loop.stop();
      dots.forEach((dot) => dot.setValue(0));
    };
  }, [reduced, dots]);

  // Up = 5 dp higher and fully opaque; resting = a bit faded
  const dotStyles = useMemo(
    () =>
      dots.map((dot) => ({
        opacity: dot.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }),
        transform: [{ translateY: dot.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }],
      })),
    [dots],
  );

  return (
    <View style={styles.row}>
      {dotStyles.map((style, i) => (
        <Animated.View key={i} style={[styles.dot, { backgroundColor: color }, style]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 6, paddingHorizontal: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
