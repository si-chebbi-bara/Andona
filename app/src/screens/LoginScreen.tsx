import { useMemo, useState } from "react";
import { Animated, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAuth } from "../auth/AuthContext";
import { Button, Field } from "../components/ui";
import { useI18n } from "../i18n";
import { usePopIn, useShake, useStagger } from "../motion";
import type { AuthStackParamList } from "../navigation/types";
import { Colors, useTheme } from "../theme";

type Props = NativeStackScreenProps<AuthStackParamList, "Login">;

// Same rule as the server (routes/auth.js): "something@something.something"
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginScreen({ navigation }: Props) {
  const { login, notice, clearNotice } = useAuth();
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Animations: the logo pops in, the 2 fields and the button slide up one after
  // another, and the form shakes when the login fails (all skipped with reduced motion)
  const logoPop = usePopIn();
  const stagger = useStagger(3);
  const shake = useShake();

  function fail(message: string) {
    setError(message);
    shake.shake();
  }

  async function handleLogin() {
    // Check on the phone first: no need to call the server for an obvious mistake
    if (!EMAIL_PATTERN.test(email.trim())) return fail(t("validation.emailInvalid"));
    if (!password) return fail(t("validation.passwordRequired"));

    setError(null);
    clearNotice();
    setLoading(true);
    try {
      // On success AuthContext sets the user and the navigator switches to the tabs
      await login(email.trim(), password);
    } catch (e) {
      // Wrong password, banned account, server off...: the message comes from api.ts
      fail(e instanceof Error ? e.message : t("common.genericError"));
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* One require, three files: the phone picks logo.png, logo@2x.png or logo@3x.png
            from its screen density (a "resolution qualifier"). The tag in the corner shows which. */}
        <Animated.Image source={require("../../assets/images/logo.png")} style={[styles.logo, logoPop]} />
        <Text style={styles.title}>{t("login.title")}</Text>
        <Text style={styles.subtitle}>{t("login.subtitle")}</Text>

        {/* Why the last session ended (banned, expired) */}
        {notice && <Text style={styles.notice}>{notice}</Text>}

        <Animated.View style={[styles.form, shake.style]}>
          <Animated.View style={stagger(0)}>
            <Field
              icon="mail-outline"
              label={t("login.email")}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
            />
          </Animated.View>
          <Animated.View style={stagger(1)}>
            <Field
              icon="lock-closed-outline"
              label={t("login.password")}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="password"
              onSubmitEditing={handleLogin}
            />
          </Animated.View>

          {error && <Text style={styles.error}>{error}</Text>}

          <Animated.View style={stagger(2)}>
            <Button title={t("login.submit")} onPress={handleLogin} loading={loading} haptic icon="log-in-outline" />
          </Animated.View>
        </Animated.View>

        <View style={styles.switchRow}>
          <Text style={styles.muted}>{t("login.noAccount")} </Text>
          <Pressable onPress={() => navigation.navigate("Register")} hitSlop={8}>
            <Text style={styles.link}>{t("login.toRegister")}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    content: { flexGrow: 1, justifyContent: "center", padding: 24, gap: 8 },
    logo: { width: 96, height: 96, alignSelf: "center", marginBottom: 12 },
    title: { color: c.text, fontSize: 28, fontWeight: "700", textAlign: "center" },
    subtitle: { color: c.muted, fontSize: 15, textAlign: "center", marginBottom: 16 },
    notice: {
      color: c.error,
      borderWidth: 1,
      borderColor: c.error,
      borderRadius: 12,
      padding: 12,
      textAlign: "center",
    },
    form: { gap: 14, marginTop: 8 },
    error: { color: c.error },
    switchRow: { flexDirection: "row", justifyContent: "center", marginTop: 20 },
    muted: { color: c.muted },
    link: { color: c.accent, fontWeight: "600" },
  });
