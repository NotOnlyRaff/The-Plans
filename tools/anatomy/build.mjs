// Builds a compact segmented anatomy GLB from BodyParts3D STL files (CC BY-SA 2.1 JP).
import { readFileSync, writeFileSync } from "node:fs";
import { Document, NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { quantize, reorder } from "@gltf-transform/functions";
import { MeshoptSimplifier, MeshoptEncoder } from "meshoptimizer";
import { readStl } from "./stl.mjs";

const [, , listFile, stlDir, outFile, manifestFile] = process.argv;
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const rows = readFileSync(listFile, "utf8").trim().split("\n").map((l) => l.split("\t"));
const boneRe = /\b(bone|vertebra|rib|femur|tibia|fibula|patella|humerus|radius|ulna|scapula|clavicle|sacrum|phalanx|metacarpal bone|metatarsal bone|cuneiform bone|talus|calcaneus|cuboid bone|navicular bone|scaphoid|lunate|triquetral|pisiform|trapezium|trapezoid|capitate|hamate|sesamoid bone|mandible|maxilla|atlas|axis|manubrium|body of sternum|xiphoid process|hip bone|costal cartilage)\b/;
const connRe = /tendon|ligament|tract|aponeurosis|retinaculum|membrane|linea alba|disk/;
const kindOf = (n) => boneRe.test(n) ? "bone" : connRe.test(n) ? "connective" : "muscle";
const slug = (s) => s.toLowerCase().replace(/,? nsn$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const doc = new Document(); const buffer = doc.createBuffer(); const scene = doc.createScene("body");
const manifest = []; let totalTris = 0;
for (const [fma, rawName] of rows) {
  if (/\bleft\b/.test(rawName)) continue; // left side is mirrored at runtime from the right side
  const side = /\bright\b/.test(rawName) ? "right" : "midline";
  const name = rawName.replace(/\bright\b ?/g, "").replace(/\s+/g, " ").replace(/ of $/, "").trim();
  const kind = kindOf(name);
  const tri = readStl(`${stlDir}/${fma}.stl`);
  // weld
  const map = new Map(); const pos = []; const idx = new Uint32Array(tri.length / 3);
  for (let i = 0; i < tri.length; i += 3) {
    const x = tri[i] / 1000, y = tri[i + 2] / 1000 - 0.85, z = -tri[i + 1] / 1000;
    const key = `${x.toFixed(5)},${y.toFixed(5)},${z.toFixed(5)}`;
    let v = map.get(key); if (v === undefined) { v = pos.length / 3; map.set(key, v); pos.push(x, y, z); }
    idx[i / 3] = v;
  }
  const P = Float32Array.from(pos); const orig = idx.length / 3;
  const target = kind === "muscle" ? Math.min(1100, Math.max(100, Math.sqrt(orig) * 6.5)) : kind === "bone" ? Math.min(600, Math.max(40, Math.sqrt(orig) * 3.2)) : Math.min(500, Math.max(60, Math.sqrt(orig) * 5));
  let out = idx;
  if (orig > target) {
    for (const err of [0.01, 0.03, 0.08]) {
      const [res] = MeshoptSimplifier.simplify(idx, P, 3, Math.floor(target) * 3, err, ["LockBorder"].slice(0, 0));
      out = res; if (res.length / 3 <= target * 1.25) break;
    }
  }
  // compact
  const remap = new Map(); const np = []; const ni = new Uint32Array(out.length);
  for (let i = 0; i < out.length; i++) { let r = remap.get(out[i]); if (r === undefined) { r = np.length / 3; remap.set(out[i], r); np.push(P[out[i] * 3], P[out[i] * 3 + 1], P[out[i] * 3 + 2]); } ni[i] = r; }
  const NP = Float32Array.from(np); const N = new Float32Array(NP.length);
  for (let i = 0; i < ni.length; i += 3) {
    const a = ni[i] * 3, b = ni[i + 1] * 3, c = ni[i + 2] * 3;
    const ux = NP[b] - NP[a], uy = NP[b + 1] - NP[a + 1], uz = NP[b + 2] - NP[a + 2], vx = NP[c] - NP[a], vy = NP[c + 1] - NP[a + 1], vz = NP[c + 2] - NP[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) { N[o] += nx; N[o + 1] += ny; N[o + 2] += nz; }
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  const id = slug(name);
  const prim = doc.createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(NP).setBuffer(buffer))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(N).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType("SCALAR").setArray(NP.length / 3 > 65535 ? ni : Uint16Array.from(ni)).setBuffer(buffer));
  const mesh = doc.createMesh(id).addPrimitive(prim);
  scene.addChild(doc.createNode(id).setMesh(mesh).setExtras({ fma, side, kind, label: name }));
  manifest.push({ id, fma, label: name, side, kind, triangles: ni.length / 3, source: orig });
  totalTris += ni.length / 3;
}
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
doc.createExtension(KHRMeshQuantization).setRequired(true);
await doc.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 8 }));
doc.getRoot().getAsset().copyright = "BodyParts3D, (c) The Database Center for Life Science, CC BY-SA 2.1 JP. Simplified and converted for THE PLAN.";
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const glb = await io.writeBinary(doc); writeFileSync(outFile, glb);
writeFileSync(manifestFile, JSON.stringify(manifest, null, 1));
console.log("meshes", manifest.length, "triangles", totalTris, "bytes", glb.length);
