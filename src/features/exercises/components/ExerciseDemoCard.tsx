import { Pause, Play, ShieldAlert, SkipBack } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { AppState, type LayoutChangeEvent, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/display';
import { IconButton } from '@/components/ui/IconButton';
import { Text } from '@/components/ui/Text';
import { DemoFigure } from '@/features/exercises/components/DemoFigure';
import { ExerciseMediaCard } from '@/features/exercises/components/ExerciseMediaCard';
import { useLoopFrame } from '@/features/exercises/components/useLoopFrame';
import {
  demoPalette,
  musclesOf,
  renderFrame,
  renderKeyframe,
  stillIndexes,
} from '@/features/exercises/demos/render';
import { displayableDemo, type DisplayableDemo } from '@/features/exercises/demos/review';
import { loopDuration } from '@/features/exercises/demos/timeline';
import type { ExerciseDemo } from '@/features/exercises/demos/types';
import { type Exercise, MUSCLE_LABELS } from '@/features/exercises/types';
import { getAppConfig } from '@/services/config/env';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

const FRAME_RATE = 24;
const MAX_PLAYER = 320;

/** Frames for one loop, rendered once when the player opens. */
export function demoFrames(demo: ExerciseDemo, exercise: Exercise) {
  const total = loopDuration(demo);
  const count = Math.min(Math.max(Math.round(total * FRAME_RATE), 12), 144);
  const muscles = musclesOf(exercise);
  return {
    total,
    frames: Array.from({ length: count }, (_, i) =>
      renderFrame(demo, (total * i) / count, muscles),
    ),
  };
}

export interface ExerciseDemoCardProps {
  readonly exercise: Exercise;
  /** False while the screen is out of view, so the animation stops. */
  readonly active?: boolean;
  /** Overrides the build's sign-off rules (tests and the review sheet). */
  readonly shown?: DisplayableDemo | null;
  /**
   * The smaller version inside a workout: start and end positions with a "Motion demo" link, no
   * muscle legend, and nothing at all when this build has no demo to show.
   */
  readonly compact?: boolean;
}

/**
 * The exercise demonstration: start and end images first, then a looping animation on request.
 * Falls back to licensed media or the written steps when there is no demo this build may show.
 */
export function ExerciseDemoCard({
  exercise,
  active = true,
  shown,
  compact = false,
}: ExerciseDemoCardProps) {
  const resolved = useMemo(
    () =>
      shown !== undefined
        ? shown
        : exercise.isCustom
          ? null
          : displayableDemo(exercise.id, getAppConfig().appEnv),
    [shown, exercise.id, exercise.isCustom],
  );
  if (!resolved) return compact ? null : <ExerciseMediaCard exercise={exercise} />;
  return (
    <DemoCard
      exercise={exercise}
      demo={resolved.demo}
      reviewed={resolved.reviewed}
      active={active}
      compact={compact}
    />
  );
}

function DemoCard({
  exercise,
  demo,
  reviewed,
  active,
  compact,
}: {
  exercise: Exercise;
  demo: ExerciseDemo;
  reviewed: boolean;
  active: boolean;
  compact: boolean;
}) {
  const { colors, scheme } = useTheme();
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(false);

  const palette = useMemo(() => demoPalette(scheme, colors.elevated), [scheme, colors.elevated]);
  const muscles = useMemo(() => musclesOf(exercise), [exercise]);
  const [startIndex, endIndex] = stillIndexes(demo);
  const stills = useMemo(
    () =>
      [renderKeyframe(demo, startIndex, muscles), renderKeyframe(demo, endIndex, muscles)] as const,
    [demo, startIndex, endIndex, muscles],
  );
  const animation = useMemo(
    () => (open ? demoFrames(demo, exercise) : null),
    [open, demo, exercise],
  );

  // The animation runs only while the screen is in view; going to the background pauses it.
  const running = playing && active;
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') setPlaying(false);
    });
    return () => subscription.remove();
  }, []);

  const { frame, reset } = useLoopFrame(
    animation?.frames.length ?? 0,
    animation?.total ?? 0,
    running,
  );

  const onLayout = (e: LayoutChangeEvent) => {
    const next = Math.round(e.nativeEvent.layout.width);
    if (next > 0 && next !== width) setWidth(next);
  };

  const [startLabel, endLabel] = demo.stillLabels ?? ['Start', 'End'];
  const stillSize = width > 0 ? Math.floor((width - SPACING.sm) / 2) : 140;
  const playerSize = width > 0 ? Math.min(width, MAX_PLAYER) : 240;
  const primary = [...muscles.primary].map((m) => MUSCLE_LABELS[m]);
  const secondary = [...muscles.secondary].map((m) => MUSCLE_LABELS[m]);

  const play = () => {
    setOpen(true);
    setPlaying(true);
  };
  const close = () => {
    setPlaying(false);
    setOpen(false);
    reset();
  };

  return (
    <Card testID="exercise-demo" style={styles.card}>
      <View onLayout={onLayout}>
        {open && animation ? (
          <View style={styles.center}>
            <View style={[styles.panel, { backgroundColor: colors.elevated }]}>
              <DemoFigure
                testID="exercise-demo-player"
                shapes={animation.frames[frame % animation.frames.length] ?? stills[0]}
                palette={palette}
                size={playerSize}
                label={`${exercise.name} demonstration${playing ? ', playing' : ', paused'}. ${demo.summary}`}
              />
            </View>
          </View>
        ) : (
          <View style={styles.stills}>
            {stills.map((shapes, i) => {
              const caption = i === 0 ? startLabel : endLabel;
              const detail = i === 0 ? exercise.startPosition : exercise.endPosition;
              const describe = demo.stillLabels
                ? caption
                : `${caption} position${detail ? `: ${detail}` : ''}`;
              return (
                <View key={caption + i} style={styles.still}>
                  <View style={[styles.panel, { backgroundColor: colors.elevated }]}>
                    <DemoFigure
                      testID={`exercise-demo-still-${i}`}
                      shapes={shapes}
                      palette={palette}
                      size={stillSize}
                      label={`${exercise.name}. ${describe}`}
                    />
                  </View>
                  {compact ? (
                    <Text
                      variant="meta"
                      weight="bold"
                      color="textSecondary"
                      align="center"
                      numberOfLines={1}
                      style={styles.caps}
                    >
                      {demo.stillLabels ? caption : `${caption} position`}
                    </Text>
                  ) : (
                    <Text variant="supportingStrong" align="center" numberOfLines={1}>
                      {caption}
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </View>

      <View style={styles.controls}>
        {open ? (
          <>
            <IconButton
              icon={playing ? Pause : Play}
              accessibilityLabel={playing ? 'Pause demonstration' : 'Play demonstration'}
              onPress={() => setPlaying((p) => !p)}
              variant="filled"
              testID="exercise-demo-toggle"
            />
            <Button
              label="Start and end"
              icon={SkipBack}
              variant="ghost"
              size="compact"
              onPress={close}
              testID="exercise-demo-back"
              accessibilityHint="Shows the start and end positions"
            />
          </>
        ) : compact ? (
          <Button
            label="Motion demo"
            icon={Play}
            variant="ghost"
            size="compact"
            onPress={play}
            style={styles.link}
            accessibilityHint="Plays the movement as a loop"
            testID="exercise-demo-play"
          />
        ) : (
          <Button
            label="Play demo"
            icon={Play}
            variant="secondary"
            size="compact"
            onPress={play}
            testID="exercise-demo-play"
          />
        )}
        {!reviewed ? (
          <Badge
            label="Awaiting coach review"
            tone="motivation"
            icon={ShieldAlert}
            style={styles.badge}
          />
        ) : null}
      </View>

      {compact ? null : (
        <View
          style={styles.legend}
          accessible
          accessibilityLabel={`In the figure, the main muscles, ${primary.join(', ')}, are in the accent colour${
            secondary.length
              ? `, and supporting muscles, ${secondary.join(', ')}, in a lighter shade`
              : ''
          }.`}
        >
          <LegendItem color={palette.primary} label="Main muscles" />
          {secondary.length > 0 ? (
            <LegendItem color={palette.secondary} label="Also works" />
          ) : null}
        </View>
      )}
    </Card>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text variant="supporting" color="textSecondary">
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.sm },
  stills: { flexDirection: 'row', gap: SPACING.sm },
  still: { gap: SPACING.xs, alignItems: 'center' },
  center: { alignItems: 'center' },
  panel: { borderRadius: RADII.card, overflow: 'hidden' },
  controls: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.sm },
  badge: { flexShrink: 1 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: SPACING.md, rowGap: SPACING.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  dot: { width: 10, height: 10, borderRadius: 5 },
  caps: { textTransform: 'uppercase', letterSpacing: 0.6 },
  link: { marginLeft: -SPACING.xs },
});
