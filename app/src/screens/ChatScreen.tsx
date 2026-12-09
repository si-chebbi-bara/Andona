import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useHeaderHeight } from "@react-navigation/elements";
import { Scenario, sendChat } from "../api";
import MessageBubble, { Bubble } from "../components/MessageBubble";
import { useI18n } from "../i18n";
import { Colors, useTheme } from "../theme";

// One chat screen for two uses:
//  - the Chat tab: a free conversation with Andona (no scenario)
//  - the Coach tab: a role-play, when `scenario` is given (see CoachStack)
export default function ChatScreen({ scenario }: { scenario?: Scenario }) {
  // In a role-play the AI speaks first: its opening line is shown at once,
  // marked `local` because the server already has it in the coach prompt.
  const [messages, setMessages] = useState<Bubble[]>(() =>
    scenario ? [{ role: "assistant", content: scenario.openingLine, local: true }] : []
  );
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headerHeight = useHeaderHeight(); // works in a stack and in the tabs
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  async function handleSend() {
    const text = input.trim();
    if (!text || loading) return;

    const userMessage: Bubble = { role: "user", content: text };
    const history = [...messages, userMessage];
    setMessages(history); // show the user's message right away
    setInput("");
    setError(null);
    setLoading(true);

    try {
      // Send only role + content (not our provider labels), and not the local opening line
      const toSend = history.filter((m) => !m.local).map(({ role, content }) => ({ role, content }));
      const { reply, provider } = await sendChat(toSend, scenario?.id);
      setMessages([...history, { role: "assistant", content: reply, provider }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.genericError"));
    } finally {
      setLoading(false);
    }
  }

  const canSend = input.trim().length > 0 && !loading;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={headerHeight}
    >
      <FlatList
        data={messages}
        renderItem={({ item }) => <MessageBubble message={item} />}
        keyExtractor={(_, index) => String(index)}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>{t("chat.empty")}</Text>}
        ListFooterComponent={
          loading ? (
            <View style={styles.thinking}>
              <ActivityIndicator size="small" color={colors.accent} />
              <Text style={styles.thinkingText}>{t("chat.thinking")}</Text>
            </View>
          ) : undefined
        }
      />

      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder={t("chat.placeholder")}
          placeholderTextColor={colors.muted}
          multiline
        />
        <Pressable style={[styles.sendButton, !canSend && styles.sendDisabled]} onPress={handleSend} disabled={!canSend}>
          <Text style={styles.sendText}>{t("chat.send")}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    list: { padding: 16, gap: 10, flexGrow: 1 },
    empty: { color: c.muted, textAlign: "center", marginTop: 40 },
    thinking: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      padding: 12,
      borderRadius: 16,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
    },
    thinkingText: { color: c.text, fontSize: 16 },
    error: { color: c.error, paddingHorizontal: 16, paddingVertical: 8 },
    inputBar: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 8,
      padding: 12,
      borderTopWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    input: {
      flex: 1,
      maxHeight: 120,
      color: c.text,
      backgroundColor: c.background,
      borderRadius: 20,
      paddingHorizontal: 16,
      paddingVertical: 10,
      fontSize: 16,
    },
    sendButton: {
      backgroundColor: c.accent,
      borderRadius: 20,
      paddingHorizontal: 18,
      paddingVertical: 10,
    },
    sendDisabled: { opacity: 0.4 },
    sendText: { color: c.onAccent, fontWeight: "600" },
  });
