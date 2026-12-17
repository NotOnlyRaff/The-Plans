import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { groupForMesh, muscleGroup, type MuscleGroup, type MuscleGroupId } from "../muscleGroups";
import { addFiberAttribute, heat, muscleMaterial, palette, plainMaterial, studioLights } from "./studio";
import { exposeRectus } from "./surgery";

/** `selected` = the chosen group (or the single head opened in the detail), `group` = the rest of that group. */
export type MeshState = "selected" | "group" | "related" | "injury" | "dim" | "base" | "heat1" | "heat2" | "heat3";
export type BodyLayer = "muscles" | "all" | "skeleton";
export type BodyView = "front" | "back" | "left" | "right";

export interface Body3DProps {
  /** Mesh id → visual state (missing = base); `id@left` or `id@right` marks one side only and wins over the plain id. */
  states: Map<string, MeshState>;
  layer: BodyLayer;
  view: BodyView;
  /** Bumps when a view button is pressed, so the same view can be applied again. */
  viewNonce: number;
  /** What is in focus: when it changes from outside the canvas (list, search, link) the camera frames the selected meshes. */
  focusKey: string | null;
  focusView: BodyView | null;
  reducedMotion: boolean;
  onPick: (group: MuscleGroupId) => void;
  onReady: () => void;
  onError: () => void;
}

/**
 * Connective sheets never hide a muscle nor catch a click. Two of them have no muscle behind them at all: a click on the midline
 * of the belly means the abs, one on the Achilles tendon means the calves.
 */
const connectiveOwner: Record<string, MuscleGroupId> = { "linea-alba": "abs", "calcaneal-tendon": "calves" };
const ownerOf = (id: string): MuscleGroup | null => groupForMesh(id) ?? muscleGroup(connectiveOwner[id]);

const directions: Record<BodyView, THREE.Vector3> = {
  front: new THREE.Vector3(0, 0, 1), back: new THREE.Vector3(0, 0, -1), left: new THREE.Vector3(1, 0, 0), right: new THREE.Vector3(-1, 0, 0),
};

interface Stage {
  apply: (states: Map<string, MeshState>, layer: BodyLayer) => void;
  setView: (view: BodyView, animate: boolean) => void;
  focus: (view: BodyView | null, animate: boolean) => void;
  /** Back to the whole body, unless the owner has moved the camera since the last framing. */
  release: (animate: boolean) => void;
}

/**
 * Sprint 07 / 07.15 · the one interactive body (BodyParts3D, CC BY-SA 2.1 JP). It is read by functional muscle groups: hover, click
 * and colour always act on a whole group. Renders on demand only (no idle loop), mirrors the left side from the right meshes,
 * and releases every GPU resource when unmounted.
 */
