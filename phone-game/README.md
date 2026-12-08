# Quest Arcade

컴퓨터에서 방을 열고 폰으로 QR을 찍어요. 폰으로 게임과 자리를 고른 뒤, 화면의 안내를 따라 자세를 맞추면 바로 플레이할 수 있어요. 한 방에 폰 네 대까지 연결할 수 있어요.

- `/` 게임을 고르고 순위를 확인하는 아케이드예요.
- `/pad/?r=ROOM` 폰 컨트롤러예요. `&sim=1`을 붙이면 센서 없이 시험할 수 있어요.
- `/lab/` 폰 모형과 숫자로 센서 값과 연결 지연을 확인해요.

## 실행

```sh
npm install
npm run dev
npm test
npx vite build
```

개발 화면은 `http://localhost:5173`에서 열어요. 전화기의 센서를 쓰려면 HTTPS 주소로 열어 주세요. Wrangler를 다른 포트에서 실행하면 Vite 시작 전에 `WRANGLER_PORT`를 맞춰 주세요.

## 게임 미리보기 녹화

Chrome과 VP8을 지원하는 FFmpeg가 필요해요. 실행 파일을 찾을 수 없으면 `CHROME_PATH`와 `FFMPEG_PATH`에 경로를 설정해 주세요.

```sh
node scripts/record-previews.mjs                  # 모든 게임
node scripts/record-previews.mjs drive orchestra  # 원하는 게임만
```

명령을 실행하면 빈 포트에서 Vite와 Wrangler를 열고, Chrome에서 실제 게임 시연을 10초 녹화해요. 각 게임 폴더의 `preview.webm`에 소리 없는 960×540 영상이 저장돼요. 녹화가 끝나면 브라우저와 서버를 닫아요.

## 폰 핸들 서킷

폰을 가로로 잡고 핸들처럼 돌려요. 오른손으로 가속하고 왼손으로 브레이크를 밟아요. 멈춘 뒤 브레이크를 계속 밟으면 후진해요. 두 페달을 1초 동안 함께 누르면 서킷 가운데로 돌아와요. 첫 번째 참가자는 컴퓨터에서 방향키나 WASD로도 운전할 수 있고, R로 차를 되돌릴 수 있어요. 혼자 둘러보고 싶으면 홈에서 **게임 시연 보기**를 눌러요.

새 게임을 만들려면 [게임 제작 가이드](docs/GAME_GUIDE.md)를 읽어 주세요.
