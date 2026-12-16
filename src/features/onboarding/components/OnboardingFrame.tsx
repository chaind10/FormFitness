import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ProgressBar } from '@/components/ui/controls';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { SPACING } from '@/theme/tokens';

export interface OnboardingFrameProps {
  step: 1 | 2 | 3;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer: ReactNode;
  back?: boolean;
  testID?: string;
}

export const ONBOARDING_STEPS = 3;

export function OnboardingFrame({ step, title, subtitle, children, footer, back = step > 1, testID }: OnboardingFrameProps) {
  return (
    <Screen footer={footer} testID={testID}>
      <View style={styles.column}>
        <View style={styles.progress}>
          <Text variant="meta" color="textSecondary">{`Step ${step} of ${ONBOARDING_STEPS}`}</Text>
          <ProgressBar ratio={step / ONBOARDING_STEPS} accessibilityLabel="Setup progress" valueText={`Step ${step} of ${ONBOARDING_STEPS}`} height={6} />
        </View>
        <ScreenHeader title={title} subtitle={subtitle} back={back} />
        {children}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { gap: SPACING.xl, maxWidth: 560, width: '100%', alignSelf: 'center' },
  progress: { gap: SPACING.xs },
});
