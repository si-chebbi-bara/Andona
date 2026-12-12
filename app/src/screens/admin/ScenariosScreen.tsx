import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Animated, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { createScenario, getAdminScenarios, Language, Level, Scenario, updateScenario } from "../../api";
import { Button, CenterMessage, Choice, Field, SlideIn } from "../../components/ui";
import { useI18n } from "../../i18n";
import { useAnimatedTo, useLayoutTransition, useStagger } from "../../motion";
import { Colors, useTheme } from "../../theme";

const LEVELS: Level[] = ["A1", "A2", "B1", "B2", "C1", "C2"];

// The admin's list of role-play scenarios: show/hide each one, and add new ones.
// A short list (a few dozen at most), so a ScrollView is enough.
export default function ScenariosScreen() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const stagger = useStagger(loading ? 0 : scenarios.length); // the cards slide in one after another
  const layoutTransition = useLayoutTransition();

  const load = useCallback(async () => {
    try {
      setScenarios(await getAdminScenarios());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.genericError"));
    }
  }, [t]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  // Show or hide a scenario for learners. The switch moves at once (optimistic),
  // and moves back if the server refuses.
  async function toggleActive(scenario: Scenario, isActive: boolean) {
    const replace = (value: boolean) =>
      setScenarios((list) => list.map((s) => (s.id === scenario.id ? { ...s, isActive: value } : s)));
    replace(isActive);
    try {
      await updateScenario(scenario.id, { isActive });
    } catch (e) {
      replace(!isActive);
      Alert.alert(t("common.genericError"), e instanceof Error ? e.message : "");
    }
  }

  if (loading) return <CenterMessage loading />;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
    >
      <Button
        title={t(showForm ? "scenarios.hideForm" : "scenarios.add")}
        variant={showForm ? "outline" : "primary"}
        onPress={() => setShowForm(!showForm)}
        icon={showForm ? "close-outline" : "add-circle-outline"}
      />

      {showForm && (
        <ScenarioForm
          onCreated={(scenario) => {
            layoutTransition(); // the form fades out and the new card fades in
            setScenarios((list) => [...list, scenario]);
            setShowForm(false);
          }}
        />
      )}

      {error && <Text style={styles.error}>{error}</Text>}
      {!error && scenarios.length === 0 && <CenterMessage icon="albums-outline" text={t("scenarios.empty")} />}

      {scenarios.map((s, index) => (
        <Animated.View key={s.id} style={stagger(index)}>
          <ScenarioCard scenario={s} onToggle={(value) => toggleActive(s, value)} styles={styles} colors={colors} />
        </Animated.View>
      ))}
    </ScrollView>
  );
}

type Styles = ReturnType<typeof makeStyles>;

// One scenario with its show/hide switch. A hidden one is faded: the fade glides (useAnimatedTo).
function ScenarioCard(props: { scenario: Scenario; onToggle: (value: boolean) => void; styles: Styles; colors: Colors }) {
  const { scenario: s, onToggle, styles, colors } = props;
  const { t } = useI18n();
  const opacity = useAnimatedTo(s.isActive ? 1 : 0.55);
  return (
    <Animated.View style={[styles.card, { opacity }]}>
      <View style={styles.cardTop}>
        <Text style={styles.title}>{s.title}</Text>
        <View style={styles.tagRow}>
          <Ionicons name="language-outline" size={14} color={colors.accent} accessible={false} />
          <Text style={styles.tag}>
            {s.language} · {s.level}
          </Text>
        </View>
      </View>
      <Text style={styles.text}>{t("scenarios.goalLabel", { goal: s.goal })}</Text>
      <View style={styles.switchRow}>
        <View style={styles.tagRow}>
          <Ionicons name={s.isActive ? "eye-outline" : "eye-off-outline"} size={16} color={colors.muted} accessible={false} />
          <Text style={styles.muted}>{t("scenarios.active")}</Text>
        </View>
        <Switch value={!!s.isActive} onValueChange={onToggle} trackColor={{ true: colors.accent, false: colors.border }} />
      </View>
    </Animated.View>
  );
}

// The "Add a scenario" form. Calls onCreated with the saved scenario.
function ScenarioForm({ onCreated }: { onCreated: (scenario: Scenario) => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [title, setTitle] = useState("");
  const [language, setLanguage] = useState<Language>("EN");
  const [level, setLevel] = useState<Level>("A2");
  const [aiRole, setAiRole] = useState("");
  const [goal, setGoal] = useState("");
  const [openingLine, setOpeningLine] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (![title, aiRole, goal, openingLine].every((v) => v.trim())) {
      return setError(t("scenarios.fillAll"));
    }
    setError(null);
    setSaving(true);
    try {
      onCreated(await createScenario({ title, language, level, aiRole, goal, openingLine, isActive: true }));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.genericError"));
      setSaving(false);
    }
  }

  // The form slides in when "Add a scenario" opens it
  return (
    <SlideIn style={styles.form}>
      <Field icon="text-outline" label={t("scenarios.title")} value={title} onChangeText={setTitle} maxLength={100} />
      <Text style={styles.muted}>{t("scenarios.language")}</Text>
      <Choice
        options={[
          { value: "EN", label: "🇬🇧 English" },
          { value: "FR", label: "🇫🇷 Français" },
        ]}
        value={language}
        onChange={setLanguage}
      />
      <Text style={styles.muted}>{t("scenarios.level")}</Text>
      <Choice options={LEVELS.map((l) => ({ value: l, label: l }))} value={level} onChange={setLevel} />
      <Field icon="person-circle-outline" label={t("scenarios.aiRole")} value={aiRole} onChangeText={setAiRole} maxLength={300} multiline />
      <Field icon="flag-outline" label={t("scenarios.goal")} value={goal} onChangeText={setGoal} maxLength={300} multiline />
      <Field
        icon="chatbox-ellipses-outline"
        label={t("scenarios.openingLine")}
        value={openingLine}
        onChangeText={setOpeningLine}
        maxLength={500}
        multiline
      />
      {error && <Text style={styles.error}>{error}</Text>}
      <Button title={t("scenarios.save")} onPress={save} loading={saving} haptic icon="save-outline" />
    </SlideIn>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    content: { padding: 12, gap: 10 },
    form: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 12, gap: 10 },
    card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 12, gap: 6 },
    cardTop: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
    title: { color: c.text, fontSize: 16, fontWeight: "600", flexShrink: 1 },
    tagRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    tag: { color: c.accent, fontWeight: "600" },
    text: { color: c.text, fontSize: 14 },
    switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    muted: { color: c.muted },
    error: { color: c.error },
  });
