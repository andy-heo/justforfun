import { spawn, spawnSync } from 'node:child_process';
import { access, copyFile, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const gamesRoot = join(project, 'src', 'games');
const host = '127.0.0.1';
const width = 1920;
const height = 1080;
const fps = 30;
const seconds = 8;
const windows = process.platform === 'win32';
// 브리치의 두 번째 구역에서 로봇이 나타나고, 카트의 출발 안내가 사라지면 녹화해요.
const gameplay = {
  breach: '#stage:has(.breach-route li:nth-child(2)[aria-current=step]):has(.breach-banner[hidden]) .breach-marker:not([data-kind=civilian])',
  drive: '#stage .kart-moment[hidden]'
};
const warmup = { grandprix: 2700, orchestra: 4600 };
const processes = new Set();
const shutdown = new AbortController();
const signal = shutdown.signal;

function stopChild(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (windows) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  else {
    try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
  }
}

function interrupt() {
  shutdown.abort();
  processes.forEach(stopChild);
}
process.once('SIGINT', interrupt);
process.once('SIGTERM', interrupt);

function start(executable, args, options = {}) {
  signal.throwIfAborted();
  const { stdio = 'ignore', env = process.env } = options;
  const child = spawn(executable, args, { cwd: project, env, stdio, windowsHide: true, detached: !windows });
  processes.add(child);
  const done = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(executable + ' exited with code ' + code));
    });
  });
  done.catch(() => {});
  child.once('close', () => processes.delete(child));
  return { child, done };
}

async function waitUntil(probe, description, timeout = 15000) {
  const deadline = Date.now() + timeout;
  do {
    signal.throwIfAborted();
    const value = await probe();
    if (value) return value;
    await sleep(80, undefined, { signal });
  } while (Date.now() < deadline);
  throw new Error('Timed out waiting for ' + description);
}

async function allocatePorts(count) {
  const listeners = Array.from({ length: count }, () => createServer());
  try {
    return await Promise.all(listeners.map((listener) => new Promise((resolve, reject) => {
      listener.once('error', reject);
      listener.listen(0, host, () => resolve(listener.address().port));
    })));
  } finally {
    await Promise.all(listeners.map((listener) => new Promise((resolve) => listener.close(resolve))));
  }
}

async function exists(path) {
  try { await access(path); return true; } catch { return false; }
}

async function selectGames(ids) {
  const entries = await readdir(gamesRoot, { withFileTypes: true });
  const candidates = entries.filter((entry) => entry.isDirectory() && /^[a-z0-9-]+$/.test(entry.name));
  const found = (await Promise.all(candidates.map(async ({ name }) => {
    return await exists(join(gamesRoot, name, 'game.js')) ? name : null;
  }))).filter(Boolean).sort();
  if (!found.length) throw new Error('No games found under src/games.');
  for (const id of ids) if (!found.includes(id)) throw new Error('Unknown game: ' + id);
  return ids.length ? [...new Set(ids)] : found;
}

async function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (windows) {
    for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]) {
      if (!base) continue;
      const path = join(base, 'Google', 'Chrome', 'Application', 'chrome.exe');
      if (await exists(path)) return path;
    }
  } else if (process.platform === 'darwin') {
    return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  } else {
    for (const name of ['google-chrome', 'chromium', 'chromium-browser']) {
      if (spawnSync(name, ['--version'], { stdio: 'ignore' }).status === 0) return name;
    }
  }
  throw new Error('Chrome was not found. Set CHROME_PATH to its executable.');
}

async function findFfmpeg() {
  const installed = 'E:/dev-tools/ffmpeg/bin/ffmpeg.exe';
  const executable = process.env.FFMPEG_PATH || (windows && await exists(installed) ? installed : 'ffmpeg');
  if (spawnSync(executable, ['-version'], { stdio: 'ignore', windowsHide: true }).status !== 0) {
    throw new Error('FFmpeg was not found. Put it on PATH or set FFMPEG_PATH.');
  }
  return executable;
}

async function http(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(900)]) });
    return response.ok ? response : null;
  } catch { return null; }
}

async function openPage(debugUrl) {
  const targets = await (await http(debugUrl + '/json/list'))?.json();
  const target = targets?.find(({ type }) => type === 'page');
  if (!target) return null;
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('Chrome debugging connection failed.')), { once: true });
  });

  let next = 0;
  const commands = new Map();
  const listeners = new Map();
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) {
      listeners.get(message.method)?.(message.params);
      return;
    }
    const command = commands.get(message.id);
    if (!command) return;
    commands.delete(message.id);
    clearTimeout(command.timer);
    if (message.error) command.reject(new Error(message.error.message));
    else command.resolve(message.result);
  });
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++next;
    const timer = setTimeout(() => {
      commands.delete(id);
      reject(new Error('Chrome did not answer ' + method));
    }, 8000);
    commands.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });

  return {
    call, listeners,
    close: () => socket.close(),
    async run(expression) {
      const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, returnByValue: true, userGesture: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    }
  };
}

