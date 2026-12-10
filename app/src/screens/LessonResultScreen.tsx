import { useEffect, useMemo, useRef } from "react";
import { Animated, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Button } from "../components/ui";
import { useI18n } from "../i18n";
import type { LearnStackParamList } from "../navigation/types";
import { Colors, useTheme } from "../theme";

type Props = NativeStackScreenProps<LearnStackParamList, "LessonResult">;

// Learn, step 3: passed or failed, with the XP, the accuracy and the streak.
// Every number comes from the server's last answer; the app computes only the percentage.
export default function LessonResultScreen({ route, navigation }: Props) {
  const { lessonId, title, status, result } = route.params;
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const passed = status === "PASSED";
  const accuracy = result.answered ? Math.round((result.correctCount / result.answered) * 100) : 0;

  // The big icon pops in
  const pop = useRef(new Animated.Value(0.3)).current;
  useEffect(() => {
    Animated.spring(pop, { toValue: 1, friction: 4, useNativeDriver: true }).start();
  }, [pop]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Animated.View style={{ transform: [{ scale: pop }] }}>
        <Ionicons name={passed ? "trophy" : "heart-dislike"} size={84} color={passed ? colors.warning : colors.error} />
      </Animated.View>
      <Text style={styles.title}>{t(passed ? "result.passedTitle" : "result.failedTitle")}</Text>
      <Text style={styles.lesson}>{title}</Text>
      {!passed && <Text style={styles.note}>{t("result.failedText")}</Text>}

      <View style={styles.stats}>
        <Stat label={t("result.xp")} value={`+${result.xpEarned}`} styles={styles} />
        <Stat label={t("result.accuracy")} value={`${accuracy}%`} detail={`${result.correctCount}/${result.answered}`} styles={styles} />
        {passed && result.currentStreak !== undefined && (
          <Stat label={t("result.streak")} value={`🔥 ${result.currentStreak}`} styles={styles} />
        )}
      </View>
      {passed && !result.firstPass && <Text style={styles.note}>{t("result.halfXp")}</Text>}

      <View style={styles.buttons}>
        {/* Back to the path (it reloads when it comes into view) */}
        <Button title={t("result.continue")} onPress={() => navigation.popToTop()} />
        {/* A fresh attempt: replace this screen with the lesson again */}
        <Button title={t("result.tryAgain")} variant="outline" onPress={() => navigation.replace("Lesson", { lessonId, title })} />
      </View>
    </ScrollView>
  );
}

function Stat({ label, value, detail, styles }: { label: string; value: string; detail?: string; styles: Styles }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      {detail && <Text style={styles.statDetail}>{detail}</Text>}
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    content: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
    title: { color: c.text, fontSize: 26, fontWeight: "700", textAlign: "center" },
    lesson: { color: c.muted, fontSize: 16, textAlign: "center" },
    note: { color: c.muted, fontSize: 14, textAlign: "center" },
    stats: { flexDirection: "row", gap: 10, marginTop: 12, alignSelf: "stretch" },
    stat: {
      flex: 1,
      alignItems: "center",
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 14,
      paddingVertical: 14,
    },
    statValue: { color: c.text, fontSize: 22, fontWeight: "700" },
    statDetail: { color: c.muted, fontSize: 12 },
    statLabel: { color: c.muted, fontSize: 12, marginTop: 4, textAlign: "center" },
    buttons: { alignSelf: "stretch", gap: 10, marginTop: 20 },
  });
