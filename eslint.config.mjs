// ESLint flat configuration for the whole workspace.
//
// The repository previously shipped an `eslint` script in apps/api without
// installing ESLint, and placeholder `echo` scripts in the other packages.
// `pnpm -r lint` therefore failed outright while CI - which never invoked
// lint - stayed green. This configuration makes linting a real, enforced gate.
//
// Run with: pnpm lint   (root)   or   pnpm -r lint   (per package)

import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      '**/coverage/**',
      '**/.turbo/**',
      '**/*.tsbuildinfo',
      'supabase/tests/**',
      'scripts/**',
      // Local development-server logs and PID files.
      '.devlogs/**',
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  // --- shared TypeScript baseline -----------------------------------------
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/consistent-type-imports': [
        'warn',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      eqeqeq: ['error', 'smart'],
      'prefer-const': 'error',
      'no-var': 'error',
    },
  },

  // --- workspace configuration files ---------------------------------------
  {
    files: ['*.config.js', '*.config.mjs', '*.config.ts'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node },
    },
  },

  // Jest configuration files are CommonJS by convention.
  {
    files: ['**/jest.config.js', '**/jest.config.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
  },

  // Test doubles are deliberately loosely typed; an `any` there is clearer than
  // a stack of casts.
  {
    files: ['**/*.spec.ts', '**/*.spec.tsx', '**/tests/**'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },

  // --- API (NestJS, Node) --------------------------------------------------
  {
    files: ['apps/api/**/*.ts'],
    languageOptions: {
      globals: { ...globals.node },
    },
  },

  // NestJS controllers must keep DTO imports as value imports.
  //
  // `apps/api/tsconfig.json` enables `isolatedModules`, so a type-only import
  // is elided from the emitted JavaScript. `emitDecoratorMetadata` then
  // serialises the `@Body()` / `@Query()` parameter type as `Function` instead
  // of the DTO class, and the global ValidationPipe validates against that
  // non-DTO metatype and rejects every payload with "an unknown value was
  // passed to the validate function".
  //
  // `consistent-type-imports` would auto-fix a value import back to a type-only
  // import, silently restoring the bug, so it is disabled here on purpose.
  {
    files: ['apps/api/src/**/*controller.ts'],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'off',
    },
  },

  // --- Worker (Node) -------------------------------------------------------
  {
    files: ['apps/worker/**/*.ts'],
    languageOptions: {
      globals: { ...globals.node },
    },
  },

  // --- Web (React, browser) -----------------------------------------------
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-unused-expressions': 'off',
    },
  },

  // Context modules legitimately export their provider and their hook
  // together; Fast Refresh only complains about the mixed export surface.
  {
    files: ['apps/web/src/**/*-context.tsx', 'apps/web/src/lib/locale.tsx'],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },

  // --- Shared packages -----------------------------------------------------
  {
    files: ['packages/**/*.ts'],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
);
