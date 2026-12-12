// Small building blocks shared by several screens, so forms and buttons look the same everywhere.
import { ReactNode, useMemo } from "react";
import {
  ActivityIndicator,
  Animated,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFloat, useHaptics, usePressScale, useSlideUp } from "../motion";
import { Colors, useTheme } from "../theme";

export type IconName = keyof typeof Ionicons.glyphMap;

// A Pressable whose style can hold animated values (Animated.Value), like an Animated.View
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// Wraps content that fades in and slides up once, when it first appears
// (a screen's content, a new exercise, a form). `delay` in ms, to show parts one after another.
export function SlideIn({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const slide = useSlideUp(delay);
  return <Animated.View style={[style, slide]}>{children}</Animated.View>;
}

// A Pressable that shrinks a little while pressed (see usePressScale in motion.ts).
// Used for cards, list items and chips; the layout is the same as a plain Pressable.
export function PressableScale({
  style,
  onPressIn,
  onPressOut,
  ...props
}: Omit<PressableProps, "style"> & { style?: StyleProp<ViewStyle> }) {
  const press = usePressScale();
  return (
    <AnimatedPressable
      {...props}
      onPressIn={(event) => {
        press.onPressIn();
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        press.onPressOut();
        onPressOut?.(event);
      }}
      style={[style, press.style]}
    />
  );
}

// A label above a text input. Every TextInput prop (value, onChangeText...) is passed through.
export function Field({ label, ...inputProps }: { label: string } & TextInputProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} placeholderTextColor={colors.muted} {...inputProps} />
    </View>
  );
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  loading?: boolean; // shows a spinner and blocks double taps
  disabled?: boolean;
  variant?: "primary" | "danger" | "outline";
  style?: ViewStyle;
  haptic?: boolean; // a short vibration on press, for important actions (log in, check)
};

// A full-width button. While `loading` it shows a spinner instead of its title.
// Pressing it shrinks it a little (PressableScale).
export function Button({ title, onPress, loading, disabled, variant = "primary", style, haptic }: ButtonProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const haptics = useHaptics();
  const off = disabled || loading;
  const textColor = variant === "primary" ? colors.onAccent : variant === "danger" ? colors.error : colors.accent;

  return (
    <PressableScale
      onPress={() => {
        if (haptic) haptics.light();
        onPress();
      }}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={[
        styles.button,
        variant === "primary" ? styles.primary : variant === "danger" ? styles.danger : styles.outline,
        off && styles.dimmed,
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={textColor} /> : <Text style={[styles.buttonText, { color: textColor }]}>{title}</Text>}
    </PressableScale>
  );
}

// A message in the middle of the screen, for loading, empty and error states.
// With `loading` it shows a spinner; with `onRetry` it adds a "Try again" button.
// Empty and error messages get a big icon that floats gently (useFloat).
export function CenterMessage({
  text,
  loading,
  error,
  onRetry,
  retryLabel,
  icon,
}: {
  text?: string;
  loading?: boolean;
  error?: boolean; // red text
  onRetry?: () => void;
  retryLabel?: string;
  icon?: IconName; // default: a warning for errors, an empty tray otherwise
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const float = useFloat();
  const shownIcon = icon ?? (error ? "alert-circle-outline" : "file-tray-outline");
  return (
    <View style={styles.center}>
      {loading && <ActivityIndicator size="large" color={colors.accent} />}
      {!loading && !!text && (
        <Animated.View style={float}>
          {/* Decoration: the text below says the same, so screen readers skip the icon */}
          <Ionicons name={shownIcon} size={56} color={error ? colors.error : colors.muted} accessible={false} />
        </Animated.View>
      )}
      {!!text && <Text style={[styles.centerText, error && { color: colors.error }]}>{text}</Text>}
      {onRetry && retryLabel && <Button title={retryLabel} onPress={onRetry} variant="outline" style={styles.retry} />}
    </View>
  );
}

// A row of chips where exactly one is selected (EN / FR, A1 ... C2, System / Dark / Light).
// <T extends string>: the value can be any set of strings, e.g. "EN" | "FR".
export function Choice<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.choiceRow}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <PressableScale
            key={option.value}
            onPress={() => onChange(option.value)}
            style={[styles.chip, selected && styles.chipSelected]}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
          >
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{option.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

// Styles depend on the colors, so they are built from the current palette.
const makeStyles = (c: Colors) =>
  StyleSheet.create({
    field: { gap: 6 },
    label: { color: c.muted, fontSize: 14 },
    input: {
      color: c.text,
      backgroundColor: c.surface,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 16,
    },
    button: {
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: "center",
      justifyContent: "center",
      minHeight: 50,
    },
    primary: { backgroundColor: c.accent },
    danger: { borderWidth: 1, borderColor: c.error },
    outline: { borderWidth: 1, borderColor: c.accent },
    dimmed: { opacity: 0.6 },
    buttonText: { fontSize: 16, fontWeight: "600" },
    center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 16 },
    centerText: { color: c.muted, fontSize: 16, textAlign: "center" },
    retry: { alignSelf: "stretch" },
    choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    chipSelected: { backgroundColor: c.accent, borderColor: c.accent },
    chipText: { color: c.text, fontSize: 14 },
    chipTextSelected: { color: c.onAccent, fontWeight: "600" },
  });
