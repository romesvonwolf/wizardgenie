import { defineConfig } from 'vite';

export default defineConfig({
  root: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: true,
    target: 'esnext'
  },
  server: {
    port: 7778,
    open: false,
    host: true,
    cors: true,
    strictPort: true,
    hmr: false, // Disable auto-reload on file save
    watch: {
      // Use polling for network drives (UNC paths)
      usePolling: true,
      interval: 1000,
      // CRITICAL: Ignore zipbackups folder (thousands of files!)
      ignored: [
        '**/zipbackups/**',
        '**/node_modules/**',
        '**/target/**',
        '**/.git/**'
      ]
    }
  },
  define: {
    global: 'globalThis'
  },
  clearScreen: false,
  envPrefix: ['VITE_', 'TAURI_']
});

