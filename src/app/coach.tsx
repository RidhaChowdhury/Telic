import { router } from 'expo-router';
import { useState } from 'react';

import { sendCoachMessage } from '@/state/coach';
import { useLog, useLogActions } from '@/state/LogContext';
import { Screen } from '@/ui/components';
import { TextField } from '@/ui/fields';
import { Button, Card, Column, Text } from '@/ui/kit';

/**
 * Coach chat: a Pro feature, stubbed in v1 (docs/PRD.md 4.5). Free users see
 * what Pro adds; the Pro preview switch in Settings shows the chat shell,
 * which answers "not switched on" until the server's /v1/coach/chat exists.
 */
export default function Coach() {
  const entitlement = useLog((s) => s.log.entitlement);
  const { current } = useLogActions();
  const [text, setText] = useState('');
  const [thread, setThread] = useState<{ from: 'you' | 'coach'; text: string }[]>([]);
  const [busy, setBusy] = useState(false);

  if (entitlement === 'free') {
    return (
      <Screen>
        <Card>
          <Text variant="largeTitle" role="heading">
            Telic Pro
          </Text>
          <Text>
            Ask the coach anything about your plan, and it adjusts the week around your answers: travel, a sore knee, a race in
            six weeks.
          </Text>
          <Text variant="strong">Your Daily Call, loggers and Apple Health import stay free.</Text>
          <Text variant="small" tone="muted">
            Purchases are not switched on in this build.
          </Text>
          <Button
            title="Preview Pro in Account"
            kind="quiet"
            onPress={() => router.push({ pathname: '/settings/[area]', params: { area: 'account' } })}
          />
        </Card>
      </Screen>
    );
  }

  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setThread((x) => [...x, { from: 'you', text: t }]);
    setText('');
    setBusy(true);
    const res = await sendCoachMessage(t, current().consents.coach?.granted === true).catch(() => ({
      unavailable: true as const,
    }));
    setThread((x) => [
      ...x,
      {
        from: 'coach',
        text: 'reply' in res ? res.reply : 'Coach chat is not switched on yet. The Daily Call still updates every morning.',
      },
    ]);
    setBusy(false);
  };

  return (
    <Screen>
      <Column gap="gap">
        {thread.map((m, i) => {
          const mine = m.from === 'you';
          const tone = mine ? 'onInk' : 'ink';
          return (
            <Card
              key={i}
              gap="xs"
              maxWidth="85%"
              alignSelf={mine ? 'flex-end' : 'flex-start'}
              backgroundColor={mine ? 'ink' : 'tone'}
            >
              <Text variant="label" tone={tone}>
                {mine ? 'You' : 'Coach'}
              </Text>
              <Text tone={tone}>{m.text}</Text>
            </Card>
          );
        })}
      </Column>
      <TextField value={text} onChangeText={setText} placeholder="Ask about today or this week" onSubmit={send} />
      <Button title={busy ? 'Sending' : 'Send'} onPress={send} />
    </Screen>
  );
}
