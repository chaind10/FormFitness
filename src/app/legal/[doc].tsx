import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ExternalLink } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Screen, ScreenHeader } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { LEGAL_CONTENT, LEGAL_URLS, type LegalDoc } from '@/features/legal/content';
import { SPACING } from '@/theme/tokens';

export default function LegalScreen() {
  const { doc: raw } = useLocalSearchParams<{ doc?: string }>();
  const doc: LegalDoc = raw === 'privacy' ? 'privacy' : 'terms';
  const content = LEGAL_CONTENT[doc];
  const fullUrl = LEGAL_URLS[doc];

  return (
    <Screen>
      <ScreenHeader title={content.title} subtitle={content.intro} back onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      {content.sections.map((section) => (
        <View key={section.heading} style={styles.section}>
          <Text variant="cardTitle" accessibilityRole="header">
            {section.heading}
          </Text>
          {section.body.map((p) => (
            <Text key={p} variant="body" color="textSecondary">
              {p}
            </Text>
          ))}
        </View>
      ))}
      {fullUrl ? (
        <Button
          label={`Read the full ${doc === 'terms' ? 'Terms' : 'Privacy Policy'}`}
          variant="outline"
          trailingIcon={ExternalLink}
          fullWidth
          onPress={() => void WebBrowser.openBrowserAsync(fullUrl)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ section: { gap: SPACING.xs } });
