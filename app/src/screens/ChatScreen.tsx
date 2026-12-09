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
import { ChatMessage, sendChat } from "../api";
import { useI18n } from "../i18n";
import { Colors, useTheme } from "../theme";

// A message on screen: the text plus which AI answered (only for AI replies)
type Bubble = ChatMessage & { provider?: string };

const PROVIDER_NAMES: Record<string, string> = { gemini: "Gemini", ollama: "Ollama" };

export default function ChatScreen() {
  const [messages, setMessages] = useState<Bubble[]>([]);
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
      // Send only role + content: the server doesn't need our provider labels
      const { reply, provider } = await sendChat(history.map(({ role, content }) => ({ role, content })));
      setMessages([...history, { role: "assistant", content: reply, provider }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.genericError"));
    } finally {
      setLoading(false);
    }
  }

  function renderBubble({ item }: { item: Bubble }) {
    const isUser = item.role === "user";
    return (
      <View style={[styles.bubble, isUser ? styles.userBubble : styles.aiBubble]}>
        <Text style={isUser ? styles.userText : styles.aiText}>{item.content}</Text>
        {item.provider && (
          <Text style={styles.providerLabel}>
            {t("chat.answeredBy", { provider: PROVIDER_NAMES[item.provider] ?? item.provider })}
          </Text>
        )}
      </View>
    );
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
        renderItem={renderBubble}
        keyExtractor={(_, index) => String(index)}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>{t("chat.empty")}</Text>}
        ListFooterComponent={
          loading ? (
            <View style={[styles.bubble, styles.aiBubble, styles.thinking]}>
              <ActivityIndicator size="small" color={colors.accent} />
              <Text style={styles.aiText}>{t("chat.thinking")}</Text>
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
    bubble: { maxWidth: "80%", padding: 12, borderRadius: 16 },
    userBubble: { alignSelf: "flex-end", backgroundColor: c.accent },
    aiBubble: {
      alignSelf: "flex-start",
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
    },
    userText: { color: c.onAccent, fontSize: 16 },
    aiText: { color: c.text, fontSize: 16 },
    providerLabel: { color: c.muted, fontSize: 12, marginTop: 6 },
    thinking: { flexDirection: "row", alignItems: "center", gap: 8 },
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
