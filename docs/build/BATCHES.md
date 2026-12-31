# Batches

What each batch (`build/cand-N`) held or is meant to hold. The tasks, what they wait for and how they are proven are in
`docs/tasks.json` and `docs/IMPLEMENTATION_PLAN.md`; this is only the order in which they land. The order from 10 on follows
from what each task waits for. A task that is ready early may land in an earlier batch.

| Batch | Tasks                                                         | What it brings                                                                                                      |
| ----- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 1     | S0-01, S0-02, S0-03, S0-04, S0-06, S0-07, S0-08               | Checks, pictures of screens, the test server                                                                        |
| 2     | S0-05, S0-09, S0-10                                           | Packages and permissions, tests for the workout that exists, better walks                                           |
| 3, 4  | S1-01                                                         | Water, all the way. 4 is 3 with two faults in the backup repaired                                                   |
| 5     | S2-01                                                         | Safety limits in one place                                                                                          |
| 6     | S0-11, S2-02                                                  | Server base                                                                                                         |
| 7     | S0-15, S0-16, S3-01, S4-01, S4-03, S5-03                      | Rules for food, recovery, Today and goals                                                                           |
| 8     | S0-12, S0-13, S0-17, S2-03, S2-04, S2-07, S3-02, S6-01        | Phone database, deleting an account, food search on the server, coach rules without AI                              |
| 9     | S0-14, S2-05, S4-02, S6-02                                    | Tabs, Apple Health, the fixed coach questions, landing on browser flows                                             |
| 10    | S2-06, S3-07, S4-08, S4-15, S5-04, S7-01                      | Workout screens, your data, goal setup, food lists, Apple Health connected, who has paid                            |
| 11    | S2-08, S3-03, S4-07, S5-01, S6-03, S7-02                      | Foods on the phone, any sport, settings rules, the coach's server, subscribing, crash reports                       |
| 12    | S3-04, S4-04, S4-06, S4-09, S4-10, S6-04, S6-05, S8-04, S8-06 | Today, food day, water and weight, plans, imports, the coach tab, the Monday check-in, store texts, the new address |
| 13    | S3-05, S4-05, S4-11, S4-12, S4-13                             | Barcode camera, Recovery, Progress, notifications, places                                                           |
| 14    | S3-06, S4-14, S5-02, S5-05, S6-07, S7-03                      | The + sheet, exercise pictures, settings pages, first run, coach notices, photo logging                             |
| 15    | S5-06, S6-06, S6-08                                           | You tab, coach memory, the coach in Settings                                                                        |
| 16    | S8-01, S8-02, S8-03, S8-05                                    | The whole app: every route, every picture, speed, and the owner's own use                                           |

## What goes first

The owner's order of December 31, 2026: what leads to a first build worth using every day comes before everything else, in
this order: S3-07, S2-06, S4-08, S5-01, S3-03, S4-04, S3-04, S4-06, S4-05. The rest fills in when a builder is free. Last
come S7-03, S6-06, S4-10 and S4-13. If the freeze of January 11 gets tight, these four are the first to move to after launch,
S7-03 before the others, and only with the owner's yes.
