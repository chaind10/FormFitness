import { Image } from 'expo-image';
import { ImageOff } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import type { Exercise } from '@/features/exercises/types';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

/** Only bundled or https media that a qualified reviewer has signed off is ever shown. */
export function reviewedMedia(exercise: Exercise): { start: string | null; end: string | null; attribution: string; license: string } | null {
  const media = exercise.media;
  if (!media?.reviewedAt) return null;
  const safe = (uri: string | undefined) => (uri && /^https:\/\//i.test(uri) ? uri : null);
  const start = safe(media.startImage);
  const end = safe(media.endImage);
  if (!start && !end) return null;
  return { start, end, attribution: media.attribution, license: media.license };
}

export function ExerciseMediaCard({ exercise }: { exercise: Exercise }) {
  const { colors } = useTheme();
  const media = reviewedMedia(exercise);
  if (!media) {
    return (
      <Card variant="outline" style={styles.placeholder} testID="exercise-media-placeholder">
        <ImageOff size={22} color={colors.textTertiary} />
        <View style={styles.flex}>
          <Text variant="supportingStrong">Demonstration coming soon</Text>
          <Text variant="supporting" color="textSecondary">
            {exercise.isCustom
              ? 'Custom exercises use your own description.'
              : 'We only show demonstrations that are properly licensed and checked by a qualified coach. Until then, follow the written steps below.'}
          </Text>
        </View>
      </Card>
    );
  }
  return (
    <View style={styles.media}>
      <View style={styles.images}>
        {[media.start, media.end].map((uri, i) =>
          uri ? (
            <Image
              key={uri}
              source={{ uri }}
              style={[styles.image, { backgroundColor: colors.elevated }]}
              contentFit="cover"
              accessibilityLabel={`${exercise.name}, ${i === 0 ? 'start' : 'end'} position`}
              transition={150}
            />
          ) : null,
        )}
      </View>
      <Text variant="meta" color="textTertiary">
        {media.attribution} · {media.license}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { flexDirection: 'row', gap: SPACING.sm, alignItems: 'flex-start' },
  flex: { flex: 1, gap: 2 },
  media: { gap: SPACING.xs },
  images: { flexDirection: 'row', gap: SPACING.sm },
  image: { flex: 1, aspectRatio: 1, borderRadius: RADII.card },
});
