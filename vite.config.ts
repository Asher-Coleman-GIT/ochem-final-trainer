import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // WSL on /mnt/c delivers no file events, so poll; skip the large non-source trees or polling starves the dev server.
  server: { watch: { usePolling: true, interval: 300, ignored: ['**/build/**', '**/source/**', '**/dist/**', '**/.superpowers/**', '**/.git/**'] } },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
});
