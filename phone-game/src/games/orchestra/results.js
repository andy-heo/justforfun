import './results.css';

// 셸이 그리는 이번 오케스트라 결과에만 줄 간격을 적용해요.
export function markOrchestraResults(scene) {
  if (!scene) return;
  scene.classList.add('orch-results');
  const observer = new MutationObserver(() => {
    if (scene.dataset.scene === 'results') return;
    scene.classList.remove('orch-results');
    observer.disconnect();
  });
  observer.observe(scene, { attributes: true, attributeFilter: ['data-scene'] });
}
