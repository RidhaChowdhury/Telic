import type { BodyPart } from '@/contracts/safety';

/**
 * The lifts of the library that are shown to spare a part. With a sore part, a lift the drawing does not name stays only
 * when its row here names that part. Every other lift goes out, so a new one in the library is out until somebody has
 * judged it. A row is one movement in one position: what is held and where, sitting, lying, standing under load or hanging.
 * A physio or a qualified coach signs the rows off (SAFE-006). This is the app's caution, not medical advice.
 */
export interface Kind {
  readonly kind: string;
  readonly spares: readonly BodyPart[];
  readonly ids: readonly string[];
}

const row = (kind: string, spares: string, ids: string): Kind => ({
  kind,
  spares: spares.split(' ') as BodyPart[],
  ids: ids.trim().split(/\s+/),
});

export const SPARING: readonly Kind[] = [
  // Arms.
  row(
    'curl',
    'shoulder back hip knee ankle neck',
    `barbell-curl close-grip-barbell-curl drag-curl ez-bar-curl close-grip-ez-bar-curl preacher-curl barbell-preacher-curl
     ez-bar-spider-curl spider-curl bicep-curl strict-curl seated-dumbbell-curl concentration-curl db-preacher-curl
     one-arm-dumbbell-preacher-curl zottman-curl kettlebell-curl kettlebell-concentration-curl double-kettlebell-bicep-curl
     one-arm-kettlebell-bicep-curl kettlebell-curl-iso-hold machine-bicep-curl machine-preacher-curl reverse-curl
     db-reverse-curl ez-bar-reverse-curl cable-hammer-curl kettlebell-hammer-curl preacher-hammer-curl`,
  ),
  row(
    'curl, palms facing each other',
    'shoulder wrist back hip knee ankle neck',
    'cross-body-hammer-curl single-arm-hammer-curl',
  ),
  row('curl lying back on an incline', 'back hip knee ankle neck', 'incline-db-curl incline-hammer-curl'),
  row(
    'wrist curl',
    'shoulder back hip knee ankle neck',
    `wrist-curl dumbbell-wrist-curl barbell-wrist-curl cable-wrist-curl ez-bar-wrist-curl kettlebell-wrist-curl
     db-reverse-wrist-curl kettlebell-reverse-wrist-curl`,
  ),
  row(
    'pushdown, or a triceps machine',
    'shoulder back hip knee ankle neck',
    'v-bar-tricep-pushdown single-arm-tricep-pushdown machine-triceps-extension',
  ),
  row(
    'triceps extension lying down',
    'back hip knee ankle neck',
    'skull-crusher db-skull-crusher kettlebell-skull-crusher ez-bar-lying-tricep-extension lying-tricep-extension',
  ),
  row(
    'triceps extension overhead',
    'hip knee ankle',
    `barbell-overhead-extension ez-bar-overhead-extension overhead-tricep-extension seated-dumbbell-tricep-extension
     single-arm-dumbbell-overhead-tricep-extension kettlebell-overhead-tricep-extension dumbbell-tricep-extension`,
  ),
  row(
    'triceps kickback, bent over',
    'shoulder knee ankle neck',
    'tricep-kickback cable-tricep-kickback one-arm-kettlebell-tricep-kickback',
  ),
  // Chest and shoulders.
  row(
    'press lying down',
    'elbow back hip knee ankle neck',
    `db-bench-press incline-bench-press decline-bench-press decline-bench-press-barbell decline-bench-press-ez-bar
     paused-bench-press wide-grip-bench-press spoto-press floor-press dumbbell-floor-press floor-ez-bar-press
     kettlebell-floor-press ez-bar-bench-press incline-bench-ez-bar-press smith-machine-bench-press
     smith-machine-decline-bench-press smith-machine-incline-bench-press paused-incline-bench-press chest-press-machine`,
  ),
  row(
    'fly lying or sitting',
    'elbow wrist back hip knee ankle neck',
    'db-fly decline-db-fly incline-dumbbell-fly machine-chest-fly pec-deck',
  ),
  row('squeeze press', 'back hip knee ankle neck', 'svend-press db-svend-press single-db-svend-press'),
  row(
    'press overhead, sitting',
    'elbow hip knee ankle',
    'seated-db-press machine-shoulder-press single-arm-machine-shoulder-press seated-smith-machine-shoulder-press',
  ),
  row(
    'raise to the side',
    'elbow wrist back hip knee ankle neck',
    `seated-dumbbell-lateral-raise bodyweight-lateral-raise side-lying-lateral-raise plate-loaded-lateral-raise
     single-arm-plate-loaded-lateral-raise`,
  ),
  row(
    'raise to the front',
    'elbow wrist hip knee ankle',
    'dumbbell-front-raise barbell-front-raise ez-bar-front-raise cable-front-raise straight-bar-cable-front-raise',
  ),
  row('reverse fly, upright', 'elbow wrist back hip knee ankle neck', 'machine-reverse-fly cable-reverse-fly band-pull-apart'),
  row('reverse fly, bent over', 'elbow wrist knee ankle neck', 'rear-delt-fly dumbbell-reverse-fly dumbbell-face-pull'),
  row('turning the arm out', 'back hip knee ankle neck', 'band-shoulder-external-rotation cable-external-rotation'),
  row('pullover lying down', 'hip knee ankle neck', 'db-pullover bent-arm-barbell-pullover bent-arm-ez-bar-pullover'),
  // Back.
  row(
    'pulldown',
    'shoulder elbow wrist back hip knee ankle neck',
    'close-grip-lat-pulldown v-bar-lat-pulldown one-arm-lat-pulldown',
  ),
  row('pulldown, palms up', 'shoulder back hip knee ankle neck', 'reverse-grip-lat-pulldown'),
  row('pulldown behind the neck', 'back hip knee ankle', 'behind-the-neck-lat-pulldown'),
  row('straight-arm pulldown', 'elbow wrist hip knee ankle neck', 'straight-arm-pulldown'),
  row(
    'row sitting or with the chest on a bench',
    'shoulder elbow wrist hip knee ankle neck',
    `wide-grip-seated-cable-row one-arm-seated-cable-row chest-supported-db-row chest-supported-kettlebell-row
     chest-supported-machine-row chest-supported-smith-machine-row single-arm-chest-supported-dumbbell-row bench-pull
     dumbbell-bench-pull`,
  ),
  row(
    'row bent over, standing',
    'shoulder elbow wrist neck',
    'barbell-row bent-over-db-row bent-over-ez-bar-row pendlay-row smith-machine-bent-over-row double-kettlebell-row cable-bent-over-row',
  ),
  row('row with one hand on a bench, taking weight', 'neck', 'single-arm-db-row one-arm-kettlebell-row'),
  row(
    'pull-up, hanging',
    'back hip knee ankle neck',
    'pull-up chin-ups wide-grip-pull-ups neutral-grip-pull-ups close-grip-pull-ups pause-pull-up',
  ),
  row('pull-up, kneeling on the machine', 'back hip ankle neck', 'assisted-pull-ups'),
  row('dips', 'back hip knee ankle neck', 'weighted-dips'),
  row('dips, sitting at a machine', 'back hip knee ankle neck', 'seated-dip-machine plate-loaded-seated-dip-machine'),
  row(
    'shrug, standing',
    'elbow wrist',
    'shrug db-shrug ez-bar-shrug kettlebell-shrug smith-machine-shrug plate-loaded-shrug behind-the-back-barbell-shrug',
  ),
  row('shrug with the chest on a bench', 'elbow wrist hip knee ankle', 'chest-supported-dumbbell-shrug'),
  row('neck hold', 'shoulder elbow wrist back hip knee ankle', 'chin-tuck-hold isometric-neck-side'),
  // Legs on a machine, a band or the floor.
  row('leg extension', 'shoulder elbow wrist back hip ankle neck', 'single-leg-extension'),
  row('leg curl on a machine', 'shoulder elbow wrist back hip knee ankle neck', 'seated-leg-curl single-leg-lying-leg-curl'),
  row(
    'leg press',
    'shoulder elbow wrist back ankle neck',
    'close-stance-leg-press horizontal-leg-press high-foot-leg-press wide-stance-leg-press single-leg-press',
  ),
  row('squat or calf raise on a machine with pads on the shoulders', 'elbow wrist', 'hack-squat hack-squat-calf-raise'),
  row('calf raise, sitting', 'shoulder elbow wrist back hip knee neck', 'seated-calf-raise kettlebell-tibialis-raise'),
  row(
    'calf raise with no weight',
    'shoulder elbow wrist back hip knee neck',
    'bodyweight-calf-raise single-leg-calf-raise calf-raise-hold',
  ),
  row(
    'calf raise, standing under load',
    'elbow wrist hip knee',
    'machine-calf-raise dumbbell-calf-raise barbell-calf-raise smith-machine-calf-raise',
  ),
  row('calf raise, bent over under a pad', 'wrist knee neck', 'plate-loaded-donkey-calf-raise'),
  row(
    'hips out or in, sitting or lying on the side',
    'shoulder elbow wrist back knee ankle neck',
    `hip-abduction hip-adduction banded-seated-hip-abduction side-lying-hip-abduction side-lying-hip-abduction-hold
     side-lying-hip-adduction side-lying-hip-adduction-hold clamshells clamshells-hold banded-clamshell`,
  ),
  row(
    'leg raised or curled, standing on the other',
    'shoulder elbow wrist neck',
    'banded-standing-curl banded-standing-hip-abduction banded-standing-hip-adduction standing-hip-abduction',
  ),
  row(
    'bridge or hip thrust',
    'shoulder elbow wrist knee ankle neck',
    `glute-bridge glute-bridge-hold banded-glute-bridge banded-hip-thrust barbell-glute-bridge dumbbell-hip-thrust
     kettlebell-hip-thrust smith-machine-hip-thrust plate-loaded-glute-drive single-leg-glute-bridge
     single-leg-glute-bridge-hold single-leg-hip-thrust single-leg-hip-thrust-hold`,
  ),
  // Trunk.
  row('crunch on the floor', 'shoulder elbow wrist hip knee ankle', 'crunches heel-touches'),
  row('crunch that draws a knee up each rep', 'shoulder elbow wrist knee ankle', 'cross-body-crunch bicycle-crunch'),
  row('crunch on a machine', 'elbow wrist hip knee ankle', 'machine-seated-crunch'),
  row(
    'leg raise or dead bug, lying on the back',
    'shoulder elbow wrist knee ankle neck',
    'lying-leg-raise reverse-crunches dead-bug dead-bug-hold',
  ),
  row(
    'leg raise, hanging or held up on the forearms',
    'knee ankle neck',
    'hanging-knee-raise hanging-leg-raise captains-chair-knee-raise captains-chair-leg-raise',
  ),
  row('plank', 'hip knee neck', 'plank high-plank'),
  row('side plank', 'knee neck', 'side-plank'),
  // On the toes, as in a plank, so none of these two spares an ankle.
  row(
    'push-up on the floor',
    'hip knee neck',
    'push-up wide-grip-push-ups decline-push-up deficit-push-ups diamond-push-ups close-grip-push-ups',
  ),
  row('push-up on a bench', 'back hip knee neck', 'incline-push-ups'),
  row('push-up against a wall', 'back hip knee ankle neck', 'wall-push-ups'),
  row('push-up on the knees', 'back hip ankle neck', 'knee-push-ups'),
  row(
    'back extension',
    'shoulder elbow wrist knee ankle neck',
    'back-extension machine-back-extension hyperextension-hold-bench',
  ),
  row('back raise lying on the front', 'elbow wrist knee ankle', 'superman'),
  // Hinges, squats and lunges.
  row(
    'Romanian deadlift',
    'shoulder elbow wrist knee ankle neck',
    'dumbbell-romanian-deadlift ez-bar-romanian-deadlift smith-machine-rdl banded-romanian-deadlift',
  ),
  row('deadlift with straight legs, or from the rack', 'shoulder elbow wrist knee ankle', 'stiff-leg-deadlift rack-pull'),
  row(
    'deadlift from the floor',
    'shoulder elbow wrist',
    `dumbbell-deadlift kettlebell-deadlift kettlebell-sumo-deadlift sumo-deadlift hex-bar-deadlift pause-deadlift
     deficit-deadlift`,
  ),
  row('good morning with no weight', 'shoulder elbow wrist knee ankle neck', 'bodyweight-good-morning'),
  row('good morning with a bar on the back', 'elbow wrist', 'good-morning smith-machine-good-morning'),
  row(
    'squat or lunge with a bar on the back',
    'elbow wrist',
    `pause-squat smith-machine-squat barbell-box-squat sumo-squat heel-elevated-squat barbell-lunge barbell-reverse-lunge
     barbell-bulgarian-split-squat smith-machine-reverse-lunge smith-machine-split-squat smith-machine-bulgarian-split`,
  ),
  row(
    'squat or lunge with weights at the sides',
    'shoulder elbow wrist neck',
    'dumbbell-split-squat db-lunge reverse-lunge db-squat db-sumo-squat kettlebell-bulgarian-split-squat',
  ),
  row('lunge with a weight held at the chest', 'neck', 'kettlebell-reverse-lunge'),
  row(
    'squat or lunge with no weight',
    'shoulder elbow wrist neck',
    `bodyweight-squat box-squat squat-hold squat-pulse lunge walking-lunge side-lunge bodyweight-reverse-lunge split-squat
     isometric-split-squat step-ups wall-sit stability-ball-wall-squat`,
  ),
  row('jump', 'shoulder elbow wrist', 'jump-squat box-jump plyo-lunge'),
];
