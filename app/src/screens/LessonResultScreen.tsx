import { type ReactNode, useMemo } from "react";
import { Animated, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import Burst from "../components/Burst";
import { Button, SlideIn } from "../components/ui";
import { useI18n } from "../i18n";
import { useCountUp, usePopIn } from "../motion";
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

  // The big icon pops in; when passed, colored dots burst around it
  const pop = usePopIn();
  const burstColors = useMemo(() => [colors.accent, colors.success, colors.warning, colors.error], [colors]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.trophy}>
        {passed && <Burst colors={burstColors} />}
        <Animated.View style={pop}>
          {/* Decoration: the title under it says passed or failed */}
          <Ionicons name={passed ? "trophy" : "heart-dislike"} size={84} color={passed ? colors.warning : colors.error} accessible={false} />
        </Animated.View>
      </View>
      <Text style={styles.title}>{t(passed ? "result.passedTitle" : "result.failedTitle")}</Text>
      <Text style={styles.lesson}>{title}</Text>
      {!passed && <Text style={styles.note}>{t("result.failedText")}</Text>}

      {/* The cards and buttons slide up just after the icon */}
      <SlideIn delay={120} style={styles.stats}>
        <XpStat xp={result.xpEarned} label={t("result.xp")} styles={styles} color={colors.warning} />
        <Stat
          icon={<Ionicons name="checkmark-done-outline" size={20} color={colors.success} accessible={false} />}
          label={t("result.accuracy")}
          value={`${accuracy}%`}
          detail={`${result.correctCount}/${result.answered}`}
          styles={styles}
        />
        {passed && result.currentStreak !== undefined && (
          <StreakStat streak={result.currentStreak} label={t("result.streak")} styles={styles} color={colors.warning} />
        )}
      </SlideIn>
      {passed && !result.firstPass && <Text style={styles.note}>{t("result.halfXp")}</Text>}

      <SlideIn delay={200} style={styles.buttons}>
        {/* Back to the path (it reloads when it comes into view) */}
        <Button title={t("result.continue")} onPress={() => navigation.popToTop()} icon="arrow-forward-outline" />
        {/* A fresh attempt: replace this screen with the lesson again */}
        <Button
          title={t("result.tryAgain")}
          variant="outline"
          onPress={() => navigation.replace("Lesson", { lessonId, title })}
          icon="refresh-outline"
        />
      </SlideIn>
    </ScrollView>
  );
}

// One result card: an icon (decoration) and the number, then its label
function Stat(props: { icon: ReactNode; label: string; value: string; detail?: string; styles: Styles }) {
  const { icon, label, value, detail, styles } = props;
  return (
    <View style={styles.stat}>
      <View style={styles.statRow}>
        {icon}
        <Text style={styles.statValue}>{value}</Text>
      </View>
      {detail && <Text style={styles.statDetail}>{detail}</Text>}
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

// The XP card: the number counts up from 0 to what the server gave.
// Its own component, so only this card redraws while it counts.
function XpStat({ xp, label, styles, color }: { xp: number; label: string; styles: Styles; color: string }) {
  const shown = useCountUp(xp, 800);
  const icon = <Ionicons name="star" size={20} color={color} accessible={false} />;
  return <Stat icon={icon} label={label} value={`+${shown}`} styles={styles} />;
}

// The streak card: the flame pops in a moment after the trophy
function StreakStat({ streak, label, styles, color }: { streak: number; label: string; styles: Styles; color: string }) {
  const pop = usePopIn(350);
  return (
    <View style={styles.stat}>
      <View style={styles.statRow}>
        <Animated.View style={pop}>
          <Ionicons name="flame" size={22} color={color} accessible={false} />
        </Animated.View>
        <Text style={styles.statValue}>{streak}</Text>
      </View>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    content: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
    trophy: { alignItems: "center", justifyContent: "center", padding: 8 },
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
    statRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    statValue: { color: c.text, fontSize: 22, fontWeight: "700" },
    statDetail: { color: c.muted, fontSize: 12 },
    statLabel: { color: c.muted, fontSize: 12, marginTop: 4, textAlign: "center" },
    buttons: { alignSelf: "stretch", gap: 10, marginTop: 20 },
  });
