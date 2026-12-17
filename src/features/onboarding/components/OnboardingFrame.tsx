import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Eyebrow } from '@/components/ui/display';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

export interface OnboardingFrameProps {
  step: 1 | 2 | 3;
  /** The first part of the title, in the text colour. */
  title: string;
  /** The rest of the title, in lime, on its own line as in the designs. */
  titleAccent?: string;
  subtitle?: string;
  children: ReactNode;
  footer: ReactNode;
  /** Replaces going back a screen, e.g. to leave setup from its first step. Hidden when neither applies. */
  onBack?: () => void;
  testID?: string;
}

export const ONBOARDING_STEPS = 3;

/** The frame shared by the setup steps: Back and "Step n of 3", a segmented bar, then a two-tone title. */
export function OnboardingFrame({ step, title, titleAccent, subtitle, children, footer, onBack, testID }: OnboardingFrameProps) {
  const { colors, scheme } = useTheme();
  const canGoBack = onBack !== undefined || step > 1;
  const stepText = `Step ${step} of ${ONBOARDING_STEPS}`;
  return (
    <Screen footer={footer} testID={testID}>
      <View style={styles.column}>
        <View style={styles.top}>
          <View style={styles.bar}>
            {canGoBack ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back"
                hitSlop={8}
                onPress={() => {
                  if (onBack) onBack();
                  else if (router.canGoBack()) router.back();
                }}
                style={({ pressed }) => [styles.back, pressed && { opacity: 0.6 }]}
                testID="onboarding-back"
              >
                <ChevronLeft size={18} color={colors.textSecondary} strokeWidth={2.4} />
                <Text variant="supportingStrong" color="textSecondary">
                  Back
                </Text>
              </Pressable>
            ) : (
              <View />
            )}
            {/* The progress bar below announces the step. */}
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Eyebrow label={stepText} tone="accent" />
            </View>
          </View>
          <View
            style={styles.segments}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel="Setup progress"
            accessibilityValue={{ min: 0, max: ONBOARDING_STEPS, now: step, text: stepText }}
          >
            {Array.from({ length: ONBOARDING_STEPS }, (_, i) => (
              <View key={i} style={[styles.segment, { backgroundColor: i < step ? colors.accentText : scheme === 'dark' ? colors.elevated : colors.border }]} />
            ))}
          </View>
        </View>
        <View style={styles.heading}>
          <Text variant="display" accessibilityRole="header">
            {titleAccent ? `${title}\n` : title}
            {titleAccent ? (
              <Text variant="display" color="accentText">
                {titleAccent}
              </Text>
            ) : null}
          </Text>
          {subtitle ? (
            <Text variant="body" color="textSecondary">
              {subtitle}
            </Text>
          ) : null}
        </View>
        {children}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { gap: SPACING.xl, maxWidth: 560, width: '100%', alignSelf: 'center' },
  top: { gap: SPACING.sm },
  bar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: -SPACING.xxs, paddingRight: SPACING.sm },
  segments: { flexDirection: 'row', gap: SPACING.xs },
  segment: { flex: 1, height: 4, borderRadius: RADII.pill },
  heading: { gap: SPACING.sm },
});
