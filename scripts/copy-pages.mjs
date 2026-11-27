import { copyFile, mkdir, readdir, unlink } from 'node:fs/promises';

const source = new URL('../dist/pages-assets/', import.meta.url);
const destination = new URL('../pages-assets/', import.meta.url);
const assets = await readdir(source);
await mkdir(destination, { recursive: true });
for (const name of assets) {
  await copyFile(new URL(name, source), new URL(name, destination));
}
await copyFile(new URL('../dist/index.html', import.meta.url), new URL('../index.html', import.meta.url));

for (const name of await readdir(destination)) {
  if (!assets.includes(name) && /^(?:index|studio_small_08_1k)-[\w-]+\.(?:js|css|hdr)$/.test(name)) {
    await unlink(new URL(name, destination));
  }
}
