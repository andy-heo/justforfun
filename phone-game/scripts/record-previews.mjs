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
// 카트에선 출발 안내가 사라진 뒤 녹화해요.
const gameplay = {
  drive: '#stage .kart-moment[hidden]'
};
const warmup = { bowling: 1800, breach: 12200, duel: 2300, golf: 3600, grandprix: 2900, orchestra: 2400, redlight: 2700, rudolph: 2600 };
// 브리치는 로봇 교전, 오케스트라는 총보 없이 무대 연주를 담아요.
const presentation = { breach: 'hero', orchestra: 'hero' };
// 아직 촬영 모드를 적용하지 않은 게임의 화면 요소도 녹화에서 숨겨요.
const captureHud = {
  bowling: '.bw-chrome',
  breach: '.breach-brief, .breach-route, .breach-banner, .breach-team',
  canoe: '.party-hud',
  drive: '.kart-overlay, .kart-moment',
  duel: '.duel-hud, .duel-podium',
  golf: '.golf-header, .golf-banner, .golf-cards, .golf-scorecard, .golf-intro-art',
  grandprix: '.gp-views, .gp-overlay',
  jumprope: '.party-hud',
  logroll: '.party-hud',
  orchestra: '.orch-host-ui',
  redlight: '.party-hud, .redlight-chant, .party-nameplate, .party-progress',
  rudolph: '.rd-hud'
};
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
      const { result, exceptionDetails } = await call('Runtime.evaluate', {
        expression, awaitPromise: true, returnByValue: true, userGesture: true
      });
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
    (id === 'breach' ? 'document.querySelector("[data-lobby-focus=option-difficulty-hard]")?.click();' : '') +
    'document.dispatchEvent(new KeyboardEvent("keydown", { key:"Escape" }));' +
    'if (document.querySelector(".game-card[aria-pressed=true]")?.dataset.game !== ' + JSON.stringify(id) + ') {' +
      'throw new Error("The arcade selected a different game.");' +
    '}' +
    'document.querySelector("[data-action=demo]").click();' +
  '})()');
  await waitUntil(() => page.run('!!document.querySelector("#stage:not([hidden]) > :not(.loading-game)")'), id + ' demo');
  if (gameplay[id]) {
    // 데모에 시작 안내가 없으면 바로 녹화 시간으로 넘어가요.
    await waitUntil(() => page.run('!!document.querySelector(' + JSON.stringify(gameplay[id]) + ')'), id + ' gameplay', 35000)
      .catch(async (error) => {
        signal.throwIfAborted();
        if (!await page.run('!!document.querySelector("#stage:not([hidden]) canvas")')) throw error;
        console.warn(id + ': action marker changed, using the running scene.');
      });
  } else {
    await sleep(warmup[id] ?? 1400, undefined, { signal });
  }
  const hud = captureHud[id];
  if (hud) {
    const css = '#stage :is(' + hud + '){display:none!important}';
    await page.run(`(() => {
      const style = document.createElement('style');
      style.textContent = ${JSON.stringify(css)};
      document.head.append(style);
    })()`);
    const visible = await page.run(`[...document.querySelectorAll(${JSON.stringify('#stage :is(' + hud + ')')})]
      .some(node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden')`);
    if (visible) throw new Error(id + ': HUD layers are still visible.');
  }

  await page.run(`(() => {
    const stage = document.querySelector('#stage');
    const game = stage.firstElementChild;
    window.previewStillPlaying = () => game?.isConnected && !stage.hidden;
  })()`);
  const frames = [];
  page.listeners.set('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    page.call('Page.screencastFrameAck', { sessionId }).catch(() => {});
    if (Number.isFinite(metadata.timestamp)) frames.push({ time: metadata.timestamp, jpeg: Buffer.from(data, 'base64') });
  });
  try {
    await page.call('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: width, maxHeight: height, everyNthFrame: 1 });
    await waitUntil(async () => {
      if (!await page.run('window.previewStillPlaying?.()')) throw new Error('Demo closed during recording.');
      return frames.length && frames.at(-1).time - frames[0].time >= seconds;
    }, id + ' live frames', 22000);
  } finally {
    page.listeners.delete('Page.screencastFrame');
    await page.call('Page.stopScreencast').catch(() => {});
  }
  if (frames.length < seconds * 20) throw new Error('Only ' + frames.length + ' live frames in ' + seconds + ' seconds.');
  return frames;
}

async function encode(ffmpeg, frames, output, id) {
  // 실제 캡처 시간을 기준으로 고른 프레임을 일정한 속도의 영상으로 저장해요.
  function* images() {
    let next = 0;
    for (let frame = 0; frame < fps * seconds; frame++) {
      const time = frames[0].time + frame / fps;
      while (next + 1 < frames.length && frames[next + 1].time <= time) next++;
      yield frames[next].jpeg;
    }
  }
  const brightness = id === 'jumprope' ? .06 : .018;
  const filters = `scale=${width}:${height}:in_range=pc:out_range=tv,format=yuv420p,eq=gamma=1.12:brightness=${brightness}:saturation=1.04`;
  const { child, done } = start(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'mjpeg', '-i', 'pipe:0',
    '-vf', filters, '-color_range', 'tv', '-an',
    '-c:v', 'libvpx-vp9', '-deadline', 'good', '-cpu-used', '5', '-threads', '6', '-row-mt', '1',
    '-crf', '29', '-b:v', '1450k', '-maxrate', '1700k', '-bufsize', '1800k', output
  ], { stdio: ['pipe', 'ignore', 'inherit'] });
  await Promise.all([pipeline(Readable.from(images()), child.stdin, { signal }), done]);
}

async function verifyEncoding(page, encoded) {
  const base64 = await readFile(encoded, 'base64');
  await page.run(`new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([Uint8Array.fromBase64(${JSON.stringify(base64)})], { type: 'video/webm' }));
    const video = document.createElement('video');
    const timer = setTimeout(() => finish(new Error('Preview playback timed out.')), 5000);
    function finish(error) {
      clearTimeout(timer);
      video.pause();
      URL.revokeObjectURL(url);
      if (error) reject(error);
      else resolve(true);
    }
    video.muted = true;
    video.onerror = () => finish(new Error(video.error.message));
    video.ontimeupdate = () => {
      if (video.currentTime >= .4 && video.videoWidth === ${width} && video.videoHeight === ${height}) finish();
    };
    video.src = url;
    video.play().catch(finish);
  })`);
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
      '--input-type=module', '--eval', `
        import { createServer } from 'vite';
        const [host, port, cacheDir] = process.argv.slice(1);
        const server = await createServer({
          cacheDir,
          server: { host, port: Number(port), strictPort: true, hmr: false, watch: null }
        });
        await server.listen();
      `, host, String(vitePort), join(scratch, 'vite')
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
        const frames = await capture(page, id, arcadeUrl + '?' + (presentation[id] ?? 'clean') + '=1');
        const encoded = join(scratch, id + '.webm');
        // 인코딩 중에는 게임을 잠시 비워서 CPU를 함께 쓰지 않아요.
        await page.call('Page.navigate', { url: 'about:blank' });
        await encode(ffmpeg, frames, encoded, id);
        await verifyEncoding(page, encoded);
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
