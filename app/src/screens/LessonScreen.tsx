import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useHeaderHeight } from "@react-navigation/elements";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAudioPlayer } from "expo-audio";
import { answerExercise, AnswerResult, LessonStart, startLesson } from "../api";
import { Button, CenterMessage } from "../components/ui";
import { TKey, useI18n } from "../i18n";
import type { LearnStackParamList } from "../navigation/types";
import { Colors, useTheme } from "../theme";
import { speak, stopSpeaking, useVoiceInput } from "../voice";

type Props = NativeStackScreenProps<LearnStackParamList, "Lesson">;
type Player = ReturnType<typeof useAudioPlayer>;

const MAX_HEARTS = 3;

// Learn, step 2: one exercise at a time. "Check" sends the answer to the server, which says
// if it is right (the app never knows the answer before) and how many hearts are left.
export default function LessonScreen({ route, navigation }: Props) {
  const { lessonId, title } = route.params;
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const headerHeight = useHeaderHeight();

  const [lesson, setLesson] = useState<LessonStart | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0); // +1 = start again (the retry button)
  const [index, setIndex] = useState(0); // the exercise on screen
  const [hearts, setHearts] = useState(MAX_HEARTS);
  const [input, setInput] = useState(""); // typed (or transcribed) answer
  const [choice, setChoice] = useState<string | null>(null); // multiple choice answer
  const [hintShown, setHintShown] = useState(false);
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<AnswerResult | null>(null); // the server's verdict
  const [error, setError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const shake = useRef(new Animated.Value(0)).current; // hearts animation, -1 .. 1

  // Our own short sounds (assets/sounds), played after each check
  const correctSound = useAudioPlayer(require("../../assets/sounds/correct.wav"));
  const wrongSound = useAudioPlayer(require("../../assets/sounds/wrong.wav"));

  // SPEAK exercises: the transcript of the mic lands in the answer box (it can be corrected)
  const mic = useVoiceInput((text) => setInput(text), setError);

  // Start a new attempt (3 hearts). `active` ignores an answer that arrives after leaving.
  useEffect(() => {
    let active = true;
    setLesson(null);
    setLoadError(null);
    startLesson(lessonId)
      .then((data) => {
        if (!active) return;
        setLesson(data);
        setHearts(data.heartsLeft);
        setIndex(0);
      })
      .catch((e) => active && setLoadError(e instanceof Error ? e.message : t("common.genericError")));
    return () => {
      active = false;
    };
  }, [lessonId, reloadKey, t]);

  // Stop the voice when the screen closes
  useEffect(() => stopSpeaking, []);

  const exercise = lesson?.exercises[index];
  const lessonLanguage = lesson?.lesson.language ?? "EN";

  // A listening exercise reads its sentence as soon as it appears
  useEffect(() => {
    if (exercise?.type !== "LISTEN_TYPE") return;
    setSpeaking(true);
    speak(exercise.prompt, lessonLanguage, () => setSpeaking(false));
  }, [exercise, lessonLanguage]);

  function play(text: string, rate = 1) {
    setSpeaking(true);
    speak(text, lessonLanguage, () => setSpeaking(false), rate);
  }

  function playSound(player: Player) {
    player.seekTo(0).then(() => player.play()).catch(() => {}); // rewind, so it plays every time
  }

  // A small shake of the hearts when one is lost
  function shakeHearts() {
    shake.setValue(0);
    Animated.sequence([
      Animated.timing(shake, { toValue: 1, duration: 60, useNativeDriver: true }),
      Animated.timing(shake, { toValue: -1, duration: 90, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 1, duration: 90, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  }

  const answer = exercise?.type === "MULTIPLE_CHOICE" ? choice : input.trim();
  const canCheck = !!answer && !checking && !feedback && mic.state === "idle";

  async function check() {
    if (!lesson || !exercise || !answer || !canCheck) return;
    stopSpeaking();
    setChecking(true);
    setError(null);
    try {
      const result = await answerExercise(lesson.attemptId, exercise.id, answer);
      setFeedback(result);
      if (result.heartsLeft < hearts) shakeHearts();
      setHearts(result.heartsLeft);
      playSound(result.correct ? correctSound : wrongSound);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.genericError")); // the learner can check again
    } finally {
      setChecking(false);
    }
  }

  // After the feedback: the next exercise, or the result screen when the server says it's over
  function next() {
    if (!feedback) return;
    if (feedback.finished && feedback.result) {
      navigation.replace("LessonResult", {
        lessonId,
        title,
        status: feedback.status === "PASSED" ? "PASSED" : "FAILED",
        result: feedback.result,
      });
      return;
    }
    setIndex((i) => i + 1);
    setInput("");
    setChoice(null);
    setHintShown(false);
    setFeedback(null);
    setError(null);
  }

  if (loadError) {
    return <CenterMessage text={loadError} error onRetry={() => setReloadKey((k) => k + 1)} retryLabel={t("common.retry")} />;
  }
  if (!lesson) return <CenterMessage loading text={t("lesson.loading")} />;
  if (!exercise) {
    // Only if an admin removed exercises during the lesson
    return <CenterMessage text={t("common.genericError")} error onRetry={() => navigation.goBack()} retryLabel={t("result.continue")} />;
  }

  const total = lesson.exercises.length;
  const done = index + (feedback ? 1 : 0);
  const instruction: TKey = {
    MULTIPLE_CHOICE: "lesson.pick" as const,
    TRANSLATE: lessonLanguage === "EN" ? ("lesson.translateEN" as const) : ("lesson.translateFR" as const),
    LISTEN_TYPE: "lesson.listen" as const,
    SPEAK: "lesson.speak" as const,
  }[exercise.type];
  const locked = !!feedback || checking; // no changes while checking or after the verdict

  const answerBox = (
    <TextInput
      style={styles.input}
      value={input}
      onChangeText={setInput}
      placeholder={t("lesson.typeHere")}
      placeholderTextColor={colors.muted}
      editable={!locked && mic.state === "idle"}
      // The phone must not "fix" the learner's words in another language
      autoCorrect={false}
      spellCheck={false}
      returnKeyType="done"
      onSubmitEditing={check}
    />
  );

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={headerHeight}
    >
      {/* Progress bar and hearts */}
      <View style={styles.topBar}>
        <View style={styles.track} accessibilityLabel={t("lesson.progress", { done, total })}>
          <View style={[styles.fill, { width: `${(done / total) * 100}%` }]} />
        </View>
        <Animated.View
          accessibilityLabel={t("lesson.hearts", { n: hearts })}
          style={[
            styles.hearts,
            {
              transform: [
                { translateX: shake.interpolate({ inputRange: [-1, 1], outputRange: [-6, 6] }) },
                { scale: shake.interpolate({ inputRange: [-1, 0, 1], outputRange: [1.15, 1, 1.15] }) },
              ],
            },
          ]}
        >
          {Array.from({ length: MAX_HEARTS }, (_, i) => (
            <Ionicons key={i} name={i < hearts ? "heart" : "heart-outline"} size={22} color={i < hearts ? colors.error : colors.muted} />
          ))}
        </Animated.View>
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.instruction}>{t(instruction)}</Text>

        {exercise.type === "MULTIPLE_CHOICE" && (
          <>
            <Text style={styles.prompt}>{exercise.prompt}</Text>
            <View style={styles.choices}>
              {(exercise.choices ?? []).map((option) => {
                const picked = choice === option;
                const right = feedback && option === feedback.correctAnswer;
                const wrongPick = feedback && picked && !feedback.correct;
                return (
                  <Pressable
                    key={option}
                    disabled={locked}
                    onPress={() => setChoice(option)}
                    style={[styles.choice, picked && styles.choicePicked, right && styles.choiceRight, wrongPick && styles.choiceWrong]}
                  >
                    <Text style={styles.choiceText}>{option}</Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}

        {exercise.type === "TRANSLATE" && (
          <>
            <View style={styles.card}>
              <Text style={styles.prompt}>{exercise.prompt}</Text>
            </View>
            {answerBox}
          </>
        )}

        {/* The sentence is NOT shown: the learner only hears it */}
        {exercise.type === "LISTEN_TYPE" && (
          <>
            <View style={styles.listenRow}>
              <Pressable
                style={[styles.bigSpeaker, speaking && styles.speakerOn]}
                onPress={() => play(exercise.prompt)}
                accessibilityLabel={t("lesson.play")}
              >
                <Ionicons name="volume-high" size={36} color={colors.onAccent} />
              </Pressable>
              <Pressable style={styles.slow} onPress={() => play(exercise.prompt, 0.6)}>
                <Text style={styles.slowText}>{t("lesson.playSlow")}</Text>
              </Pressable>
            </View>
            {answerBox}
          </>
        )}

        {exercise.type === "SPEAK" && (
          <>
            <View style={[styles.card, styles.speakCard]}>
              <Text style={[styles.prompt, styles.flex]}>{exercise.prompt}</Text>
              <Pressable onPress={() => play(exercise.prompt)} accessibilityLabel={t("lesson.play")}>
                <Ionicons name="volume-medium-outline" size={26} color={colors.accent} />
              </Pressable>
            </View>
            {/* Tap to record, tap again to stop: the server turns the voice into text */}
            <Pressable
              style={[styles.micButton, mic.state === "recording" && styles.micRecording]}
              onPress={mic.toggle}
              disabled={locked || mic.state === "transcribing"}
              accessibilityLabel={t(mic.state === "recording" ? "voice.stopRecording" : "voice.record")}
            >
              {mic.state === "transcribing" ? (
                <ActivityIndicator color={colors.accent} />
              ) : (
                <Ionicons
                  name={mic.state === "recording" ? "stop" : "mic"}
                  size={34}
                  color={mic.state === "recording" ? colors.onAccent : colors.accent}
                />
              )}
            </Pressable>
            <Text style={styles.micHint}>
              {t(mic.state === "recording" ? "voice.listening" : mic.state === "transcribing" ? "voice.transcribing" : "lesson.speakOrType")}
            </Text>
            {answerBox}
          </>
        )}

        {!!exercise.hint &&
          !feedback &&
          (hintShown ? (
            <Text style={styles.hint}>💡 {t("lesson.hint", { hint: exercise.hint })}</Text>
          ) : (
            <Pressable onPress={() => setHintShown(true)}>
              <Text style={styles.hintLink}>💡 {t("lesson.showHint")}</Text>
            </Pressable>
          ))}
      </ScrollView>

      {/* The server's verdict: green, or red with the right answer and the AI's comment */}
      {feedback && (
        <View style={[styles.feedback, feedback.correct ? styles.feedbackRight : styles.feedbackWrong]}>
          <Text style={[styles.feedbackTitle, { color: feedback.correct ? colors.success : colors.error }]}>
            {feedback.correct ? `✓ ${t("lesson.correct")}` : `✗ ${t("lesson.wrong")}`}
          </Text>
          {!feedback.correct && <Text style={styles.feedbackText}>{t("lesson.correctAnswer", { answer: feedback.correctAnswer })}</Text>}
          {!!feedback.feedback && <Text style={styles.feedbackText}>{feedback.feedback}</Text>}
        </View>
      )}
      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.footer}>
        {feedback ? (
          <Button title={t("lesson.continue")} onPress={next} />
        ) : (
          <Button title={t("lesson.check")} onPress={check} loading={checking} disabled={!canCheck} />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    flex: { flex: 1 },
    topBar: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 14 },
    track: { flex: 1, height: 12, borderRadius: 6, backgroundColor: c.border, overflow: "hidden" },
    fill: { height: "100%", borderRadius: 6, backgroundColor: c.success },
    hearts: { flexDirection: "row", gap: 2 },
    body: { padding: 16, gap: 14 },
    instruction: { color: c.muted, fontSize: 14, fontWeight: "600", textTransform: "uppercase" },
    prompt: { color: c.text, fontSize: 22, fontWeight: "600" },
    card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 16 },
    speakCard: { flexDirection: "row", alignItems: "center", gap: 12 },
    choices: { gap: 10 },
    choice: {
      backgroundColor: c.surface,
      borderWidth: 2,
      borderColor: c.border,
      borderRadius: 14,
      paddingVertical: 14,
      paddingHorizontal: 16,
    },
    choicePicked: { borderColor: c.accent },
    choiceRight: { borderColor: c.success, backgroundColor: `${c.success}22` },
    choiceWrong: { borderColor: c.error, backgroundColor: `${c.error}22` },
    choiceText: { color: c.text, fontSize: 17 },
    input: {
      color: c.text,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 18,
    },
    listenRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 16, paddingVertical: 8 },
    bigSpeaker: {
      width: 84,
      height: 84,
      borderRadius: 42,
      backgroundColor: c.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    speakerOn: { opacity: 0.7 },
    slow: { borderWidth: 1, borderColor: c.accent, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 },
    slowText: { color: c.accent, fontWeight: "600" },
    micButton: {
      alignSelf: "center",
      width: 84,
      height: 84,
      borderRadius: 42,
      borderWidth: 2,
      borderColor: c.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    micRecording: { backgroundColor: c.error, borderColor: c.error },
    micHint: { color: c.muted, fontSize: 13, textAlign: "center" },
    hint: { color: c.warning, fontSize: 14 },
    hintLink: { color: c.accent, fontSize: 14 },
    feedback: { marginHorizontal: 16, marginBottom: 8, padding: 14, borderRadius: 14, borderWidth: 1, gap: 4 },
    feedbackRight: { backgroundColor: `${c.success}22`, borderColor: c.success },
    feedbackWrong: { backgroundColor: `${c.error}22`, borderColor: c.error },
    feedbackTitle: { fontSize: 18, fontWeight: "700" },
    feedbackText: { color: c.text, fontSize: 15 },
    error: { color: c.error, paddingHorizontal: 16, paddingBottom: 8 },
    footer: { padding: 16, paddingTop: 8, borderTopWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  });
