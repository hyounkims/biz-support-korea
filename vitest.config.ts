import { defineConfig } from 'vitest/config'

// Unit tests run in plain node (no DOM). Paths match the plan's test layout.
export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'src/**/*.test.ts',
      'scripts/*.test.ts',
      'supabase/functions/_shared/*.test.ts',
      'supabase/migrations/*.test.ts',
    ],
  },
})
