import { memo, type ReactElement } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';

import type { FoodArtKind } from '@/features/nutrition/art/food-art';
import { RADII } from '@/theme/tokens';

/**
 * Drawn food pictures, used where the designs show food photos. Each picture is drawn in a 64 × 64
 * box on a soft tile; the tiles are light in both themes, like the photos they stand in for.
 */

const PLATE = '#FBFAF7';
const PLATE_RIM = '#D8D1C4';
const PLATE_WELL = '#F1EDE5';
const SHADOW = '#000000';
const LEAF = '#5FAE3B';
const LEAF_DARK = '#4E9A30';
const TOMATO = '#E2503F';
const BLUEBERRY = '#47519E';

const TILE = {
  cream: '#EFE0C6',
  stone: '#E6E1D7',
  sage: '#DDE7D0',
  sky: '#D9E7F0',
  blush: '#F2DDD8',
} as const;

function Plate({ r = 26 }: { r?: number }) {
  return (
    <>
      <Circle cx={32} cy={34} r={r} fill={SHADOW} opacity={0.06} />
      <Circle cx={32} cy={32} r={r} fill={PLATE} stroke={PLATE_RIM} strokeWidth={1.2} />
      <Circle cx={32} cy={32} r={r * 0.72} fill={PLATE_WELL} />
    </>
  );
}

function Bowl({ fill }: { fill: string }) {
  return (
    <>
      <Circle cx={32} cy={34.5} r={26} fill={SHADOW} opacity={0.07} />
      <Circle cx={32} cy={32} r={26} fill="#FFFFFF" stroke={PLATE_RIM} strokeWidth={1.2} />
      <Circle cx={32} cy={32} r={21.5} fill={fill} />
    </>
  );
}

function Leaf({ x, y, angle, rx = 3.2, ry = 1.7, fill = LEAF }: { x: number; y: number; angle: number; rx?: number; ry?: number; fill?: string }) {
  return <Ellipse cx={x} cy={y} rx={rx} ry={ry} fill={fill} transform={`rotate(${angle} ${x} ${y})`} />;
}

const BANANA = 'M10 22 C 14 40, 30 50, 50 44 C 54 43, 56 40, 54 38 C 46 41, 32 39, 22 30 C 17 26, 14 22, 13 20 Z';
const APPLE = 'M32 21 C 25 15, 12 18, 13 33 C 14 46, 24 55, 32 51 C 40 55, 50 46, 51 33 C 52 18, 39 15, 32 21 Z';
const EGG_WHITE = 'M14 33 C 12 22, 24 13, 34 15 C 45 16, 53 25, 51 35 C 49 46, 38 52, 28 50 C 19 48, 15 42, 14 33 Z';
const TOAST =
  'M15 27 C 13 16, 22 11, 32 14 C 42 11, 51 16, 49 27 C 48 30, 47 31, 46 32 L 46 50 C 46 53, 44 55, 41 55 L 23 55 C 20 55, 18 53, 18 50 L 18 32 C 17 31, 16 30, 15 27 Z';
const CRUMB =
  'M19 27.5 C 17.5 19, 24 15, 32 17.5 C 40 15, 46.5 19, 45 27.5 C 44.5 29.5, 43 30.5, 42.5 31.5 L 42.5 49 C 42.5 50.7, 41.2 52, 39.5 52 L 24.5 52 C 22.8 52, 21.5 50.7, 21.5 49 L 21.5 31.5 C 21 30.5, 19.5 29.5, 19 27.5 Z';
const GLASS = 'M20 12 L 44 12 L 41 53 C 40.9 54.2, 40 55, 38.8 55 L 25.2 55 C 24 55, 23.1 54.2, 23 53 Z';
const PIZZA = 'M32 56 L 11 17 C 24 10, 40 10, 53 17 Z';
const ALMOND = 'M0 -8.5 C 3 -5, 5 1, 4 4.5 C 3 7.5, -3 7.5, -4 4.5 C -5 1, -3 -5, 0 -8.5 Z';

