import { useToast } from '@/components/ui/Toast';
import { useUpdateProfile } from '@/features/profile/hooks';
import type { ProfilePatch } from '@/features/profile/repository';
import { friendlyError } from '@/utils/errors';

/** Saves one setting as soon as it changes; failures are reported, never silent. */
export function useProfileSetting() {
  const update = useUpdateProfile();
  const toast = useToast();
  const save = async (patch: ProfilePatch): Promise<boolean> => {
    try {
      await update.mutateAsync(patch);
      return true;
    } catch (e) {
      toast.show(friendlyError(e, 'Could not save that setting. Please try again.'), { tone: 'error' });
      return false;
    }
  };
  return { save, saving: update.isPending };
}
