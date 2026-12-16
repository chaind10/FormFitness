/** Web: download the export as a file. */
export class ExportShareError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExportShareError';
  }
}

export async function shareJsonFile(fileName: string, json: string): Promise<void> {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    // Give the browser a moment to start the download before releasing the data.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}
