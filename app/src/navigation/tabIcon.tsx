import { Animated } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAnimatedTo } from "../motion";

type IconName = keyof typeof Ionicons.glyphMap;

// Builds the tabBarIcon option of a tab: React Navigation gives us the color
// (active or inactive), the size and whether the tab is focused; we pick the Ionicons picture.
export function tabIcon(name: IconName) {
  return ({ color, size, focused }: { color: string; size: number; focused: boolean }) => (
    <TabIcon name={name} color={color} size={size} focused={focused} />
  );
}

// A component (not just a function) because it uses a hook: the icon of the
// focused tab grows to 115 %, and shrinks back when another tab is chosen.
function TabIcon({ name, color, size, focused }: { name: IconName; color: string; size: number; focused: boolean }) {
  const scale = useAnimatedTo(focused ? 1.15 : 1);
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Ionicons name={name} color={color} size={size} />
    </Animated.View>
  );
}
