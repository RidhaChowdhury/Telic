import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { sendCoachMessage } from '@/data/api';
import { useLog } from '@/state/LogContext';
import { Button, Card, Label, Screen } from '@/ui/components';
import { TextField } from '@/ui/fields';
import { space, type, usePalette } from '@/ui/theme';

/**
 * Coach chat: a Pro feature, stubbed in v1 (docs/PRD.md 4.5). Free users see
 * what Pro adds; the Pro preview switch in Settings shows the chat shell,
 * which answers "not switched on" until the server's /v1/coach/chat exists.
 */
export default function Coach() {
  const p = usePalette();
  const { state } = useLog();
  const [text, setText] = useState('');
  const [thread, setThread] = useState<{ from: 'you' | 'coach'; text: string }[]>([]);
  const [busy, setBusy] = useState(false);

  if (state.entitlement === 'free') {
    return (
      <Screen>
        <Text style={[type.title, { color: p.ink }]}>Coach</Text>
        <Card>
          <Label>Telic Pro</Label>
          <Text style={[type.body, { color: p.ink }]}>
            Ask the coach anything about your plan, and it adjusts the week around your answers: travel, a sore knee, a race in six weeks.
          </Text>
          <Text style={[type.small, { color: p.muted }]}>
            $9.99 a month or $59.99 a year. Your Daily Call, loggers and Apple Health import stay free.
          </Text>
          <Text style={[type.small, { color: p.muted }]}>Purchases are not switched on in this build.</Text>
          <Button title="Preview Pro in Account" kind="secondary" onPress={() => router.push({ pathname: '/settings/[area]', params: { area: 'account' } })} />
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
    const res = await sendCoachMessage(t).catch(() => ({ unavailable: true as const }));
    setThread((x) => [
      ...x,
      { from: 'coach', text: 'reply' in res ? res.reply : 'Coach chat is not switched on yet. The Daily Call still updates every morning.' },
    ]);
    setBusy(false);
  };

  return (
    <Screen>
      <Text style={[type.title, { color: p.ink }]}>Coach</Text>
      <View style={{ gap: space.s }}>
        {thread.map((m, i) => (
          <Card key={i}>
            <Label>{m.from === 'you' ? 'You' : 'Coach'}</Label>
            <Text style={[type.body, { color: p.ink }]}>{m.text}</Text>
          </Card>
        ))}
      </View>
      <TextField value={text} onChangeText={setText} placeholder="Ask about today or this week" onSubmit={send} />
      <Button title={busy ? 'Sending' : 'Send'} onPress={send} />
    </Screen>
  );
}
