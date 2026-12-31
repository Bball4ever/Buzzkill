import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['tests/rules/**/*.test.js', 'tests/unit/**/*.test.js'], passWithNoTests: true, testTimeout: 180_000 },
});
