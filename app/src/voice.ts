// Voice: reading answers aloud (expo-speech) and the mic button (expo-audio + POST /transcribe).
import { useState } from "react";
import { Platform } from "react-native";
import * as Speech from "expo-speech";
import {
  RecordingOptions,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import { File } from "expo-file-system";
import { transcribe } from "./api";
import { splitCorrections } from "./components/MessageBubble";
import { t } from "./i18n";

// ─────────────── Read aloud ───────────────

// "EN" / "en" -> "en-US", "FR" / "fr" -> "fr-FR" (the voice the phone should use)
export function speechLanguage(language: string) {
  return language.toLowerCase() === "fr" ? "fr-FR" : "en-US";
}

// Reads a text aloud. Correction lines ("✏️ said → corrected") are skipped: they mix
// two languages and are meant to be read with the eyes. onEnd runs when the voice
// finishes, is stopped, or fails, so the speaker button can go back to normal.
// rate: 1 = normal speed, 0.6 = slower (the "Slower" button of listening exercises).
export function speak(text: string, language: string, onEnd: () => void, rate = 1) {
  Speech.stop(); // only one voice at a time
  Speech.speak(splitCorrections(text).body, {
    language: speechLanguage(language),
    rate,
    onDone: onEnd,
    onStopped: onEnd,
    onError: onEnd,
  });
}

export function stopSpeaking() {
  Speech.stop();
}

// ─────────────── Mic: record, then transcribe on the server ───────────────

// Mono, 16 kHz, 64 kbit/s: plenty for a voice, and small files (~8 KB per second).
// Android records raw AAC ("ADTS"), a format Gemini reads directly (audio/aac).
// iOS keeps the preset's .m4a (audio/mp4).
const RECORDING_OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 64000,
  android: { extension: ".aac", outputFormat: "aac_adts", audioEncoder: "aac" },
};
const AUDIO_MIME_TYPE = Platform.OS === "android" ? "audio/aac" : "audio/mp4";

export type MicState = "idle" | "recording" | "transcribing";

// The mic button's logic. Tap once: start recording. Tap again: stop, send the
// recording to /transcribe, and give the text to onText (it goes in the input box).
export function useVoiceInput(onText: (text: string) => void, onError: (message: string) => void) {
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const [state, setState] = useState<MicState>("idle");

  async function start() {
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) return onError(t("voice.micDenied"));
      Speech.stop(); // don't record Andona's own voice
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setState("recording");
    } catch {
      onError(t("voice.micFailed"));
    }
  }

  async function stop() {
    setState("transcribing");
    try {
      await recorder.stop();
      // Back to normal playback, so read-aloud uses the loudspeaker again
      await setAudioModeAsync({ allowsRecording: false });
      if (!recorder.uri) throw new Error(t("voice.micFailed"));

      // The recording is a file on the phone: read it as base64 text for the JSON body
      const file = new File(recorder.uri);
      const audio = await file.base64();
      try {
        file.delete(); // the server gets a copy; don't fill the phone's cache
      } catch {
        // not important: the system cleans the cache folder anyway
      }

      onText(await transcribe(audio, AUDIO_MIME_TYPE));
    } catch (e) {
      // No speech heard, server off, daily limit...: the user can still type
      onError(e instanceof Error ? e.message : t("voice.micFailed"));
    } finally {
      setState("idle");
    }
  }

  return { state, toggle: state === "recording" ? stop : start };
}
