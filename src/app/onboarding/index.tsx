import * as AppleAuthentication from 'expo-apple-authentication';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { rememberAppleSignIn } from '@/data/account';
import { useLog } from '@/state/LogContext';
import { Button, Column, Text } from '@/ui/kit';
import { radius, size, space } from '@/ui/tokens';

/** ON-1: one screen, one main button. "Not now" keeps the app fully usable without an account. */
export default function Welcome() {
  const insets = useSafeAreaInsets();
  const scheme = useColorScheme();
  const { restoreFromServer } = useLog();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS === 'ios')
      AppleAuthentication.isAvailableAsync()
        .then(setAppleAvailable)
        .catch(() => setAppleAvailable(false));
  }, []);

  const signIn = async () => {
    setError(null);
    try {
      const c = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME],
      });
      const name = [c.fullName?.givenName, c.fullName?.familyName].filter(Boolean).join(' ') || null;
      const account = await rememberAppleSignIn({ appleUserId: c.user, identityToken: c.identityToken, name });
      // Same Apple ID on a new phone: bring the logs back before Health is read.
      if (account.linked) await restoreFromServer();
      router.push('/onboarding/health');
    } catch (e) {
      // Cancelling the Apple sheet is not an error worth showing.
      const code = (e as { code?: string }).code;
      if (code !== 'ERR_REQUEST_CANCELED')
        setError('Sign in didn’t finish. You can try again, or continue and sign in later under You.');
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
        {appleAvailable ? (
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
          title={appleAvailable ? 'Not now' : 'Continue'}
          kind={appleAvailable ? 'secondary' : 'primary'}
          testID="onboarding-skip-signin"
          onPress={() => router.push('/onboarding/health')}
        />
        {error ? (
          <Text variant="small" tone="muted" textAlign="center">
            {error}
          </Text>
        ) : null}
        <Text variant="small" tone="muted" textAlign="center">
          Your health data is uploaded so the coach can work. It is never sold or used for ads.
        </Text>
      </Column>
    </Column>
  );
}
