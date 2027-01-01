import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist', 'node_modules', 'test-results', 'playwright-report', 'src/rules/reference.js'] },
  js.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  {
    files: ['src/rules/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['../*'] }] }, // rules/ depends on nothing else
  },
];
