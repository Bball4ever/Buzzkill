import { it } from 'vitest';
import { agree } from './agree.js';

// 200 games in all, split over four files so they run in parallel.
it('both engines agree: games 151 to 200', () => agree(150, 50));
