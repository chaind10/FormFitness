import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, useColorScheme } from 'react-native';

import type { ThemePreference } from '@/features/profile/types';
import { getDevicePref, setDevicePref } from '@/services/storage/device-prefs';
import { COLORS, type ColorScheme, type ThemeColors } from '@/theme/tokens';

export interface Theme {
  scheme: ColorScheme;
  colors: ThemeColors;
  preference: ThemePreference;
  /** True when the person asked the system to reduce motion: skip non-essential animation. */
  reduceMotion: boolean;
  setPreference(preference: ThemePreference): void;
}

const ThemeContext = createContext<Theme | null>(null);

const PREF_KEY = 'theme';

function readStoredPreference(): ThemePreference {
  const stored = getDevicePref(PREF_KEY);
  return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
}

function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (mounted) setReduceMotion(value);
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  return reduceMotion;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>(readStoredPreference);
  const reduceMotion = useReduceMotion();

  // FORM is designed dark-first, so "system" falls back to dark when the platform reports nothing.
  const scheme: ColorScheme = preference === 'system' ? (system === 'light' ? 'light' : 'dark') : preference;

  const setPreference = (next: ThemePreference) => {
    setPreferenceState(next);
    setDevicePref(PREF_KEY, next);
  };

  const value: Theme = { scheme, colors: COLORS[scheme], preference, reduceMotion, setPreference };
  return <ThemeContext value={value}>{children}</ThemeContext>;
}

export function useTheme(): Theme {
  const theme = use(ThemeContext);
  if (!theme) throw new Error('useTheme must be used inside <ThemeProvider>.');
  return theme;
}

/** The theme, or null outside the provider (used by error boundaries that may sit above it). */
export function useOptionalTheme(): Theme | null {
  return use(ThemeContext);
}

export function useColors(): ThemeColors {
  return useTheme().colors;
}
