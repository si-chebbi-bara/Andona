import { useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAuth } from "../auth/AuthContext";
import { Button, Field } from "../components/ui";
import { useI18n } from "../i18n";
import type { AuthStackParamList } from "../navigation/types";
import { Colors, useTheme } from "../theme";
import { EMAIL_PATTERN } from "./LoginScreen";

type Props = NativeStackScreenProps<AuthStackParamList, "Register">;

const MIN_PASSWORD_LENGTH = 8; // same rule as the server

export default function RegisterScreen({ navigation }: Props) {
  const { register } = useAuth();
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRegister() {
    // The same checks as the server, so the user gets the message right away
    if (!name.trim()) return setError(t("validation.nameRequired"));
    if (!EMAIL_PATTERN.test(email.trim())) return setError(t("validation.emailInvalid"));
    if (password.length < MIN_PASSWORD_LENGTH) return setError(t("validation.passwordShort"));

    setError(null);
    setLoading(true);
    try {
      // The new account is logged in at once: the navigator switches to the tabs
      await register(name.trim(), email.trim(), password);
    } catch (e) {
      // Email already used, too many sign-ups, server off...
      setError(e instanceof Error ? e.message : t("common.genericError"));
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{t("register.title")}</Text>
        <Text style={styles.subtitle}>{t("register.subtitle")}</Text>

        <View style={styles.form}>
          <Field label={t("register.name")} value={name} onChangeText={setName} autoComplete="name" />
          <Field
            label={t("login.email")}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
          />
          <Field
            label={t("login.password")}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            onSubmitEditing={handleRegister}
          />

          {error && <Text style={styles.error}>{error}</Text>}

          <Button title={t("register.submit")} onPress={handleRegister} loading={loading} />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.muted}>{t("register.haveAccount")} </Text>
          <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
            <Text style={styles.link}>{t("register.toLogin")}</Text>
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
    title: { color: c.text, fontSize: 28, fontWeight: "700", textAlign: "center" },
    subtitle: { color: c.muted, fontSize: 15, textAlign: "center", marginBottom: 16 },
    form: { gap: 14, marginTop: 8 },
    error: { color: c.error },
    switchRow: { flexDirection: "row", justifyContent: "center", marginTop: 20 },
    muted: { color: c.muted },
    link: { color: c.accent, fontWeight: "600" },
  });
