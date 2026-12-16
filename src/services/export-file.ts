/**
 * Hands an export to the system share sheet (save to Files, AirDrop, email…). The file lives in the
 * app's private cache; earlier exports are removed first so personal data doesn't pile up there.
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export class ExportShareError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExportShareError';
  }
}

function removeOldExports(dir: Directory): void {
  try {
    for (const entry of dir.list()) {
      if (entry instanceof File && /^form-export-.*\.json$/.test(entry.name)) entry.delete();
    }
  } catch {
    // Cleanup is best-effort.
  }
}

export async function shareJsonFile(fileName: string, json: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new ExportShareError('Sharing isn’t available on this device.');
  removeOldExports(Paths.cache);
  const file = new File(Paths.cache, fileName);
  await file.write(json);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Your FORM data' });
}
