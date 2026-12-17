import * as THREE from "three";

/**
 * Sprint 07.15 · runtime correction of `body.glb` (the file on disk never changes).
 * In the source atlas the aponeurotic sheath of the abdominal wall runs in front of the rectus abdominis up to the linea alba,
 * so the abs are invisible and every click on the belly lands on an oblique. The sheath is cut along the lateral border of the
 * rectus (linea semilunaris). The internal oblique, and the transversus in the lower belly, cover it exactly like the external one.
 */
export const sheathMeshes = ["external-oblique", "internal-oblique", "transversus-abdominis"] as const;

export interface RectusProfile {
  minY: number;
  maxY: number;
  /** Lateral border (largest |x|) and deepest point of the rectus at a height. */
  halfWidth: (y: number) => number;
  minZ: (y: number) => number;
}

/** Keeps the cut just outside the muscle, so no sliver of sheath is left on its border. */
const margin = 0.0025;
const levels = 48;

function readWorld(mesh: THREE.Mesh) {
  const source = mesh.geometry.getAttribute("position");
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < source.count; i += 1) points.push(new THREE.Vector3().fromBufferAttribute(source, i).applyMatrix4(mesh.matrixWorld));
  const index = mesh.geometry.getIndex();
  const triangles = index ? Array.from(index.array) : points.map((_, i) => i);
  return { points, triangles };
}

