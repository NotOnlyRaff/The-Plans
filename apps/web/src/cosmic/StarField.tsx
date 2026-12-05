import { useEffect, useRef } from "react";
import { drawFallback } from "./environment/fallback";
import { createQualityGovernor, qualityPresets } from "./environment/quality";
import type { GraphicQuality } from "./environment/quality";
import { createSpaceRenderer } from "./environment/renderer";
import "./space.css";

function mountEnvironment(
  field: HTMLDivElement,
  canvas: HTMLCanvasElement,
  fallback: HTMLCanvasElement,
  quality: GraphicQuality,
  clock: { seconds: number },
) {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const shell = field.parentElement;
  const governor = createQualityGovernor(quality);
  let effectiveQuality = quality;
  let renderer: ReturnType<typeof createSpaceRenderer> = null;
  let previousFrame = 0;
  let drawDeadline = 0;
  let frame = 0;
  let targetX = 0;
  let targetY = 0;
  let cameraX = 0;
  let cameraY = 0;
  let lastCoreX = "";
  let lastCoreY = "";

  function applyCoreParallax(x: number, y: number) {
    const nextX = `${(1.45 * x).toFixed(2)}px`;
    const nextY = `${(1.25 * y).toFixed(2)}px`;
    if (nextX !== lastCoreX) shell?.style.setProperty("--cosmic-parallax-x", nextX);
    if (nextY !== lastCoreY) shell?.style.setProperty("--cosmic-parallax-y", nextY);
    lastCoreX = nextX;
    lastCoreY = nextY;
  }

  function draw() {
    renderer?.draw(clock.seconds, cameraX, cameraY);
    applyCoreParallax(cameraX, cameraY);
  }

  function resize() {
    const width = field.clientWidth;
    const height = field.clientHeight;
    if (!width || !height) return;

    field.dataset.quality = effectiveQuality;
    if (!renderer) {
      drawFallback(fallback, effectiveQuality);
      return;
    }

    renderer.resize(width, height, window.devicePixelRatio || 1, effectiveQuality);
    draw();
  }

  function animate(timestamp: number) {
    frame = 0;
    if (!renderer || motion.matches || document.hidden) return;

    const elapsed = previousFrame === 0 ? 0 : timestamp - previousFrame;
    previousFrame = timestamp;
    clock.seconds += Math.min(elapsed, 100) / 1000;
    const damping = 1 - Math.exp(-elapsed / 370);
    cameraX += (targetX - cameraX) * damping;
    cameraY += (targetY - cameraY) * damping;
    const adjusted = elapsed > 0 ? governor.sample(elapsed) : effectiveQuality;
    const interval = 1000 / qualityPresets[adjusted].frameRate;

    if (adjusted !== effectiveQuality) {
      effectiveQuality = adjusted;
      resize();
      drawDeadline = timestamp + interval;
    } else if (timestamp >= drawDeadline - 0.75) {
      draw();
      drawDeadline = drawDeadline > timestamp - interval ? drawDeadline + interval : timestamp + interval;
    }

    frame = window.requestAnimationFrame(animate);
  }

  function syncMotion() {
    window.cancelAnimationFrame(frame);
    frame = 0;
    previousFrame = 0;
    drawDeadline = 0;

    if (motion.matches || !renderer) {
      resetCamera();
      cameraX = 0;
      cameraY = 0;
      draw();
    } else if (!document.hidden) {
      frame = window.requestAnimationFrame(animate);
    }
  }

  function initialize() {
    try {
      renderer = createSpaceRenderer(canvas);
    } catch {
      renderer = null;
    }
    field.dataset.renderer = renderer ? "webgl" : "canvas";
    resize();
    syncMotion();
  }

  function contextLost(event: Event) {
    event.preventDefault();
    renderer = null;
    field.dataset.renderer = "canvas";
    syncMotion();
    resize();
  }

  function moveCamera(event: PointerEvent) {
    if (event.pointerType !== "mouse" || motion.matches || !renderer) return;
    targetX = event.clientX / window.innerWidth * 2 - 1;
    targetY = event.clientY / window.innerHeight * 2 - 1;
  }

  function resetCamera() {
    targetX = 0;
    targetY = 0;
  }

  const observer = new ResizeObserver(resize);
  observer.observe(field);
  canvas.addEventListener("webglcontextlost", contextLost);
  canvas.addEventListener("webglcontextrestored", initialize);
  document.addEventListener("visibilitychange", syncMotion);
  document.documentElement.addEventListener("pointerleave", resetCamera);
  window.addEventListener("pointermove", moveCamera, { passive: true });
  motion.addEventListener("change", syncMotion);
  initialize();

  return () => {
    window.cancelAnimationFrame(frame);
    observer.disconnect();
    renderer?.dispose();
    canvas.removeEventListener("webglcontextlost", contextLost);
    canvas.removeEventListener("webglcontextrestored", initialize);
    document.removeEventListener("visibilitychange", syncMotion);
    document.documentElement.removeEventListener("pointerleave", resetCamera);
    window.removeEventListener("pointermove", moveCamera);
    motion.removeEventListener("change", syncMotion);
    shell?.style.removeProperty("--cosmic-parallax-x");
    shell?.style.removeProperty("--cosmic-parallax-y");
  };
}

export function StarField({ quality = "balanced" }: { quality?: GraphicQuality }) {
  const fieldRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fallbackRef = useRef<HTMLCanvasElement>(null);
  const clock = useRef({ seconds: 0 });

  useEffect(() => {
    const field = fieldRef.current;
    const canvas = canvasRef.current;
    const fallback = fallbackRef.current;
    if (field && canvas && fallback) return mountEnvironment(field, canvas, fallback, quality, clock.current);
  }, [quality]);

  return (
    <div className="deep-space" ref={fieldRef} aria-hidden="true">
      <canvas className="space-fallback" ref={fallbackRef} />
      <canvas className="space-renderer" ref={canvasRef} />
      <div className="space-vignette" />
    </div>
  );
}
