// Runs before each test file. Keep tests deterministic and independent of developer env files.
process.env.EXPO_PUBLIC_APP_ENV = 'test';
process.env.TZ = process.env.TZ ?? 'UTC';
