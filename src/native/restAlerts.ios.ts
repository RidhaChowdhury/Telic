import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';

import type { AlertsAllowed, RestAlert } from './restAlerts';

export type { AlertsAllowed, RestAlert };

const IDENTIFIER = 'rest-over';
const SOUND_FILE = 'rest-over.wav';

// With the app open, the app itself vibrates and plays the chime, so the rest alert stays hidden.
// Anything else keeps the iOS default: banner, list and sound.
Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const show = n.request.identifier !== IDENTIFIER;
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
  },
});

export async function alertsAllowed(): Promise<AlertsAllowed> {
  try {
    const p = await Notifications.getPermissionsAsync();
    if (p.granted) return 'on';
    return p.canAskAgain ? 'ask' : 'off';
  } catch {
    return 'off';
  }
}

export async function askForAlerts(): Promise<boolean> {
  try {
    // Alert and sound only: no badge, no push.
    const p = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
    return p.granted;
  } catch {
    return false;
  }
}

export async function scheduleRestAlert(alert: RestAlert): Promise<void> {
  try {
    if (alert.endsAt <= Date.now() + 1000) {
      await cancelRestAlert();
      return;
    }
    // The same identifier replaces the alert already waiting.
    await Notifications.scheduleNotificationAsync({
      identifier: IDENTIFIER,
      content: {
        title: alert.title,
        body: alert.body,
        sound: alert.sound ? SOUND_FILE : false,
        interruptionLevel: alert.timeSensitive ? 'timeSensitive' : 'active',
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: alert.endsAt },
    });
  } catch {
    // The in-app timer still works without the alert.
  }
}

export async function cancelRestAlert(): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(IDENTIFIER);
    // One already shown is out of date too.
    await Notifications.dismissNotificationAsync(IDENTIFIER);
  } catch {
    // Nothing was waiting.
  }
}

export async function vibrateRestOver(): Promise<void> {
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {
    // No haptics on this device.
  }
}

let player: AudioPlayer | null = null;
let modeSet = false;

export async function playRestSound(): Promise<void> {
  try {
    if (!modeSet) {
      // Mix with the user's music instead of pausing it, and respect the silent switch.
      await setAudioModeAsync({
        playsInSilentMode: false,
        interruptionMode: 'mixWithOthers',
        allowsRecording: false,
        shouldPlayInBackground: false,
      });
      modeSet = true;
    }
    player ??= createAudioPlayer(require('../../assets/sounds/rest-over.wav'));
    await player.seekTo(0);
    player.play();
  } catch {
    // The vibration already told the user.
  }
}
