/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo/ios',
  testMatch: ['<rootDir>/tests/{unit,integration}/**/*.test.{ts,tsx}'],
  // Reanimated and its worklets runtime pick their JS (web) implementations under Jest.
  resolver: 'react-native-reanimated/jest/resolver',
  setupFiles: ['<rootDir>/tests/setup/env.ts'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup/after-env.ts'],
  moduleNameMapper: {
    '^lucide-react-native$': '<rootDir>/tests/mocks/lucide-react-native.ts',
    '^@shared/(.*)$': '<rootDir>/supabase/functions/_shared/$1',
    '^@/assets/(.*)$': '<rootDir>/assets/$1',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|standard-navigation|react-native-svg|lucide-react-native|@supabase/.*|zustand|@tanstack/.*)',
  ],
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    'supabase/functions/_shared/**/*.ts',
    '!src/app/**',
    '!**/*.d.ts',
  ],
  coverageReporters: ['text-summary', 'lcov'],
  clearMocks: true,
  restoreMocks: true,
};
