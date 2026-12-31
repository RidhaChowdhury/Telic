import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

const IOS = Platform.OS === 'ios';

/** True while the keyboard is up. Only for how much room there is: `settle` knows whether a number is being typed. */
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
