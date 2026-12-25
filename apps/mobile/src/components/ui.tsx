import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
} from "react-native";
import { colors, fonts, radius } from "../lib/theme";
import type { Failure } from "../lib/use-load";

export function T({
  variant = "body",
  style,
  ...props
}: TextProps & { variant?: keyof typeof text }) {
  return (
    <Text
      accessibilityRole={
        variant === "h1" || variant === "h2" ? "header" : undefined
      }
      style={[text[variant], style]}
      {...props}
    />
  );
}

/** A scrolling page with pull-to-refresh. */
export function Screen({
  children,
  onRefresh,
}: {
  children: ReactNode;
  onRefresh?: () => void;
}) {
  return (
    <ScrollView
      contentContainerStyle={styles.screen}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={false} onRefresh={onRefresh} />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

export function Button({
  label,
  onPress,
  secondary,
  busy,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  busy?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.buttonSecondary,
        (pressed || busy) && styles.pressed,
      ]}
    >
      <Text
        style={[styles.buttonText, secondary && styles.buttonTextSecondary]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** A single-choice filter row; choosing the active chip clears it. */
export function Chips<V extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [V, string])[];
  value: V | undefined;
  onChange: (value: V | undefined) => void;
}) {
  if (!options.length) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityLabel={label}
    >
      {options.map(([key, name]) => {
        const selected = key === value;
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${name}`}
            accessibilityState={{ selected }}
            onPress={() => onChange(selected ? undefined : key)}
            style={[styles.chip, selected && styles.chipSelected]}
          >
            <Text
              style={[styles.chipText, selected && styles.chipTextSelected]}
            >
              {name}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Field({
  label,
  hint,
  error,
  ...props
}: TextInputProps & { label: string; hint?: string; error?: string }) {
  return (
    <View style={styles.gapSmall}>
      <T variant="label">{label}</T>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        placeholderTextColor={colors.secondary}
        style={[styles.input, error ? styles.inputError : null]}
        {...props}
      />
      {error ? (
        <T variant="small" style={styles.errorText}>
          {error}
        </T>
      ) : hint ? (
        <T variant="small">{hint}</T>
      ) : null}
    </View>
  );
}

/** A card; with `onPress` the whole card is one labelled link. */
export function Card({
  children,
  onPress,
  label,
}: {
  children: ReactNode;
  onPress?: () => void;
  label?: string;
}) {
  if (!onPress) return <View style={styles.card}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

export function Badges({ items, demo }: { items: string[]; demo?: boolean }) {
  return (
    <View style={styles.wrap}>
      {items.map((item) => (
        <Text key={item} style={styles.badge}>
          {item}
        </Text>
      ))}
      {demo ? (
        <Text style={[styles.badge, styles.badgeDemo]}>Demo data</Text>
      ) : null}
    </View>
  );
}

export function Fact({ name, value }: { name: string; value: string }) {
  return (
    <View
      accessible
      accessibilityLabel={`${name}: ${value}`}
      style={styles.fact}
    >
      <T variant="small">{name}</T>
      <T>{value}</T>
    </View>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      style={styles.state}
    >
      <ActivityIndicator color={colors.ink} />
      <T variant="small">{label}</T>
    </View>
  );
}

export function Empty({
  title,
  children,
}: {
  title: string;
  children: string;
}) {
  return (
    <View style={styles.state}>
      <T variant="h2">{title}</T>
      <T variant="muted" style={styles.center}>
        {children}
      </T>
    </View>
  );
}

export function ErrorView({
  failure,
  onRetry,
}: {
  failure: Failure;
  onRetry: () => void;
}) {
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.state, styles.errorBox]}
    >
      <T variant="h2">
        {failure.notFound ? "Not found" : "Something went wrong"}
      </T>
      <T variant="muted" style={styles.center}>
        {failure.message}
      </T>
      {failure.notFound ? null : (
        <Button label="Try again" onPress={onRetry} secondary />
      )}
    </View>
  );
}

const text = StyleSheet.create({
  h1: {
    fontFamily: fonts.displayBold,
    fontSize: 28,
    lineHeight: 34,
    color: colors.ink,
  },
  h2: {
    fontFamily: fonts.display,
    fontSize: 20,
    lineHeight: 26,
    color: colors.ink,
  },
  price: {
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 30,
    color: colors.ink,
    fontVariant: ["tabular-nums"],
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 24,
    color: colors.ink,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.ink,
  },
  muted: {
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 24,
    color: colors.secondary,
  },
  small: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: colors.secondary,
  },
});

export const styles = StyleSheet.create({
  screen: { padding: 16, gap: 16, paddingBottom: 48 },
  row: { gap: 8 },
  screenHeader: { gap: 12 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  gapSmall: { gap: 4 },
  center: { textAlign: "center" },
  pressed: { opacity: 0.7 },
  card: {
    backgroundColor: colors.paper,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: 16,
    gap: 10,
  },
  button: {
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonSecondary: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors["control-border"],
  },
  buttonText: { fontFamily: fonts.bold, fontSize: 16, color: colors.paper },
  buttonTextSecondary: { color: colors.ink },
  chip: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors["control-border"],
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
  },
  chipSelected: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
  chipTextSelected: { color: colors.paper },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors["control-border"],
    borderRadius: radius.field,
    backgroundColor: colors.paper,
    paddingHorizontal: 14,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
  },
  inputError: { borderColor: colors.danger },
  errorText: { color: colors.danger },
  badge: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.ink,
    backgroundColor: colors.mist,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    overflow: "hidden",
  },
  badgeDemo: {
    fontFamily: fonts.bold,
    backgroundColor: colors.ink,
    color: colors.paper,
  },
  fact: { minWidth: "42%", flexGrow: 1 },
  state: { alignItems: "center", gap: 10, paddingVertical: 32 },
  errorBox: {
    backgroundColor: colors["danger-surface"],
    borderRadius: radius.card,
    paddingHorizontal: 16,
  },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.ink,
    textDecorationLine: "underline",
  },
});

/** An external source link with a 44px target. */
export function TextLink({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={styles.link}>
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}
