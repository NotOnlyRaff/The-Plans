import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export type MeshState = "selected" | "related" | "injury" | "dim" | "base";
export type BodyLayer = "muscles" | "skeleton" | "all";
export type BodyView = "front" | "back" | "left" | "right";

export interface Body3DProps {
  /** Mesh id → visual state (missing = base). */
  states: Map<string, MeshState>;
  layer: BodyLayer;
  view: BodyView;
  /** Bumps when the owner presses a view button, so the same view can be re-applied. */
  viewNonce: number;
  /** Selected structure: when it changes from outside the canvas (list, search, link) the camera frames its meshes. */
  focusKey: string | null;
  reducedMotion: boolean;
  onPick: (meshId: string, side: "l" | "r" | "m") => void;
  onHover: (meshId: string | null) => void;
  onReady: (info: { meshes: number; ms: number }) => void;
  onError: (message: string) => void;
}

const palette = {
  muscle: new THREE.Color("#a8574f"), connective: new THREE.Color("#d9cfb5"), bone: new THREE.Color("#c9c3b4"),
  selected: new THREE.Color("#61dcbc"), related: new THREE.Color("#3f8fbf"), injury: new THREE.Color("#e2a04a"), hover: new THREE.Color("#ffffff"),
};

/**
 * Sprint 07 · interactive anatomical model (BodyParts3D, CC BY-SA 2.1 JP). Renders on demand only (no idle loop),
 * mirrors the left side from the right meshes, and releases every GPU resource when unmounted.
 */
