// 개발용: 화면(Vite)과 중계 서버(Wrangler)를 함께 띄운다. 화면은 /ws 요청을 중계 서버로 넘긴다.
import { spawn, spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';

// Wrangler는 정적 파일 폴더가 없으면 시작하지 못한다.
await mkdir(new URL('../dist/', import.meta.url), { recursive: true });

const children = ['vite', 'wrangler dev --port 8787'].map((command) =>
  spawn(`npx ${command}`, { stdio: 'inherit', shell: true })
);

function stop() {
  for (const child of children) {
    // 윈도우에서는 셸만 죽이면 그 아래 서버가 남아서 포트를 계속 잡는다.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    else child.kill();
  }
  process.exit();
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const child of children) child.on('exit', stop);
