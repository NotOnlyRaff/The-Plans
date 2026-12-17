import { useEffect, useState } from "react";
import type { BodyExerciseSummary } from "@the-plan/contracts/world-body";
import { bodyGet, useBody } from "./api";
import { groupsForStructures, muscleGroup, secondaryLookups, type MuscleGroup } from "./muscleGroups";

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return;
    const update = () => setReduced(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

/** Checks WebGL once without keeping a context alive. */
export function webglAvailable() {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(gl);
  } catch { return false; }
}

/** Seconds since an ISO instant, ticking once per second while `running`. */
export function useTicker(running: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  return now;
}

/** Every exercise, archived ones excluded: filters and groups are computed in the browser, so they answer at once. */
export function useExercises() {
  const list = useBody<{ items: BodyExerciseSummary[] }>("/exercises");
  return { items: list.data?.items, error: list.error };
}

type SecondaryIndex = Map<string, MuscleGroup[]>;
let secondaryIndex: Promise<SecondaryIndex> | null = null;

/** Called after an exercise is written: the next page that needs the index builds it again. */
export function forgetSecondary() { secondaryIndex = null; }

async function buildSecondaryIndex() {
  const index: SecondaryIndex = new Map();
  const answers = await Promise.all(secondaryLookups.map(async ({ structure, group }) => ({ group: muscleGroup(group)!, items: (await bodyGet<{ items: BodyExerciseSummary[] }>(`/exercises?structure=${structure}`)).items })));
  for (const { group, items } of answers) for (const item of items) {
    const known = index.get(item.id) ?? [];
    if (!known.includes(group) && !groupsForStructures(item.primary).includes(group)) index.set(item.id, [...known, group]);
  }
  return index;
}

/** Exercise → groups it trains as secondary muscles, built once per visit and filled in after the list is on screen. */
export function useSecondaryGroups() {
  const [index, setIndex] = useState<SecondaryIndex | null>(null);
  useEffect(() => {
    let active = true;
    secondaryIndex ??= buildSecondaryIndex();
    secondaryIndex.then((value) => { if (active) setIndex(value); }, () => { secondaryIndex = null; });
    return () => { active = false; };
  }, []);
  return index;
}
