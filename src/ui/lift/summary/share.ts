import { shareAsync } from 'expo-sharing';
import type { RefObject } from 'react';
import { captureRef, releaseCapture } from 'react-native-view-shot';

/** Takes a picture of the view at the screen's pixel density and opens the share sheet. True when the sheet opened. */
export async function shareView(view: RefObject<unknown>): Promise<boolean> {
  try {
    const uri = await captureRef(view as Parameters<typeof captureRef>[0], { format: 'png', result: 'tmpfile' });
    try {
      await shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png' });
    } finally {
      releaseCapture(uri);
    }
    return true;
  } catch (error) {
    console.warn('Sharing the summary failed', error);
    return false;
  }
}
