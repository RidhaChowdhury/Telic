/** @jest-environment ./tests/acceptance/coach/houston-time.js */
import { somethingHurts } from '@/domain/coach/situations';

import { setClock } from '../data/app';

import { newCoachPhone, putAway } from './coach-phone';

afterEach(putAway);

/** A phone in Houston. In both weeks the clocks change on the fifth day, and at 11 PM it is already the next day in UTC. */
it.each([
  ['March', '2027-03-10', '2027-03-17T04:00:00.000Z', '2027-03-17T13:00:00.000Z'],
  ['November', '2027-11-03', '2027-11-10T05:00:00.000Z', '2027-11-10T14:00:00.000Z'],
])(
  '[COACH-005] in a week with a change of clocks, in %s, it is asked on the eighth morning, not the evening before',
  async (_, day, evening, morning) => {
    const phone = await newCoachPhone();
    setClock(evening);
    await phone.had(['situation', 's1', somethingHurts({ id: 's1', part: 'shoulder', day }).situation]);
    expect(phone.chat.hurtingToAsk()).toEqual([]);
    setClock(morning);
    await phone.open();
    expect(phone.chat.hurtingToAsk()).toEqual(['shoulder']);
  },
);
