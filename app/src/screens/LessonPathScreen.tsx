import { type ReactElement, useCallback, useMemo, useRef, useState } from "react";
import { Alert, Animated, FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { getLearnProgress, getLessons, Language, LearnProgress, LessonSummary } from "../api";
import { CenterMessage, Choice, PressableScale, SlideIn } from "../components/ui";
import { useI18n } from "../i18n";
import { FillableIcon, iconFor } from "../icons";
import { useCountUp, usePulse, useStagger } from "../motion";
import type { LearnStackParamList } from "../navigation/types";
import { Colors, useTheme } from "../theme";

type Props = NativeStackScreenProps<LearnStackParamList, "LessonPath">;

// Sideways shift of each node, so the path snakes down the screen
const OFFSETS = [0, 48, 72, 48, 0, -48, -72, -48];

// Learn, step 1: the header (streak, XP, language) and the path of lessons.
// A lesson unlocks when the one before it is passed (the server decides).
export default function LessonPathScreen({ navigation }: Props) {
  const { t, language: appLanguage } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // The language to learn: by default the "other" one (a French phone learns English)
  const [learning, setLearning] = useState<Language>(appLanguage === "fr" ? "EN" : "FR");
  const [lessons, setLessons] = useState<LessonSummary[]>([]);
  const [progress, setProgress] = useState<LearnProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastRequest = useRef(0); // ignore old answers when the language is switched quickly
  // The nodes pop in one after another, once they are really on screen (not behind the spinner)
  const stagger = useStagger(loading ? 0 : lessons.length, "pop");

  const load = useCallback(async () => {
    const request = ++lastRequest.current;
    try {
      const [path, stats] = await Promise.all([getLessons(learning), getLearnProgress()]);
      if (request !== lastRequest.current) return;
      setLessons(path);
      setProgress(stats);
      setError(null);
    } catch (e) {
      if (request === lastRequest.current) setError(e instanceof Error ? e.message : t("common.genericError"));
    }
  }, [learning, t]);

  // Reload each time the screen comes back into view (e.g. after a lesson), and on a language switch
  useFocusEffect(
    useCallback(() => {
      load().finally(() => setLoading(false));
    }, [load])
  );

  function switchLanguage(value: Language) {
    if (value === learning) return;
    setLoading(true);
    setLessons([]);
    setLearning(value); // load() changes, so useFocusEffect runs it again
  }

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function retry() {
    setLoading(true);
    await load();
    setLoading(false);
  }

  function open(lesson: LessonSummary) {
    if (lesson.status === "locked") {
      Alert.alert(t("learn.lockedTitle"), t("learn.lockedHint"));
      return;
    }
    navigation.navigate("Lesson", { lessonId: lesson.id, title: lesson.title });
  }

  const header = (
    <SlideIn style={styles.header}>
      <View style={styles.statsRow}>
        <Stat icon="flame" color={colors.warning} value={progress?.currentStreak ?? 0} label={t("learn.streakLabel")} styles={styles} />
        <Stat icon="star" color={colors.warning} value={progress?.totalXp ?? 0} label={t("learn.xpLabel")} styles={styles} />
        <Stat icon="checkmark-circle" color={colors.success} value={progress?.lessonsPassed ?? 0} label={t("learn.passedLabel")} styles={styles} />
      </View>
      {progress && (
        <Text style={[styles.today, progress.todayCounts && styles.todayDone]}>
          {t(progress.todayCounts ? "learn.todayDone" : "learn.todayTodo")}
        </Text>
      )}
      <Text style={styles.section}>{t("learn.learning")}</Text>
      <Choice
        options={[
          { value: "EN", label: `🇬🇧 ${t("learn.english")}` },
          { value: "FR", label: `🇫🇷 ${t("learn.french")}` },
        ]}
        value={learning}
        onChange={switchLanguage}
      />
    </SlideIn>
  );

  // The role-play coach is still here, as a card under the path
  const practiceCard = (
    <PressableScale style={styles.practice} onPress={() => navigation.navigate("ScenarioList")}>
      <Ionicons name="chatbubbles-outline" size={28} color={colors.accent} accessible={false} />
      <View style={styles.practiceText}>
        <Text style={styles.practiceTitle}>{t("learn.practiceTitle")}</Text>
        <Text style={styles.practiceBody}>{t("learn.practiceText")}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.muted} accessible={false} />
    </PressableScale>
  );

  // While loading, or on an error with nothing to show, this replaces the list
  let body: ReactElement | null = null;
  if (loading) body = <CenterMessage loading />;
  else if (error && lessons.length === 0) body = <CenterMessage text={error} error onRetry={retry} retryLabel={t("common.retry")} />;

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.list}
      data={body ? [] : lessons}
      keyExtractor={(lesson) => String(lesson.id)}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
      ListHeaderComponent={header}
      ListEmptyComponent={body ?? <CenterMessage icon="school-outline" text={t("learn.empty")} />}
      ListFooterComponent={practiceCard}
      renderItem={({ item, index }) => (
        <Animated.View style={stagger(index)}>
          <PathNode
            lesson={item}
            offset={OFFSETS[index % OFFSETS.length]}
            first={index === 0}
            previousPassed={index > 0 && lessons[index - 1].status === "passed"}
            onPress={() => open(item)}
            styles={styles}
            colors={colors}
          />
        </Animated.View>
      )}
    />
  );
}

