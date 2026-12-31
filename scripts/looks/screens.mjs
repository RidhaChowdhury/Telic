/**
 * Every screen, what it is opened with, and how full it is. A route that is missing here fails the run, so a new
 * screen always gets its picture. The name is the picture's name, and the canvas picture's in .design/.
 *
 *   route  the file in src/app
 *   path   what the browser opens. :routine, :program, :session and :exercise come from seed.ts
 *   state  new (never opened), empty (set up, nothing logged), used (four weeks in), training (a workout is open, resting
 *          after a warm-up), doing (its first work set was easy, the second is to do), effort (resting after that work set)
 */

/** Now, for every picture. A Wednesday afternoon. */
export const NOW = '2026-12-16T15:00:00.000Z';

export const SCREENS = [
  { name: 'Onboarding', route: 'onboarding/index', path: '/onboarding', state: 'new' },
  { name: 'OnboardingGoal', route: 'onboarding/goal', path: '/onboarding/goal', state: 'new' },
  { name: 'OnboardingHealth', route: 'onboarding/health', path: '/onboarding/health', state: 'new' },
  { name: 'Today', route: '(tabs)/index', path: '/', state: 'used' },
  { name: 'TodayEmpty', route: '(tabs)/index', path: '/', state: 'empty' },
  { name: 'Progress', route: '(tabs)/trends', path: '/trends', state: 'used' },
  { name: 'ProgressEmpty', route: '(tabs)/trends', path: '/trends', state: 'empty' },
  { name: 'CoachTab', route: '(tabs)/coach', path: '/coach', state: 'used' },
  { name: 'CoachTabEmpty', route: '(tabs)/coach', path: '/coach', state: 'empty' },
  { name: 'You', route: '(tabs)/you', path: '/you', state: 'used' },
  { name: 'Add', route: 'add', path: '/add', state: 'used' },
  { name: 'AddWater', route: 'add/water', path: '/add/water', state: 'used' },
  { name: 'ConsentBackup', route: 'consent/[kind]', path: '/consent/backup', state: 'used' },
  { name: 'Recovery', route: 'recovery', path: '/recovery', state: 'used' },
  { name: 'Food', route: 'food', path: '/food', state: 'used' },
  { name: 'FoodEmpty', route: 'food', path: '/food', state: 'empty' },
  { name: 'Scan', route: 'scan', path: '/scan', state: 'used' },
  { name: 'Workout', route: 'workout', path: '/workout', state: 'used' },
  { name: 'Lift', route: 'lift/index', path: '/lift', state: 'used' },
  { name: 'LiftEmpty', route: 'lift/index', path: '/lift', state: 'empty' },
  { name: 'LiftWorkout', route: 'lift/workout', path: '/lift/workout', state: 'training' },
  { name: 'LiftDoing', route: 'lift/workout', path: '/lift/workout', state: 'doing' },
  { name: 'LiftEffort', route: 'lift/workout', path: '/lift/workout', state: 'effort' },
  { name: 'LiftRest', route: 'lift/rest', path: '/lift/rest', state: 'training' },
  { name: 'LiftPicker', route: 'lift/picker', path: '/lift/picker?for=workout', state: 'training' },
  { name: 'LiftCreate', route: 'lift/create', path: '/lift/create', state: 'used' },
  { name: 'LiftExercise', route: 'lift/exercise/[id]', path: '/lift/exercise/:exercise', state: 'used' },
  { name: 'LiftSummary', route: 'lift/summary/[id]', path: '/lift/summary/:session', state: 'used' },
  { name: 'LiftRoutines', route: 'lift/routines', path: '/lift/routines', state: 'used' },
  { name: 'LiftRoutine', route: 'lift/routine/[id]', path: '/lift/routine/:routine', state: 'used' },
  { name: 'LiftProgram', route: 'lift/program/[id]', path: '/lift/program/:program', state: 'used' },
  { name: 'LiftImport', route: 'lift/import', path: '/lift/import', state: 'used' },
  ...['profile', 'food', 'training', 'lifting', 'recovery', 'notifications', 'account', 'about'].map((area) => ({
    name: `Settings${area[0].toUpperCase()}${area.slice(1)}`,
    route: 'settings/[area]',
    path: `/settings/${area}`,
    state: 'used',
  })),
];

/** Files in src/app that draw nothing of their own. */
export const NOT_SCREENS = ['(tabs)/log', '(tabs)/crew'];
