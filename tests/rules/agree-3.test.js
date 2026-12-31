import { it } from 'vitest';
import { agree } from './agree.js';

// 200 games in all, split over four files so they run in parallel.
it('both engines agree: games 101 to 150', () => agree(100, 50));