export default function Body3D(props: Body3DProps) {
  const host = useRef<HTMLDivElement>(null);
  const badge = useRef<HTMLSpanElement>(null);
  const stage = useRef<Stage | null>(null);
  const latest = useRef(props);
  useEffect(() => { latest.current = props; });

  useEffect(() => {
    const element = host.current!;
    const label = badge.current!;
    let disposed = false;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const canvas = renderer.domElement;
    canvas.setAttribute("aria-hidden", "true");
    element.prepend(canvas);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 30);
    scene.add(camera);
    studioLights(camera, scene);
    const controls = new OrbitControls(camera, canvas);
    controls.enablePan = false; controls.minDistance = 0.9; controls.maxDistance = 7; controls.rotateSpeed = 0.85; controls.zoomSpeed = 0.8;
    controls.enableDamping = !latest.current.reducedMotion; controls.dampingFactor = 0.09;
    // On a phone a vertical swipe still scrolls the page; sideways drags turn the body and a pinch zooms.
    canvas.style.touchAction = "pan-y";

    const meshes: THREE.Mesh[] = [];
    const materials = new Map<string, THREE.Material>();
    const cached = (key: string, make: () => THREE.Material) => { let m = materials.get(key); if (!m) { m = make(); materials.set(key, m); } return m; };

    let frame = 0;
    const render = () => { if (!frame && !disposed) frame = requestAnimationFrame(() => { frame = 0; if (controls.update()) render(); renderer.render(scene, camera); }); };
    controls.addEventListener("change", render);

    const bounds = new THREE.Box3(new THREE.Vector3(-0.35, -0.95, -0.1), new THREE.Vector3(0.35, 0.85, 0.2));
    /** Distance that fits a box of the given size in the canvas, with air around it. */
    const distanceFor = (width: number, height: number, air: number) => {
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      return Math.max(height / 2 / half, width / 2 / half / camera.aspect) * air;
    };

    let hovered: MuscleGroup | null = null;
    const scene3d = (states: Map<string, MeshState>, layer: BodyLayer) => ({ states, layer, focused: [...states.values()].includes("dim") });
    let current = scene3d(latest.current.states, latest.current.layer);
    const stateOf = (mesh: THREE.Mesh) => current.states.get(`${mesh.userData.id}@${mesh.userData.side}`) ?? current.states.get(mesh.userData.id as string) ?? "base";
    const paint = (mesh: THREE.Mesh) => {
      const { kind, id } = mesh.userData as { kind: string; id: string };
      const { layer, focused } = current;
      const state = stateOf(mesh);
      const marked = state !== "base" && state !== "dim";
      if (kind === "bone") {
        mesh.visible = true;
        if (marked) mesh.material = cached(`bone-${state}`, () => plainMaterial(state === "injury" ? palette.injury : state === "related" ? palette.related : palette.selected, 1, 0.5));
        else if (layer === "muscles") mesh.material = cached("bone-quiet", () => plainMaterial(palette.boneQuiet));
        else mesh.material = cached("bone", () => plainMaterial(palette.bone));
        return;
      }
      if (kind === "connective") {
        mesh.visible = marked || (layer !== "skeleton" && id in connectiveOwner);
        const ghost = !marked && layer === "all";
        const quiet = !marked && focused;
        const color = marked ? (state === "injury" ? palette.injury : palette.selected) : quiet ? palette.tendonQuiet : palette.tendon;
        mesh.material = cached(`connective-${marked ? state : quiet ? "quiet" : "base"}${ghost ? "-ghost" : ""}`, () => plainMaterial(color, ghost ? 0.25 : 1, 0.6));
        return;
      }
      mesh.visible = layer !== "skeleton" || marked;
      const hot = hovered !== null && groupForMesh(id) === hovered;
      const ghost = layer === "all" && !marked;
      const key = `muscle-${state}${hot ? "-hot" : ""}${ghost ? "-ghost" : ""}`;
      mesh.material = cached(key, () => {
        const looks: Record<MeshState, THREE.Color> = { selected: palette.selected, group: palette.group, related: palette.related, injury: palette.injury, dim: palette.dim, base: palette.muscle, heat1: heat[0]!, heat2: heat[1]!, heat3: heat[2]! };
        const color = hot ? looks[state].clone().lerp(new THREE.Color("#ffe3d0"), state === "base" ? 0.2 : 0.16) : looks[state];
        return muscleMaterial({ color, opacity: ghost ? (hot ? 0.6 : 0.26) : 1, glow: state === "selected" ? 0.16 : hot ? 0.16 : marked ? 0.06 : 0, tendon: state === "dim" ? 0.1 : 0.5 });
      });
    };
    const paintAll = () => { meshes.forEach(paint); render(); };

    /** The badge names the muscle under a still pointer: it goes away as soon as the body moves beneath it. */
    const hover = (group: MuscleGroup | null) => {
      if (group === hovered) return;
      hovered = group;
      label.textContent = group?.name ?? "";
      label.dataset.on = group ? "1" : "";
      canvas.style.cursor = group ? "pointer" : "grab";
      paintAll();
    };

    let tween = 0;
    const moveTo = (position: THREE.Vector3, target: THREE.Vector3, animate: boolean) => {
      cancelAnimationFrame(tween);
      hover(null);
      if (!animate) { camera.position.copy(position); controls.target.copy(target); render(); return; }
      const fromTarget = controls.target.clone(); const t0 = performance.now();
      const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(fromTarget));
      const to = new THREE.Spherical().setFromVector3(position.clone().sub(target));
      // Shortest way round the body, never through it.
      const turn = THREE.MathUtils.euclideanModulo(to.theta - from.theta + Math.PI, Math.PI * 2) - Math.PI;
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / 720); const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
        controls.target.lerpVectors(fromTarget, target, e);
        camera.position.setFromSpherical(new THREE.Spherical(from.radius + (to.radius - from.radius) * e, from.phi + (to.phi - from.phi) * e, from.theta + turn * e)).add(controls.target);
        render();
        if (k < 1) tween = requestAnimationFrame(step);
      };
      tween = requestAnimationFrame(step);
    };
    const stopTween = () => cancelAnimationFrame(tween);
    controls.addEventListener("start", stopTween);

    const wholeBody = (view: BodyView, animate: boolean) => {
      const size = bounds.getSize(new THREE.Vector3()); const center = bounds.getCenter(new THREE.Vector3());
      // On a wide stage the controls float over the canvas: the body keeps clear of them. On a phone they sit outside it.
      const distance = distanceFor(view === "front" || view === "back" ? size.x : size.z, size.y, element.clientWidth < 560 ? 1.1 : 1.24);
      moveTo(center.clone().addScaledVector(directions[view], distance).setY(center.y + 0.05), center, animate);
    };
    let settled = true;
    let framed: BodyView | null = null;
    const setView = (view: BodyView, animate: boolean) => { settled = true; framed = null; wholeBody(view, animate); };
    let pickedAt = -Infinity;
    const focus = (view: BodyView | null, animate: boolean) => {
      // A click on the body keeps the point of view the owner chose; a choice from a list brings the muscle in front.
      if (!meshes.length || performance.now() - pickedAt < 1200) return;
      const box = new THREE.Box3();
      for (const mesh of meshes) { const state = stateOf(mesh); if (state === "selected" || state === "group") box.expandByObject(mesh); }
      if (box.isEmpty()) return;
      settled = false;
      const center = box.getCenter(new THREE.Vector3()); const size = box.getSize(new THREE.Vector3());
      const side = view ?? (center.z < bounds.getCenter(new THREE.Vector3()).z - 0.02 ? "back" : "front");
      framed = side;
      const distance = THREE.MathUtils.clamp(distanceFor(side === "left" || side === "right" ? size.z : size.x, size.y, 1.8), 1.9, 4.8);
      const direction = directions[side].clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), side === "left" ? -0.45 : 0.22);
      moveTo(center.clone().addScaledVector(direction, distance).setY(center.y + 0.1), center, animate);
    };
    const release = (animate: boolean) => { if (framed) wholeBody(framed, animate); framed = null; };
    stage.current = { apply(states, layer) { current = scene3d(states, layer); paintAll(); }, setView, focus, release };

    const resize = () => {
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height; camera.updateProjectionMatrix();
      if (settled) wholeBody(latest.current.view, false);
      render();
    };
    const observer = new ResizeObserver(resize); observer.observe(element);
    const leaveSettled = () => { settled = false; framed = null; };
    controls.addEventListener("start", leaveSettled);

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load("/anatomy/body.glb", (gltf) => {
      const root = gltf.scene;
      if (disposed) { root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); }); return; }
      root.updateMatrixWorld(true);
      exposeRectus(root);
      const mirrored: THREE.Object3D[] = [];
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const right = mesh.userData.side === "right";
        mesh.userData = { id: mesh.name, kind: mesh.userData.kind, side: right ? "right" : "midline" };
        if (mesh.userData.kind === "muscle") addFiberAttribute(mesh);
        meshes.push(mesh);
        if (right) {
          const copy = mesh.clone();
          copy.userData = { ...mesh.userData, side: "left" };
          const group = new THREE.Group(); group.scale.x = -1; group.add(copy);
          mirrored.push(group); meshes.push(copy);
        }
      });
      mirrored.forEach((group) => root.add(group));
      scene.add(root);
      root.updateMatrixWorld(true);
      bounds.setFromObject(root);
      const floor = new THREE.Group();
      for (const [inner, outer, opacity] of [[0.36, 0.363, 0.5], [0.46, 0.4615, 0.22]] as const) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 96), cached(`floor-${opacity}`, () => new THREE.MeshBasicMaterial({ color: palette.selected, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false })));
        ring.rotation.x = -Math.PI / 2; floor.add(ring);
      }
      floor.position.set(0, bounds.min.y - 0.004, bounds.getCenter(new THREE.Vector3()).z);
      scene.add(floor);
      paintAll();
      resize();
      if (latest.current.focusKey) focus(latest.current.focusView, false);
      latest.current.onReady();
    }, undefined, () => { if (!disposed) latest.current.onError(); });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const cast = (x: number, y: number, rect: DOMRect): MuscleGroup | null => {
      pointer.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      // Opaque bones stop the ray, so a tap on the kneecap never reaches the muscles behind the knee.
      const blocking = current.layer === "muscles";
      const hit = raycaster.intersectObjects(meshes.filter((m) => m.visible && (m.userData.kind !== "bone" || blocking)), false)[0];
      return hit ? ownerOf(hit.object.userData.id as string) : null;
    };
    /** Group under the pointer; in the thin gaps between two muscles, the group most present around it. */
    const groupAt = (event: PointerEvent): MuscleGroup | null => {
      if (current.layer === "skeleton") return null;
      const rect = canvas.getBoundingClientRect();
      const direct = cast(event.clientX, event.clientY, rect);
      if (direct) return direct;
      const votes = new Map<MuscleGroup, number>();
      const reach = event.pointerType === "touch" ? 14 : 7;
      for (let i = 0; i < 8; i += 1) {
        const near = cast(event.clientX + Math.cos((i * Math.PI) / 4) * reach, event.clientY + Math.sin((i * Math.PI) / 4) * reach, rect);
        if (near) votes.set(near, (votes.get(near) ?? 0) + 1);
      }
      return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    };

    let down: { x: number; y: number } | null = null;
    let hoverFrame = 0;
    const onDown = (e: PointerEvent) => { down = e.isPrimary ? { x: e.clientX, y: e.clientY } : null; hover(null); };
    const onUp = (e: PointerEvent) => {
      const still = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 6;
      down = null;
      if (!still) return;
      const group = groupAt(e);
      if (group) { pickedAt = performance.now(); latest.current.onPick(group.id); }
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons) return;
      const rect = element.getBoundingClientRect();
      label.style.transform = `translate(${Math.min(e.clientX - rect.left + 16, rect.width - label.offsetWidth - 8)}px, ${Math.max(8, e.clientY - rect.top - 38)}px)`;
      if (hoverFrame) return;
      hoverFrame = requestAnimationFrame(() => { hoverFrame = 0; if (!disposed) hover(groupAt(e)); });
    };
    const onLeave = () => { cancelAnimationFrame(hoverFrame); hoverFrame = 0; hover(null); };
    const listeners = [["pointerdown", onDown], ["pointerup", onUp], ["pointermove", onMove], ["pointerleave", onLeave]] as const;
    for (const [type, listener] of listeners) canvas.addEventListener(type, listener);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame); cancelAnimationFrame(tween); cancelAnimationFrame(hoverFrame);
      observer.disconnect(); controls.dispose();
      for (const [type, listener] of listeners) canvas.removeEventListener(type, listener);
      const geometries = new Set<THREE.BufferGeometry>();
      scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) geometries.add((o as THREE.Mesh).geometry); });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      renderer.dispose(); renderer.forceContextLoss();
      canvas.remove();
      stage.current = null;
    };
  }, []);

  useEffect(() => { stage.current?.apply(props.states, props.layer); }, [props.states, props.layer]);
  useEffect(() => { stage.current?.setView(props.view, !props.reducedMotion); }, [props.view, props.viewNonce, props.reducedMotion]);
  // Runs after apply() above, so the new selection is already painted when the camera looks for it.
  useEffect(() => {
    const animate = !latest.current.reducedMotion;
    if (props.focusKey) stage.current?.focus(latest.current.focusView, animate); else stage.current?.release(animate);
  }, [props.focusKey]);

  return <div ref={host} className="body3d"><span ref={badge} className="body3d__badge" aria-hidden="true" /></div>;
}
