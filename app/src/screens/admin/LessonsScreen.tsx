import { useCallback, useMemo, useState } from "react";
import { Alert, Animated, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { AdminLesson, generateLesson, getAdminLessons, Language, Level, updateAdminLesson } from "../../api";
import { Button, CenterMessage, Choice, Field, PressableScale, SlideIn } from "../../components/ui";
import { useI18n } from "../../i18n";
import { useLayoutTransition, useStagger } from "../../motion";
import type { AdminLessonStackParamList } from "../../navigation/types";
import { Colors, useTheme } from "../../theme";

type Props = NativeStackScreenProps<AdminLessonStackParamList, "LessonList">;

const LEVELS: Level[] = ["A1", "A2", "B1", "B2", "C1", "C2"];
const COUNTS = ["3", "4", "5", "6", "7", "8", "9", "10"];

// The admin's Learn lessons of one language: show/hide, move up/down, open one,
// or let the AI write a new one (saved hidden until the admin checks and activates it).
export default function LessonsScreen({ navigation }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [language, setLanguage] = useState<Language>("EN");
  const [lessons, setLessons] = useState<AdminLesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null); // row waiting for the server
  const stagger = useStagger(loading ? 0 : lessons.length); // the rows slide in one after another
  const layoutTransition = useLayoutTransition();

  const load = useCallback(async () => {
    try {
      setLessons(await getAdminLessons(language));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.genericError"));
    }
  }, [language, t]);

  // Reload when the screen comes back into view (after the detail screen) and on a language switch
  useFocusEffect(
    useCallback(() => {
      load().finally(() => setLoading(false));
    }, [load])
  );

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  // Same optimistic switch as the scenarios: it moves at once, and back if the server refuses
  async function toggleActive(lesson: AdminLesson, isActive: boolean) {
    const replace = (value: boolean) => {
      layoutTransition(); // the "Visible / Hidden" text cross-fades
      setLessons((list) => list.map((l) => (l.id === lesson.id ? { ...l, isActive: value } : l)));
    };
    replace(isActive);
    try {
      await updateAdminLesson(lesson.id, { isActive });
    } catch (e) {
      replace(!isActive);
      Alert.alert(t("common.genericError"), e instanceof Error ? e.message : "");
    }
  }

  // Swap the order of a lesson and its neighbour (direction -1 = up, +1 = down)
  async function move(index: number, direction: -1 | 1) {
    const a = lessons[index];
    const b = lessons[index + direction];
    if (!b) return;
    setBusyId(a.id);
    try {
      if (a.order === b.order) {
        await updateAdminLesson(a.id, { order: Math.max(1, b.order + direction) });
      } else {
        await updateAdminLesson(a.id, { order: b.order });
        await updateAdminLesson(b.id, { order: a.order });
      }
      // The server sorts the path. With the layout transition the two rows glide to their new places.
      const list = await getAdminLessons(language);
      layoutTransition();
      setLessons(list);
    } catch (e) {
      Alert.alert(t("common.genericError"), e instanceof Error ? e.message : "");
    } finally {
      setBusyId(null);
    }
  }

  function switchLanguage(value: Language) {
    if (value === language) return;
    setLoading(true);
    setLanguage(value);
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
    >
      <Text style={styles.section}>{t("adminLessons.language")}</Text>
      <Choice
        options={[
          { value: "EN", label: `🇬🇧 ${t("learn.english")}` },
          { value: "FR", label: `🇫🇷 ${t("learn.french")}` },
        ]}
        value={language}
        onChange={switchLanguage}
      />

      <Button
        title={t(showForm ? "adminLessons.hideForm" : "adminLessons.generate")}
        variant={showForm ? "outline" : "primary"}
        onPress={() => setShowForm(!showForm)}
        icon={showForm ? "close-outline" : "sparkles-outline"}
      />
      {showForm && (
        <GenerateForm
          language={language}
          onCreated={(lesson) => {
            setShowForm(false);
            Alert.alert(t("adminLessons.created"), t("adminLessons.createdText", { title: lesson.title }));
            navigation.navigate("LessonDetail", { lessonId: lesson.id, title: lesson.title });
          }}
        />
      )}

      {error && <Text style={styles.error}>{error}</Text>}

      {loading ? (
        <CenterMessage loading />
      ) : lessons.length === 0 && !error ? (
        <CenterMessage icon="book-outline" text={t("learn.empty")} />
      ) : (
        lessons.map((lesson, index) => (
          <Animated.View key={lesson.id} style={stagger(index)}>
            <PressableScale
              style={[styles.row, !lesson.isActive && styles.rowHidden]}
              onPress={() => navigation.navigate("LessonDetail", { lessonId: lesson.id, title: lesson.title })}
            >
              <View style={styles.rowTop}>
                <View style={styles.flex}>
                  <Text style={styles.title} numberOfLines={2}>
                    {lesson.title}
                  </Text>
                  <Text style={styles.meta}>
                    {t("adminLessons.meta", { order: lesson.order, level: lesson.level, n: lesson.exerciseCount })}
                  </Text>
                </View>
                <Switch
                  value={lesson.isActive}
                  onValueChange={(value) => toggleActive(lesson, value)}
                  trackColor={{ true: colors.accent, false: colors.border }}
                  accessibilityLabel={t(lesson.isActive ? "adminLessons.visible" : "adminLessons.hidden")}
                />
              </View>
              <View style={styles.rowBottom}>
                {/* key: a new row when it changes, so the layout transition cross-fades it */}
                <View key={String(lesson.isActive)} style={styles.statusRow}>
                  <Ionicons
                    name={lesson.isActive ? "eye-outline" : "eye-off-outline"}
                    size={16}
                    color={lesson.isActive ? colors.success : colors.warning}
                    accessible={false}
                  />
                  <Text style={[styles.status, { color: lesson.isActive ? colors.success : colors.warning }]}>
                    {t(lesson.isActive ? "adminLessons.visible" : "adminLessons.hidden")}
                  </Text>
                </View>
                <View style={styles.arrows}>
                  <ArrowButton icon="arrow-up-outline" label={t("adminLessons.moveUp")} disabled={index === 0 || busyId !== null} onPress={() => move(index, -1)} styles={styles} colors={colors} />
                  <ArrowButton
                    icon="arrow-down-outline"
                    label={t("adminLessons.moveDown")}
                    disabled={index === lessons.length - 1 || busyId !== null}
                    onPress={() => move(index, 1)}
                    styles={styles}
                    colors={colors}
                  />
                </View>
              </View>
            </PressableScale>
          </Animated.View>
        ))
      )}
    </ScrollView>
  );
}

