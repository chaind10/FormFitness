// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'supabase/functions/**/index.ts', 'supabase/functions/**/handler.ts', 'coverage/*', '.expo/*'],
  },
  {
    rules: {
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'prefer-const': 'error',
      'react/no-danger': 'error',
    },
  },
  {
    // The TypeScript plugin is only registered for TypeScript files.
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // Deno-only wiring imports `npm:` specifiers, which Node's resolver cannot follow; `deno check` covers these files.
    files: ['supabase/functions/_shared/deno/**/*.ts'],
    rules: { 'import/no-unresolved': ['error', { ignore: ['^npm:'] }] },
  },
  {
    files: ['tests/**/*', 'scripts/**/*', '*.config.js'],
    rules: { 'no-console': 'off' },
  },
]);
