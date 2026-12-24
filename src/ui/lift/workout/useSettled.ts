import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

const IOS = Platform.OS === 'ios';

/**
 * Runs an action once a number still being typed is saved. A field saves when
 * it loses focus, so with the keyboard up this closes it and waits.
 */
export function settle(action: () => void) {
  if (!IOS || !Keyboard.isVisible()) {
    Keyboard.dismiss();
    action();
    return;
  }
  const sub = Keyboard.addListener('keyboardDidHide', () => {
    sub.remove();
    action();
  });
  Keyboard.dismiss();
}

/** True while the keyboard is up. */
export function useKeyboardUp(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(IOS ? 'keyboardWillShow' : 'keyboardDidShow', () => setUp(true));
    const hide = Keyboard.addListener(IOS ? 'keyboardWillHide' : 'keyboardDidHide', () => setUp(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return up;
}