/** Width and depth of the rectus abdominis by height, measured where its triangles cross each horizontal level. */
export function rectusProfile(rectus: THREE.Mesh): RectusProfile {
  rectus.updateWorldMatrix(true, false);
  const { points, triangles } = readWorld(rectus);
  let minY = Infinity; let maxY = -Infinity;
  for (const p of points) { minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  const step = (maxY - minY) / (levels - 1);
  const width = new Array<number>(levels).fill(0);
  const depth = new Array<number>(levels).fill(Infinity);
  for (let t = 0; t < triangles.length; t += 3) for (let e = 0; e < 3; e += 1) {
    const a = points[triangles[t + e]!]!; const b = points[triangles[t + ((e + 1) % 3)]!]!;
    const low = a.y < b.y ? a : b; const high = low === a ? b : a;
    for (let level = Math.ceil((low.y - minY) / step); level <= Math.floor((high.y - minY) / step); level += 1) {
      const k = high.y === low.y ? 0 : (minY + level * step - low.y) / (high.y - low.y);
      width[level] = Math.max(width[level]!, Math.abs(low.x + (high.x - low.x) * k));
      depth[level] = Math.min(depth[level]!, low.z + (high.z - low.z) * k);
    }
  }
  for (let i = 0; i < levels; i += 1) if (!width[i]) { const near = i ? i - 1 : width.findIndex((w) => w > 0); width[i] = width[near]!; depth[i] = depth[near]!; }
  // A light smoothing turns the stepped border of a low-poly muscle into one clean line.
  const smooth = width.map((_, i) => { let sum = 0; let n = 0; for (let j = Math.max(0, i - 2); j <= Math.min(levels - 1, i + 2); j += 1) { sum += width[j]!; n += 1; } return Math.max(sum / n, width[i]! - margin); });
  const sample = (values: number[]) => (y: number) => {
    const position = Math.min(levels - 1, Math.max(0, (y - minY) / step)); const i = Math.min(levels - 2, Math.floor(position));
    return values[i]! + (values[i + 1]! - values[i]!) * (position - i);
  };
  return { minY, maxY, halfWidth: sample(smooth), minZ: sample(depth) };
}

const covers = (profile: RectusProfile, x: number, y: number, z: number) => y >= profile.minY && y <= profile.maxY && Math.abs(x) <= profile.halfWidth(y) && z >= profile.minZ(y);

/** Triangles of a mesh lying in front of the rectus (zero after the cut). */
export function frontalSheathTriangles(mesh: THREE.Mesh, profile: RectusProfile) {
  mesh.updateWorldMatrix(true, false);
  const { points, triangles } = readWorld(mesh);
  let count = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [points[triangles[t]!]!, points[triangles[t + 1]!]!, points[triangles[t + 2]!]!];
    if (covers(profile, (a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3)) count += 1;
  }
  return count;
}

/** Cuts one sheath along the border of the rectus: triangles in front of it go, the ones across the border are trimmed on the line. */
function trimSheath(mesh: THREE.Mesh, profile: RectusProfile) {
  mesh.updateWorldMatrix(true, false);
  const { points, triangles } = readWorld(mesh);
  const source = mesh.geometry;
  const normal = source.getAttribute("normal");
  const local = source.getAttribute("position");
  const positions: number[] = []; const normals: number[] = [];
  for (let i = 0; i < local.count; i += 1) { positions.push(local.getX(i), local.getY(i), local.getZ(i)); normals.push(normal.getX(i), normal.getY(i), normal.getZ(i)); }
  const outside = points.map((p) => Math.abs(p.x) - profile.halfWidth(p.y) - margin);
  const cuts = new Map<string, number>();
  /** New vertex where an edge meets the border; shared by the two triangles of the edge, with the smooth normal kept. */
  const cut = (a: number, b: number) => {
    const key = a < b ? `${a}/${b}` : `${b}/${a}`;
    let vertex = cuts.get(key);
    if (vertex === undefined) {
      const k = outside[a]! / (outside[a]! - outside[b]!);
      const mix = (list: number[], axis: number) => list[a * 3 + axis]! + (list[b * 3 + axis]! - list[a * 3 + axis]!) * k;
      vertex = positions.length / 3;
      const n = new THREE.Vector3(mix(normals, 0), mix(normals, 1), mix(normals, 2)).normalize();
      positions.push(mix(positions, 0), mix(positions, 1), mix(positions, 2)); normals.push(n.x, n.y, n.z);
      cuts.set(key, vertex);
    }
    return vertex;
  };
  const index: number[] = [];
  let removed = 0; let trimmed = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const corner = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!];
    const y = corner.reduce((sum, i) => sum + points[i]!.y, 0) / 3; const z = corner.reduce((sum, i) => sum + points[i]!.z, 0) / 3;
    const inside = corner.filter((i) => outside[i]! < 0).length;
    // Above the rectus the last strip of sheath hangs from the ribs in front of the sternum: it goes with the rest.
    if (inside === 0 || y < profile.minY - 0.01 || z < profile.minZ(y)) { index.push(...corner); continue; }
    if (inside === 3) { removed += 1; continue; }
    trimmed += 1;
    const polygon: number[] = [];
    for (let e = 0; e < 3; e += 1) {
      const a = corner[e]!; const b = corner[(e + 1) % 3]!;
      if (outside[a]! >= 0) polygon.push(a);
      if (outside[a]! >= 0 !== outside[b]! >= 0) polygon.push(cut(a, b));
    }
    for (let i = 1; i + 1 < polygon.length; i += 1) index.push(polygon[0]!, polygon[i]!, polygon[i + 1]!);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere(); geometry.computeBoundingBox();
  mesh.geometry = geometry;
  source.dispose();
  return { mesh: mesh.name, removed, trimmed, kept: index.length / 3 };
}

/** Uncovers the rectus abdominis in a freshly loaded model, before the left side is mirrored. */
export function exposeRectus(root: THREE.Object3D) {
  const rectus = root.getObjectByName("rectus-abdominis") as THREE.Mesh | undefined;
  if (!rectus?.isMesh) return [];
  const profile = rectusProfile(rectus);
  return sheathMeshes.flatMap((name) => {
    const mesh = root.getObjectByName(name) as THREE.Mesh | undefined;
    return mesh?.isMesh ? [trimSheath(mesh, profile)] : [];
  });
}
