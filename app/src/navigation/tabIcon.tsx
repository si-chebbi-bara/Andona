import { Ionicons } from "@expo/vector-icons";

type IconName = keyof typeof Ionicons.glyphMap;

// Builds the tabBarIcon option of a tab: React Navigation gives us the color
// (active or inactive) and the size, we pick the Ionicons picture.
export function tabIcon(name: IconName) {
  return ({ color, size }: { color: string; size: number }) => <Ionicons name={name} color={color} size={size} />;
}