async function capture(page, id, arcadeUrl) {
  await page.call('Page.navigate', { url: arcadeUrl });
  const selector = '.game-card[data-game="' + id + '"]';
  await waitUntil(() => page.run('!!document.querySelector(' + JSON.stringify(selector) + ')'), id + ' card');
  await page.run('(() => {' +
    'const style = document.createElement("style");' +
    'style.textContent = "#play-tools{display:none!important} *{cursor:none!important}";' +
    'document.head.append(style);' +
    'document.querySelector(' + JSON.stringify(selector) + ').click();' +
    'document.dispatchEvent(new KeyboardEvent("keydown", { key:"Escape" }));' +
    'if (document.querySelector(".game-card[aria-pressed=true]")?.dataset.game !== ' + JSON.stringify(id) + ') {' +
      'throw new Error("The arcade selected a different game.");' +
    '}' +
    'document.querySelector("[data-action=demo]").click();' +
  '})()');
  await waitUntil(() => page.run('!!document.querySelector("#stage:not([hidden]) > :not(.loading-game)")'), id + ' demo');
  if (gameplay[id]) {
    await waitUntil(() => page.run('!!document.querySelector(' + JSON.stringify(gameplay[id]) + ')'), id + ' gameplay', 35000);
  } else {
    await sleep(warmup[id] ?? 1400, undefined, { signal });
  }

  const frames = [];
  page.listeners.set('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    page.call('Page.screencastFrameAck', { sessionId }).catch(() => {});
    if (Number.isFinite(metadata.timestamp)) frames.push({ time: metadata.timestamp, jpeg: Buffer.from(data, 'base64') });
  });
  try {
    await page.call('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: width, maxHeight: height, everyNthFrame: 1 });
    await waitUntil(() => frames.length && frames.at(-1).time - frames[0].time >= seconds, id + ' live frames', 22000);
  } finally {
    page.listeners.delete('Page.screencastFrame');
    await page.call('Page.stopScreencast').catch(() => {});
  }
  if (frames.length < seconds * 12) throw new Error('Only ' + frames.length + ' live frames in ' + seconds + ' seconds.');
  return frames;
}

async function encode(ffmpeg, frames, output) {
  // 실제 캡처 시간을 기준으로 고른 프레임을 일정한 속도의 영상으로 저장해요.
  function* images() {
    let next = 0;
    for (let frame = 0; frame < fps * seconds; frame++) {
      const time = frames[0].time + frame / fps;
      while (next + 1 < frames.length && frames[next + 1].time <= time) next++;
      yield frames[next].jpeg;
    }
  }
  const { child, done } = start(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'mjpeg', '-i', 'pipe:0',
    '-vf', 'scale=' + width + ':' + height + ',eq=gamma=1.12:saturation=1.04,format=yuv420p', '-an',
    '-c:v', 'libvpx-vp9', '-deadline', 'good', '-cpu-used', '5', '-threads', '6', '-row-mt', '1',
    '-crf', '29', '-b:v', '1450k', '-maxrate', '1700k', '-bufsize', '1800k', output
  ], { stdio: ['pipe', 'ignore', 'inherit'] });
  await Promise.all([pipeline(Readable.from(images()), child.stdin, { signal }), done]);
}

async function saveVideo(encoded, id, outputRoot) {
  const folder = join(outputRoot, id);
  await mkdir(folder, { recursive: true });
  const destination = join(folder, 'preview.webm');
  const temporary = destination + '.' + process.pid + '.tmp';
  try {
    await copyFile(encoded, temporary);
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
  return (await stat(destination)).size;
}

async function record() {
  const args = process.argv.slice(2);
  const outputIndex = args.indexOf('--output-dir');
  const outputDirectory = outputIndex === -1 ? undefined : args.splice(outputIndex, 2)[1];
  if (outputIndex !== -1 && !outputDirectory) throw new Error('--output-dir needs a directory.');
  const outputRoot = outputDirectory ? resolve(outputDirectory) : gamesRoot;
  const ids = await selectGames(args);
  const [chrome, ffmpeg] = await Promise.all([findChrome(), findFfmpeg()]);
  const tempRoot = await realpath(tmpdir());
  const scratch = await mkdtemp(join(tempRoot, 'quest-arcade-preview-'));
  let page;
  try {
    const [vitePort] = await allocatePorts(1);
    const arcadeUrl = 'http://' + host + ':' + vitePort + '/';
    const vite = start(process.execPath, [
      'node_modules/vite/bin/vite.js', '--host', host, '--port', String(vitePort), '--strictPort', '--bypass-lock'
    ], { stdio: ['ignore', 'ignore', 'inherit'] });
    await Promise.race([
      waitUntil(() => http(arcadeUrl), 'Vite startup', 30000), vite.done
    ]);

    const profile = join(scratch, 'chrome');
    start(chrome, [
      '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile,
      '--window-size=' + width + ',' + height, '--force-device-scale-factor=1',
      '--no-first-run', '--disable-default-apps', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
      '--enable-unsafe-swiftshader', 'about:blank'
    ]);
    const activePort = await waitUntil(
      () => readFile(join(profile, 'DevToolsActivePort'), 'utf8').then((value) => Number(value.split('\n')[0]), () => null),
      'Chrome debugging port'
    );
    page = await waitUntil(() => openPage('http://' + host + ':' + activePort), 'Chrome page');
    await page.call('Page.enable');
    await page.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

    for (const id of ids) {
      try {
        console.log('Recording ' + id + '…');
        const frames = await capture(page, id, arcadeUrl + '?clean=1');
        const encoded = join(scratch, id + '.webm');
        // 인코딩 중에는 게임을 잠시 비워서 CPU를 함께 쓰지 않아요.
        await page.call('Page.navigate', { url: 'about:blank' });
        await encode(ffmpeg, frames, encoded);
        const bytes = await saveVideo(encoded, id, outputRoot);
        console.log(id + ': ' + frames.length + ' captured frames, ' + (bytes / 1e6).toFixed(2) + ' MB');
      } catch (error) {
        if (signal.aborted) throw error;
        process.exitCode = 1;
        console.error(id + ': ' + error.message);
      }
    }
  } finally {
    page?.close();
    processes.forEach(stopChild);
    const resolved = await realpath(scratch);
    if (dirname(resolved) === tempRoot) await rm(resolved, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
  }
}

try {
  await record();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
