import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const page = (path) => fileURLToPath(new URL(path, import.meta.url));
const worker = `127.0.0.1:${process.env.WRANGLER_PORT || 8787}`;

export default defineConfig({
  root: 'src',
  base: './',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        arcade: page('./src/index.html'),
        lab: page('./src/lab/index.html'),
        records: page('./src/records/index.html'),
        pad: page('./src/pad/index.html'),
        sensors: page('./src/pad/sensors.html')
      }
    }
  },
  server: {
    proxy: {
      '/ws': { target: `ws://${worker}`, ws: true },
      '/api': { target: `http://${worker}` },
      '/auth': { target: `http://${worker}` }
    }
  }
});
