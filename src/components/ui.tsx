import type { PropsWithChildren, ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { theme } from '@/constants/theme';

type ButtonProps = PropsWithChildren<{
  onPress: () => void;
  variant?: 'primary' | 'light' | 'outline' | 'quiet';
  icon?: ReactNode;
  disabled?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}>;

export function AppButton({
  children,
  onPress,
  variant = 'primary',
  icon,
  disabled = false,
  compact = false,
  style,
}: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        styles[`button_${variant}`],
        compact && styles.buttonCompact,
        disabled && styles.buttonDisabled,
        pressed && !disabled && styles.buttonPressed,
        style,
      ]}
    >
      {icon}
      <Text style={[styles.buttonText, styles[`buttonText_${variant}`]]}>{children}</Text>
    </Pressable>
  );
}

export function Card({
  children,
  style,
}: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return <View style={[styles.card, style]}>{children}</View>;
}

type FieldProps = TextInputProps & {
  label: string;
  hint?: string;
  keyboardType?: KeyboardTypeOptions;
  containerStyle?: StyleProp<ViewStyle>;
};

export function Field({ label, hint, style, containerStyle, ...inputProps }: FieldProps) {
  return (
    <View style={[styles.fieldWrap, containerStyle]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        placeholderTextColor={theme.color.muted}
        style={[styles.field, inputProps.multiline && styles.fieldMultiline, style]}
        {...inputProps}
        accessibilityLabel={inputProps.accessibilityLabel ?? label}
        accessibilityHint={inputProps.accessibilityHint ?? hint}
      />
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

export function Notice({
  children,
  tone = 'info',
}: PropsWithChildren<{ tone?: 'info' | 'error' | 'success' }>) {
  return (
    <View style={[styles.notice, styles[`notice_${tone}`]]}>
      <Text style={[styles.noticeText, styles[`noticeText_${tone}`]]}>{children}</Text>
    </View>
  );
}

export function Eyebrow({ children }: PropsWithChildren) {
  return <Text style={styles.eyebrow}>{children}</Text>;
}

export function SectionTitle({
  eyebrow,
  title,
  description,
  light = false,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  light?: boolean;
}) {
  return (
    <View style={styles.sectionTitle}>
      {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
      <Text style={[styles.sectionHeading, light && styles.textLight]}>{title}</Text>
      {description ? (
        <Text style={[styles.sectionDescription, light && styles.textLightMuted]}>
          {description}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  button_primary: { backgroundColor: theme.color.ink },
  button_light: { backgroundColor: theme.color.white },
  button_outline: { backgroundColor: 'transparent', borderWidth: 1, borderColor: theme.color.line },
  button_quiet: { backgroundColor: 'transparent' },
  buttonCompact: { minHeight: 40, paddingHorizontal: 16 },
  buttonDisabled: { opacity: 0.55 },
  buttonPressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  buttonText: { fontSize: 16, fontWeight: '700', letterSpacing: 0.1 },
  buttonText_primary: { color: theme.color.white },
  buttonText_light: { color: theme.color.ink },
  buttonText_outline: { color: theme.color.ink },
  buttonText_quiet: { color: theme.color.ink },
  card: {
    backgroundColor: theme.color.white,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.color.line,
    padding: 22,
    ...theme.shadow.card,
  },
  fieldWrap: { gap: 8, marginBottom: 16 },
  fieldLabel: { color: theme.color.ink, fontSize: 15, fontWeight: '700' },
  field: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: theme.color.line,
    borderRadius: 13,
    paddingHorizontal: 15,
    paddingVertical: 12,
    color: theme.color.ink,
    backgroundColor: theme.color.white,
    fontSize: 16,
  },
  fieldMultiline: { minHeight: 110, textAlignVertical: 'top' },
  fieldHint: { color: theme.color.muted, fontSize: 14, lineHeight: 21 },
  notice: { borderRadius: 14, padding: 14, marginBottom: 16 },
  notice_info: { backgroundColor: theme.color.mint },
  notice_error: { backgroundColor: theme.color.coralSoft },
  notice_success: { backgroundColor: theme.color.mint },
  noticeText: { fontSize: 15, lineHeight: 22 },
  noticeText_info: { color: theme.color.inkSoft },
  noticeText_error: { color: theme.color.danger },
  noticeText_success: { color: theme.color.green },
  eyebrow: {
    color: theme.color.green,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.7,
    textTransform: 'uppercase',
  },
  sectionTitle: { gap: 10, maxWidth: 650, marginBottom: 28 },
  sectionHeading: {
    color: theme.color.ink,
    fontSize: 34,
    fontWeight: '600',
    lineHeight: 40,
    letterSpacing: -0.8,
  },
  sectionDescription: { color: theme.color.muted, fontSize: 15, lineHeight: 24 },
  textLight: { color: theme.color.white },
  textLightMuted: { color: theme.color.mintDark },
});
