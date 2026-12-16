/**
 * A compact numeric input for tables (sets, targets). It accepts "." or "," as the decimal
 * separator, never emits a value outside [min, max] (out-of-range text reverts on blur), and tidies
 * its text when it loses focus.
 * Values reach the parent while typing, so tapping "done" on a set never loses the last digit.
 */
import { useEffect, useRef, useState, type Ref } from 'react';
import { StyleSheet, TextInput, type StyleProp, type TextInputInstance, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { FONTS, RADII, SIZES, TYPOGRAPHY } from '@/theme/tokens';

export interface NumberFieldProps {
  value: number | null;
  onChange: (value: number | null) => void;
  accessibilityLabel: string;
  /** Shown when empty, for example the previous performance. */
  placeholder?: string;
  /** Allowed decimal places; 0 gives a whole-number keyboard. */
  decimals?: number;
  min?: number;
  max: number;
  editable?: boolean;
  /** Visual state for a completed row. */
  muted?: boolean;
  invalid?: boolean;
  returnKeyType?: 'done' | 'next';
  onSubmitEditing?: () => void;
  selectTextOnFocus?: boolean;
  ref?: Ref<TextInputInstance>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function formatFieldNumber(value: number | null, decimals: number): string {
  if (value === null || !Number.isFinite(value)) return '';
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return String(rounded);
}

/** Parses typed text. Returns undefined when the text is not (yet) a number. */
export function parseFieldNumber(text: string, decimals: number): number | null | undefined {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  const pattern = decimals > 0 ? new RegExp(`^\\d{0,7}(\\.\\d{0,${decimals}})?$`) : /^\d{0,7}$/;
  if (!pattern.test(t) || t === '.') return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/** Keeps only characters that can form a number with the allowed decimals. */
export function sanitizeFieldText(text: string, decimals: number): string {
  let out = '';
  let seenSeparator = false;
  let fraction = 0;
  for (const ch of text) {
    if (ch >= '0' && ch <= '9') {
      if (seenSeparator) {
        if (fraction >= decimals) continue;
        fraction += 1;
      } else if (out.replace(/[.,]/g, '').length >= 7) continue;
      out += ch;
    } else if ((ch === '.' || ch === ',') && decimals > 0 && !seenSeparator) {
      seenSeparator = true;
      out += ch;
    }
  }
  return out;
}

export function NumberField({
  value,
  onChange,
  accessibilityLabel,
  placeholder,
  decimals = 0,
  min = 0,
  max,
  editable = true,
  muted = false,
  invalid = false,
  returnKeyType = 'done',
  onSubmitEditing,
  selectTextOnFocus = true,
  ref,
  style,
  testID,
}: NumberFieldProps) {
  const { colors } = useTheme();
  const [text, setText] = useState(() => formatFieldNumber(value, decimals));
  const [focused, setFocused] = useState(false);
  const emitted = useRef<number | null>(value);

  // Follow outside changes (copy previous, undo) unless they are the echo of our own typing.
  useEffect(() => {
    if (formatFieldNumber(value, decimals) !== formatFieldNumber(emitted.current, decimals)) {
      emitted.current = value;
      setText(formatFieldNumber(value, decimals));
    }
  }, [value, decimals]);

  const onChangeText = (raw: string) => {
    const next = sanitizeFieldText(raw, decimals);
    setText(next);
    const parsed = parseFieldNumber(next, decimals);
    if (parsed === undefined) return;
    if (parsed !== null && (parsed < min || parsed > max)) return;
    emitted.current = parsed;
    onChange(parsed);
  };

  const onBlur = () => {
    setFocused(false);
    const parsed = parseFieldNumber(text, decimals);
    // Out-of-range or unfinished text goes back to the last valid value instead of inventing one.
    const final = parsed === undefined || (parsed !== null && (parsed < min || parsed > max)) ? value : parsed;
    if (final !== value) {
      emitted.current = final;
      onChange(final);
    }
    setText(formatFieldNumber(final, decimals));
  };

  return (
    <TextInput
      ref={ref}
      value={text}
      onChangeText={onChangeText}
      onFocus={() => setFocused(true)}
      onBlur={onBlur}
      editable={editable}
      placeholder={placeholder}
      placeholderTextColor={colors.textTertiary}
      keyboardType={decimals > 0 ? 'decimal-pad' : 'number-pad'}
      inputMode={decimals > 0 ? 'decimal' : 'numeric'}
      returnKeyType={returnKeyType}
      onSubmitEditing={onSubmitEditing}
      selectTextOnFocus={selectTextOnFocus}
      maxLength={decimals > 0 ? 7 + 1 + decimals : 7}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !editable }}
      maxFontSizeMultiplier={1.4}
      testID={testID}
      style={[
        styles.input,
        {
          color: muted ? colors.textSecondary : colors.text,
          backgroundColor: focused ? colors.surface : colors.elevated,
          borderColor: invalid ? colors.danger : focused ? colors.focus : 'transparent',
        },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: SIZES.touch,
    minWidth: 56,
    borderRadius: RADII.sm,
    borderWidth: 1.5,
    paddingHorizontal: 6,
    textAlign: 'center',
    fontFamily: FONTS.semibold,
    fontSize: TYPOGRAPHY.body.fontSize,
    fontVariant: ['tabular-nums'],
  },
});
