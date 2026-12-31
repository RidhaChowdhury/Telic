import { Directory, File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

import type { ShareFile } from './shareFile';

/** The cache is never backed up to iCloud, and the folder is emptied before each new file. */
const folder = () => new Directory(Paths.cache, 'export');

export async function clearExports(): Promise<void> {
  const dir = folder();
  if (dir.exists) dir.delete();
}

/** Writes the file for the share sheet. Resolves with where it is. */
export async function writeExport(file: ShareFile): Promise<string> {
  await clearExports();
  const dir = folder();
  dir.create({ intermediates: true });
  const out = new File(dir, file.name);
  out.create();
  await out.write(file.bytes);
  return out.uri;
}

/** Opens Apple's share sheet, where the person picks where the file goes. */
export const shareExport = (uri: string): Promise<void> =>
  shareAsync(uri, { mimeType: 'application/zip', UTI: 'public.zip-archive' });
