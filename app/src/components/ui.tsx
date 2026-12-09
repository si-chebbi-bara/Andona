// Small building blocks shared by several screens, so forms and buttons look the same everywhere.
import { useMemo } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from "react-native";
import { Colors, useTheme } from "../theme";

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
};

// A full-width button. While `loading` it shows a spinner instead of its title.
export function Button({ title, onPress, loading, disabled, variant = "primary", style }: ButtonProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const off = disabled || loading;
  const textColor = variant === "primary" ? colors.onAccent : variant === "danger" ? colors.error : colors.accent;

  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [
        styles.button,
        variant === "primary" ? styles.primary : variant === "danger" ? styles.danger : styles.outline,
        (pressed || off) && styles.dimmed,
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={textColor} /> : <Text style={[styles.buttonText, { color: textColor }]}>{title}</Text>}
    </Pressable>
  );
}

// A message in the middle of the screen, for loading, empty and error states.
// With `loading` it shows a spinner; with `onRetry` it adds a "Try again" button.
export function CenterMessage({
  text,
  loading,
  error,
  onRetry,
  retryLabel,
}: {
  text?: string;
  loading?: boolean;
  error?: boolean; // red text
  onRetry?: () => void;
  retryLabel?: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.center}>
      {loading && <ActivityIndicator size="large" color={colors.accent} />}
      {text && <Text style={[styles.centerText, error && { color: colors.error }]}>{text}</Text>}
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
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            style={[styles.chip, selected && styles.chipSelected]}
          >
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{option.label}</Text>
          </Pressable>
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
