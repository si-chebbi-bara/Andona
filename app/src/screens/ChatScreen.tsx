import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useHeaderHeight } from "@react-navigation/elements";
import { useAudioPlayer } from "expo-audio";
import { Scenario, sendChat } from "../api";
import MessageBubble, { Bubble } from "../components/MessageBubble";
import TypingDots from "../components/TypingDots";
import { CenterMessage, PressableScale } from "../components/ui";
import { useI18n } from "../i18n";
import { useHaptics, usePulse, useSlideUp } from "../motion";
import { usePreferences } from "../preferences";
import { Colors, useTheme } from "../theme";
import { speak, stopSpeaking, useVoiceInput } from "../voice";

// One chat screen for two uses:
//  - the Chat tab: a free conversation with Andona (no scenario)
//  - the Learn tab's "Practise with Andona" card: a role-play, when `scenario` is given (see LearnStack)
export default function ChatScreen({ scenario }: { scenario?: Scenario }) {
  // In a role-play the AI speaks first: its opening line is shown at once,
  // marked `local` because the server already has it in the coach prompt.
  const [messages, setMessages] = useState<Bubble[]>(() =>
    scenario ? [{ role: "assistant", content: scenario.openingLine, local: true }] : []
  );
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null); // bubble read aloud now
  const listRef = useRef<FlatList<Bubble>>(null);
  const headerHeight = useHeaderHeight(); // works in a stack and in the tabs
  const { t, language } = useI18n();
  const { prefs } = usePreferences();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const haptics = useHaptics();

  // A short sound when an answer arrives (an audio resource bundled in assets/sounds)
  const ping = useAudioPlayer(require("../../assets/sounds/reply.wav"));

  // Read aloud in the role-play's language, otherwise in the app's language
  const voiceLanguage = scenario?.language ?? language;

  // The mic: the text heard is added to the input box, so the user can fix it before sending
  const mic = useVoiceInput(
    (text) => setInput((current) => (current.trim() ? `${current.trim()} ${text}` : text)),
    setError
  );

  // The mic button breathes while it records, so the user sees it is listening
  const micPulse = usePulse(mic.state === "recording", 1.12);

  // Stop the voice when the screen closes (e.g. back from a role-play)
  useEffect(() => stopSpeaking, []);

  // Tap on a speaker: read that bubble, or stop if it is the one being read.
  function toggleSpeak(index: number, text: string) {
    if (speakingIndex === index) {
      stopSpeaking();
      setSpeakingIndex(null);
      return;
    }
    setSpeakingIndex(index);
    // When it ends, clear the icon, unless another bubble has started meanwhile
    speak(text, voiceLanguage, () => setSpeakingIndex((current) => (current === index ? null : current)));
  }

  async function handleSend() {
    const text = input.trim();
    if (!text || loading) return;

    haptics.light(); // a short vibration: the message is on its way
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
      // "Read answers aloud automatically" (Settings): the new bubble's index is history.length.
      // Otherwise play the ping, rewound first so it also plays the second time.
      if (prefs.autoRead) {
        toggleSpeak(history.length, reply);
      } else {
        ping.seekTo(0).then(() => ping.play()).catch(() => {});
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.genericError"));
    } finally {
      setLoading(false);
    }
  }

  const busy = loading || mic.state !== "idle";
  const canSend = input.trim().length > 0 && !busy;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={headerHeight}
    >
      <FlatList
        ref={listRef}
        data={messages}
        renderItem={({ item, index }) => (
          <MessageBubble
            message={item}
            // Only the newest bubble slides in: older ones redrawn while scrolling stay still
            animate={index === messages.length - 1}
            speaking={speakingIndex === index}
            onSpeak={item.role === "assistant" ? () => toggleSpeak(index, item.content) : undefined}
          />
        )}
        keyExtractor={(_, index) => String(index)}
        contentContainerStyle={styles.list}
        // Keep the newest message in view
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        ListEmptyComponent={<CenterMessage icon="chatbubbles-outline" text={t("chat.empty")} />}
        ListFooterComponent={loading ? <Thinking label={t("chat.thinking")} styles={styles} color={colors.accent} /> : undefined}
      />

      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.inputBar}>
        {/* Mic: tap to record, tap again to stop and turn the speech into text.
            The outer view pulses while recording; the button inside shrinks when pressed. */}
        <Animated.View style={micPulse}>
          <PressableScale
            style={[styles.micButton, mic.state === "recording" && styles.micRecording]}
            onPress={mic.toggle}
            disabled={loading || mic.state === "transcribing"}
            accessibilityLabel={t(mic.state === "recording" ? "voice.stopRecording" : "voice.record")}
          >
            {mic.state === "transcribing" ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <Ionicons
                name={mic.state === "recording" ? "stop" : "mic-outline"}
                size={22}
                color={mic.state === "recording" ? colors.onAccent : colors.accent}
              />
            )}
          </PressableScale>
        </Animated.View>

        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder={t(
            mic.state === "recording" ? "voice.listening" : mic.state === "transcribing" ? "voice.transcribing" : "chat.placeholder"
          )}
          placeholderTextColor={mic.state === "recording" ? colors.error : colors.muted}
          editable={mic.state === "idle"}
          multiline
        />
        {/* Send: an icon-only button, so screen readers get its name from accessibilityLabel */}
        <PressableScale
          style={[styles.sendButton, !canSend && styles.sendDisabled]}
          onPress={handleSend}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel={t("chat.send")}
        >
          <Ionicons name="send" size={20} color={colors.onAccent} />
        </PressableScale>
      </View>
    </KeyboardAvoidingView>
  );
}

// The "Andona is thinking" bubble under the messages: three hopping dots.
// It slides in like a message; screen readers read its label.
function Thinking({ label, styles, color }: { label: string; styles: Styles; color: string }) {
  const slide = useSlideUp();
  return (
    <Animated.View style={[styles.thinking, slide]} accessible accessibilityLabel={label}>
      <TypingDots color={color} />
    </Animated.View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    list: { padding: 16, gap: 10, flexGrow: 1 },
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
    micButton: {
      width: 42,
      height: 42,
      borderRadius: 21,
      borderWidth: 1,
      borderColor: c.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    micRecording: { backgroundColor: c.error, borderColor: c.error },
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
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: c.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    sendDisabled: { opacity: 0.4 },
  });
