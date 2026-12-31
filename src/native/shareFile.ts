/** A file that was made on this phone and leaves it only where the person sends it. */
export interface ShareFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/**
 * The version for the web preview and tests, where there is no share sheet: the file is downloaded. shareFile.ios.ts is
 * the real one.
 */
let made: { url: string; name: string } | null = null;

export async function clearExports(): Promise<void> {
  if (made) URL.revokeObjectURL(made.url);
  made = null;
}

export async function writeExport(file: ShareFile): Promise<string> {
  await clearExports();
  made = { url: URL.createObjectURL(new Blob([file.bytes as BlobPart], { type: 'application/zip' })), name: file.name };
  return made.url;
}

export async function shareExport(uri: string): Promise<void> {
  const link = document.createElement('a');
  link.href = uri;
  link.download = made?.name ?? 'telic.zip';
  link.click();
}
