import { it } from 'vitest';
import { agree } from './agree.js';

// 200 games in all, split over four files so they run in parallel.
it('both engines agree: games 1 to 50', () => agree(0, 50));
