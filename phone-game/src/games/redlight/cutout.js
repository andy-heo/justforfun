import * as T from 'three';

function panelUV(geometry, cell, columns, rows) {
  const uv = geometry.attributes.uv;
  const col = cell % columns;
  const row = Math.floor(cell / columns);
  const inset = .015;
  for (let i = 0; i < uv.count; i++) {
    const u = i % 2 ? 1 - inset : inset;
    const v = i >= 2 ? inset : 1 - inset;
    uv.setXY(i, (col + u) / columns, 1 - (row + 1 - v) / rows);
  }
  uv.needsUpdate = true;
}

export function illustratedActor(scene, camera, art, rig, color, style) {
  const { root, hips, chest, head, arms, legs } = rig;
  const parts = [];
  const palette = Array.isArray(color) ? color : [color];
  const jersey = new T.Color(palette[0]).lerp(new T.Color('#ffffff'), .14);
  const skin = ['#f3c49b', '#d9ab8e', '#bf8c6d', '#f1c2a4'][style % 4];
  const neutral = new T.Vector3();
  const direction = new T.Vector3();
  const right = new T.Vector3();
  const up = new T.Vector3();
  const forward = new T.Vector3();
  const view = new T.Vector3();
  const rotate = new T.Quaternion();
  const turn = new T.Quaternion();
  const spinAxis = new T.Vector3(0, 0, 1);
  const near = new T.Vector3();
  let emotion = 0;
  let back = false;

  function piece(bone, cell, width, height, center, tint = '#ffffff', layer = 0) {
    const geometry = new T.PlaneGeometry(width, height);
    panelUV(geometry, cell, 4, 4);
    const material = new T.MeshBasicMaterial({ color: tint, map: art.characters, alphaTest: .45, side: T.DoubleSide, toneMapped: false });
    const mesh = new T.Mesh(geometry, material);
    mesh.castShadow = cell < 8 || cell === 8 || cell === 12;
    scene.add(mesh);
    const entry = { bone, mesh, center: new T.Vector3(...center), layer, tile: cell, expression: false };
    parts.push(entry);
    return entry;
  }

  const headArt = piece(head, style % 4, .58, .61, [0, .025, .028], '#ffffff', .05);
  const jacket = piece(chest, 8, .66, .62, [0, .27, .023], jersey, .025);
  piece(hips, 12, .57, .31, [0, -.013, .01], '#ffffff', .02);
  for (const [shoulder, elbow] of arms) {
    piece(shoulder, 10, .245, .3, [0, -.119, .014], jersey, .003);
    piece(elbow, 11, .205, .32, [0, -.124, .04], skin, .038);
  }
  for (const [hip, knee] of legs) {
    piece(hip, 13, .27, .39, [0, -.17, 0], '#ffffff', -.012);
    piece(knee, 14, .22, .345, [0, -.156, .01], '#ffffff', .005);
    piece(knee, 15, .29, .211, [0, -.33, .072], '#ffffff', .032);
  }

  function tile(entry, key, expression = false) {
    if (entry.tile === key && entry.expression === expression) return;
    entry.tile = key;
    entry.expression = expression;
    entry.mesh.material.map = expression ? art.expressions : art.characters;
    panelUV(entry.mesh.geometry, key, 4, expression ? 2 : 4);
  }

  function frame() {
    const visible = root.visible && !!art.characters?.image;
    for (const part of parts) part.mesh.visible = visible;
    if (!visible) return;
    root.updateWorldMatrix(true, true);
    root.getWorldQuaternion(rotate);
    forward.set(0, 0, 1).applyQuaternion(rotate);
    root.getWorldPosition(near);
    view.copy(camera.position).sub(near).normalize();
    const facing = forward.dot(view);
    if (facing < -.19) back = true;
    if (facing > .19) back = false;

    const expression = !back && !!art.expressions?.image && emotion !== 0;
    tile(headArt, style % 4 + (back || expression && emotion === 2 ? 4 : 0), expression);
    if (art.vest?.image) {
      const key = back ? 1 : 0;
      if (jacket.tile !== key) {
        jacket.tile = key;
        jacket.mesh.material.map = art.vest;
        panelUV(jacket.mesh.geometry, key, 2, 1);
      }
    } else tile(jacket, back ? 9 : 8);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    hips.getWorldScale(neutral);
    for (const { bone, mesh, center, layer } of parts) {
      const basis = bone.matrixWorld.elements;
      mesh.position.copy(center).applyMatrix4(bone.matrixWorld);
      direction.set(-basis[4], -basis[5], -basis[6]);
      // 관절이 기울어진 만큼 그림 조각도 카메라 평면에서 함께 움직여요.
      const angle = Math.atan2(direction.dot(right), -direction.dot(up));
      mesh.quaternion.copy(camera.quaternion).multiply(turn.setFromAxisAngle(spinAxis, angle));
      mesh.position.addScaledVector(view, layer);
      mesh.scale.set(Math.max(neutral.x,.01), Math.max(neutral.y,.01), Math.max(neutral.z,.01));
    }
  }
  return {
    frame,
    mood(mode) {
      emotion = mode === 'cheer' ? 2 : mode === 'fall' || mode === 'flail' || mode === 'sad' ? 1 : 0;
    }
  };
}
