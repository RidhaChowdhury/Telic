import { BACKUP_WORDING } from '@/state/backup';

/**
 * What the backup question says. The version is stored with every yes, so it can be shown later what
 * a person agreed to: a new text needs a new version, and the test beside this file checks that.
 * It names only what the app sends today. A new kind of data needs a new text and a new yes.
 */
export const BACKUP_TEXT = {
  version: BACKUP_WORDING,
  title: 'Back up to Telic',
  why: 'Sign in to keep a copy of your logs and get them back on a new iPhone.',
  rows: [
    {
      label: 'What is kept',
      detail:
        'What you log: training, food and water, and how you felt. Also your plans, settings and profile: goal, height, weight, sex and birth year.',
    },
    { label: 'Where', detail: 'Telic’s server, encrypted on the way and when stored' },
    { label: 'Never', detail: 'Ads, selling it, or training AI models' },
    { label: 'Asked separately', detail: 'Places and routes, medicine, and photos' },
  ],
  agree: 'Agree and sign in with Apple',
  notNow: 'Not now',
  stopping:
    'If you stop, everything stays on this iPhone. Telic deletes its copy of what is listed here the next time this iPhone is online.',
  stop: 'Stop backing up',
  done: 'Done',
} as const;
