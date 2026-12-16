/**
 * Profile photos: permission handling, picking, resizing limits and where uploads go. The storage
 * policies on the server are the real boundary; these checks keep the app from ever asking for
 * anything else.
 */
import { AvatarError, pickAvatar, removeAvatarFile, uploadAvatar } from '@/features/profile/avatar';

const USER = '11111111-1111-4111-8111-111111111111';

const mockPicker = {
  requestCameraPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
};
// Delegates at call time: the factory runs (hoisted) before `mockPicker` is initialised.
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: () => mockPicker.requestCameraPermissionsAsync(),
  requestMediaLibraryPermissionsAsync: () => mockPicker.requestMediaLibraryPermissionsAsync(),
  launchCameraAsync: (options: unknown) => mockPicker.launchCameraAsync(options),
  launchImageLibraryAsync: (options: unknown) => mockPicker.launchImageLibraryAsync(options),
}));

const mockResize = jest.fn();
const mockSave = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => ({ resize: mockResize, renderAsync: async () => ({ saveAsync: mockSave }) }),
  },
}));

let mockBytes = new ArrayBuffer(10);
jest.mock('expo-file-system', () => ({
  File: class {
    async arrayBuffer() {
      return mockBytes;
    }
  },
}));

const mockStorage = { upload: jest.fn(), remove: jest.fn() };
const mockFrom = jest.fn(() => mockStorage);
let mockClient: unknown = { storage: { from: mockFrom } };
jest.mock('@/services/supabase/client', () => ({ getSupabase: () => mockClient }));

beforeEach(() => {
  mockClient = { storage: { from: mockFrom } };
  mockBytes = new ArrayBuffer(10);
  mockSave.mockResolvedValue({ uri: 'file:///cache/resized.jpg' });
  mockStorage.upload.mockResolvedValue({ data: { path: 'x' }, error: null });
  mockStorage.remove.mockResolvedValue({ data: [], error: null });
});

describe('pickAvatar', () => {
  it('explains how to allow the camera when access is refused', async () => {
    mockPicker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false });
    await expect(pickAvatar('camera')).rejects.toThrow(new AvatarError('FORM needs camera access to take a photo. You can allow it in your device settings.'));
    expect(mockPicker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it('explains how to allow photos when access is refused', async () => {
    mockPicker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ granted: false });
    await expect(pickAvatar('library')).rejects.toThrow(/access to your photos/);
    expect(mockPicker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });

  it('returns null when the person cancels', async () => {
    mockPicker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ granted: true });
    mockPicker.launchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: null });
    expect(await pickAvatar('library')).toBeNull();
  });

  it('asks for a square image without location data', async () => {
    mockPicker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true });
    mockPicker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///photo.jpg' }] });
    expect(await pickAvatar('camera')).toBe('file:///photo.jpg');
    expect(mockPicker.launchCameraAsync).toHaveBeenCalledWith(expect.objectContaining({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], exif: false }));
  });

  it('returns null when the picker reports no image', async () => {
    mockPicker.requestMediaLibraryPermissionsAsync.mockResolvedValue({ granted: true });
    mockPicker.launchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [] });
    expect(await pickAvatar('library')).toBeNull();
  });
});

describe('uploadAvatar', () => {
  it('resizes to 512 px JPEG and uploads into the owner’s own folder under a new name', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(1_765_000_000_000);
    const path = await uploadAvatar(USER.toUpperCase(), 'file:///photo.jpg');
    expect(path).toBe(`${USER}/avatar-1765000000000.jpg`);
    expect(mockResize).toHaveBeenCalledWith({ width: 512, height: 512 });
    expect(mockSave).toHaveBeenCalledWith({ compress: 0.8, format: 'jpeg' });
    expect(mockFrom).toHaveBeenCalledWith('avatars');
    expect(mockStorage.upload).toHaveBeenCalledWith(path, mockBytes, { contentType: 'image/jpeg', upsert: false, cacheControl: '3600' });
  });

  it.each(['../11111111-1111-4111-8111-111111111111', '------------------------------------', '11111111-1111-4111-8111-11111111111', '', 'public', `${USER}/..`])(
    'refuses an account id that is not a UUID: %p',
    async (userId) => {
      await expect(uploadAvatar(userId, 'file:///photo.jpg')).rejects.toThrow('Your account could not be verified. Sign in again.');
      expect(mockStorage.upload).not.toHaveBeenCalled();
    },
  );

  it('needs an account', async () => {
    mockClient = null;
    await expect(uploadAvatar(USER, 'file:///photo.jpg')).rejects.toThrow('Profile photos need an account. Sign in to add one.');
  });

  it('refuses an empty image', async () => {
    mockBytes = new ArrayBuffer(0);
    await expect(uploadAvatar(USER, 'file:///photo.jpg')).rejects.toThrow('That photo could not be read. Try another one.');
    expect(mockStorage.upload).not.toHaveBeenCalled();
  });

  it('accepts an image of exactly 2 MB', async () => {
    mockBytes = new ArrayBuffer(2 * 1024 * 1024);
    await expect(uploadAvatar(USER, 'file:///photo.jpg')).resolves.toMatch(/\.jpg$/);
  });

  it('refuses an image over 2 MB even after resizing', async () => {
    mockBytes = new ArrayBuffer(2 * 1024 * 1024 + 1);
    await expect(uploadAvatar(USER, 'file:///photo.jpg')).rejects.toThrow('That photo is too large. Try another one.');
    expect(mockStorage.upload).not.toHaveBeenCalled();
  });

  it('says when the device is offline', async () => {
    mockStorage.upload.mockResolvedValue({ data: null, error: { message: 'Network request failed' } });
    await expect(uploadAvatar(USER, 'file:///photo.jpg')).rejects.toThrow("You're offline. Try again when you're connected.");
  });

  it('does not pass server error details on to the person', async () => {
    mockStorage.upload.mockResolvedValue({ data: null, error: { message: 'new row violates row-level security policy for table "objects"' } });
    const error = await uploadAvatar(USER, 'file:///photo.jpg').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AvatarError);
    expect((error as Error).message).toBe('The photo could not be uploaded. Please try again.');
  });
});

describe('removeAvatarFile', () => {
  it('removes the previous photo', async () => {
    await removeAvatarFile(`${USER}/avatar-1.jpg`);
    expect(mockStorage.remove).toHaveBeenCalledWith([`${USER}/avatar-1.jpg`]);
  });

  it.each([null, undefined, ''])('does nothing without a path (%p)', async (path) => {
    await removeAvatarFile(path);
    expect(mockStorage.remove).not.toHaveBeenCalled();
  });

  it('does nothing without an account', async () => {
    mockClient = null;
    await removeAvatarFile(`${USER}/avatar-1.jpg`);
    expect(mockStorage.remove).not.toHaveBeenCalled();
  });

  it('ignores failures: the old file is private and replaced anyway', async () => {
    mockStorage.remove.mockRejectedValue(new Error('offline'));
    await expect(removeAvatarFile(`${USER}/avatar-1.jpg`)).resolves.toBeUndefined();
  });
});
