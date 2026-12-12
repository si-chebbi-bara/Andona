import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Animated, FlatList, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { AdminStats, AdminUser, getAdminStats, getAdminUsers, updateAdminUser } from "../../api";
import { useAuth } from "../../auth/AuthContext";
import { CenterMessage, PressableScale } from "../../components/ui";
import { TKey, useI18n } from "../../i18n";
import { useCountUp, useLayoutTransition, useStagger } from "../../motion";
import { Colors, useTheme } from "../../theme";

// What a button on a row asks the server to change
type Change = { status: "ACTIVE" | "BANNED" } | { role: "USER" | "ADMIN" };

const SEARCH_DELAY_MS = 300; // wait this long after the last key before searching

// The admin's main screen: stats at the top, then every user with Ban and Role buttons.
export default function UsersScreen() {
  const { user: me } = useAuth();
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true); // first load only
  const [refreshing, setRefreshing] = useState(false); // pull-to-refresh
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null); // row waiting for the server
  const stagger = useStagger(loading ? 0 : users.length); // the rows slide in one after another
  const layoutTransition = useLayoutTransition();

  const errorText = useCallback((e: unknown) => (e instanceof Error ? e.message : t("common.genericError")), [t]);

  const loadStats = useCallback(async () => {
    try {
      setStats(await getAdminStats());
    } catch {
      // The list shows the error; the cards just keep their old numbers
    }
  }, []);

  // Stats once when the screen opens
  useEffect(() => {
    loadStats();
  }, [loadStats]);

  // The list: again each time the search text changes, but only once the admin
  // stops typing for 300 ms (debounce), so we don't call the server on every key.
  useEffect(() => {
    let cancelled = false; // an old, slower answer must not replace a newer one
    const timer = setTimeout(async () => {
      try {
        const list = await getAdminUsers(search);
        if (!cancelled) {
          setUsers(list);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError(errorText(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, errorText]);

  async function refresh() {
    setRefreshing(true);
    try {
      const [, list] = await Promise.all([loadStats(), getAdminUsers(search)]);
      setUsers(list);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setRefreshing(false);
    }
  }

  // Ask "are you sure?" first: a ban logs the user out at once.
  function confirmChange(target: AdminUser, change: Change, messageKey: TKey) {
    Alert.alert(t("users.confirmTitle"), t(messageKey, { name: target.name }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.confirm"), style: "destructive", onPress: () => applyChange(target, change) },
    ]);
  }

  async function applyChange(target: AdminUser, change: Change) {
    setBusyId(target.id);
    try {
      const updated = await updateAdminUser(target.id, change);
      // Replace only this row; keep today's count, which PATCH doesn't send.
      // layoutTransition(): the badge and buttons that change fade instead of jumping.
      layoutTransition();
      setUsers((list) => list.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)));
      loadStats(); // the banned count may have changed
    } catch (e) {
      Alert.alert(t("common.genericError"), errorText(e));
    } finally {
      setBusyId(null);
    }
  }

  function renderUser({ item, index }: { item: AdminUser; index: number }) {
    const isMe = item.id === me?.id;
    const banned = item.status === "BANNED";
    const admin = item.role === "ADMIN";
    const busy = busyId === item.id;

    return (
      <Animated.View style={[styles.row, banned && styles.rowBanned, stagger(index)]}>
        <View style={styles.rowTop}>
          <View style={styles.rowInfo}>
            <Text style={styles.name} numberOfLines={1}>
              {item.name} {isMe && <Text style={styles.you}>({t("users.you")})</Text>}
            </Text>
            <Text style={styles.email} numberOfLines={1}>
              {item.email}
            </Text>
          </View>
          {/* key = the value: a new value is a new badge, so the layout transition
              fades the old one out and the new one in (a color cross-fade) */}
          <View style={styles.badges}>
            <Badge key={item.role} text={t(admin ? "users.badgeADMIN" : "users.badgeUSER")} color={admin ? colors.warning : colors.muted} styles={styles} />
            <Badge key={item.status} text={t(banned ? "users.statusBANNED" : "users.statusACTIVE")} color={banned ? colors.error : colors.success} styles={styles} />
          </View>
        </View>

        <Text style={styles.meta}>{t("users.aiToday", { n: item.aiRequestsToday ?? 0 })}</Text>

        {/* No buttons on your own row: the server refuses it anyway */}
        {!isMe && (
          <View style={styles.actions}>
            <SmallButton
              label={t(banned ? "users.unban" : "users.ban")}
              color={banned ? colors.accent : colors.error}
              disabled={busy}
              styles={styles}
              onPress={() =>
                confirmChange(item, { status: banned ? "ACTIVE" : "BANNED" }, banned ? "users.confirmUnban" : "users.confirmBan")
              }
            />
            <SmallButton
              label={t(admin ? "users.makeUser" : "users.makeAdmin")}
              color={colors.accent}
              disabled={busy}
              styles={styles}
              onPress={() =>
                confirmChange(item, { role: admin ? "USER" : "ADMIN" }, admin ? "users.confirmMakeUser" : "users.confirmMakeAdmin")
              }
            />
          </View>
        )}
      </Animated.View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Stats and search stay outside the list, so the search box keeps the keyboard */}
      {stats && (
        <View style={styles.stats}>
          <StatCard label={t("users.statUsers")} value={stats.totalUsers} styles={styles} />
          <StatCard label={t("users.statActive")} value={stats.activeUsers} styles={styles} />
          <StatCard label={t("users.statBanned")} value={stats.bannedUsers} styles={styles} />
          <StatCard label={t("users.statAiToday")} value={stats.aiRequestsToday} styles={styles} />
          <StatCard label={t("users.statScenarios")} value={stats.scenarios} styles={styles} />
          <StatCard label={t("users.statCourses")} value={stats.officialCourses} styles={styles} />
          {/* Learn: lessons passed since 00:00 UTC, XP of all learners, streaks still alive */}
          <StatCard label={t("users.statLessonsToday")} value={stats.lessonsPassedToday} styles={styles} />
          <StatCard label={t("users.statXp")} value={stats.totalXp} styles={styles} />
          <StatCard label={t("users.statStreaks")} value={stats.activeStreaks} styles={styles} />
        </View>
      )}

      <TextInput
        style={styles.search}
        value={search}
        onChangeText={setSearch}
        placeholder={t("users.search")}
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        clearButtonMode="while-editing"
      />

      {loading ? (
        <CenterMessage loading />
      ) : (
        <FlatList
          data={users}
          keyExtractor={(u) => String(u.id)}
          renderItem={renderUser}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} colors={[colors.accent]} />}
          ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : undefined}
          ListEmptyComponent={error ? undefined : <Text style={styles.empty}>{t("users.empty")}</Text>}
          keyboardShouldPersistTaps="handled"
        />
      )}
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

// One number of the dashboard. It counts up to its value (and glides to a new one on refresh).
function StatCard({ label, value, styles }: { label: string; value: number; styles: Styles }) {
  const shown = useCountUp(value);
  return (
    <View style={styles.statCard}>
      <Text style={styles.statValue}>{shown}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function Badge({ text, color, styles }: { text: string; color: string; styles: Styles }) {
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <Text style={[styles.badgeText, { color }]}>{text}</Text>
    </View>
  );
}

function SmallButton(props: { label: string; color: string; disabled: boolean; onPress: () => void; styles: Styles }) {
  const { label, color, disabled, onPress, styles } = props;
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      style={[styles.smallButton, { borderColor: color }, disabled && styles.dimmed]}
    >
      <Text style={[styles.smallButtonText, { color }]}>{label}</Text>
    </PressableScale>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    stats: { flexDirection: "row", flexWrap: "wrap", gap: 8, padding: 12, paddingBottom: 0 },
    statCard: {
      flexGrow: 1,
      flexBasis: "30%", // 3 cards per row
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingVertical: 10,
      alignItems: "center",
    },
    statValue: { color: c.accent, fontSize: 22, fontWeight: "700" },
    statLabel: { color: c.muted, fontSize: 12 },
    search: {
      margin: 12,
      color: c.text,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      fontSize: 16,
    },
    list: { paddingHorizontal: 12, paddingBottom: 24, gap: 10, flexGrow: 1 },
    row: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 12, gap: 8 },
    rowBanned: { borderColor: c.error },
    rowTop: { flexDirection: "row", gap: 8 },
    rowInfo: { flex: 1 },
    name: { color: c.text, fontSize: 16, fontWeight: "600" },
    you: { color: c.muted, fontWeight: "400" },
    email: { color: c.muted, fontSize: 14 },
    badges: { alignItems: "flex-end", gap: 4 },
    badge: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
    badgeText: { fontSize: 12, fontWeight: "600" },
    meta: { color: c.muted, fontSize: 13 },
    actions: { flexDirection: "row", gap: 8 },
    smallButton: { flex: 1, borderWidth: 1, borderRadius: 10, paddingVertical: 8, alignItems: "center" },
    smallButtonText: { fontWeight: "600" },
    dimmed: { opacity: 0.5 },
    error: { color: c.error, marginBottom: 8 },
    empty: { color: c.muted, textAlign: "center", marginTop: 40 },
  });
