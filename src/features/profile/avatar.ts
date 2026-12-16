/**
 * Profile photos. Images are resized on the device (max 512 px, JPEG), uploaded to the private
 * `avatars` bucket under the owner's folder, and displayed through short-lived signed URLs.
 * Storage policies on the server reject any path outside the owner's folder.
 */
import { useQuery } from '@tanstack/react-query';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { getSupabase } from '@/services/supabase/client';
import { isUuid } from '@/utils/ids';

const BUCKET = 'avatars';
const MAX_SIDE = 512;
const MAX_BYTES = 2 * 1024 * 1024;
const SIGNED_URL_SECONDS = 60 * 60;

export class AvatarError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AvatarError';
  }
}

/** A signed URL for the stored photo, refreshed before it expires. */
export function useAvatarUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ['profiles', 'avatar', path ?? null],
    enabled: Boolean(path),
    staleTime: (SIGNED_URL_SECONDS - 10 * 60) * 1000,
    gcTime: SIGNED_URL_SECONDS * 1000,
    retry: 1,
    queryFn: async () => {
      const supabase = getSupabase();
      if (!supabase || !path) return null;
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS);
      if (error) return null;
      return data.signedUrl;
    },
  });
}

export type PickSource = 'library' | 'camera';

/** Lets the person choose and crop a photo. Returns a local URI, or null if they cancelled. */
export async function pickAvatar(source: PickSource): Promise<string | null> {
  const permission =
    source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new AvatarError(
      source === 'camera'
        ? 'FORM needs camera access to take a photo. You can allow it in your device settings.'
        : 'FORM needs access to your photos to choose one. You can allow it in your device settings.',
    );
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.9, exif: false };
  const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled) return null;
  return result.assets[0]?.uri ?? null;
}

async function toUploadBytes(uri: string): Promise<ArrayBuffer> {
  const context = ImageManipulator.manipulate(uri);
  context.resize({ width: MAX_SIDE, height: MAX_SIDE });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
  const bytes = Platform.OS === 'web' ? await (await fetch(saved.uri)).arrayBuffer() : await new File(saved.uri).arrayBuffer();
  if (bytes.byteLength === 0) throw new AvatarError('That photo could not be read. Try another one.');
  if (bytes.byteLength > MAX_BYTES) throw new AvatarError('That photo is too large. Try another one.');
  return bytes;
}

/** Uploads a new photo and returns its storage path (relative to the bucket). */
export async function uploadAvatar(userId: string, uri: string): Promise<string> {
  const supabase = getSupabase();
  if (!supabase) throw new AvatarError('Profile photos need an account. Sign in to add one.');
  // The folder name is the account id; anything else would be refused by the storage policies.
  if (!isUuid(userId)) throw new AvatarError('Your account could not be verified. Sign in again.');
  const bytes = await toUploadBytes(uri);
  // A new name each time, so cached copies of the old photo are never shown.
  const path = `${userId.toLowerCase()}/avatar-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg', upsert: false, cacheControl: '3600' });
  if (error) throw new AvatarError(/network|fetch/i.test(error.message) ? "You're offline. Try again when you're connected." : 'The photo could not be uploaded. Please try again.');
  return path;
}

/** Removes a previous photo; failures are ignored (the file is private and replaced anyway). */
export async function removeAvatarFile(path: string | null | undefined): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !path) return;
  try {
    await supabase.storage.from(BUCKET).remove([path]);
  } catch {
    // ignore
  }
}
