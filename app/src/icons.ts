// Icons shared by several screens. All come from Ionicons (@expo/vector-icons, part of Expo Go).
// One style everywhere: the "-outline" icon normally, the filled icon for something active,
// selected or earned (the focused tab, a streak that is alive, a heart you still have).
import { Ionicons } from "@expo/vector-icons";
import type { ExerciseType } from "./api";

// Every Ionicons name ("star", "star-outline", ...). A typo is a TypeScript error.
export type IconName = keyof typeof Ionicons.glyphMap;

// The names that exist both filled and outlined: "star" is one, because "star-outline" exists too
export type FillableIcon = { [K in IconName]: `${K}-outline` extends IconName ? K : never }[IconName];

// iconFor("flame", true) -> "flame" (filled); iconFor("flame", false) -> "flame-outline"
export function iconFor(name: FillableIcon, active: boolean): IconName {
  return active ? name : `${name}-outline`;
}

// One icon per exercise type (the lesson screen and the admin's lesson detail)
export const EXERCISE_ICONS: Record<ExerciseType, IconName> = {
  MULTIPLE_CHOICE: "list-outline",
  TRANSLATE: "language-outline",
  LISTEN_TYPE: "headset-outline",
  SPEAK: "mic-outline",
};
