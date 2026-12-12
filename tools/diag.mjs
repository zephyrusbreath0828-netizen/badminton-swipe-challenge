const ctxStub = () => ({
  createRadialGradient: () => ({ addColorStop() {} }),
  createLinearGradient: () => ({ addColorStop() {} }),
  fillRect() {}, beginPath() {}, arc() {}, fill() {},
  fillStyle: '', globalCompositeOperation: '',
});
globalThis.document = {
  createElement(tag) {
    if (tag === 'canvas') return { width: 1, height: 1, getContext: ctxStub, style: {} };
    return { style: {}, appendChild() {} };
  },
};
globalThis.window = { devicePixelRatio: 1 };
const THREE = await import('../js/vendor/three.module.js');
const { buildAvatarModel } = await import('../js/render/avatar_mesh.js');

const model = buildAvatarModel({
  faceType: 'Face01', eyeType: 'Round', hairStyle: 'Short01', hairColor: 'Black',
  skinTone: 'Tone02', height: 178, bodyType: 'Athletic', handedness: 'right',
}, { outline: false });

let meshes = 0, tris = 0, nan = 0;
model.root.traverse((o) => {
  if (!o.isMesh) return;
  meshes++;
  const g = o.geometry;
  const p = g.attributes.position;
  if (p) {
    tris += (g.index ? g.index.count : p.count) / 3;
    for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) nan++;
  }
});
model.root.updateMatrixWorld(true);
const box = (o) => { const b = new THREE.Box3().setFromObject(o); return `y[${b.min.y.toFixed(3)}..${b.max.y.toFixed(3)}] x[${b.min.x.toFixed(3)}..${b.max.x.toFixed(3)}] z[${b.min.z.toFixed(3)}..${b.max.z.toFixed(3)}]`; };
console.log('meshes', meshes, 'tris', Math.round(tris), 'NaN', nan, 'scale', model.root.scale.x.toFixed(3));
console.log('head bbox', box(model.rig.head));
console.log('hair bbox', box(model.rig.hair));
console.log('skull bbox', box(model.rig.head.children[0]));
const skull = model.rig.head.children[0];
const rc = new THREE.Raycaster();
model.root.updateMatrixWorld(true);
for (const [x, y] of [[0, 1.735], [0.037, 1.735], [0.06, 1.735], [0, 1.70], [0.037, 1.79]]) {
  rc.set(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1));
  const hit = rc.intersectObject(skull, true)[0];
  console.log(`surface z x=${x} y=${y}:`, hit ? hit.point.z.toFixed(4) : 'MISS');
}
console.log('hips', model.rig.hips.position.toArray().map(v=>v.toFixed(3)).join(','), 'headParent', model.rig.head.parent === model.rig.neck);
const sp = skull.geometry.attributes.position, sn = skull.geometry.attributes.normal;
let bi = 0, bz = -9;
for (let i = 0; i < sp.count; i++) {
  const y = sp.getY(i), z = sp.getZ(i);
  if (Math.abs(y - 1.80) < 0.02 && z > bz) { bz = z; bi = i; }
}
console.log('front vertex z', bz.toFixed(3), 'normal.z', sn.getZ(bi).toFixed(3));
console.log('groups', model.rig.head.children.filter((c) => c.type === 'Group').map((c) => `${c.position.x.toFixed(3)},${c.position.y.toFixed(3)},${c.position.z.toFixed(3)}`).join(' | '));
