import { useMemo, useState } from "react";
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { Button, Choice, SlideIn } from "../components/ui";
import { useI18n } from "../i18n";
import type { IconName } from "../icons";
import { openManual } from "../manual";
import { usePreferences } from "../preferences";
import { Colors, useTheme } from "../theme";

// Who is logged in, the phone-only preferences, and the Logout button.
export default function SettingsScreen() {
  const { user, logout } = useAuth();
  const { prefs, setPreference } = usePreferences();
  const { t, language } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [openingManual, setOpeningManual] = useState(false);

  async function showManual() {
    setOpeningManual(true);
    try {
      await openManual(language); // manual_en.pdf or manual_fr.pdf
    } catch (e) {
      Alert.alert(t("settings.manual"), e instanceof Error ? e.message : t("manual.failed"));
    } finally {
      setOpeningManual(false);
    }
  }

  if (!user) return null; // never happens: this screen is only shown when logged in

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* The whole page slides up the first time the tab opens */}
      <SlideIn style={styles.inner}>
        <SectionTitle icon="person-circle-outline" text={t("settings.account")} styles={styles} color={colors.muted} />
        <View style={styles.card}>
          <Row icon="person-outline" label={t("settings.name")} value={user.name} styles={styles} color={colors.muted} />
          <Row icon="mail-outline" label={t("settings.email")} value={user.email} styles={styles} color={colors.muted} />
          <Row
            icon="shield-outline"
            label={t("settings.role")}
            value={t(user.role === "ADMIN" ? "settings.roleADMIN" : "settings.roleUSER")}
            styles={styles}
            color={colors.muted}
            last
          />
        </View>

        {/* Changing these re-renders every screen at once (see i18n/index.ts and theme.ts) */}
        <SectionTitle icon="language-outline" text={t("settings.language")} styles={styles} color={colors.muted} />
        <Choice
          options={[
            { value: "system", label: t("settings.system") },
            { value: "en", label: "English" },
            { value: "fr", label: "Français" },
          ]}
          value={prefs.language}
          onChange={(value) => setPreference("language", value)}
        />

        <SectionTitle icon="contrast-outline" text={t("settings.theme")} styles={styles} color={colors.muted} />
        <Choice
          options={[
            { value: "system", label: t("settings.system") },
            { value: "dark", label: t("settings.dark") },
            { value: "light", label: t("settings.light") },
          ]}
          value={prefs.theme}
          onChange={(value) => setPreference("theme", value)}
        />

        {/* Reduce motion: "On" turns off every animation and vibration (see motion.ts) */}
        <SectionTitle icon="accessibility-outline" text={t("settings.motion")} styles={styles} color={colors.muted} />
        <Choice
          options={[
            { value: "system", label: t("settings.system") },
            { value: "on", label: t("settings.on") },
            { value: "off", label: t("settings.off") },
          ]}
          value={prefs.reduceMotion}
          onChange={(value) => setPreference("reduceMotion", value)}
        />
        <Text style={styles.hint}>{t("settings.motionHint")}</Text>

        <SectionTitle icon="mic-outline" text={t("settings.voice")} styles={styles} color={colors.muted} />
        <View style={[styles.card, styles.switchRow]}>
          <Ionicons name="volume-high-outline" size={20} color={colors.accent} accessible={false} />
          <Text style={styles.switchLabel}>{t("settings.autoRead")}</Text>
          <Switch
            value={prefs.autoRead}
            onValueChange={(value) => setPreference("autoRead", value)}
            trackColor={{ true: colors.accent, false: colors.border }}
          />
        </View>

        <SectionTitle icon="help-circle-outline" text={t("settings.help")} styles={styles} color={colors.muted} />
        <Button title={t("settings.manual")} onPress={showManual} loading={openingManual} variant="outline" icon="document-text-outline" />

        {/* Logging out deletes the saved token; the navigator then shows the Login screen */}
        <Button title={t("settings.logout")} onPress={logout} variant="danger" style={styles.logout} icon="log-out-outline" />
      </SlideIn>
    </ScrollView>
  );
}

// A section title with a small icon in front (the icon is decoration: screen readers skip it)
function SectionTitle({ icon, text, styles, color }: { icon: IconName; text: string; styles: Styles; color: string }) {
  return (
    <View style={styles.sectionRow}>
      <Ionicons name={icon} size={15} color={color} accessible={false} />
      <Text style={[styles.section, styles.sectionText]}>{text}</Text>
    </View>
  );
}

// One "label ... value" line of the account card, with a small icon before the label
function Row(props: { icon: IconName; label: string; value: string; styles: Styles; color: string; last?: boolean }) {
  const { icon, label, value, styles, color, last } = props;
  return (
    <View style={[styles.row, !last && styles.rowBorder]}>
      <Ionicons name={icon} size={18} color={color} accessible={false} />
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
    content: { padding: 16 },
    inner: { gap: 8 },
    section: { color: c.muted, fontSize: 13, fontWeight: "600", textTransform: "uppercase", marginTop: 8 },
    sectionRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
    sectionText: { marginTop: 0 }, // the row already has the top margin
    hint: { color: c.muted, fontSize: 13 },
    card: { backgroundColor: c.surface, borderRadius: 14, borderWidth: 1, borderColor: c.border },
    row: { flexDirection: "row", alignItems: "center", padding: 14, gap: 10 },
    rowBorder: { borderBottomWidth: 1, borderColor: c.border },
    label: { color: c.muted, fontSize: 15 },
    value: { flex: 1, color: c.text, fontSize: 15, textAlign: "right" }, // pushed to the right end
    switchRow: { flexDirection: "row", alignItems: "center", padding: 14, gap: 10 },
    switchLabel: { flex: 1, color: c.text, fontSize: 15 },
    logout: { marginTop: 24 },
  });
