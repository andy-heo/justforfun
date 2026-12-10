const build = typeof __QUEST_BUILD__ === 'string' ? __QUEST_BUILD__ : null;
const storageKey = 'quest-build-recovery';
let checking;
let reloading = false;
let captureState;

function readRecovery() {
  try { return JSON.parse(sessionStorage.getItem(storageKey)); }
  catch { return null; }
}

export function watchBuild(capture) {
  captureState = capture;
  addEventListener('vite:preloadError', recoverBuild);
  const saved = readRecovery();
  if (saved?.target !== build || saved.href !== location.href || saved.expires < Date.now()) return null;
  try { sessionStorage.setItem(storageKey, JSON.stringify({ ...saved, state: null })); }
  catch {}
  return saved.state;
}

export function buildReloading() { return reloading; }

function recoverBuild() {
  if (!import.meta.env.PROD || !build || reloading) return;
  checking ??= checkBuild().finally(() => { checking = null; });
  return checking;
}

async function checkBuild() {
  try {
    const response = await fetch('/build-version.json', { cache: 'no-store', signal: AbortSignal.timeout(3000) });
    if (!response.ok) return;
    const { id } = await response.json();
    if (typeof id !== 'string' || !id || id === build) return;
    const previous = readRecovery();
    if (previous?.source === build && previous.target === id && previous.href === location.href) return;
    sessionStorage.setItem(storageKey, JSON.stringify({
      source: build, target: id, href: location.href, expires: Date.now() + 60_000, state: captureState?.() ?? null
    }));
    reloading = true;
    const notice = document.createElement('div');
    notice.className = 'build-recovery';
    notice.setAttribute('role', 'status');
    notice.textContent = '새 버전으로 바꾸는 중이에요';
    document.body.append(notice);
    setTimeout(() => location.reload(), 500);
  } catch {
    // 연결이 끊겼거나 저장할 수 없으면 현재 화면에서 다시 시도할 수 있어요.
  }
}

export async function loadChunk(load) {
  try { return await load(); }
  catch (error) {
    await recoverBuild();
    throw error;
  }
}
