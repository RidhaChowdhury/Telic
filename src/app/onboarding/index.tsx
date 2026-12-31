import * as AppleAuthentication from 'expo-apple-authentication';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { signInWithApple } from '@/state/account';
import { useLogActions } from '@/state/LogContext';
import { restoreEnd } from '@/state/restore';
import { restoreLine, type RestoreEnd } from '@/ui/consent/restoreText';
import { Button, Column, Text } from '@/ui/kit';
import { radius, size, space } from '@/ui/tokens';

/** ON-1: one screen, one main button. "Not now" keeps the app fully usable without an account. */
export default function Welcome() {
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme();
  const { restoreFromServer } = useLogActions();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [ended, setEnded] = useState<RestoreEnd | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'ios')
      AppleAuthentication.isAvailableAsync()
        .then(setAppleAvailable)
        .catch(() => setAppleAvailable(false));
  }, []);

  const signIn = async () => {
    setEnded(null);
    try {
      const account = await signInWithApple();
      if (!account?.linked) return setEnded('failed');
      // Same Apple ID on a new phone: bring the logs back before Health is read.
      // Going on after a failure would start an empty log beside the one on the server.
      setRestoring(true);
      const end = await restoreEnd(await restoreFromServer());
      if (end) setEnded(end);
      else router.push('/onboarding/health');
    } catch {
      setEnded('failed');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <Column flex={1} backgroundColor="page" paddingTop={insets.top} paddingBottom={insets.bottom + space.m}>
      <Column flex={1} justifyContent="center" gap="m" paddingHorizontal="m">
        <Column
          width={size.button}
          height={size.button}
          borderRadius="card"
          backgroundColor="ink"
          alignItems="center"
          justifyContent="center"
        >
          <Text variant="largeTitle" tone="onInk">
            T
          </Text>
        </Column>
        <Column gap="s">
          <Text variant="largeTitle" role="heading">
            Telic
          </Text>
          <Text variant="call" tone="muted">
            Know what to do today. Log it in seconds.
          </Text>
        </Column>
      </Column>
      <Column gap="s" paddingHorizontal="m">
        {appleAvailable && ended !== 'none' ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={
              scheme !== 'dark'
                ? AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
                : AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
            }
            cornerRadius={radius.l}
            style={{ height: size.button }}
            onPress={signIn}
          />
        ) : null}
        <Button
          title={appleAvailable && ended !== 'none' ? 'Not now' : 'Continue'}
          kind={appleAvailable && ended !== 'none' ? 'secondary' : 'primary'}
          disabled={restoring}
          testID="onboarding-skip-signin"
          onPress={() => router.push('/onboarding/health')}
        />
        {restoring || ended ? (
          <Text variant="small" tone="muted" textAlign="center" aria-live="polite" testID="onboarding-restore">
            {ended && !restoring ? restoreLine(ended) : 'Restoring your logs.'}
          </Text>
        ) : null}
        <Text variant="small" tone="muted" textAlign="center">
          What you log stays on this iPhone until you agree to back it up. It is never sold or used for ads.
        </Text>
      </Column>
    </Column>
  );
}
