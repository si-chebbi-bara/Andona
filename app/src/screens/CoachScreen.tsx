import { useCallback, useEffect, useMemo, useState } from "react";
import { Animated, FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { getScenarios, Scenario } from "../api";
import { CenterMessage, PressableScale } from "../components/ui";
import { useI18n } from "../i18n";
import { useStagger } from "../motion";
import type { LearnStackParamList } from "../navigation/types";
import { Colors, useTheme } from "../theme";

type Props = NativeStackScreenProps<LearnStackParamList, "ScenarioList">;

const FLAGS = { EN: "🇬🇧", FR: "🇫🇷" };

// Language Coach, step 1: pick a role-play scenario. Tapping one opens the chat.
export default function CoachScreen({ navigation }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stagger = useStagger(loading ? 0 : scenarios.length); // the cards slide in one after another

  const load = useCallback(async () => {
    try {
      setScenarios(await getScenarios());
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

  async function retry() {
    setLoading(true);
    await load();
    setLoading(false);
  }

  if (loading) return <CenterMessage loading />;
  // Nothing to show and an error: full-screen message with a retry button
  if (error && scenarios.length === 0) {
    return <CenterMessage text={error} error onRetry={retry} retryLabel={t("common.retry")} />;
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.list}
      data={scenarios}
      keyExtractor={(s) => String(s.id)}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
      ListHeaderComponent={<Text style={styles.intro}>{t("coach.intro")}</Text>}
      ListEmptyComponent={<CenterMessage icon="albums-outline" text={t("coach.empty")} />}
      renderItem={({ item, index }) => (
        <Animated.View style={stagger(index)}>
          <PressableScale style={styles.card} onPress={() => navigation.navigate("CoachChat", { scenario: item })}>
            <View style={styles.cardTop}>
              <Text style={styles.title} numberOfLines={1}>
                {FLAGS[item.language]} {item.title}
              </Text>
              {/* The level badge: a small "difficulty" chart and A1 ... C2 */}
              <View style={styles.level}>
                <Ionicons name="bar-chart-outline" size={13} color={colors.accent} accessible={false} />
                <Text style={styles.levelText}>{item.level}</Text>
              </View>
            </View>
            <View style={styles.line}>
              <Ionicons name="flag-outline" size={15} color={colors.text} accessible={false} />
              <Text style={[styles.goal, styles.flex]}>{item.goal}</Text>
            </View>
            <View style={styles.line}>
              <Ionicons name="person-circle-outline" size={15} color={colors.muted} accessible={false} />
              <Text style={[styles.role, styles.flex]} numberOfLines={1}>
                {t("coach.aiPlays", { role: item.aiRole })}
              </Text>
            </View>
          </PressableScale>
        </Animated.View>
      )}
    />
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    list: { padding: 12, gap: 10, flexGrow: 1 },
    intro: { color: c.muted, fontSize: 14, marginBottom: 4 },
    card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 14, gap: 6 },
    cardTop: { flexDirection: "row", alignItems: "center", gap: 8 },
    title: { flex: 1, color: c.text, fontSize: 17, fontWeight: "600" },
    level: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      borderWidth: 1,
      borderColor: c.accent,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    line: { flexDirection: "row", alignItems: "center", gap: 6 },
    flex: { flex: 1 },
    levelText: { color: c.accent, fontWeight: "700", fontSize: 13 },
    goal: { color: c.text, fontSize: 14 },
    role: { color: c.muted, fontSize: 13 },
  });
