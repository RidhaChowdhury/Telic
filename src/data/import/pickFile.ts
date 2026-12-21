import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

import { readTable } from './readTable';

const TYPES = [
  'text/csv',
  'text/comma-separated-values',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

/** Opens the Files picker and reads the chosen CSV or Excel file on the phone. Null when cancelled. */
export async function pickTable(): Promise<{ name: string; rows: string[][] } | null> {
  const res = await getDocumentAsync({ type: TYPES, copyToCacheDirectory: true });
  const asset = res.canceled ? undefined : res.assets[0];
  if (!asset) return null;
  const buffer = Platform.OS === 'web' ? await asset.file!.arrayBuffer() : await new File(asset.uri).arrayBuffer();
  return { name: asset.name, rows: readTable(new Uint8Array(buffer)) };
}
