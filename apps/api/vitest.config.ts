
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',

    globals: true,

    include: [
      'src/**/*.spec.ts',
      'src/**/*.test.ts',
      'test/**/*.spec.ts',
      'test/**/*.test.ts',
    ],

    clearMocks: true,
    restoreMocks: true,
    mockReset: true,

    testTimeout: 10000,
  },
});
