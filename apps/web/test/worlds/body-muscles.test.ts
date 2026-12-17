import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { exercises, structures } from "../../../api/src/worlds/body/content/index";
import { groupForExercise, groupForMesh, groupForStructure, groupsForMesh, groupsForStructures, muscleGroup, muscleGroups, regions, resolveFocus, secondaryLookups, setsByGroup } from "../../src/worlds/body/muscleGroups";
import { exposeRectus, frontalSheathTriangles, rectusProfile } from "../../src/worlds/body/anatomy/surgery";
import { manifest } from "../../src/worlds/body/manifest";
import { newMissionHref } from "../../src/worlds/body/missions";
import { parseWorldRoute } from "../../src/worlds/registry";

const glb = readFileSync(new URL("../../public/anatomy/body.glb", import.meta.url));
const nodes = (JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString("utf8")) as { nodes: { name: string; extras: { kind: string } }[] }).nodes;
const muscleMeshes = nodes.filter((node) => node.extras.kind === "muscle").map((node) => node.name);

async function loadModel() {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const buffer = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer;
  const { scene } = await loader.parseAsync(buffer, "");
  scene.updateMatrixWorld(true);
  return scene;
}

describe("THE BODY · navigation", () => {
  it("puts the proposed mission title in the address the shared sheet reads", () => {
    const { path, query } = parseWorldRoute(newMissionHref("Completare Scheda Gambe & Core"))!;
    expect([path, query.get("task"), query.get("titolo")]).toEqual(["missioni", "new", "Completare Scheda Gambe & Core"]);
    expect(parseWorldRoute(newMissionHref("x".repeat(250)))!.query.get("titolo")).toHaveLength(200);
  });

  it("declares the five sections, Missioni included", () => {
    expect(manifest.accent).toBe("#61dcbc");
    expect(manifest.sections).toEqual([
      { path: "", label: "Corpo 3D" },
      { path: "esercizi", label: "Esercizi" },
      { path: "schede", label: "Schede" },
      { path: "recupero", label: "Recupero" },
      { path: "missioni", label: "Missioni" },
    ]);
  });
});

describe("THE BODY · functional taxonomy", () => {
  it("maps every muscle mesh of the 3D model to exactly one group", () => {
    expect(muscleMeshes.length).toBe(173);
    expect(muscleMeshes.filter((mesh) => groupsForMesh(mesh).length !== 1).map((mesh) => `${mesh}: ${groupsForMesh(mesh).map((group) => group.id).join(", ")}`)).toEqual([]);
  });

  it("has no rule without a mesh and no group without muscles", () => {
    const names = new Set(muscleMeshes);
    for (const group of muscleGroups) {
      for (const mesh of group.meshes.filter((m) => !m.includes("*"))) expect(names.has(mesh), `${group.id}: ${mesh}`).toBe(true);
      expect(muscleMeshes.some((mesh) => groupForMesh(mesh) === group), group.id).toBe(true);
      expect(regions.some((region) => region.id === group.region)).toBe(true);
      for (const id of [...group.synergists, ...group.antagonists]) expect(muscleGroup(id), `${group.id} → ${id}`).not.toBeNull();
    }
  });

  it("keeps abs and obliques apart, and the thigh free of fragments", () => {
    expect(groupForMesh("rectus-abdominis")?.id).toBe("abs");
    expect(groupForMesh("external-oblique")?.id).toBe("obliques");
    for (const mesh of ["rectus-femoris", "vastus-lateralis", "vastus-medialis", "vastus-intermedius"]) expect(groupForMesh(mesh)?.id).toBe("quads");
    expect(groupForMesh("sartorius")?.id).toBe("hip-flexors");
    expect(groupForMesh("iliotibial-tract")).toBeNull();
  });

  it("resolves every muscular structure of the catalog and agrees with its meshes", () => {
    const muscular = structures.filter((s) => ["group", "muscle", "head", "portion"].includes(s.kind));
    expect(muscular.filter((s) => !groupForStructure(s.id)).map((s) => s.id)).toEqual([]);
    for (const s of muscular.filter((item) => item.kind !== "group" && item.meshes?.length)) expect(groupForMesh(s.meshes![0]!)?.id, s.id).toBe(groupForStructure(s.id)?.id);
    const ids = new Set(structures.map((s) => s.id));
    for (const group of muscleGroups) {
      for (const id of [group.structure, ...group.structures]) expect(ids.has(id), `${group.id}: ${id}`).toBe(true);
      expect(groupForStructure(group.structure)?.id, group.id).toBe(group.id);
    }
  });

  it("files every catalog exercise, and any exercise naming one known structure, under a group", () => {
    expect(exercises.filter((e) => !groupForExercise(e)).map((e) => e.id)).toEqual([]);
    expect(structures.filter((s) => !groupForExercise({ primary: [s.id] })).map((s) => s.id)).toEqual([]);
    const of = (id: string) => groupForExercise(exercises.find((e) => e.id === id)!)?.id;
    expect(of("back-squat")).toBe("quads");
    expect(of("bench-press")).toBe("chest-mid-low");
    expect(of("incline-bench-press")).toBe("chest-upper");
    expect(of("crunch")).toBe("abs");
    expect(of("russian-twist")).toBe("obliques");
    expect(groupForExercise({ primary: ["sconosciuto"] })).toBeNull();
  });

  it("finds every secondary muscle of the catalog through the declared lookups", () => {
    const within = (id: string, root: string): boolean => id === root || structures.some((s) => s.id === id && s.parentId !== null && within(s.parentId, root));
    const missed = exercises.flatMap((exercise) => exercise.secondary
      .filter((id) => { const group = groupForStructure(id)?.id; return group && !secondaryLookups.some((look) => look.group === group && within(id, look.structure)); })
      .map((id) => `${exercise.id}: ${id}`));
    expect(missed).toEqual([]);
    const misfiled = exercises.flatMap((exercise) => secondaryLookups
      .filter((look) => exercise.secondary.some((id) => within(id, look.structure)) && !groupsForStructures(exercise.secondary).some((group) => group.id === look.group))
      .map((look) => `${exercise.id}: ${look.group}`));
    expect(misfiled).toEqual([]);
  });

  it("accepts both groups and anatomical structures in deep links", () => {
    expect(resolveFocus("abs")).toMatchObject({ group: { id: "abs" }, structure: null });
    expect(resolveFocus("vastus-lateralis")).toMatchObject({ group: { id: "quads" }, structure: "vastus-lateralis" });
    expect(resolveFocus("acl")).toEqual({ group: null, structure: "acl" });
    expect(resolveFocus(null)).toEqual({ group: null, structure: null });
  });

  it("never counts the same sets twice inside a group", () => {
    const sets = setsByGroup({ "external-oblique": 6, "internal-oblique": 6, quadriceps: 4 });
    expect(sets.get("obliques")).toBe(6);
    expect(sets.get("quads")).toBe(4);
  });
});

