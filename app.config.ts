import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * FORM Expo configuration.
 *
 * Only EXPO_PUBLIC_* variables are embedded in the client bundle. Never put private keys
 * (service role keys, USDA keys, AI provider keys) in EXPO_PUBLIC_* variables: those belong in
 * Supabase Edge Function secrets. See docs/SECURITY.md.
 */
/**
 * One variable decides both the native identity (name, bundle id) and the runtime safety rules in
 * src/services/config/env.ts (HTTPS only, no local mode, server required). They must never
 * disagree, or a store build could run with development rules.
 */
const APP_ENVS = ['development', 'preview', 'production', 'test'] as const;
type AppEnv = (typeof APP_ENVS)[number];

function resolveAppEnv(): AppEnv {
  const value = process.env.EXPO_PUBLIC_APP_ENV || 'development';
  if (!(APP_ENVS as readonly string[]).includes(value)) {
    throw new Error(`EXPO_PUBLIC_APP_ENV must be one of ${APP_ENVS.join(', ')} (got "${value}").`);
  }
  const legacy = process.env.APP_ENV;
  if (legacy && legacy !== value) {
    throw new Error(
      `APP_ENV ("${legacy}") and EXPO_PUBLIC_APP_ENV ("${value}") disagree. Set EXPO_PUBLIC_APP_ENV only.`,
    );
  }
  return value as AppEnv;
}

const APP_ENV = resolveAppEnv();
const IS_PROD = APP_ENV === 'production';

const BUNDLE_ID = process.env.FORM_BUNDLE_ID ?? 'app.form.fitness';
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID;

const BRAND_BACKGROUND = '#101211';
const BRAND_ACCENT = '#C8F86B';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: IS_PROD ? 'FORM' : `FORM (${APP_ENV})`,
  slug: 'form',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'form',
  userInterfaceStyle: 'automatic',
  backgroundColor: BRAND_BACKGROUND,
  ios: {
    bundleIdentifier: IS_PROD ? BUNDLE_ID : `${BUNDLE_ID}.${APP_ENV}`,
    supportsTablet: true,
    usesAppleSignIn: true,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
    },
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: [],
      NSPrivacyAccessedAPITypes: [],
    },
  },
  android: {
    package: IS_PROD ? BUNDLE_ID : `${BUNDLE_ID}.${APP_ENV}`,
    adaptiveIcon: {
      backgroundColor: BRAND_BACKGROUND,
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    // Health and nutrition data must not leave the device through unencrypted adb/cloud backups.
    allowBackup: false,
    predictiveBackGestureEnabled: true,
    permissions: ['android.permission.VIBRATE'],
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.ACCESS_COARSE_LOCATION',
    ],
  },
  web: {
    output: 'single',
    bundler: 'metro',
    favicon: './assets/images/favicon.png',
    name: 'FORM',
    themeColor: BRAND_BACKGROUND,
    backgroundColor: BRAND_BACKGROUND,
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: BRAND_BACKGROUND,
        image: './assets/images/splash-icon.png',
        imageWidth: 96,
      },
    ],
    // On-device data is encrypted at rest with SQLCipher; the key lives in the secure keychain/keystore.
    ['expo-sqlite', { useSQLCipher: true }],
    ['expo-secure-store', { faceIDPermission: false, configureAndroidBackup: true }],
    'expo-localization',
    'expo-sharing',
    'expo-apple-authentication',
    'expo-web-browser',
    [
      'expo-camera',
      {
        cameraPermission:
          'FORM uses your camera to scan food barcodes and, if you choose, to photograph meals. Photos stay on your device unless you save them.',
        microphonePermission: false,
        recordAudioAndroid: false,
        barcodeScannerEnabled: true,
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission:
          'FORM uses your photo library only when you choose a profile picture or a food photo.',
        cameraPermission:
          'FORM uses your camera only when you take a profile picture or a food photo.',
        microphonePermission: false,
      },
    ],
    [
      'expo-notifications',
      {
        color: BRAND_ACCENT,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    appEnv: APP_ENV,
    ...(EAS_PROJECT_ID ? { eas: { projectId: EAS_PROJECT_ID } } : {}),
  },
});
