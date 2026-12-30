import { router, useNavigation } from 'expo-router';
import { useRef } from 'react';

/**
 * Closes the water sheet, and the + sheet if that is what opened it. Not dismissAll: opened from
 * Recovery, that would throw Recovery away too.
 */
export function useCloseSheets(): () => void {
  const navigation = useNavigation();
  const closing = useRef(false);
  return () => {
    // The sheet takes a moment to go down. A second tap in that time would close the screen behind it.
    if (closing.current) return;
    closing.current = true;
    const state = navigation.getState();
    const index = state?.index ?? 0;
    const count = state?.routes[index - 1]?.name === 'add' ? 2 : 1;
    // Opened by a link, with nothing underneath to go back to.
    if (index < count) router.replace('/');
    else router.dismiss(count);
  };
}
