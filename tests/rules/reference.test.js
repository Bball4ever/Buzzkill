import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('reference.js is the PLAN.md code, unchanged', () => {
  const plan = readFileSync('PLAN.md', 'utf8').replaceAll('\r', '');
  const code = plan.slice(plan.lastIndexOf('```js\n') + 6, plan.lastIndexOf('```'));
  expect(readFileSync('src/rules/reference.js', 'utf8').replaceAll('\r', '')).toBe(code);
});