// One number of the header: flame 3 / "day streak". The number counts up when it grows.
// The icon is filled and colored once there is something (a streak, XP), outlined and grey at 0.
function Stat(props: { icon: FillableIcon; color: string; value: number; label: string; styles: Styles }) {
  const { icon, color, value, label, styles } = props;
  const { colors } = useTheme();
  const shown = useCountUp(value);
  return (
    <View style={styles.stat}>
      <View style={styles.statRow}>
        <Ionicons name={iconFor(icon, value > 0)} size={20} color={value > 0 ? color : colors.muted} accessible={false} />
        <Text style={styles.statValue}>{shown}</Text>
      </View>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

// One lesson of the path: a round button (check, play or lock) with its title under it
function PathNode({
  lesson,
  offset,
  first,
  previousPassed,
  onPress,
  styles,
  colors,
}: {
  lesson: LessonSummary;
  offset: number;
  first: boolean;
  previousPassed: boolean;
  onPress: () => void;
  styles: Styles;
  colors: Colors;
}) {
  const { t } = useI18n();
  const look = {
    passed: { icon: "checkmark" as const, circle: styles.nodePassed, iconColor: colors.onAccent },
    available: { icon: "play" as const, circle: styles.nodeAvailable, iconColor: colors.onAccent },
    locked: { icon: "lock-closed" as const, circle: styles.nodeLocked, iconColor: colors.muted },
  }[lesson.status];
  // The lesson to do next breathes softly, to invite a tap
  const pulse = usePulse(lesson.status === "available");

  return (
    <View style={[styles.nodeWrap, { transform: [{ translateX: offset }] }]}>
      {/* The line coming down from the previous lesson, green once it is passed */}
      {!first && <View style={[styles.connector, previousPassed && styles.connectorDone]} />}
      <Animated.View style={pulse}>
        <PressableScale
          onPress={onPress}
          style={[styles.node, look.circle]}
          accessibilityRole="button"
          accessibilityLabel={`${lesson.title}, ${lesson.status === "locked" ? t("learn.lockedTitle") : lesson.level}`}
        >
          <Ionicons name={look.icon} size={30} color={look.iconColor} />
        </PressableScale>
      </Animated.View>
      <Text style={[styles.nodeTitle, lesson.status === "locked" && styles.dim]} numberOfLines={2}>
        {lesson.title}
      </Text>
      <Text style={styles.nodeMeta}>{t("learn.lessonMeta", { level: lesson.level, n: lesson.exerciseCount })}</Text>
      {lesson.status === "passed" && <Text style={styles.nodeXp}>{t("learn.bestXp", { n: lesson.bestXp })}</Text>}
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    list: { padding: 16, paddingBottom: 24, flexGrow: 1 },
    header: { gap: 10, marginBottom: 16 },
    statsRow: { flexDirection: "row", gap: 8 },
    stat: {
      flex: 1,
      alignItems: "center",
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 14,
      paddingVertical: 10,
    },
    statRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    statValue: { color: c.text, fontSize: 20, fontWeight: "700" },
    statLabel: { color: c.muted, fontSize: 12, marginTop: 2, textAlign: "center" },
    today: { color: c.muted, fontSize: 13, textAlign: "center" },
    todayDone: { color: c.success },
    section: { color: c.muted, fontSize: 13, fontWeight: "600", textTransform: "uppercase", marginTop: 4 },
    nodeWrap: { alignItems: "center", alignSelf: "center", width: 200 },
    connector: { width: 4, height: 22, borderRadius: 2, backgroundColor: c.border, marginBottom: 6 },
    connectorDone: { backgroundColor: c.success },
    node: {
      width: 68,
      height: 68,
      borderRadius: 34,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 4,
    },
    nodePassed: { backgroundColor: c.success, borderColor: c.success },
    nodeAvailable: { backgroundColor: c.accent, borderColor: c.surface },
    nodeLocked: { backgroundColor: c.surface, borderColor: c.border },
    nodeTitle: { color: c.text, fontSize: 15, fontWeight: "600", textAlign: "center", marginTop: 6 },
    dim: { color: c.muted },
    nodeMeta: { color: c.muted, fontSize: 12 },
    nodeXp: { color: c.warning, fontSize: 12, fontWeight: "600" },
    practice: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginTop: 28,
      padding: 14,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 14,
    },
    practiceText: { flex: 1, gap: 2 },
    practiceTitle: { color: c.text, fontSize: 16, fontWeight: "600" },
    practiceBody: { color: c.muted, fontSize: 13 },
  });
