import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Animated, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { AdminExercise, AdminLesson, deleteExercise, getAdminLesson, updateAdminLesson } from "../../api";
import { Button, CenterMessage, PressableScale, SlideIn } from "../../components/ui";
import { TKey, useI18n } from "../../i18n";
import { EXERCISE_ICONS } from "../../icons";
import { useLayoutTransition, useStagger } from "../../motion";
import type { AdminLessonStackParamList } from "../../navigation/types";
import { Colors, useTheme } from "../../theme";

type Props = NativeStackScreenProps<AdminLessonStackParamList, "LessonDetail">;
type Detail = AdminLesson & { exercises: AdminExercise[] };

const FLAGS = { EN: "🇬🇧", FR: "🇫🇷" };

// One lesson as the admin sees it: every exercise WITH its answer (admins only), a Delete
// button per exercise (e.g. a weak AI-written one), and Activate / Hide for the whole lesson.
export default function LessonDetailScreen({ route }: Props) {
  const { lessonId } = route.params;
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [lesson, setLesson] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const stagger = useStagger(lesson?.exercises.length ?? 0); // the exercise cards slide in
  const layoutTransition = useLayoutTransition();

  const load = useCallback(async () => {
    try {
      setLesson(await getAdminLesson(lessonId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.genericError"));
    }
  }, [lessonId, t]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function toggleActive() {
    if (!lesson) return;
    setBusy(true);
    try {
      const updated = await updateAdminLesson(lesson.id, { isActive: !lesson.isActive });
      layoutTransition(); // the "Visible / Hidden" text cross-fades
      setLesson({ ...lesson, ...updated });
    } catch (e) {
      Alert.alert(t("common.genericError"), e instanceof Error ? e.message : "");
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete(exercise: AdminExercise) {
    Alert.alert(t("users.confirmTitle"), t("adminLessons.confirmDelete"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("adminLessons.delete"), style: "destructive", onPress: () => remove(exercise) },
    ]);
  }

  async function remove(exercise: AdminExercise) {
    if (!lesson) return;
    setBusy(true);
    try {
      const { exerciseCount } = await deleteExercise(lesson.id, exercise.id);
      layoutTransition(); // the card fades out and the ones below slide up
      setLesson({ ...lesson, exerciseCount, exercises: lesson.exercises.filter((e) => e.id !== exercise.id) });
    } catch (e) {
      // e.g. "A lesson needs at least one exercise." (409)
      Alert.alert(t("common.genericError"), e instanceof Error ? e.message : "");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <CenterMessage loading />;
  if (!lesson) return <CenterMessage text={error ?? t("common.genericError")} error onRetry={refresh} retryLabel={t("common.retry")} />;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
    >
      <SlideIn style={styles.card}>
        <Text style={styles.title}>
          {FLAGS[lesson.language]} {lesson.title}
        </Text>
        <Text style={styles.meta}>{t("adminLessons.meta", { order: lesson.order, level: lesson.level, n: lesson.exerciseCount })}</Text>
        <Text style={styles.description}>{lesson.description}</Text>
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
      </SlideIn>

      <Button
        title={t(lesson.isActive ? "adminLessons.deactivate" : "adminLessons.activate")}
        variant={lesson.isActive ? "outline" : "primary"}
        onPress={toggleActive}
        loading={busy}
        icon={lesson.isActive ? "eye-off-outline" : "eye-outline"}
      />

      <Text style={styles.section}>{t("adminLessons.exercises")}</Text>
      {lesson.exercises.map((exercise, index) => (
        <Animated.View key={exercise.id} style={[styles.card, stagger(index)]}>
          <View style={styles.exerciseTop}>
            <View style={styles.typeRow}>
              <Ionicons name={EXERCISE_ICONS[exercise.type]} size={16} color={colors.accent} accessible={false} />
              <Text style={styles.type}>
                {index + 1}. {t(`adminLessons.type${exercise.type}` as TKey)}
              </Text>
            </View>
            <PressableScale onPress={() => confirmDelete(exercise)} disabled={busy} style={[styles.delete, busy && styles.dimmed]}>
              <Ionicons name="trash-outline" size={15} color={colors.error} accessible={false} />
              <Text style={styles.deleteText}>{t("adminLessons.delete")}</Text>
            </PressableScale>
          </View>
          <Text style={styles.prompt}>{exercise.prompt}</Text>
          {exercise.choices && <Text style={styles.detail}>{t("adminLessons.choices", { list: exercise.choices.join(" · ") })}</Text>}
          <Text style={styles.answer}>{t("adminLessons.answer", { answer: exercise.answer })}</Text>
          {!!exercise.acceptedAnswers?.length && (
            <Text style={styles.detail}>{t("adminLessons.accepted", { list: exercise.acceptedAnswers.join(" · ") })}</Text>
          )}
          {!!exercise.hint && (
            <View style={styles.typeRow}>
              <Ionicons name="bulb-outline" size={14} color={colors.muted} accessible={false} />
              <Text style={[styles.detail, styles.flex]}>{t("lesson.hint", { hint: exercise.hint })}</Text>
            </View>
          )}
        </Animated.View>
      ))}
    </ScrollView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    content: { padding: 12, gap: 10 },
    card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 12, gap: 6 },
    title: { color: c.text, fontSize: 18, fontWeight: "700" },
    meta: { color: c.muted, fontSize: 13 },
    description: { color: c.text, fontSize: 14 },
    statusRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    status: { fontSize: 13, fontWeight: "600" },
    flex: { flex: 1 },
    section: { color: c.muted, fontSize: 13, fontWeight: "600", textTransform: "uppercase", marginTop: 6 },
    exerciseTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    typeRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    type: { color: c.accent, fontSize: 13, fontWeight: "700" },
    delete: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      borderWidth: 1,
      borderColor: c.error,
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    deleteText: { color: c.error, fontWeight: "600", fontSize: 13 },
    dimmed: { opacity: 0.5 },
    prompt: { color: c.text, fontSize: 16 },
    answer: { color: c.success, fontSize: 14, fontWeight: "600" },
    detail: { color: c.muted, fontSize: 13 },
  });
