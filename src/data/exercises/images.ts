import { EXERCISE_IMAGES } from '@/generated/exerciseImages';

/**
 * The one place screens get exercise pictures from. One entry = a still, two =
 * start and peak poses to alternate. Swapping in an animated set changes this
 * file and the download script, never a screen.
 */
export const exerciseImages = (exerciseId: string | undefined): readonly number[] => (exerciseId ? (EXERCISE_IMAGES[exerciseId] ?? []) : []);
