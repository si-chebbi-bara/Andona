import { Animated } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FillableIcon, iconFor } from "../icons";
import { useAnimatedTo } from "../motion";

// Builds the tabBarIcon option of a tab: React Navigation gives us the color
// (active or inactive), the size and whether the tab is focused; we pick the Ionicons picture.
//   tabIcon("school") -> filled "school" on the focused tab, "school-outline" on the others
export function tabIcon(name: FillableIcon) {
  return ({ color, size, focused }: { color: string; size: number; focused: boolean }) => (
    <TabIcon name={name} color={color} size={size} focused={focused} />
  );
}

// A component (not just a function) because it uses a hook: the icon of the
// focused tab grows to 115 %, and shrinks back when another tab is chosen.
// The tab's label already names it, so the icon is skipped by screen readers.
function TabIcon({ name, color, size, focused }: { name: FillableIcon; color: string; size: number; focused: boolean }) {
  const scale = useAnimatedTo(focused ? 1.15 : 1);
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Ionicons name={iconFor(name, focused)} color={color} size={size} accessible={false} />
    </Animated.View>
  );
}
