import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';

import { fontFamily } from '../tokens';

const FACES = [
  {
    fontFamily,
    fontDefinitions: [
      { path: Figtree_400Regular, weight: 400 as const, style: 'normal' as const },
      { path: Figtree_500Medium, weight: 500 as const, style: 'normal' as const },
      { path: Figtree_600SemiBold, weight: 600 as const, style: 'normal' as const },
      { path: Figtree_700Bold, weight: 700 as const, style: 'normal' as const },
    ],
  },
];

/** Loading takes milliseconds from inside the app. Past this, show the app in the system font. */
const GIVE_UP_MS = 3000;

/** True once text can be drawn: the fonts loaded, failed, or took too long. Never stays false. */
export function useFontsReady(): boolean {
  const [loaded, error] = useFonts(FACES);
  const [gaveUp, setGaveUp] = useState(false);
  const ready = loaded || error !== null || gaveUp;
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setGaveUp(true), GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [ready]);
  return ready;
}
