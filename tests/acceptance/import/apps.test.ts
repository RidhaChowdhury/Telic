import { IMPORT_APPS } from '@/ui/import/apps';

/**
 * IMP-001: the apps on the first page and the steps of each, as the drawing `Import` has them. That a tap shows the steps,
 * in this order and with Choose file, is proven by the flows accept/import.yml and accept/import-columns.yml, for three
 * of them: one that comes by email, one from the phone, and "Somewhere else".
 */
const STEPS: Readonly<Record<string, readonly string[]>> = {
  Strava: [
    'Sign in at strava.com in a browser',
    'Settings, then My Account',
    'Download your account: Get Started',
    'Request download',
    'Save the emailed ZIP to Files',
  ],
  MacroFactor: ['Open More', 'Data Management, then Data Export', 'Granular Export', 'Workout Log, then export', 'Save to Files'],
  Hevy: ['Open Profile, then Settings', 'Export & Import Data', 'Export Data, then Export Workouts', 'Save to Files'],
  Strong: ['Open Settings', 'Export Strong Data', 'Save to Files'],
  JEFIT: ['Sign in at jefit.com in a browser', 'Open Settings, then Data Controls', 'Export Data', 'Save to Files'],
  StrongLifts: ['Open Settings', 'Export Data', 'Share, then Save to Files'],
  Caliber: ['Open Menu, then My Account', 'Choose the export near the bottom', 'Save the emailed file to Files'],
  Liftosaur: ['Open Me', 'Scroll to Import / Export', 'Export history to CSV file', 'Save to Files'],
  Motra: ['Open You, then the gear', 'Export Workout Data', 'Tap Continue', 'Save the emailed file to Files'],
  Setgraph: ['Open Account settings', 'Export your data as CSV', 'Save to Files'],
  'Somewhere else': ['Find Export in that app or website', 'Choose CSV if it asks', 'Save to Files'],
};

it('[IMP-001] the 11 choices are there, Strava first and Somewhere else last', () => {
  expect(IMPORT_APPS.map((a) => a.name)).toEqual(Object.keys(STEPS));
});

it.each(Object.entries(STEPS))('[IMP-001] %s has its steps, in the order they are done', (name, steps) => {
  expect(IMPORT_APPS.find((a) => a.name === name)?.steps).toEqual(steps);
});

it('[IMP-007] the apps that send the file by email are Strava, Caliber and Motra', () => {
  expect(IMPORT_APPS.filter((a) => a.byEmail).map((a) => a.name)).toEqual(['Strava', 'Caliber', 'Motra']);
});
