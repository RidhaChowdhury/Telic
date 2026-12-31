/** The numbers behind Today (docs/specs/today.md). They are starting values, so they stand in one place. */

/** A day runs to 03:59. */
export const DAY_STARTS_HOUR = 4;
export const MORNING_ENDS_MIN = 11 * 60;

/** When no usual training time is known. */
export const USUAL_TRAINING_MIN = 17 * 60 + 40;
/** How far from the usual time still is "around now", for training and for a habit. */
export const AROUND_NOW_MIN = 45;

/** What makes a habit out of the screens that were opened first. */
export const HABIT = { days: 56, newest: 10, opens: 5, onDays: 3, share: 0.6 } as const;
/** A learned card that was passed over in so many visits is dropped until its screen is opened again. */
export const VISITS_IGNORED = 3;
/** After "No" at a place, nothing learned shows there until the screen was opened there so many times more. */
export const OPENS_AFTER_NO = 5;

/** A notification names the card for this long. */
export const OPENED_FROM_SEC = 60;
/** Away for this long, and the card is chosen again. */
export const AWAY_MIN = 10;

export const HURTING_ASK_DAYS = 7;
/** This or less of 5 for "How do you feel?" offers a lighter session. */
export const ROUGH = 2;

/** The shortest easier version of a session. */
export const EASIER_LEAST_MIN = 20;