type Styles = ReturnType<typeof makeStyles>;

function ArrowButton(props: {
  icon: "arrow-up-outline" | "arrow-down-outline";
  label: string;
  disabled: boolean;
  onPress: () => void;
  styles: Styles;
  colors: Colors;
}) {
  const { icon, label, disabled, onPress, styles, colors } = props;
  return (
    <PressableScale onPress={onPress} disabled={disabled} accessibilityLabel={label} style={[styles.arrow, disabled && styles.dimmed]}>
      <Ionicons name={icon} size={18} color={colors.accent} />
    </PressableScale>
  );
}

// "Generate with AI": level, topic and number of exercises. The language is the one of the list.
function GenerateForm({ language, onCreated }: { language: Language; onCreated: (lesson: AdminLesson) => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [level, setLevel] = useState<Level>("A1");
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState("5");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (topic.trim().length < 3) {
      setError(t("adminLessons.topicShort"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // Uses one unit of the admin's own daily AI quota
      onCreated(await generateLesson({ language, level, topic: topic.trim(), count: Number(count) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.genericError"));
    } finally {
      setSaving(false);
    }
  }

  // The form slides in when "Generate with AI" opens it
  return (
    <SlideIn style={styles.form}>
      <Text style={styles.label}>{t("adminLessons.level")}</Text>
      <Choice options={LEVELS.map((l) => ({ value: l, label: l }))} value={level} onChange={setLevel} />
      <Field icon="bulb-outline" label={t("adminLessons.topic")} value={topic} onChangeText={setTopic} maxLength={100} />
      <Text style={styles.label}>{t("adminLessons.count")}</Text>
      <Choice options={COUNTS.map((n) => ({ value: n, label: n }))} value={count} onChange={setCount} />
      <Text style={styles.note}>{t("adminLessons.generateNote")}</Text>
      {error && <Text style={styles.error}>{error}</Text>}
      <Button title={t("adminLessons.create")} onPress={submit} loading={saving} haptic icon="sparkles-outline" />
    </SlideIn>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    content: { padding: 12, gap: 10, flexGrow: 1 },
    flex: { flex: 1 },
    section: { color: c.muted, fontSize: 13, fontWeight: "600", textTransform: "uppercase" },
    form: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 14, gap: 10 },
    label: { color: c.muted, fontSize: 14 },
    note: { color: c.muted, fontSize: 13 },
    row: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 12, gap: 8 },
    rowHidden: { borderStyle: "dashed", borderColor: c.warning },
    rowTop: { flexDirection: "row", alignItems: "center", gap: 8 },
    title: { color: c.text, fontSize: 16, fontWeight: "600" },
    meta: { color: c.muted, fontSize: 13 },
    rowBottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    statusRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    status: { fontSize: 13, fontWeight: "600" },
    arrows: { flexDirection: "row", gap: 8 },
    arrow: { borderWidth: 1, borderColor: c.accent, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 },
    dimmed: { opacity: 0.4 },
    error: { color: c.error },
  });
