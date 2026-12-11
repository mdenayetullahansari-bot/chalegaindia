import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  TextInputProps,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useT } from '@/lib/i18n';

import { AppText } from './AppText';
import { IconName } from './IconBadge';
import { colors, radius, space, touch } from './tokens';

/* ---------------------------------------------------------------- */
/* TextField                                                        */
/* ---------------------------------------------------------------- */

type TextFieldProps = TextInputProps & {
  label: string;
  /** Shown under the field in red. Pass only after the user has interacted. */
  error?: string | null;
  hint?: string;
  icon?: IconName;
  /** Fixed text before the input, e.g. "@" for usernames. */
  prefix?: string;
  /** Password field with a show/hide toggle. */
  password?: boolean;
};

export function TextField({
  label,
  error,
  hint,
  icon,
  prefix,
  password = false,
  multiline,
  style,
  onFocus,
  onBlur,
  secureTextEntry,
  ...rest
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const t = useT();

  return (
    <View style={styles.field}>
      <AppText variant="caption" style={styles.label}>
        {label}
      </AppText>
      <View
        style={[
          styles.inputWrap,
          focused && styles.inputFocused,
          !!error && styles.inputError,
          multiline && styles.inputMultiline,
        ]}
      >
        {icon ? <Ionicons name={icon} size={18} color={colors.textSubtle} /> : null}
        {prefix ? (
          <AppText tone="muted" style={styles.prefix}>
            {prefix}
          </AppText>
        ) : null}
        <TextInput
          {...rest}
          secureTextEntry={password ? !revealed : secureTextEntry}
          multiline={multiline}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          placeholderTextColor={colors.textSubtle}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, multiline && styles.multilineText, style]}
        />
        {password ? (
          <Pressable
            onPress={() => setRevealed((r) => !r)}
            accessibilityRole="button"
            accessibilityLabel={revealed ? t.ui.hidePassword : t.ui.showPassword}
            hitSlop={10}
          >
            <Ionicons
              name={revealed ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={colors.textMuted}
            />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText variant="caption" tone="danger" style={styles.helper}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="subtle" style={styles.helper}>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------------- */
/* QuantityStepper                                                  */
/* ---------------------------------------------------------------- */

type QuantityStepperProps = {
  value: number;
  onDecrement: () => void;
  onIncrement: () => void;
  min?: number;
  disabled?: boolean;
  size?: 'sm' | 'md';
  label?: string;
};

export function QuantityStepper({
  value,
  onDecrement,
  onIncrement,
  min = 0,
  disabled = false,
  size = 'md',
  label,
}: QuantityStepperProps) {
  const t = useT();
  const dim = size === 'sm' ? 34 : touch.min;
  const decDisabled = disabled || value <= min;

  return (
    <View style={styles.stepper} accessibilityLabel={`${label ?? t.ui.quantity}: ${value}`}>
      <Pressable
        onPress={onDecrement}
        disabled={decDisabled}
        accessibilityRole="button"
        accessibilityLabel={value - 1 <= 0 && min === 0 ? t.ui.removeOne : t.ui.decrease}
        hitSlop={6}
        style={({ pressed }) => [
          styles.stepBtn,
          { width: dim, height: dim },
          pressed && styles.stepPressed,
          decDisabled && styles.disabled,
        ]}
      >
        <Ionicons
          name={value <= 1 && min === 0 ? 'trash-outline' : 'remove'}
          size={size === 'sm' ? 16 : 20}
          color={colors.primary}
        />
      </Pressable>
      <AppText
        variant={size === 'sm' ? 'bodyStrong' : 'subheading'}
        style={[styles.stepValue, { minWidth: size === 'sm' ? 24 : 36 }]}
        align="center"
      >
        {value}
      </AppText>
      <Pressable
        onPress={onIncrement}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={t.ui.increase}
        hitSlop={6}
        style={({ pressed }) => [
          styles.stepBtn,
          { width: dim, height: dim },
          pressed && styles.stepPressed,
          disabled && styles.disabled,
        ]}
      >
        <Ionicons name="add" size={size === 'sm' ? 16 : 20} color={colors.primary} />
      </Pressable>
    </View>
  );
}

/* ---------------------------------------------------------------- */
/* RadioOption                                                      */
/* ---------------------------------------------------------------- */

type RadioOptionProps = {
  title: string;
  description?: string;
  icon?: IconName;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  /** Keep 0–9 in the title and description even with Bengali digits on. */
  latinDigits?: boolean;
};

export function RadioOption({
  title,
  description,
  icon,
  selected,
  onPress,
  disabled = false,
  latinDigits,
}: RadioOptionProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      aria-checked={selected}
      accessibilityLabel={description ? `${title}. ${description}` : title}
      style={({ pressed }) => [
        styles.radio,
        selected && styles.radioSelected,
        pressed && styles.stepPressed,
        disabled && styles.disabled,
      ]}
    >
      {icon ? (
        <View style={[styles.radioIcon, selected && styles.radioIconSelected]}>
          <Ionicons name={icon} size={20} color={selected ? colors.primary : colors.textMuted} />
        </View>
      ) : null}
      <View style={styles.flex}>
        <AppText variant="bodyStrong" latinDigits={latinDigits}>
          {title}
        </AppText>
        {description ? (
          <AppText variant="caption" tone="muted" latinDigits={latinDigits}>
            {description}
          </AppText>
        ) : null}
      </View>
      <View style={[styles.radioOuter, selected && styles.radioOuterSelected]}>
        {selected ? <View style={styles.radioInner} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  field: { marginBottom: space.lg },
  label: { fontWeight: '700', color: colors.text, marginBottom: space.xs + 2 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: touch.min + 2,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  inputFocused: { borderColor: colors.primary, borderWidth: 2 },
  inputError: { borderColor: colors.danger },
  inputMultiline: { alignItems: 'flex-start', paddingVertical: space.sm },
  input: {
    flex: 1,
    fontSize: 16,
    color: colors.text,
    paddingVertical: space.sm,
  },
  multilineText: { minHeight: 72, textAlignVertical: 'top' },
  prefix: { fontWeight: '600', marginRight: -4 },
  helper: { marginTop: space.xs },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  stepBtn: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepPressed: { opacity: 0.7 },
  stepValue: { fontVariant: ['tabular-nums'] },
  disabled: { opacity: 0.4 },
  radio: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  radioSelected: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.primarySoft },
  radioIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioIconSelected: { backgroundColor: colors.surface },
  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterSelected: { borderColor: colors.primary },
  radioInner: { width: 11, height: 11, borderRadius: 6, backgroundColor: colors.primary },
});