describe("THE BODY · rectus abdominis exposed in the 3D model", () => {
  const front = (scene: THREE.Object3D, x: number, y: number) => {
    const muscles: THREE.Object3D[] = [];
    scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.userData.kind === "muscle") muscles.push(o); });
    const hit = new THREE.Raycaster(new THREE.Vector3(x, y, 3), new THREE.Vector3(0, 0, -1)).intersectObjects(muscles, false)[0];
    return hit ? groupForMesh(hit.object.name)?.id : undefined;
  };
  const belly = [0.28, 0.25, 0.22, 0.19, 0.16, 0.13, 0.1, 0.07, 0.04].flatMap((y) => [-0.02, -0.035, -0.05].map((x) => [x, y] as const));
  let before: THREE.Object3D;
  let after: THREE.Object3D;
  let report: ReturnType<typeof exposeRectus>;
  beforeAll(async () => {
    before = await loadModel();
    after = await loadModel();
    report = exposeRectus(after);
    after.updateMatrixWorld(true);
  });

  it("starts from a model where the oblique sheath hides the abs completely", () => {
    expect(belly.map(([x, y]) => front(before, x, y)).filter((id) => id === "abs")).toEqual([]);
  });

  it("removes the frontal medial triangles of the external oblique and keeps the flank", () => {
    const profile = rectusProfile(before.getObjectByName("rectus-abdominis") as THREE.Mesh);
    const oblique = (scene: THREE.Object3D) => scene.getObjectByName("external-oblique") as THREE.Mesh;
    expect(frontalSheathTriangles(oblique(before), profile)).toBeGreaterThan(100);
    expect(frontalSheathTriangles(oblique(after), profile)).toBe(0);
    const removed = report.find((item) => item.mesh === "external-oblique")!;
    expect(removed.removed).toBeGreaterThan(100);
    expect(removed.kept).toBeGreaterThan(300);
  });

  it("shows the abs on the belly and the obliques on the flanks", () => {
    expect(belly.map(([x, y]) => `${x},${y}: ${front(after, x, y)}`).filter((line) => !line.endsWith(": abs"))).toEqual([]);
    for (const y of [0.25, 0.19, 0.13, 0.07]) for (const x of [-0.095, -0.105]) expect(front(after, x, y), `${x},${y}`).toBe("obliques");
  });
});
