import { CircleAlert, Eye, EyeOff, type LucideIcon } from 'lucide-react-native';
import { useState, type Ref } from 'react';
import { Pressable, StyleSheet, TextInput, View, type StyleProp, type TextInputInstance, type TextInputProps, type ViewStyle } from 'react-native';

import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { FONTS, RADII, SIZES, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export interface TextFieldProps extends Omit<TextInputProps, 'style' | 'placeholderTextColor' | 'secureTextEntry'> {
  label: string;
  /** Visually hide the label (it is still read by screen readers). */
  hideLabel?: boolean;
  error?: string | null;
  helper?: string | null;
  /** Password field with a show/hide toggle. */
  secure?: boolean;
  /** Unit or other text after the value, such as "kg". */
  suffix?: string;
  leftIcon?: LucideIcon;
  optional?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  ref?: Ref<TextInputInstance>;
}

export function TextField({
  label,
  hideLabel = false,
  error,
  helper,
  secure = false,
  suffix,
  leftIcon: LeftIcon,
  optional = false,
  containerStyle,
  multiline,
  editable = true,
  onFocus,
  onBlur,
  ref,
  ...inputProps
}: TextFieldProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const borderColor = error ? colors.danger : focused ? colors.focus : colors.borderStrong;
  const description = error ?? helper ?? undefined;

  return (
    <View style={[styles.container, containerStyle]}>
      {hideLabel ? null : (
        <View style={styles.labelRow}>
          <Text variant="supportingStrong" color="textSecondary">
            {label}
          </Text>
          {optional ? (
            <Text variant="meta" color="textTertiary">
              Optional
            </Text>
          ) : null}
        </View>
      )}
      <View
        style={[
          styles.field,
          multiline ? styles.multiline : null,
          { borderColor, backgroundColor: editable ? colors.surface : colors.elevated, borderWidth: focused || error ? 2 : 1.5 },
        ]}
      >
        {LeftIcon ? <LeftIcon size={SIZES.iconSm + 2} color={colors.textSecondary} /> : null}
        <TextInput
          ref={ref}
          accessibilityLabel={label + (optional ? ', optional' : '')}
          accessibilityHint={description}
          aria-invalid={Boolean(error)}
          editable={editable}
          multiline={multiline}
          secureTextEntry={secure && !revealed}
          placeholderTextColor={colors.textTertiary}
          selectionColor={colors.focus}
          cursorColor={colors.focus}
          maxFontSizeMultiplier={TYPOGRAPHY.body.maxScale}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, { color: colors.text }, multiline ? styles.inputMultiline : null]}
          {...inputProps}
        />
        {suffix ? (
          <Text variant="body" color="textSecondary" accessibilityElementsHidden importantForAccessibility="no">
            {suffix}
          </Text>
        ) : null}
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            hitSlop={8}
            onPress={() => setRevealed((r) => !r)}
            style={styles.reveal}
          >
            {revealed ? <EyeOff size={20} color={colors.textSecondary} /> : <Eye size={20} color={colors.textSecondary} />}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <View style={styles.messageRow} accessibilityLiveRegion="polite" accessibilityRole="alert">
          <CircleAlert size={14} color={colors.danger} />
          <Text variant="supporting" color="danger" style={styles.message}>
            {error}
          </Text>
        </View>
      ) : helper ? (
        <Text variant="supporting" color="textTertiary">
          {helper}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: SPACING.xs, alignSelf: 'stretch' },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  field: {
    minHeight: SIZES.inputHeight,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md - 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  multiline: { alignItems: 'flex-start', paddingVertical: SPACING.sm, minHeight: 104 },
  input: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.body.fontSize,
    paddingVertical: SPACING.sm,
    minHeight: SIZES.touch,
  },
  inputMultiline: { textAlignVertical: 'top', minHeight: 80 },
  reveal: { minWidth: SIZES.touch, minHeight: SIZES.touch, alignItems: 'center', justifyContent: 'center', marginRight: -SPACING.xs },
  messageRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs + 2 },
  message: { flex: 1 },
});