/** A glass seen from the side, filled from `top` with `fill`. */
function Glass({ top, fill, surface, shine }: { top: number; fill: string; surface: string; shine: string }) {
  // The glass narrows from 24 wide at y 12 to 18 wide at y 53.
  const half = 12 - ((top - 12) / 41) * 3;
  return (
    <>
      <Ellipse cx={32} cy={55} rx={12} ry={2.4} fill={SHADOW} opacity={0.08} />
      <Path d={GLASS} fill="#FFFFFF" opacity={0.55} stroke="#B9C7D0" strokeWidth={1.2} />
      <Path d={`M${32 - half + 0.8} ${top} L ${32 + half - 0.8} ${top} L 40.2 52.6 C 40.1 53.4, 39.5 54, 38.7 54 L 25.3 54 C 24.5 54, 23.9 53.4, 23.8 52.6 Z`} fill={fill} />
      <Ellipse cx={32} cy={top} rx={half - 0.8} ry={1.6} fill={surface} />
      <Line x1={26} y1={top + 4} x2={27.2} y2={50} stroke={shine} strokeWidth={2} strokeLinecap="round" opacity={0.9} />
    </>
  );
}

interface Art {
  tile: string;
  draw: () => ReactElement;
}

const ART: Record<FoodArtKind, Art> = {
  banana: {
    tile: TILE.cream,
    draw: () => (
      <>
        <Path d={BANANA} fill={SHADOW} opacity={0.08} transform="translate(1.5 3)" />
        <Path d={BANANA} fill="#F6D14B" stroke="#D9AE26" strokeWidth={1} strokeLinejoin="round" />
        <Path d="M15 26 C 20 38, 33 45, 48 42" stroke="#FBE58F" strokeWidth={2.2} strokeLinecap="round" fill="none" />
        <Path d="M9 21 L 12 18.5 L 14.5 20.5 L 11.5 23.5 Z" fill="#6B4A2B" />
        <Circle cx={54.5} cy={39.5} r={1.6} fill="#5B3F24" />
      </>
    ),
  },
  apple: {
    tile: TILE.blush,
    draw: () => (
      <>
        <Ellipse cx={33} cy={54} rx={16} ry={3} fill={SHADOW} opacity={0.08} />
        <Path d={APPLE} fill="#E0503F" />
        <Path d="M32 21 C 39 15, 52 18, 51 33 C 50 46, 40 55, 32 51 C 38 50, 46 42, 46 32 C 46 24, 40 20, 32 21 Z" fill="#C63E30" opacity={0.55} />
        <Ellipse cx={22.5} cy={30} rx={3} ry={6} fill="#F59384" opacity={0.75} />
        <Path d="M32 22 C 32 17, 33 14, 35.5 11" stroke="#6B4A2B" strokeWidth={2.4} strokeLinecap="round" fill="none" />
        <Path d="M35 15.5 C 38.5 10, 45 9.5, 48 12 C 44.5 16, 39 17.5, 35 15.5 Z" fill="#69B843" />
      </>
    ),
  },
  berries: {
    tile: TILE.blush,
    draw: () => (
      <>
        {[
          [22, 26],
          [33, 23],
          [27, 37],
          [39, 35],
          [33, 47],
        ].map(([x, y]) => (
          <G key={`b${x}-${y}`}>
            <Circle cx={x} cy={y! + 1.5} r={7} fill={SHADOW} opacity={0.08} />
            <Circle cx={x} cy={y} r={7} fill={BLUEBERRY} />
            <Circle cx={x! - 2.2} cy={y! - 2.4} r={1.8} fill="#8F98DA" opacity={0.8} />
            <Circle cx={x! + 1.8} cy={y! + 1.6} r={1.4} fill="#2F3770" />
          </G>
        ))}
        {[
          [46, 24],
          [18, 43],
          [46, 46],
        ].map(([x, y]) => (
          <G key={`r${x}-${y}`}>
            <Circle cx={x} cy={y} r={6.5} fill="#D23E5B" />
            {[
              [-2.5, -2],
              [2, -2.6],
              [-2.6, 2],
              [2.5, 1.6],
              [0, 0],
            ].map(([dx, dy]) => (
              <Circle key={`${dx}${dy}`} cx={x! + dx!} cy={y! + dy!} r={1.5} fill="#EC6C85" />
            ))}
          </G>
        ))}
      </>
    ),
  },
  citrus: {
    tile: TILE.cream,
    draw: () => (
      <>
        <Circle cx={32} cy={34} r={22} fill={SHADOW} opacity={0.07} />
        <Circle cx={32} cy={32} r={22} fill="#F39A1E" />
        <Circle cx={32} cy={32} r={19.5} fill="#FFE3B0" />
        <Circle cx={32} cy={32} r={17.5} fill="#FFAE42" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const a = (i * Math.PI) / 4;
          return <Line key={i} x1={32} y1={32} x2={32 + 17.5 * Math.cos(a)} y2={32 + 17.5 * Math.sin(a)} stroke="#FFE3B0" strokeWidth={1.6} />;
        })}
        <Circle cx={32} cy={32} r={2.4} fill="#FFE3B0" />
      </>
    ),
  },
  greens: {
    tile: TILE.sage,
    draw: () => (
      <>
        <Bowl fill="#BFE09B" />
        <Leaf x={26} y={25} angle={-30} rx={9} ry={5} />
        <Leaf x={38} y={24} angle={25} rx={8} ry={4.5} fill="#7CC653" />
        <Leaf x={24} y={38} angle={35} rx={8} ry={4.5} fill="#7CC653" />
        <Leaf x={39} y={38} angle={-20} rx={9} ry={5} fill={LEAF_DARK} />
        <Circle cx={33} cy={32} r={4.6} fill={TOMATO} />
        <Circle cx={33} cy={32} r={2.6} fill="#F38B7C" />
        <Circle cx={44} cy={29} r={3.6} fill={TOMATO} />
        <Circle cx={28} cy={45} r={4} fill="#EAF5D8" stroke="#4F8A2E" strokeWidth={1.4} />
        <Circle cx={20} cy={30} r={3.4} fill="#EAF5D8" stroke="#4F8A2E" strokeWidth={1.2} />
      </>
    ),
  },
  grainBowl: {
    tile: TILE.sage,
    draw: () => (
      <>
        <Bowl fill="#F6F2E8" />
        {[
          [20, 32, 30],
          [25, 47, -20],
          [31, 18, 60],
          [44, 46, 10],
          [16, 37, -40],
        ].map(([x, y, a]) => (
          <Ellipse key={`g${x}`} cx={x} cy={y} rx={1.7} ry={0.9} fill="#E2DBC9" transform={`rotate(${a} ${x} ${y})`} />
        ))}
        {[21, 28, 35].map((y) => (
          <G key={`c${y}`} transform={`rotate(25 40 ${y + 3})`}>
            <Rect x={33} y={y} width={14} height={6} rx={3} fill="#D99A55" />
            <Line x1={36} y1={y + 1.5} x2={44} y2={y + 1.5} stroke="#A9672D" strokeWidth={1} strokeLinecap="round" />
          </G>
        ))}
        <Leaf x={21} y={23} angle={-35} rx={6} ry={3.4} />
        <Leaf x={26} y={20} angle={20} rx={5} ry={3} fill="#7CC653" />
        <Circle cx={20} cy={39} r={3.6} fill={TOMATO} />
        <Circle cx={26} cy={44} r={3.4} fill={TOMATO} />
        <Ellipse cx={36} cy={47} rx={6} ry={3} fill="#B8D46A" stroke="#6E9A2E" strokeWidth={1.2} transform="rotate(-15 36 47)" />
      </>
    ),
  },
  oats: {
    tile: TILE.cream,
    draw: () => (
      <>
        <Bowl fill="#E6CF9F" />
        {[
          [20, 30, 20],
          [27, 21, -30],
          [44, 40, 45],
          [36, 47, -10],
          [17, 38, 70],
          [30, 30, 0],
          [41, 21, 15],
          [23, 46, -50],
        ].map(([x, y, a]) => (
          <Ellipse key={`o${x}-${y}`} cx={x} cy={y} rx={2.6} ry={1.4} fill="#D2B47A" transform={`rotate(${a} ${x} ${y})`} />
        ))}
        {[
          [38, 26],
          [43, 31],
          [35, 31],
        ].map(([x, y]) => (
          <Circle key={`bb${x}`} cx={x} cy={y} r={3.2} fill={BLUEBERRY} />
        ))}
        {[
          [24, 36],
          [30, 41],
          [22, 44],
        ].map(([x, y]) => (
          <G key={`bn${x}`}>
            <Circle cx={x} cy={y} r={4} fill="#F8E7A4" stroke="#E6CB6A" strokeWidth={1} />
            <Circle cx={x} cy={y} r={0.9} fill="#C9A94B" />
          </G>
        ))}
      </>
    ),
  },
  chicken: {
    tile: TILE.stone,
    draw: () => (
      <>
        <Plate />
        <G transform="rotate(-20 32 32)">
          <Ellipse cx={32} cy={32} rx={16} ry={9.5} fill="#D9954F" />
          <Ellipse cx={32} cy={31} rx={14} ry={7.5} fill="#E5AE6E" />
          {[
            [24, 7.2],
            [29, 8.3],
            [34, 8.4],
            [39, 7.5],
          ].map(([x, h]) => (
            <Line key={`s${x}`} x1={x} y1={32 - h!} x2={x} y2={32 + h!} stroke="#F7E6CC" strokeWidth={1.8} />
          ))}
          {[21.5, 26.5, 31.5, 36.5, 41.5].map((x) => (
            <Line key={`m${x}`} x1={x - 1} y1={28} x2={x + 1} y2={33} stroke="#A3632B" strokeWidth={1.3} strokeLinecap="round" />
          ))}
        </G>
        <Leaf x={45} y={45} angle={-40} />
        <Leaf x={48} y={42} angle={10} rx={2.8} ry={1.5} fill={LEAF_DARK} />
      </>
    ),
  },
  meat: {
    tile: TILE.stone,
    draw: () => (
      <>
        <Plate />
        <Path d="M17 30 C 17 21, 28 18, 36 20 C 45 22, 49 28, 47 36 C 45 44, 36 46, 28 44 C 20 42, 17 37, 17 30 Z" fill="#9C3D2B" stroke="#E9C9B5" strokeWidth={2.2} />
        {[
          [22, 26, 30, 40],
          [29, 23, 37, 40],
          [36, 22, 43, 37],
        ].map(([x1, y1, x2, y2]) => (
          <Line key={`g${x1}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#5E2116" strokeWidth={2} strokeLinecap="round" />
        ))}
        <Line x1={43} y1={48} x2={52} y2={41} stroke="#4E8A2E" strokeWidth={1.4} strokeLinecap="round" />
        <Leaf x={46} y={44.5} angle={-40} rx={2.4} ry={1} fill="#4E8A2E" />
        <Leaf x={49.5} y={42} angle={-40} rx={2.4} ry={1} fill="#4E8A2E" />
      </>
    ),
  },
  fish: {
    tile: TILE.sky,
    draw: () => (
      <>
        <Plate />
        <Path d="M16 28 C 18 22, 40 19, 48 24 C 51 27, 50 36, 47 39 C 38 44, 20 42, 17 37 C 15 34, 15 31, 16 28 Z" fill="#F08A5D" />
        {[
          'M22 24.5 C 20 30, 20 35, 21.5 40',
          'M29 22.5 C 27 29, 27 36, 28.5 42',
          'M36 21.5 C 34 29, 34 36, 35.5 42.5',
          'M43 22.5 C 41.5 29, 41.5 35, 43 40.5',
        ].map((d) => (
          <Path key={d} d={d} stroke="#FFD3BE" strokeWidth={1.6} strokeLinecap="round" fill="none" />
        ))}
        <Path d="M40 47 C 42 41.5, 51 41.5, 53 47 Z" fill="#F6D14B" stroke="#E2B526" strokeWidth={1} />
        <Leaf x={22} y={46} angle={20} rx={2.6} ry={1.2} />
        <Leaf x={25} y={47.5} angle={-25} rx={2.6} ry={1.2} fill={LEAF_DARK} />
      </>
    ),
  },
  egg: {
    tile: TILE.cream,
    draw: () => (
      <>
        <Path d={EGG_WHITE} fill={SHADOW} opacity={0.07} transform="translate(1 2)" />
        <Path d={EGG_WHITE} fill="#FFFFFF" stroke="#EFE7D8" strokeWidth={1} />
        <Circle cx={31} cy={32} r={9} fill="#F7AE2E" />
        <Circle cx={28} cy={29} r={2.6} fill="#FDDC8E" />
      </>
    ),
  },
  bread: {
    tile: TILE.cream,
    draw: () => (
      <>
        <Path d={TOAST} fill={SHADOW} opacity={0.08} transform="translate(1 2.5)" />
        <Path d={TOAST} fill="#C7843F" />
        <Path d={CRUMB} fill="#F2D59C" />
        {[
          [26, 24],
          [37, 23],
          [25, 44],
          [39, 46],
          [33, 47],
        ].map(([x, y]) => (
          <Circle key={`d${x}-${y}`} cx={x} cy={y} r={0.9} fill="#E2BD78" />
        ))}
        <Rect x={27} y={30} width={10} height={8} rx={2} fill="#FBE7A1" />
      </>
    ),
  },
  pasta: {
    tile: TILE.blush,
    draw: () => (
      <>
        <Bowl fill="#F5D57E" />
        {[24, 30, 36, 42].map((y) => (
          <Path
            key={`n${y}`}
            d={`M15 ${y} C 19 ${y - 4}, 23 ${y + 4}, 27 ${y} S 35 ${y + 4}, 39 ${y} S 47 ${y + 4}, 49 ${y - 1}`}
            stroke="#E2B54E"
            strokeWidth={2.2}
            strokeLinecap="round"
            fill="none"
          />
        ))}
        <Path d="M24 30 C 24 25, 32 23, 37 26 C 42 29, 41 36, 36 38 C 31 40, 24 36, 24 30 Z" fill="#D2412B" />
        <Ellipse cx={30} cy={29} rx={3} ry={1.6} fill="#E8735E" />
        <Leaf x={37} y={31} angle={-30} />
        <Leaf x={34} y={34.5} angle={25} rx={2.8} ry={1.5} fill={LEAF_DARK} />
      </>
    ),
  },
  milk: {
    tile: TILE.sky,
    draw: () => <Glass top={20} fill="#FBFBF7" surface="#FFFFFF" shine="#E3E9EC" />,
  },
  cheese: {
    tile: TILE.cream,
    draw: () => (
      <>
        <Ellipse cx={33} cy={52} rx={20} ry={3} fill={SHADOW} opacity={0.08} />
        <Path d="M10 34 L 44 19 L 54 27 L 20 42 Z" fill="#FFD966" />
        <Path d="M20 42 L 54 27 L 54 39 L 20 54 Z" fill="#F4C443" />
        <Path d="M10 34 L 20 42 L 20 54 L 10 46 Z" fill="#E3AE2E" />
        <Ellipse cx={30} cy={44} rx={2.6} ry={2} fill="#D9A22A" />
        <Ellipse cx={42} cy={38} rx={2} ry={1.6} fill="#D9A22A" />
        <Ellipse cx={46} cy={45} rx={1.6} ry={1.3} fill="#D9A22A" />
        <Ellipse cx={34} cy={27} rx={2.4} ry={1.3} fill="#F1C24A" />
        <Ellipse cx={24} cy={33} rx={1.8} ry={1} fill="#F1C24A" />
      </>
    ),
  },
  drink: {
    tile: TILE.blush,
    draw: () => (
      <>
        <Line x1={40} y1={4} x2={35} y2={30} stroke="#5FAEDC" strokeWidth={3} strokeLinecap="round" />
        <Glass top={18} fill="#E86C8C" surface="#F291AB" shine="#F7A9BE" />
      </>
    ),
  },
  coffee: {
    tile: TILE.stone,
    draw: () => (
      <>
        <Circle cx={32} cy={34} r={24} fill={SHADOW} opacity={0.06} />
        <Circle cx={32} cy={32} r={24} fill="#FFFFFF" stroke="#DCD5C9" strokeWidth={1.2} />
        <Rect x={44} y={28.5} width={10} height={7} rx={3.5} fill="#FFFFFF" stroke="#CFC7B9" strokeWidth={1.4} />
        <Circle cx={32} cy={32} r={15} fill="#FFFFFF" stroke="#CFC7B9" strokeWidth={1.6} />
        <Circle cx={32} cy={32} r={12.2} fill="#6F4325" />
        <Circle cx={32} cy={32} r={10.5} fill="#9A6236" />
        <Path d="M32 37 C 26 33, 26 27.5, 29.5 27.5 C 31 27.5, 32 28.5, 32 29.5 C 32 28.5, 33 27.5, 34.5 27.5 C 38 27.5, 38 33, 32 37 Z" fill="#F1DCC0" />
      </>
    ),
  },
  nuts: {
    tile: TILE.cream,
    draw: () => (
      <>
        {[
          [22, 24, -30],
          [34, 19, 15],
          [45, 28, 60],
          [26, 37, 40],
          [38, 38, -20],
          [31, 49, 80],
          [46, 46, -50],
          [17, 47, 10],
        ].map(([x, y, a]) => (
          <G key={`a${x}-${y}`} transform={`translate(${x} ${y}) rotate(${a})`}>
            <Path d={ALMOND} fill={SHADOW} opacity={0.08} transform="translate(0.8 1.5)" />
            <Path d={ALMOND} fill="#B87A44" />
            <Path d="M0 -6.5 C 1.4 -2, 1.4 2, 0 6" stroke="#93592B" strokeWidth={1} fill="none" />
          </G>
        ))}
      </>
    ),
  },
  sweet: {
    tile: TILE.cream,
    draw: () => (
      <>
        <Circle cx={33} cy={34} r={20} fill={SHADOW} opacity={0.08} />
        <Circle cx={32} cy={32} r={20} fill="#D9A15E" stroke="#C4864A" strokeWidth={1.4} />
        <Circle cx={31} cy={31} r={15} fill="#E2B06F" opacity={0.6} />
        {[
          [24, 24, 20],
          [37, 22, -30],
          [43, 33, 50],
          [28, 36, 0],
          [35, 44, 30],
          [21, 40, -20],
          [33, 29, 70],
        ].map(([x, y, a]) => (
          <Ellipse key={`c${x}-${y}`} cx={x} cy={y} rx={2.4} ry={1.8} fill="#5A3420" transform={`rotate(${a} ${x} ${y})`} />
        ))}
      </>
    ),
  },
  potato: {
    tile: TILE.cream,
    draw: () => (
      <>
        <Ellipse cx={34} cy={51} rx={20} ry={3} fill={SHADOW} opacity={0.08} />
        <Ellipse cx={40} cy={26} rx={13} ry={9} fill="#B98848" transform="rotate(20 40 26)" />
        <Ellipse cx={28} cy={38} rx={16} ry={11} fill="#C99A5B" stroke="#A9783D" strokeWidth={1} transform="rotate(-15 28 38)" />
        <Ellipse cx={23} cy={35} rx={5} ry={2.5} fill="#DDB57B" opacity={0.7} transform="rotate(-15 23 35)" />
        {[
          [22, 41],
          [31, 43],
          [35, 35],
          [44, 23],
          [39, 29],
        ].map(([x, y]) => (
          <Ellipse key={`e${x}-${y}`} cx={x} cy={y} rx={1.2} ry={0.7} fill="#8E6634" />
        ))}
      </>
    ),
  },
  pizza: {
    tile: TILE.blush,
    draw: () => (
      <>
        <Path d={PIZZA} fill={SHADOW} opacity={0.08} transform="translate(1 2)" />
        <Path d={PIZZA} fill="#F5CF6E" />
        <Path d="M11 17 C 24 10, 40 10, 53 17 L 50.5 21.5 C 39 15.5, 25 15.5, 13.5 21.5 Z" fill="#D18B45" />
        {[
          [27, 26, 4.2],
          [38, 27, 3.8],
          [32, 39, 3.6],
        ].map(([x, y, r]) => (
          <G key={`p${x}`}>
            <Circle cx={x} cy={y} r={r} fill="#C8432F" />
            <Circle cx={x! - 1} cy={y! - 1} r={0.8} fill="#9E2F20" />
            <Circle cx={x! + 1.2} cy={y! + 0.9} r={0.7} fill="#9E2F20" />
          </G>
        ))}
        <Leaf x={33.5} y={32} angle={30} rx={2.6} ry={1.4} fill={LEAF_DARK} />
      </>
    ),
  },
  soup: {
    tile: TILE.blush,
    draw: () => (
      <>
        <Bowl fill="#E2733A" />
        <Path d="M24 33 C 24 27, 34 25, 37 30 C 40 35, 33 39, 30 36 C 28 34, 30 31, 32.5 32" stroke="#FBE3CF" strokeWidth={2} fill="none" strokeLinecap="round" />
        {[
          [22, 25],
          [42, 26],
          [44, 39],
          [24, 42],
          [35, 45],
        ].map(([x, y]) => (
          <Circle key={`h${x}`} cx={x} cy={y} r={1.2} fill={LEAF} />
        ))}
      </>
    ),
  },
  beans: {
    tile: TILE.sage,
    draw: () => (
      <>
        <Bowl fill="#EFD9AE" />
        {[
          [24, 22],
          [31, 21],
          [38, 22],
          [20, 29],
          [27, 28],
          [34, 28],
          [41, 29],
          [23, 36],
          [30, 35],
          [37, 36],
          [44, 36],
          [26, 43],
          [33, 42],
          [40, 43],
        ].map(([x, y]) => (
          <G key={`c${x}-${y}`}>
            <Circle cx={x} cy={y} r={3.3} fill="#D49A47" />
            <Circle cx={x! - 1} cy={y! - 1} r={1} fill="#EAC27E" />
          </G>
        ))}
      </>
    ),
  },
  plate: {
    tile: TILE.stone,
    draw: () => (
      <>
        <Path d="M9 14 L 9 21 M 11.5 14 L 11.5 21 M 14 14 L 14 21" stroke="#9AA096" strokeWidth={1.3} strokeLinecap="round" />
        <Path d="M9 21 C 9 24.5, 14 24.5, 14 21" stroke="#9AA096" strokeWidth={1.3} fill="none" />
        <Line x1={11.5} y1={24} x2={11.5} y2={50} stroke="#9AA096" strokeWidth={2.2} strokeLinecap="round" />
        <Path d="M53 14 C 57 18, 57 28, 54 31 L 54 50" stroke="#9AA096" strokeWidth={2.2} strokeLinecap="round" fill="none" />
        <Plate r={18} />
      </>
    ),
  },
};

/** The drawing and tile colour for a kind, for the review sheet in tests/tools. */
export function foodArtParts(kind: FoodArtKind): { tile: string; drawing: ReactElement } {
  return { tile: ART[kind].tile, drawing: ART[kind].draw() };
}

export interface FoodArtProps {
  kind: FoodArtKind;
  /** Width and height of a square tile. Ignored when `height` is set. */
  size?: number;
  /** A full-width banner of this height, with the picture in the middle. */
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A drawn food picture on its tile. Decorative: the food's name is always shown beside it. */
export const FoodArt = memo(function FoodArt({ kind, size = 56, height, radius = RADII.md, style, testID }: FoodArtProps) {
  const art = ART[kind];
  const side = height ?? size;
  return (
    <View
      style={[styles.tile, { width: height === undefined ? size : '100%', height: side, borderRadius: radius, backgroundColor: art.tile }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      testID={testID}
    >
      <Svg width={side} height={side} viewBox="0 0 64 64">
        {art.draw()}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
