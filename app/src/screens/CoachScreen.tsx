import { View } from "react-native";
import { CenterMessage } from "../components/ui";
import { useI18n } from "../i18n";
import { useTheme } from "../theme";

// Placeholder: Phase 3 turns this into the list of role-play scenarios.
export default function CoachScreen() {
  const { t } = useI18n();
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <CenterMessage text={t("coach.soon")} />
    </View>
  );
}
