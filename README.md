# Flan Studio

마우스와 터치로 캐러멜 푸딩을 눌러 보고, 끌거나 놓았을 때 퍼지는 진동을 관찰하는 웹 데모입니다.

```sh
npm install
npm run dev
```

Vite가 출력하는 로컬 주소에서 실행합니다. 배포 빌드는 `npm run build`, 물리 회귀 검사는 `npm test`로 실행합니다. WebGPU를 사용하려면 그래픽 가속을 지원하는 브라우저에서 localhost 또는 HTTPS로 여세요. Three.js 렌더러가 WebGPU를 초기화할 수 없으면 WebGL 2로 전환합니다.

GitHub Pages는 `main` 루트에서 배포합니다. 변경 후 `npm run build:pages`로 루트의 `index.html`과 `pages-assets/`를 갱신하고 소스와 함께 커밋합니다.

## 구현

- 441개 입자와 1,728개 사면체에 고정 시간 간격의 XPBD를 적용합니다. 모서리 길이, 사면체 부피, 전체 부피, 접시와의 접촉을 풀고, 격자의 변위를 고해상도 표면에 보간합니다. [XPBD 논문](https://mmacklin.com/xpbd.pdf)
- TSL 재질은 커스터드와 캐러멜에 서로 다른 거칠기와 반사층을 사용합니다. 커스터드의 반투명 광택에는 파장별 흡수와 두께 근사를 사용하는 실시간 SSS를 적용했습니다. [Three.js WebGPU SSS 예제](https://threejs.org/examples/webgpu_materials_sss.html)
- 촬영 장면은 HDR 환경 반사, 필터링된 그림자, 후처리 피사계 심도를 사용합니다. 절반 해상도에서 계산한 흐림을 깊이 버퍼로 합성합니다. 움직이는 동안 프레임 지연이 이어지면 렌더 해상도를 낮추고, 푸딩이 멈추면 원래 해상도로 돌아옵니다. 동봉한 Studio Small 08 HDRI는 Sergej Majboroda의 CC0 에셋입니다. [HDRI 원본](https://polyhaven.com/a/studio_small_08)
