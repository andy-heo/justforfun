import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { defineConfig } from 'vite';

const page = (path) => fileURLToPath(new URL(path, import.meta.url));
const worker = `127.0.0.1:${process.env.WRANGLER_PORT || 8787}`;
const buildId = randomUUID();

export default defineConfig({
  root: 'src',
  base: './',
  define: { __QUEST_BUILD__: JSON.stringify(buildId) },
  plugins: [{
    name: 'quest-build-version',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'build-version.json', source: JSON.stringify({ id: buildId }) });
    }
  }],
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
