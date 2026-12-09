import { useMemo } from "react";
import { ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useAuth } from "../auth/AuthContext";
import { Button } from "../components/ui";
import { useI18n } from "../i18n";
import { usePreferences } from "../preferences";
import { Colors, useTheme } from "../theme";

// Who is logged in, the phone-only preferences, and the Logout button.
export default function SettingsScreen() {
  const { user, logout } = useAuth();
  const { prefs, setPreference } = usePreferences();
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  if (!user) return null; // never happens: this screen is only shown when logged in

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.section}>{t("settings.account")}</Text>
      <View style={styles.card}>
        <Row label={t("settings.name")} value={user.name} styles={styles} />
        <Row label={t("settings.email")} value={user.email} styles={styles} />
        <Row label={t("settings.role")} value={t(user.role === "ADMIN" ? "settings.roleADMIN" : "settings.roleUSER")} styles={styles} last />
      </View>

      <Text style={styles.section}>{t("settings.voice")}</Text>
      <View style={[styles.card, styles.switchRow]}>
        <Text style={styles.switchLabel}>{t("settings.autoRead")}</Text>
        <Switch
          value={prefs.autoRead}
          onValueChange={(value) => setPreference("autoRead", value)}
          trackColor={{ true: colors.accent, false: colors.border }}
        />
      </View>

      {/* Logging out deletes the saved token; the navigator then shows the Login screen */}
      <Button title={t("settings.logout")} onPress={logout} variant="danger" style={styles.logout} />
    </ScrollView>
  );
}

// One "label ... value" line of the account card
function Row({ label, value, styles, last }: { label: string; value: string; styles: Styles; last?: boolean }) {
  return (
    <View style={[styles.row, !last && styles.rowBorder]}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    content: { padding: 16, gap: 8 },
    section: { color: c.muted, fontSize: 13, fontWeight: "600", textTransform: "uppercase", marginTop: 8 },
    card: { backgroundColor: c.surface, borderRadius: 14, borderWidth: 1, borderColor: c.border },
    row: { flexDirection: "row", justifyContent: "space-between", padding: 14, gap: 12 },
    rowBorder: { borderBottomWidth: 1, borderColor: c.border },
    label: { color: c.muted, fontSize: 15 },
    value: { color: c.text, fontSize: 15, flexShrink: 1 },
    switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 14, gap: 12 },
    switchLabel: { color: c.text, fontSize: 15, flexShrink: 1 },
    logout: { marginTop: 24 },
  });
