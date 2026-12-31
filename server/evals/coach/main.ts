import { evalCoach } from './command';

/** npm run eval:coach. What it does and which settings it needs is in command.ts. */
evalCoach(process.env).then(
  (code) => process.exit(code),
  (failure: unknown) => {
    console.error('The run broke off, so nothing has passed.', failure instanceof Error ? failure.message : '');
    process.exit(1);
  },
);
