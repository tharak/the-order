// Small helpers to build models out of simple shapes, joined into one mesh with a colour per corner.
import * as THREE from 'three';

const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();

/** A shape in one colour, moved, turned and scaled. `low` is the colour at its bottom, for a gradient. */
export function piece(geo, color, { at = [0, 0, 0], turn = [0, 0, 0], size = [1, 1, 1], low = null, flat = false } = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(m.compose(p.set(...at), q.setFromEuler(e.set(...turn)), typeof size === 'number' ? s.setScalar(size) : s.set(...size)));
  if (flat) g.computeVertexNormals();
  const n = g.attributes.position.count, out = new Float32Array(n * 3), a = new THREE.Color(color), b = new THREE.Color(low ?? color), c = new THREE.Color();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  for (let i = 0; i < n; i++) {
    c.copy(b).lerp(a, (g.attributes.position.getY(i) - min.y) / (max.y - min.y || 1));
    out.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return g;
}

export function join(pieces) {
  const total = pieces.reduce((t, g) => t + g.attributes.position.count, 0);
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const all = new Float32Array(total * 3);
    let o = 0;
    for (const g of pieces) { all.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  for (const g of pieces) g.dispose();
  return out;
}

const box1 = new THREE.BoxGeometry(1, 1, 1);
export const box = (w, h, d, color, x, y, z, more = {}) => piece(box1, color, { ...more, at: [x, y, z], size: [w, h, d] });
export const lathe = (points, color, more = {}, turns = 12) => piece(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), turns), color, more);
export const tube = (r0, r1, h, color, x, y, z, more = {}, sides = 8) => piece(new THREE.CylinderGeometry(r0, r1, h, sides), color, { ...more, at: [x, y, z] });
export const ball = (r, color, x, y, z, more = {}, d = 10) => piece(new THREE.SphereGeometry(r, d, Math.max(5, d - 3)), color, { ...more, at: [x, y, z] });
export const rock = (r, color, x, y, z, more = {}) => piece(new THREE.DodecahedronGeometry(r, 0), color, { ...more, at: [x, y, z], flat: true });

/** A soft round spot, for glows, dust and stains. */
export function softSpot(stops = [[0, 1], [0.4, 0.45], [1, 0]], size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, a] of stops) g.addColorStop(at, `rgba(255,255,255,${a})`);
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