export default function Body3D(props: Body3DProps) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ apply: (states: Map<string, MeshState>, layer: BodyLayer) => void; setView: (view: BodyView, animate: boolean) => void; focus: (animate: boolean) => void } | null>(null);
  const latest = useRef(props);
  useEffect(() => { latest.current = props; });

  useEffect(() => {
    const element = host.current!;
    const started = performance.now();
    let disposed = false;
    const renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio < 2, powerPreference: "low-power", alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    element.appendChild(renderer.domElement);
    renderer.domElement.setAttribute("aria-hidden", "true");
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 20);
    scene.add(new THREE.HemisphereLight(0xe6f0f8, 0x1a2230, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 1.7); key.position.set(1.5, 2, 3); scene.add(key);
    const rim = new THREE.DirectionalLight(0x7fd6ff, 0.7); rim.position.set(-2, 1, -3); scene.add(rim);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = true; controls.minDistance = 0.6; controls.maxDistance = 6; controls.target.set(0, 0, 0);
    controls.enableDamping = !latest.current.reducedMotion;
    const meshes: THREE.Mesh[] = [];
    const materials = new Map<string, THREE.MeshStandardMaterial>();
    const material = (key: string, color: THREE.Color, opacity = 1) => {
      let m = materials.get(key);
      if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.02, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 }); materials.set(key, m); }
      return m;
    };
    let frame = 0;
    const render = () => { if (!frame && !disposed) frame = requestAnimationFrame(() => { frame = 0; if (controls.update()) render(); renderer.render(scene, camera); }); };
    controls.addEventListener("change", render);

    const resize = () => {
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height; camera.updateProjectionMatrix(); render();
    };
    const observer = new ResizeObserver(resize); observer.observe(element);

    let hovered: THREE.Mesh | null = null;
    let current = { states: latest.current.states, layer: latest.current.layer };
    const paint = (mesh: THREE.Mesh) => {
      const { kind, id } = mesh.userData as { kind: string; id: string };
      const state = current.states.get(id) ?? "base";
      const visible = current.layer === "all" || (current.layer === "skeleton" ? kind === "bone" : kind !== "bone" || state !== "base");
      mesh.visible = visible;
      if (mesh === hovered) { mesh.material = material("hover", palette.hover); return; }
      if (state === "selected") mesh.material = material("selected", palette.selected);
      else if (state === "related") mesh.material = material("related", palette.related);
      else if (state === "injury") mesh.material = material("injury", palette.injury);
      else if (kind === "bone") mesh.material = material(current.layer === "skeleton" ? "bone" : "bone-ghost", palette.bone, current.layer === "skeleton" ? 1 : 0.28);
      else if (state === "dim") mesh.material = material(`${kind}-dim`, kind === "muscle" ? palette.muscle : palette.connective, 0.18);
      else mesh.material = material(kind, kind === "muscle" ? palette.muscle : palette.connective);
    };
    const views: Record<BodyView, [number, number, number]> = { front: [0, 0.05, 3.6], back: [0, 0.05, -3.6], left: [3.6, 0.05, 0], right: [-3.6, 0.05, 0] };
    let tween = 0;
    const origin = new THREE.Vector3();
    const moveTo = (position: THREE.Vector3, target: THREE.Vector3, animate: boolean) => {
      cancelAnimationFrame(tween);
      if (!animate) { camera.position.copy(position); controls.target.copy(target); render(); return; }
      const from = camera.position.clone(); const fromTarget = controls.target.clone(); const t0 = performance.now();
      const fromOffset = from.clone().sub(fromTarget); const toOffset = position.clone().sub(target);
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / 450); const e = 1 - (1 - k) ** 3;
        controls.target.lerpVectors(fromTarget, target, e);
        const offset = fromOffset.clone().lerp(toOffset, e).setLength(fromOffset.length() + (toOffset.length() - fromOffset.length()) * e);
        camera.position.copy(controls.target).add(offset); render();
        if (k < 1) tween = requestAnimationFrame(step);
      };
      tween = requestAnimationFrame(step);
    };
    const setView = (view: BodyView, animate: boolean) => moveTo(new THREE.Vector3(...views[view]), origin, animate);
    let bodyCenterZ = 0;
    let pickedAt = -Infinity;
    // Frames the selected meshes, turning to the back when they sit behind the body's mid-plane (e.g. gluteus medius).
    const focus = (animate: boolean) => {
      if (!meshes.length || performance.now() - pickedAt < 1500) return;
      const box = new THREE.Box3();
      meshes.forEach((m) => { if (current.states.get(m.userData.id as string) === "selected") box.expandByObject(m); });
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3()); const size = box.getSize(new THREE.Vector3());
      const distance = THREE.MathUtils.clamp(Math.max(size.x, size.y) * 2.4, 1.1, 3.6);
      const facing = camera.position.clone().sub(controls.target).setY(0).normalize();
      const behind = center.z < bodyCenterZ - 0.02, ahead = center.z > bodyCenterZ + 0.02;
      const direction = behind ? new THREE.Vector3(0, 0, -1) : ahead ? new THREE.Vector3(0, 0, 1) : facing.lengthSq() ? facing : new THREE.Vector3(0, 0, 1);
      moveTo(center.clone().add(direction.multiplyScalar(distance)).setY(center.y + 0.05), center, animate);
    };
    api.current = {
      apply(states, layer) { current = { states, layer }; meshes.forEach(paint); render(); },
      setView,
      focus,
    };
    setView(latest.current.view, false);

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load("/anatomy/body.glb", (gltf) => {
      if (disposed) { gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); }); return; }
      const root = gltf.scene;
      const mirrored: THREE.Object3D[] = [];
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const side = mesh.userData.side === "right" ? "r" : "m";
        mesh.userData = { id: mesh.name, kind: mesh.userData.kind, side };
        meshes.push(mesh);
        if (side === "r") {
          const copy = mesh.clone();
          copy.userData = { ...mesh.userData, side: "l" };
          const group = new THREE.Group(); group.scale.x = -1; group.add(copy);
          mirrored.push(group); meshes.push(copy);
        }
      });
      mirrored.forEach((g) => root.add(g));
      scene.add(root);
      meshes.forEach(paint);
      bodyCenterZ = new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3()).z;
      resize(); render();
      if (latest.current.focusKey) focus(false);
      latest.current.onReady({ meshes: meshes.length, ms: Math.round(performance.now() - started) });
    }, undefined, () => latest.current.onError("Modello 3D non disponibile: uso l’atlante 2D."));

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const hit = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      // Ghost bones behind the muscles are not pickable, so a click always lands on the visible muscle.
      const pickable = meshes.filter((m) => m.visible && (current.layer === "skeleton" || m.userData.kind !== "bone"));
      return raycaster.intersectObjects(pickable, false)[0]?.object as THREE.Mesh | undefined;
    };
    let down: { x: number; y: number } | null = null;
    let hoverFrame = 0;
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; }
      down = null;
      const target = hit(e);
      if (target) pickedAt = performance.now();
      if (target) latest.current.onPick(target.userData.id as string, target.userData.side as "l" | "r" | "m");
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons || hoverFrame) return;
      hoverFrame = requestAnimationFrame(() => {
        hoverFrame = 0;
        const target = hit(e) ?? null;
        if (target === hovered) return;
        const previous = hovered; hovered = target;
        if (previous) paint(previous);
        if (target) paint(target);
        latest.current.onHover(target ? (target.userData.id as string) : null);
        render();
      });
    };
    const onLeave = () => { if (hovered) { const p = hovered; hovered = null; paint(p); render(); latest.current.onHover(null); } };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);
    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("pointerleave", onLeave);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame); cancelAnimationFrame(tween); cancelAnimationFrame(hoverFrame);
      observer.disconnect(); controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerleave", onLeave);
      const geometries = new Set(meshes.map((m) => m.geometry));
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer.dispose(); renderer.forceContextLoss();
      renderer.domElement.remove();
      api.current = null;
    };
  }, []);

  useEffect(() => { api.current?.apply(props.states, props.layer); }, [props.states, props.layer]);
  useEffect(() => { api.current?.setView(props.view, !props.reducedMotion); }, [props.view, props.viewNonce, props.reducedMotion]);
  // Runs after apply() above, so the new selection is already painted when the camera looks for it.
  useEffect(() => { if (props.focusKey) api.current?.focus(!latest.current.reducedMotion); }, [props.focusKey]);

  return <div ref={host} className="body3d" />;
}
