import { View } from "react-native";
import { CenterMessage } from "../../components/ui";
import { useI18n } from "../../i18n";
import { useTheme } from "../../theme";

// Placeholder: Phase 2 turns this into the admin's user list with stats.
export default function UsersScreen() {
  const { t } = useI18n();
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <CenterMessage text={t("users.soon")} />
    </View>
  );
}
