import { useMemo } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { ChatMessage } from "../api";
import { useI18n } from "../i18n";
import { usePulse, useSlideUp } from "../motion";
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

type Props = {
  message: Bubble;
  speaking?: boolean; // this bubble is being read aloud right now
  onSpeak?: () => void; // tap on the speaker: read aloud, or stop
  animate?: boolean; // slide in when it first appears (the newest message only)
};

export default function MessageBubble({ message, speaking, onSpeak, animate }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const slide = useSlideUp(); // plays once, when this bubble is first drawn
  const speakerPulse = usePulse(!!speaking, 1.2); // the speaker "breathes" while reading aloud

  if (message.role === "user") {
    return (
      <Animated.View style={[styles.bubble, styles.userBubble, animate && slide]}>
        <Text style={styles.userText}>{message.content}</Text>
      </Animated.View>
    );
  }

  const { body, corrections } = splitCorrections(message.content);
  return (
    <Animated.View style={[styles.bubble, styles.aiBubble, animate && slide]}>
      {body.length > 0 && <Text style={styles.aiText}>{body}</Text>}

      {/* Corrections get their own yellow box, so the learner sees them at once */}
      {corrections.map((line, i) => (
        <View key={i} style={styles.correction}>
          <Text style={styles.correctionText}>{line}</Text>
        </View>
      ))}

      <View style={styles.footer}>
        {onSpeak && (
          <Pressable onPress={onSpeak} hitSlop={10} accessibilityLabel={t(speaking ? "voice.stop" : "voice.readAloud")}>
            <Animated.View style={speakerPulse}>
              <Ionicons name={speaking ? "stop-circle" : "volume-high-outline"} size={20} color={colors.accent} />
            </Animated.View>
          </Pressable>
        )}
        {message.provider && (
          <Text style={styles.providerLabel}>
            {t("chat.answeredBy", { provider: PROVIDER_NAMES[message.provider] ?? message.provider })}
          </Text>
        )}
      </View>
    </Animated.View>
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
    footer: { flexDirection: "row", alignItems: "center", gap: 10 },
    providerLabel: { color: c.muted, fontSize: 12 },
  });
