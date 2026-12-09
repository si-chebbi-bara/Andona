import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { ChatMessage } from "../api";
import { useI18n } from "../i18n";
import { Colors, useTheme } from "../theme";

// A message on screen: the text, which AI answered (AI replies only), and
// `local` for the coach's opening line, which is shown but never sent to the server.
export type Bubble = ChatMessage & { provider?: string; local?: boolean };

const PROVIDER_NAMES: Record<string, string> = { gemini: "Gemini", ollama: "Ollama" };

// The coach ends a reply with "✏️ said → corrected (why)" when the learner made a mistake.
// Splits a reply into its normal text and its correction lines.
export function splitCorrections(text: string) {
  const lines = text.split("\n");
  const isCorrection = (line: string) => line.trim().startsWith("✏");
  return {
    body: lines.filter((l) => !isCorrection(l)).join("\n").trim(),
    corrections: lines.filter(isCorrection).map((l) => l.trim()),
  };
}

export default function MessageBubble({ message }: { message: Bubble }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  if (message.role === "user") {
    return (
      <View style={[styles.bubble, styles.userBubble]}>
        <Text style={styles.userText}>{message.content}</Text>
      </View>
    );
  }

  const { body, corrections } = splitCorrections(message.content);
  return (
    <View style={[styles.bubble, styles.aiBubble]}>
      {body.length > 0 && <Text style={styles.aiText}>{body}</Text>}

      {/* Corrections get their own yellow box, so the learner sees them at once */}
      {corrections.map((line, i) => (
        <View key={i} style={styles.correction}>
          <Text style={styles.correctionText}>{line}</Text>
        </View>
      ))}

      {message.provider && (
        <Text style={styles.providerLabel}>
          {t("chat.answeredBy", { provider: PROVIDER_NAMES[message.provider] ?? message.provider })}
        </Text>
      )}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    bubble: { maxWidth: "85%", padding: 12, borderRadius: 16, gap: 8 },
    userBubble: { alignSelf: "flex-end", backgroundColor: c.accent },
    aiBubble: { alignSelf: "flex-start", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
    userText: { color: c.onAccent, fontSize: 16 },
    aiText: { color: c.text, fontSize: 16 },
    correction: {
      borderLeftWidth: 3,
      borderColor: c.warning,
      backgroundColor: c.background,
      borderRadius: 8,
      paddingVertical: 6,
      paddingHorizontal: 10,
    },
    correctionText: { color: c.warning, fontSize: 14 },
    providerLabel: { color: c.muted, fontSize: 12 },
  });
