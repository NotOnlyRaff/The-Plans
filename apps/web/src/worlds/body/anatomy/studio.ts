import * as THREE from "three";

/**
 * Sprint 07.15 · studio materials of the 3D body. Muscles get a procedural relief (fascicles along the long axis of each muscle,
 * tendinous intersections on the rectus abdominis) and darker edges, so neighbouring muscles read as separate sculpted volumes.
 * No texture is downloaded: the pattern is computed from one extra vertex attribute.
 */
export const palette = {
  ground: new THREE.Color("#091012"),
  muscle: new THREE.Color("#a65a4c"),
  dim: new THREE.Color("#3d4e51"),
  tendon: new THREE.Color("#cfc6ae"),
  tendonQuiet: new THREE.Color("#59635f"),
  bone: new THREE.Color("#b9b39f"),
  boneQuiet: new THREE.Color("#4b5654"),
  selected: new THREE.Color("#61dcbc"),
  group: new THREE.Color("#3c9c86"),
  related: new THREE.Color("#48a3c6"),
  injury: new THREE.Color("#e5a44c"),
};

/** Training map: three steps of the world accent, from a few sets to the most trained muscle. */
export const heat = [new THREE.Color("#2f6f64"), new THREE.Color("#44a890"), new THREE.Color("#61dcbc")];

/**
 * `fiber` = (position along the muscle, two positions across it, rectus flag). The long axis is the principal axis of the mesh,
 * so fascicles follow each muscle without UV maps or seams.
 */
export function addFiberAttribute(mesh: THREE.Mesh) {
  const position = mesh.geometry.getAttribute("position");
  const count = position.count;
  const points = Array.from({ length: count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
  const isRectus = mesh.name === "rectus-abdominis";
  let axis = new THREE.Vector3(0, 1, 0);
  if (!isRectus) {
    const center = points.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(count);
    let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
    for (const p of points) { const x = p.x - center.x, y = p.y - center.y, z = p.z - center.z; xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z; }
    let v = new THREE.Vector3(0.31, 0.9, 0.3);
    for (let i = 0; i < 24; i += 1) v = new THREE.Vector3(xx * v.x + xy * v.y + xz * v.z, xy * v.x + yy * v.y + yz * v.z, xz * v.x + yz * v.y + zz * v.z).normalize();
    if (v.lengthSq() > 0.5) axis = v;
  }
  const u = new THREE.Vector3(1, 0, 0).addScaledVector(axis, -axis.x);
  if (u.lengthSq() < 0.05) u.set(0, 0, 1).addScaledVector(axis, -axis.z);
  u.normalize();
  const w = new THREE.Vector3().crossVectors(axis, u);
  const data = new Float32Array(count * 4);
  points.forEach((p, i) => { data[i * 4] = p.dot(axis); data[i * 4 + 1] = p.dot(u); data[i * 4 + 2] = p.dot(w); data[i * 4 + 3] = isRectus ? 1 : 0; });
  mesh.geometry.setAttribute("fiber", new THREE.BufferAttribute(data, 4));
}

const relief = /* glsl */ `
  varying vec4 vFiber;
  float fbHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float fbNoise(vec3 p) {
    vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(fbHash(i), fbHash(i + vec3(1,0,0)), f.x), mix(fbHash(i + vec3(0,1,0)), fbHash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(fbHash(i + vec3(0,0,1)), fbHash(i + vec3(1,0,1)), f.x), mix(fbHash(i + vec3(0,1,1)), fbHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  // Fascicles fade out before they get thinner than a pixel, so the full figure never shimmers.
  float fbLayer(float along, float across) {
    vec3 p = vec3(vFiber.x * along, vFiber.yz * across);
    float width = max(length(fwidth(p.yz)), 0.0001);
    return (fbNoise(p) - 0.5) * (1.0 - smoothstep(0.35, 1.1, width));
  }
  // Tendinous intersections of the rectus: below the ribs, midway, and at the navel.
  float fbIntersection() {
    if (vFiber.w < 0.5) return 0.0;
    float wave = 0.0035 * sin(abs(vFiber.y) * 120.0);
    vec3 d = (vec3(vFiber.x) - vec3(0.272, 0.200, 0.128) - wave) / 0.0065;
    return dot(exp(-d * d), vec3(1.0));
  }
  vec3 fbPerturb(vec3 surface, vec3 n, float h, float face) {
    vec3 sx = dFdx(surface); vec3 sy = dFdy(surface);
    vec3 r1 = cross(sy, n); vec3 r2 = cross(n, sx);
    float det = dot(sx, r1) * face;
    vec3 gradient = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    return normalize(abs(det) * n - gradient);
  }
`;

export interface MuscleLook { color: THREE.Color; opacity?: number; glow?: number; /** How light the tendinous intersections are. */ tendon?: number }

export function muscleMaterial({ color, opacity = 1, glow = 0, tendon = 0.5 }: MuscleLook) {
  const material = new THREE.MeshStandardMaterial({
    color, roughness: 0.56, metalness: 0.04, emissive: color, emissiveIntensity: glow, side: THREE.DoubleSide,
    transparent: opacity < 1, opacity, depthWrite: opacity >= 1,
  });
  const uniforms = { uTendon: { value: palette.tendon }, uTendonMix: { value: tendon } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 fiber;\nvarying vec4 vFiber;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFiber = fiber;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform vec3 uTendon;\nuniform float uTendonMix;\n${relief}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float fbCoarse = fbLayer(5.0, 95.0);
        float fbFine = fbLayer(9.0, 300.0);
        float fbCut = fbIntersection();
        diffuseColor.rgb *= 1.0 + fbCoarse * 0.34 + fbFine * 0.30;
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, uTendon, 0.55), clamp(fbCut, 0.0, 1.0) * uTendonMix);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        float fbHeight = fbCoarse * 0.0042 + fbFine * 0.0012 - fbCut * 0.0030;
        normal = fbPerturb(-vViewPosition, normal, fbHeight, faceDirection);`)
      .replace("#include <opaque_fragment>", `
        float fbFacing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        outgoingLight *= mix(0.30, 1.0, smoothstep(0.02, 0.62, fbFacing));
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => "the-body-muscle";
  return material;
}

export function plainMaterial(color: THREE.Color, opacity = 1, roughness = 0.7) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
}

/** Key, fill and two rim lights travel with the camera: every side of the body is lit like the front. */
export function studioLights(camera: THREE.Camera, scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xdcefee, 0x0b1517, 0.75));
  const light = (color: number, intensity: number, x: number, y: number, z: number) => {
    const item = new THREE.DirectionalLight(color, intensity); item.position.set(x, y, z); camera.add(item, item.target);
  };
  light(0xfff4e8, 2.5, -1.5, 1.9, 1.5);
  light(0xa9d9ee, 0.65, 2.2, 0.2, 1.4);
  light(0x7ff0d2, 2.1, 1.7, 1.1, -1.9);
  light(0x7fc9ee, 1.3, -1.9, 0.7, -1.7);
}
