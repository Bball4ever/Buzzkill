import { expect, it } from 'vitest';
import { score } from './run.js';

// Budget: positions looked at per millisecond of a bot's thinking time.
it('Queen Mildred scores at least 14 of 20 against Sir Hopsalot', async () => expect(await score('mildred', 'hops', 20)).toBeGreaterThanOrEqual(14));
it('Sir Hopsalot scores at least 14 of 20 against Doug', async () => expect(await score('hops', 'doug', 20)).toBeGreaterThanOrEqual(14));
