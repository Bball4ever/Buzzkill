import { it } from 'vitest';
import { agree } from './agree.js';

// 200 games in all, split over four files so they run in parallel.
it('both engines agree: games 51 to 100', () => agree(50, 50));
