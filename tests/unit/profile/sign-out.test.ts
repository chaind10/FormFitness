/**
 * Signing out: never during a workout, a last sync first, unsynced changes are only dropped after
 * an explicit "sign out anyway", reminders stop, and this device's copy of the account is wiped
 * only once sign-out really starts.
 */
import { act, renderHook } from '@testing-library/react-native';

import { useSignOut } from '@/features/profile/useSignOut';

const mockConfirm = jest.fn();
const mockAlert = jest.fn();
const mockToast = jest.fn();
const mockFinalSync = jest.fn();
const mockCancelWipe = jest.fn();
const mockWipeOnClose = jest.fn();
const mockSignOut = jest.fn();
const mockLeave = jest.fn();
const mockSyncReminders = jest.fn();
let mockMode: 'cloud' | 'local' = 'cloud';
let mockActiveSession: unknown = null;

jest.mock('@/components/ui/Dialog', () => ({
  useDialog: () => ({ confirm: (o: unknown) => mockConfirm(o), alert: (o: unknown) => mockAlert(o) }),
}));
jest.mock('@/components/ui/Toast', () => ({ useToast: () => ({ show: (...a: unknown[]) => mockToast(...a) }) }));
jest.mock('@/services/data/DataProvider', () => ({
  useData: () => ({ mode: mockMode, finalSync: () => mockFinalSync(), wipeOnClose: () => mockWipeOnClose() }),
}));
jest.mock('@/features/workouts/active/ActiveWorkoutProvider', () => ({
  useActiveWorkout: (select: (s: { session: unknown }) => unknown) => select({ session: mockActiveSession }),
}));
jest.mock('@/features/auth/service', () => ({ signOut: (scope: string) => mockSignOut(scope) }));
jest.mock('@/features/auth/AuthProvider', () => ({ leaveLocalMode: () => mockLeave() }));
jest.mock('@/services/notifications', () => ({ syncReminders: (r: unknown) => mockSyncReminders(r) }));

beforeEach(() => {
  mockMode = 'cloud';
  mockActiveSession = null;
  mockConfirm.mockResolvedValue(true);
  mockAlert.mockResolvedValue(undefined);
  mockFinalSync.mockResolvedValue(0);
  mockWipeOnClose.mockReturnValue(mockCancelWipe);
  mockSignOut.mockResolvedValue(undefined);
  mockSyncReminders.mockResolvedValue(undefined);
});

async function signOut(options?: { everywhere?: boolean }) {
  const { result } = await renderHook(() => useSignOut());
  await act(() => result.current.signOut(options));
  return result;
}

describe('useSignOut', () => {
  it('syncs, confirms, stops reminders, arranges the wipe and signs out this device', async () => {
    await signOut();
    expect(mockFinalSync).toHaveBeenCalled();
    expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Sign out?', confirmLabel: 'Sign out' }));
    expect(mockSyncReminders).toHaveBeenCalledWith([]);
    expect(mockWipeOnClose).toHaveBeenCalled();
    expect(mockSignOut).toHaveBeenCalledWith('local');
    // Order matters: reminders stop and the wipe is armed before the session ends.
    expect(mockSyncReminders.mock.invocationCallOrder[0]).toBeLessThan(mockSignOut.mock.invocationCallOrder[0]!);
    expect(mockWipeOnClose.mock.invocationCallOrder[0]).toBeLessThan(mockSignOut.mock.invocationCallOrder[0]!);
  });

  it('signs out everywhere when asked', async () => {
    await signOut({ everywhere: true });
    expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Sign out everywhere?' }));
    expect(mockSignOut).toHaveBeenCalledWith('global');
  });

  it('refuses while a workout is in progress', async () => {
    mockActiveSession = { id: 'active' };
    await signOut();
    expect(mockAlert).toHaveBeenCalledWith(expect.objectContaining({ title: 'Finish your workout first' }));
    expect(mockFinalSync).not.toHaveBeenCalled();
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(mockWipeOnClose).not.toHaveBeenCalled();
  });

  it('does nothing when the person changes their mind', async () => {
    mockConfirm.mockResolvedValue(false);
    await signOut();
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(mockWipeOnClose).not.toHaveBeenCalled();
    expect(mockSyncReminders).not.toHaveBeenCalled();
  });

  it.each([
    [1, '1 change on this device hasn’t reached your account yet. If you sign out now, it will be lost.'],
    [3, '3 changes on this device haven’t reached your account yet. If you sign out now, they will be lost.'],
  ])('warns plainly about %p unsynced changes', async (count, text) => {
    mockFinalSync.mockResolvedValue(count);
    mockConfirm.mockResolvedValue(false);
    await signOut();
    const options = mockConfirm.mock.calls[0][0];
    expect(options).toMatchObject({ title: 'Some changes haven’t synced', confirmLabel: 'Sign out anyway', destructive: true });
    expect(options.message).toContain(text);
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('warns when the last sync could not run at all', async () => {
    mockFinalSync.mockRejectedValue(new Error('offline'));
    mockConfirm.mockResolvedValue(false);
    await signOut();
    expect(mockConfirm.mock.calls[0][0]).toMatchObject({ destructive: true, message: expect.stringContaining('couldn’t check') });
  });

  it('signs out anyway only after the explicit choice', async () => {
    mockFinalSync.mockResolvedValue(2);
    mockConfirm.mockResolvedValue(true);
    await signOut();
    expect(mockSignOut).toHaveBeenCalledWith('local');
  });

  it('keeps the data and reports a plain message when signing out fails', async () => {
    mockSignOut.mockRejectedValue(new Error('internal: socket hang up at 10.0.0.1'));
    await signOut();
    expect(mockCancelWipe).toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith('Could not sign out. Please try again.', { tone: 'error' });
  });

  it('leaves device-only mode without contacting a server', async () => {
    mockMode = 'local';
    await signOut();
    expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Leave device-only mode?' }));
    expect(mockLeave).toHaveBeenCalled();
    expect(mockSyncReminders).toHaveBeenCalledWith([]);
    expect(mockFinalSync).not.toHaveBeenCalled();
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(mockWipeOnClose).not.toHaveBeenCalled();
  });

  it('stays in device-only mode when the person cancels', async () => {
    mockMode = 'local';
    mockConfirm.mockResolvedValue(false);
    await signOut();
    expect(mockLeave).not.toHaveBeenCalled();
  });

  it('ignores a second tap while signing out', async () => {
    let release: () => void = () => undefined;
    mockFinalSync.mockReturnValue(new Promise<number>((resolve) => (release = () => resolve(0))));
    const { result } = await renderHook(() => useSignOut());
    let first: Promise<void> = Promise.resolve();
    await act(async () => {
      first = result.current.signOut();
    });
    expect(result.current.busy).toBe(true);
    await act(() => result.current.signOut());
    await act(async () => {
      release();
      await first;
    });
    expect(mockFinalSync).toHaveBeenCalledTimes(1);
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(result.current.busy).toBe(false);
  });
});
