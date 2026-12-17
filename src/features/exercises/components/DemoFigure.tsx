import { memo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { DEMO_SIZE } from '@/features/exercises/demos/render';
import type { Paint, Shape } from '@/features/exercises/demos/types';

interface DemoFigureProps {
  readonly shapes: readonly Shape[];
  readonly palette: Readonly<Record<Paint, string>>;
  readonly size: number;
  /** Spoken description; leave out for decorative use. */
  readonly label?: string;
  readonly testID?: string;
}

/** Draws one frame of an exercise demonstration. */
export const DemoFigure = memo(function DemoFigure({ shapes, palette, size, label, testID }: DemoFigureProps) {
  const paint = (p: Paint | null | undefined) => (p ? palette[p] : 'none');
  return (
    <View
      testID={testID}
      style={{ width: size, height: size }}
      accessible={label !== undefined}
      accessibilityRole={label !== undefined ? 'image' : undefined}
      accessibilityLabel={label}
      importantForAccessibility={label !== undefined ? 'yes' : 'no-hide-descendants'}
      accessibilityElementsHidden={label === undefined}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${DEMO_SIZE} ${DEMO_SIZE}`}>
        {shapes.map((s, i) => {
          const stroke = s.stroke ? { stroke: paint(s.stroke), strokeWidth: s.width ?? 1, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const } : null;
          return s.kind === 'path' ? (
            <Path key={i} d={s.d} fill={paint(s.fill)} opacity={s.opacity} {...stroke} />
          ) : (
            <Circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill={paint(s.fill)} opacity={s.opacity} {...stroke} />
          );
        })}
      </Svg>
    </View>
  );
});
