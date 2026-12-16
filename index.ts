/**
 * App entry. Global settings that must precede every other module go here, before Expo Router
 * loads any route (on the web, routes are split into chunks that can load in any order).
 */
import './src/utils/zod-setup';
import 'expo-router/entry';
